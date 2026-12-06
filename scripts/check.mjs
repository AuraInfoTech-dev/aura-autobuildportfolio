// The whole site checked in a real browser against the production build.
//
//   npm run build && npm run check             everything
//   npm run check -- hero phone                only these suites

import { LAYOUT_SHIFT_PROBE, SHOTS, createReport, launch, servePreview, watch } from './lib/browser.mjs';
import { PAINT_PROBES, audit, clipped, layout, pixelDifference, readThrough, sizes, untilState, untilWhole } from './lib/page.mjs';

const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

const report = createReport();
const problems = [];
const server = await servePreview();
const browser = await launch();

/** A fresh visitor: new context, probes installed, console watched. */
async function visit(tag, options = DESKTOP, { path = '/?debug', before } = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  watch(page, problems, tag);
  if (options.javaScriptEnabled !== false) {
    await page.addInitScript(LAYOUT_SHIFT_PROBE);
    await page.addInitScript(PAINT_PROBES);
  }
  await before?.(page, context);
  await page.goto(server.url + path, { waitUntil: 'commit' });
  return { page, context, close: () => context.close() };
}

const building = (page, ms) => page.waitForFunction((t) => window.__noor?.state === 'building' && window.__noor.time > t, ms, { polling: 20 });
const steady = (cls) => cls < 0.001;
const noShift = async (page, label) => {
  const { cls, shifts } = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }));
  report.ok(steady(cls), `${label}: layout shift ${cls.toFixed(5)}`, shifts.slice(0, 6));
};
const whole = async (page, label, scope = 'hero') => {
  await page.waitForTimeout(600); // let the last transition finish
  const bad = await page.evaluate(audit, scope);
  report.ok(bad.length === 0, `${label}: nothing left unbuilt`, bad.slice(0, 8));
};

const scrollTo = (page, id, at = 0.3) =>
  page.evaluate(([name, fraction]) => window.scrollTo(0, document.getElementById(name).getBoundingClientRect().top + scrollY - innerHeight * fraction), [id, at]);

const SUITES = {
  async hero() {
    report.section('The build, 1440 × 900');
    const { page, close } = await visit('hero');
    await building(page, 100);
    const early = await page.evaluate(() => ({
      card: getComputedStyle(document.querySelector('[data-b="card-1"]')).opacity,
      cover: getComputedStyle(document.querySelector('.portrait__cover')).display,
    }));
    report.ok(early.card === '0' && early.cover === 'block', 'the page starts unbuilt', early);
    const positions = await page.evaluate(layout);

    await page.screenshot({ path: `${SHOTS}check-building.png` });
    await untilState(page, 'idle');
    const stats = await page.evaluate(() => window.__noor.stats);
    report.ok(stats.seconds >= 6 && stats.seconds <= 8, `build takes ${stats.seconds}s (want 6–8)`, stats);
    report.ok(stats.agents === 5 && !stats.skipped && stats.leftovers === 0, `${stats.agents} agents, ${stats.ops} ops, nothing left over`, stats);

    const log = await page.evaluate(() => document.querySelector('[data-status]').textContent);
    report.ok(/^5 agents · \d+ ops · \d+\.\ds$/.test(log), `status chip reads "${log}"`, log);
    const clipped = await page.evaluate(() => {
      const s = document.querySelector('[data-status]');
      return s.scrollWidth - s.clientWidth;
    });
    report.ok(clipped <= 0, 'status chip is not truncated', clipped);

    await untilWhole(page);
    await whole(page, 'after the build');
    report.ok(JSON.stringify(await page.evaluate(layout)) === JSON.stringify(positions), 'every element ended where it started');
    await noShift(page, 'from navigation to built');
    report.ok((await page.textContent('#announce')) === 'Page built', '"Page built" is announced');

    const size = await page.evaluate(sizes);
    report.ok(size.overlay === size.scroll, `agent layer is exactly document height (${size.overlay})`, size);
    report.ok(size.wide <= size.viewport, 'no horizontal scroll', size);

    const lcp = await page.evaluate(() => window.__lcp);
    report.ok(lcp?.el === 'img#portrait', `largest paint is the portrait, at ${lcp?.at} ms`, lcp);
    report.ok(lcp?.at < 1500, 'and it paints early', lcp);
    const long = await page.evaluate(() => window.__long);
    report.ok(!long.some((ms) => ms > 120), `long tasks: ${long.length ? long.join(', ') + ' ms' : 'none'}`, long);

    report.section('Idle');
    const spots = () =>
      page.evaluate(() => [...document.querySelectorAll('#agents .cursor.is-on')].map((c) => c.style.transform));
    const first = await spots();
    await page.waitForTimeout(5200);
    const second = await spots();
    report.ok(first.length === 5 && second.filter((s, i) => s !== first[i]).length >= 3, 'five agents stay and drift', { first, second });
    report.ok(await page.evaluate(() => window.__noor.log.some((l) => l.includes('heartbeat'))), 'the log quiets to a heartbeat');
    await page.mouse.move(720, 450);
    await page.waitForTimeout(2600);
    await page.mouse.move(724, 452);
    await page.waitForTimeout(900);
    const near = await page.evaluate(() => {
      const c = window.__noor.stage.cast.get('scout').cursor;
      return Math.hypot(c.x + (c.fixed ? scrollX : 0) - 724, c.y + (c.fixed ? scrollY : 0) - 452);
    });
    report.ok(near > 50 && near < 170, `scout follows the pointer at a distance (${near.toFixed(0)} px)`, near);
    report.ok(await page.evaluate(() => document.getElementById('agents').classList.contains('is-quiet')), 'agents calm down while the visitor is busy');
    report.ok(await page.evaluate(() => getComputedStyle(document.body).cursor === 'auto'), "the visitor's own cursor is normal");
    await noShift(page, 'while idle');

    report.section('Second visit in the same session');
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => window.__noor?.state, null, { polling: 10 });
    const again = await page.evaluate(() => ({ state: window.__noor.state, unbuilt: document.documentElement.classList.contains('is-unbuilt') }));
    report.ok(again.state === 'idle' && !again.unbuilt, 'the page arrives built', again);
    await whole(page, 'second visit');
    await page.waitForTimeout(900);
    report.ok((await page.$$('#agents .cursor.is-on')).length === 5, 'the agents drift in anyway');
    await close();
  },

  async controls() {
    report.section('Skip, replay, Esc, Tab');
    const { page, close } = await visit('controls');
    await building(page, 1500);
    await page.click('[data-skip]');
    await untilState(page, 'idle', 2000);
    await untilWhole(page);
    await whole(page, 'Skip mid-build');
    report.ok(await page.evaluate(() => document.activeElement?.hasAttribute('data-replay')), 'focus moves to Replay');
    report.ok((await page.evaluate(() => window.__noor.stats.skipped)) === true, 'recorded as skipped');
    report.ok((await page.textContent('#announce')) === 'Page built', '"Page built" is announced');

    await page.click('[data-replay]');
    await building(page, 600);
    const mid = await page.evaluate(() => ({
      card: getComputedStyle(document.querySelector('[data-b="card-1"]')).opacity,
      focus: document.activeElement?.hasAttribute('data-skip'),
    }));
    report.ok(mid.card === '0', 'Replay takes the page apart and builds it again', mid);
    report.ok(mid.focus, 'focus moves back to Skip', mid);
    await untilWhole(page);
    await whole(page, 'after replay');
    const stats = await page.evaluate(() => window.__noor.stats);
    report.ok(!stats.skipped && stats.leftovers === 0 && stats.seconds >= 6 && stats.seconds <= 8, `replayed in full, ${stats.seconds}s`, stats);

    await page.click('[data-replay]');
    await building(page, 2800);
    await page.keyboard.press('Escape');
    await untilState(page, 'idle', 2000);
    await untilWhole(page);
    await whole(page, 'Esc mid-build');
    await noShift(page, 'across skip and replay');
    await close();

    const tab = await visit('tab');
    await building(tab.page, 500);
    await tab.page.keyboard.press('Tab'); // skip link
    await tab.page.keyboard.press('Tab'); // brand
    await tab.page.keyboard.press('Tab'); // first nav link, not typed yet or just typed
    await tab.page.keyboard.press('Tab');
    await tab.page.keyboard.press('Tab');
    await tab.page.keyboard.press('Tab');
    await tab.page.keyboard.press('Tab'); // dispatch
    await untilState(tab.page, 'idle', 2000);
    await untilWhole(tab.page);
    await whole(tab.page, 'tabbing onto unbuilt things');
    await tab.close();
  },

  async fallbacks() {
    report.section('The finished design, three ways');
    const hide = '#agents, .console, .static-chip { visibility: hidden !important }';
    const shoot = async (page) => {
      await page.addStyleTag({ content: hide });
      await page.evaluate(() => document.querySelectorAll('.agent-hover').forEach((n) => n.classList.remove('agent-hover')));
      await page.waitForTimeout(150);
      return page.screenshot({ animations: 'disabled' });
    };

    const built = await visit('built');
    await untilWhole(built.page);
    const afterBuild = await shoot(built.page);
    await built.close();

    const still = await visit('reduced-motion', { ...DESKTOP, reducedMotion: 'reduce' });
    await still.page.waitForLoadState('load');
    await still.page.waitForTimeout(500);
    const quiet = await still.page.evaluate(() => ({
      classes: document.documentElement.className,
      agents: document.querySelectorAll('#agents, .cursor').length,
      chip: getComputedStyle(document.querySelector('.static-chip')).display,
      chipText: document.querySelector('.static-chip').textContent,
      console: getComputedStyle(document.querySelector('.console')).display,
    }));
    report.ok(/is-static/.test(quiet.classes) && !/is-unbuilt|lenis/.test(quiet.classes), 'reduced motion: built at once, native scrolling', quiet);
    report.ok(quiet.agents === 0, 'reduced motion: no agents', quiet);
    report.ok(quiet.chip !== 'none' && quiet.chipText === 'built by 5 agents' && quiet.console === 'none', 'reduced motion: static chip instead of the console', quiet);
    await whole(still.page, 'reduced motion');
    await noShift(still.page, 'reduced motion');
    const reduced = await shoot(still.page);
    await still.close();

    const bare = await visit('no-js', { ...DESKTOP, javaScriptEnabled: false }, { path: '/' });
    await bare.page.waitForLoadState('load');
    await whole(bare.page, 'JavaScript off');
    const text = await bare.page.evaluate(() => document.querySelector('main').innerText);
    for (const phrase of ['Hello, I', 'DAKKY.', 'SYSTEM ARCHITECT', 'No frameworks', 'Relaylab Takeover', 'Sub-50ms', '478', 'UPTIME']) {
      report.ok(text.includes(phrase), `JavaScript off: reads "${phrase}"`);
    }
    report.ok((await bare.page.$eval('.console', (n) => getComputedStyle(n).display)) === 'none', 'JavaScript off: no console panel');
    const noScript = await bare.page.screenshot({ animations: 'disabled' });
    await bare.close();

    for (const [name, other] of [['reduced motion', reduced], ['JavaScript off', noScript]]) {
      const diff = await pixelDifference(browser, afterBuild, other);
      report.ok(diff.same && diff.share < 0.002, `built page matches ${name} (${(diff.share * 100).toFixed(3)}% of pixels differ)`, diff);
    }
  },

  async phone() {
    report.section('Phone, 390 × 844');
    const { page, close } = await visit('phone', PHONE);
    await untilState(page, 'idle');
    const stats = await page.evaluate(() => window.__noor.stats);
    report.ok(stats.agents === 3, `${stats.agents} agents on a phone`, stats);
    report.ok(stats.seconds >= 3.5 && stats.seconds <= 5.5, `shorter build, ${stats.seconds}s`, stats);
    report.ok((await page.$$('#agents .cursor.is-on')).length === 3, 'three cursors');
    const size = await page.evaluate(sizes);
    report.ok(size.wide <= 390, 'no horizontal scroll', size);
    const word = await page.$eval('.wordmark', (n) => n.getBoundingClientRect().toJSON());
    report.ok(word.left >= 0 && word.right <= 390 && word.width > 340, `PORTFOLIO fits the width (${word.width.toFixed(0)} px)`, word);

    report.ok((await page.evaluate(() => window.__noor.parts.find((p) => p.name === 'stats').done)) === false, 'the numbers wait below the fold');
    await readThrough(page);
    await untilWhole(page);
    await whole(page, 'after reading down');
    await noShift(page, 'phone');
    const after = await page.evaluate(sizes);
    report.ok(after.overlay === after.scroll, 'agent layer is exactly document height', after);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await page.tap('#nav-menu');
    const open = await page.evaluate(() => ({
      expanded: document.getElementById('nav-menu').getAttribute('aria-expanded'),
      links: document.getElementById('nav-about').getBoundingClientRect().height,
    }));
    report.ok(open.expanded === 'true' && open.links > 20, 'the menu opens', open);
    await page.screenshot({ path: `${SHOTS}check-phone-menu.png` });
    await page.keyboard.press('Escape');
    report.ok((await page.getAttribute('#nav-menu', 'aria-expanded')) === 'false', 'Esc closes it');

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(600);
    await page.tap('[data-replay]');
    await untilState(page, 'building', 5000);
    report.ok((await page.evaluate(() => window.scrollY)) < 2, 'replay starts from the top');
    await untilState(page, 'idle');
    await readThrough(page);
    await untilWhole(page);
    await whole(page, 'phone replay');
    await close();
  },

  async sizes() {
    report.section('Other screen sizes');
    for (const [width, height, fits] of [
      [1920, 1080, true],
      [1920, 960, true],
      [1440, 780, true],
      [1366, 768, true],
      [1280, 720, true],
      [1366, 657, false],
      [1024, 768, false],
      [768, 1024, true],
      [360, 740, false],
      [320, 640, false],
    ]) {
      const size = `${width}×${height}`;
      const touch = width < 720;
      const { page, close } = await visit(size, { viewport: { width, height }, isMobile: touch, hasTouch: touch });
      await untilState(page, 'idle');
      await page.waitForTimeout(1100);
      const out = await page.evaluate(clipped);
      const hero = await page.$eval('.hero', (n) => Math.round(n.getBoundingClientRect().bottom + scrollY));
      const cls = await page.evaluate(() => window.__cls);
      const word = await page.$eval('.wordmark', (n) => n.getBoundingClientRect().width / n.parentElement.clientWidth);
      report.ok(out.length === 0, `${size}: nothing clipped at the sides`, out);
      report.ok(!fits || hero <= height + 1, `${size}: hero ends at ${hero}px, PORTFOLIO ${(word * 100).toFixed(0)}% wide, shift ${cls.toFixed(4)}`, hero);
      report.ok(steady(cls), `${size}: no layout shift`, cls);
      await close();
    }
  },

  async widths() {
    report.section('The whole finished page at other widths (no sideways scroll)');
    for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [900, 800], [768, 1024], [390, 844], [360, 740], [320, 640]]) {
      const { page, close } = await visit(`width ${width}`, { viewport: { width, height }, reducedMotion: 'reduce', isMobile: width < 720, hasTouch: width < 720 }, { path: '/' });
      await page.waitForLoadState('load');
      await page.waitForTimeout(500);
      const size = await page.evaluate(sizes);
      const out = await page.evaluate(clipped, 'all');
      report.ok(size.wide <= size.viewport && out.length === 0, `${width}: no sideways scroll, nothing clipped`, { size, out });
      await close();
    }
  },

  async loading() {
    report.section('Cold cache on a slow connection');
    const slow = await visit('cold', DESKTOP, {
      async before(page, context) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 120, downloadThroughput: 500_000, uploadThroughput: 250_000 });
      },
    });
    await untilWhole(slow.page, 30000);
    await whole(slow.page, 'slow load');
    await noShift(slow.page, 'slow load');
    const run = await slow.page.evaluate(() => ({ stats: window.__noor.stats, lcp: window.__lcp }));
    report.ok(!run.stats.skipped && run.stats.leftovers === 0, 'the build still plays', run.stats);
    report.ok(run.lcp?.el === 'img#portrait', `largest paint is the portrait, at ${run.lcp?.at} ms`, run.lcp);
    await slow.close();

    for (const [name, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
      report.section(`A script that arrives after the failsafe (${name})`);
      const late = await visit(`late ${name}`, options, {
        async before(page) {
          await page.route(/\/assets\/.*\.js$/, async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 3800));
            await route.continue();
          });
        },
      });
      await late.page.waitForTimeout(3400);
      const shown = await late.page.evaluate(() => ({
        classes: document.documentElement.className,
        chip: getComputedStyle(document.querySelector('.console')).display,
      }));
      report.ok(!/is-unbuilt|no-js/.test(shown.classes) && /is-stalled/.test(shown.classes), 'the page shows itself without the script', shown);
      report.ok(shown.chip === 'none', 'and hides the console that cannot work yet', shown);
      await whole(late.page, `late script, ${name}, before it arrives`);
      await untilState(late.page, 'idle', 8000);
      const after = await late.page.evaluate(() => document.documentElement.className);
      report.ok(!/is-unbuilt|is-stalled/.test(after), 'and is not taken apart again when it arrives', after);
      await whole(late.page, `late script, ${name}`);
      await noShift(late.page, `late script, ${name}`);
      await late.close();
    }

    report.section('A slow phone');
    const crawl = await visit('cold phone', PHONE, {
      async before(page, context) {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 200_000, uploadThroughput: 100_000 });
      },
    });
    await untilState(crawl.page, 'idle', 40000);
    await readThrough(crawl.page);
    await untilWhole(crawl.page, 30000);
    await whole(crawl.page, 'slow phone');
    await noShift(crawl.page, 'slow phone');
    await crawl.close();

    report.section('Skipping before the build has started');
    const early = await visit('early skip', DESKTOP, {
      async before(page) {
        // Hold the portrait back so the build is still waiting for it.
        await page.route(/\/img\/portrait-.*\.webp$/, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 1600));
          await route.continue();
        });
      },
    });
    await early.page.waitForFunction(() => window.__noor?.state === 'boot', null, { polling: 10 });
    await early.page.keyboard.press('Escape');
    await untilState(early.page, 'idle', 3000);
    await whole(early.page, 'skipped during the wait');
    await early.page.waitForLoadState('load'); // the held-back portrait, so nothing is cut short
    await early.page.waitForTimeout(400); // and the favicon that follows it
    await early.page.unrouteAll({ behavior: 'wait' });
    await early.page.reload({ waitUntil: 'commit' });
    await early.page.waitForFunction(() => window.__noor?.state, null, { polling: 10 });
    const next = await early.page.evaluate(() => ({
      state: window.__noor.state,
      unbuilt: document.documentElement.classList.contains('is-unbuilt'),
      chip: document.querySelector('[data-status]').textContent,
    }));
    report.ok(next.state === 'idle' && !next.unbuilt && /skipped/.test(next.chip), 'it is remembered: the next load arrives built', next);
    await early.page.waitForLoadState('load');
    await early.page.waitForTimeout(300); // let the favicon settle before closing
    await early.close();

    report.section('Layout flips and motion preferences while open');
    const flip = await visit('flip');
    await building(flip.page, 1200);
    await flip.page.setViewportSize({ width: 390, height: 844 });
    await untilState(flip.page, 'idle', 3000);
    await readThrough(flip.page);
    await untilWhole(flip.page);
    await whole(flip.page, 'desktop to phone mid-build');
    await flip.page.waitForTimeout(600);
    report.ok((await flip.page.$$('#agents .cursor.is-on')).length === 3, 'the cast shrinks to three');
    await flip.page.setViewportSize({ width: 1440, height: 900 });
    await flip.page.evaluate(() => window.scrollTo(0, 0));
    await flip.page.waitForTimeout(500);
    await flip.page.evaluate(() => window.__noor.replay());
    await untilState(flip.page, 'building', 5000);
    await untilWhole(flip.page);
    const stats = await flip.page.evaluate(() => window.__noor.stats);
    report.ok(stats.agents === 5 && stats.leftovers === 0, 'replay on the new layout uses the full cast', stats);
    await whole(flip.page, 'replay after the flip');
    await flip.page.emulateMedia({ reducedMotion: 'reduce' });
    await flip.page.waitForTimeout(300);
    const stilled = await flip.page.evaluate(() => ({ agents: document.querySelectorAll('#agents').length, classes: document.documentElement.className }));
    report.ok(stilled.agents === 0 && /is-static/.test(stilled.classes), 'asking for less motion removes the agents', stilled);
    await flip.close();
  },

  async sections() {
    report.section('Sections build as they scroll into view (1440 × 900)');
    const { page, context, close } = await visit('sections');
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: server.url });
    await untilState(page, 'idle');
    await page.waitForTimeout(1300); // the hero drops its own bookkeeping

    const start = await page.evaluate(() => ({
      html: document.documentElement.classList.contains('is-unbuilt'),
      states: window.__noor.minis.state.map((s) => s.state),
      scoped: document.querySelector('#about').classList.contains('is-unbuilt'),
      facts: getComputedStyle(document.querySelector('[data-b="about-facts"]')).opacity,
      quote: !!CSS.highlights.get('unbuilt')?.size,
    }));
    report.ok(!start.html, 'the hero has let go of the page', start);
    report.ok(start.states.length === 7 && start.states.every((x) => x === 'armed'), 'seven sections wait for their turn', start.states);
    report.ok(start.scoped && start.facts === '0' && start.quote, 'a section is still unbuilt after the hero is done', start);

    const names = ['about', 'flagships', 'architecture', 'lab', 'timeline', 'stack', 'contact'];
    for (const name of names) {
      await scrollTo(page, name);
      await page.waitForFunction((n) => window.__noor.minis.state.find((s) => s.name === n).state === 'done', name, { timeout: 8000, polling: 50 });
      const made = await page.evaluate((n) => window.__noor.minis.history.find((h) => h.name === n), name);
      report.ok(made && made.ms <= 1500 && made.agents.length <= 2, `${name}: built in ${made?.ms} ms by ${made?.agents.join(' + ')}`, made);
      await whole(page, `#${name}`, `#${name}`);
    }
    await page.waitForTimeout(500);
    await whole(page, 'the whole page', 'all');
    const size = await page.evaluate(sizes);
    report.ok(size.overlay === size.scroll && size.wide <= size.viewport, `agent layer and width are right (${size.overlay} px)`, size);
    const marks = await page.evaluate(() => [...document.querySelectorAll('[data-size]')].map((n) => n.textContent));
    report.ok(marks.length === 7 && marks.every((t) => /^\d+ × \d+$/.test(t)), `frame labels show their size (${marks[0]})`, marks);
    await noShift(page, 'scrolling through every section');

    report.section('Section effects');
    await scrollTo(page, 'flagships', 0.15);
    await page.waitForTimeout(500);
    report.ok((await page.getAttribute('#nav-flagships', 'aria-current')) === 'location', 'the nav marks the section you are in');
    const row = await page.$eval('[data-project="relaylab-takeover"]', (n) => n.getBoundingClientRect().toJSON());
    await page.mouse.move(row.left + 400, row.top + 60, { steps: 4 });
    await page.waitForTimeout(500);
    const hovered = await page.evaluate(() => ({ on: document.querySelector('.preview')?.classList.contains('is-on'), nodes: document.querySelectorAll('.preview svg text').length, text: document.querySelector('.preview svg')?.textContent }));
    report.ok(hovered.on && hovered.nodes >= 5 && /Cart/.test(hovered.text), 'hovering a row shows its diagram', hovered);
    await page.mouse.move(row.left + 400, 20, { steps: 4 });
    await page.waitForTimeout(400);
    report.ok(!(await page.evaluate(() => document.querySelector('.preview').classList.contains('is-on'))), 'and it goes away again');
    await page.focus('[data-project="quorum"]');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(400);
    report.ok(await page.evaluate(() => document.querySelector('.preview').classList.contains('is-on')), 'tabbing to a row shows it too');
    await page.evaluate(() => document.activeElement.blur());

    await scrollTo(page, 'architecture', 0.12);
    await page.waitForTimeout(700);
    const packets = async () => page.evaluate(() => [...document.querySelectorAll('.packets circle')].map((c) => c.getAttribute('cx')).join());
    const before = await packets();
    await page.waitForTimeout(350);
    const after = await packets();
    report.ok(before !== after && before.split(',').length >= 9, `packets are travelling (${before.split(',').length})`);
    await page.hover('#node-planner');
    await page.waitForTimeout(350);
    const lit = await page.evaluate(() => ({
      focus: document.querySelector('.arch').classList.contains('has-focus'),
      edges: document.querySelectorAll('.edge.is-hot').length,
      tip: document.querySelector('.arch__tip').classList.contains('is-on') && document.querySelector('.arch__tip b').textContent,
    }));
    report.ok(lit.focus && lit.edges === 4 && lit.tip === 'Planner', 'pointing at a part lights its four connections and names it', lit);
    await page.mouse.move(5, 5);
    await page.click('.arch__item[data-node="tools"]');
    report.ok((await page.getAttribute('.arch__item[data-node="tools"]', 'aria-pressed')) === 'true', 'a part can be pinned from the list');
    await page.click('.arch__item[data-node="tools"]');

    await scrollTo(page, 'lab', 0.1);
    await page.waitForFunction(() => document.querySelector('[data-state]').textContent === 'finished' && document.querySelectorAll('.term__line.is-in').length === 9, null, { timeout: 8000 });
    report.ok(true, 'the terminal streamed its nine lines');
    await page.click('[data-again]');
    await page.waitForFunction(() => document.querySelector('[data-state]').textContent === 'running', null, { timeout: 2000 });
    const typing = await page.evaluate(() => ({ lines: document.querySelectorAll('.term__line.is-in').length, disabled: document.querySelector('[data-again]').disabled }));
    report.ok(typing.lines < 9 && typing.disabled, 'Run again starts over and waits for itself', typing);
    await page.waitForFunction(() => document.querySelector('[data-state]').textContent === 'finished' && document.querySelectorAll('.term__line.is-in').length === 9, null, { timeout: 9000 });
    report.ok(true, 'and finishes again');

    await scrollTo(page, 'timeline', 0.1);
    await page.waitForTimeout(600);
    const every = await page.evaluate(() => document.querySelectorAll('.tl__item.is-in').length);
    report.ok(every === 9, 'entries stay once the line has passed them', every);

    await scrollTo(page, 'stack', 0.2);
    await page.waitForTimeout(400);
    report.ok(!(await page.evaluate(() => document.querySelector('.marquee').classList.contains('is-paused'))), 'the marquee runs while visible');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    report.ok(await page.evaluate(() => document.querySelector('.marquee').classList.contains('is-paused')), 'and stops when it is not');

    await scrollTo(page, 'contact', 0.05);
    await page.waitForTimeout(500);
    await page.click('.mail');
    await page.waitForTimeout(250);
    const copied = await page.evaluate(async () => ({ toast: document.getElementById('toast').textContent, on: document.getElementById('toast').classList.contains('is-on'), clip: await navigator.clipboard.readText(), hint: document.querySelector('.mail__hint').textContent }));
    report.ok(copied.on && copied.clip === 'dakky@dakky.example' && copied.hint === 'Copied' && /Copied dakky@dakky.example/.test(copied.toast), 'copying the address works and says so', copied);
    await page.click('.form [type=submit]');
    const flagged = await page.evaluate(() => ({ errors: ['name', 'email', 'message'].map((n) => document.getElementById(`err-${n}`).textContent.length > 0), focus: document.activeElement.id, invalid: document.querySelectorAll('.form [aria-invalid]').length }));
    report.ok(flagged.errors.every(Boolean) && flagged.focus === 'contact-name' && flagged.invalid === 3, 'an empty form names every problem and focuses the first', flagged);
    await page.fill('#contact-name', 'Sam Okafor');
    await page.fill('#contact-email', 'sam@example');
    await page.fill('#contact-message', 'We have a nightly pipeline that fails twice a week.');
    await page.click('.form [type=submit]');
    report.ok((await page.evaluate(() => document.activeElement.id)) === 'contact-email', 'a half-valid address is caught');
    await page.fill('#contact-email', 'sam@example.com');
    await page.click('.form [type=submit]');
    await page.waitForTimeout(450);
    const sent = await page.evaluate(() => ({ is: document.querySelector('.form').classList.contains('is-sent'), shown: getComputedStyle(document.querySelector('.form__done')).opacity, name: document.querySelector('[data-name]').textContent, inert: document.querySelector('.form .field').inert, said: document.getElementById('announce').textContent, requests: performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'fetch' || r.initiatorType === 'xmlhttprequest').length }));
    report.ok(sent.is && sent.shown === '1' && sent.name === 'Sam' && sent.inert && /Nothing was sent/.test(sent.said) && sent.requests === 0, 'a valid form shows the thank-you and sends nothing', sent);
    await page.click('[data-reset]');
    report.ok(!(await page.evaluate(() => document.querySelector('.form').classList.contains('is-sent'))) && (await page.evaluate(() => document.activeElement.id)) === 'contact-name', 'Write another resets the form');

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(1500);
    const foot = await page.evaluate(() => ({ built: document.getElementById('foot-built').textContent, clock: document.getElementById('clock').textContent }));
    await page.waitForTimeout(1200);
    const clock2 = await page.evaluate(() => document.getElementById('clock').textContent);
    report.ok(/^Built by 5 agents in \d+\.\ds$/.test(foot.built), `footer reads "${foot.built}"`, foot);
    report.ok(/^\d\d:\d\d:\d\d [A-Z]{2,4}$/.test(foot.clock) && clock2 !== foot.clock, `the Toronto clock ticks (${foot.clock})`, [foot.clock, clock2]);

    await page.click('.foot__top');
    await page.waitForFunction(() => scrollY < 2, null, { timeout: 4000 });
    report.ok(true, '"Back to top" gets to the top');
    const preview = await page.evaluate(() => ({ hidden: document.querySelector('.preview')?.getAttribute('aria-hidden'), position: getComputedStyle(document.querySelector('.preview')).position }));
    report.ok(preview.hidden === 'true' && preview.position === 'fixed', 'the hover preview is hidden from screen readers and out of the flow', preview);

    report.section('Replay rebuilds the sections too');
    await page.evaluate(() => window.__noor.replay());
    await untilState(page, 'idle');
    await page.waitForTimeout(1300);
    const again = await page.evaluate(() => ({ states: window.__noor.minis.state.map((s) => s.state), scoped: document.querySelector('#flagships').classList.contains('is-unbuilt') }));
    report.ok(again.states.every((x) => x === 'armed') && again.scoped, 'every section is waiting again', again);
    await scrollTo(page, 'flagships');
    await page.waitForFunction(() => window.__noor.minis.state.find((s) => s.name === 'flagships').state === 'done', null, { timeout: 8000 });
    await whole(page, 'a rebuilt section', '#flagships');
    await close();
  },

  async entry() {
    report.section('Arriving part-way down, and by keyboard');
    for (const [hash, id] of [['#contact', 'contact'], ['#timeline', 'timeline']]) {
      const { page, close } = await visit(`entry ${hash}`, DESKTOP, { path: `/?debug${hash}` });
      await page.waitForLoadState('domcontentloaded');
      const first = await page.evaluate((i) => ({ scrolled: scrollY > 0, el: getComputedStyle(document.getElementById(i)).opacity }), id);
      await untilState(page, 'idle');
      await page.waitForTimeout(1300);
      const state = await page.evaluate((i) => ({ states: window.__noor.minis.state, armed: document.querySelector(`#${i}`).classList.contains('is-unbuilt'), y: scrollY }), id);
      const above = state.states.slice(0, state.states.findIndex((s) => s.name === id) + 1);
      report.ok(state.y > 400 && above.every((s) => s.state === 'idle'), `${hash}: the section and everything above it is simply there`, state);
      report.ok(!state.armed, `${hash}: nothing in view is left unbuilt`);
      await whole(page, `${hash} in view`, `#${id}`);
      await noShift(page, `${hash} load`);
      report.ok(first.el === '1', `${hash}: nothing flashes in before the page settles`, first);
      await close();
    }

    {
      const { page, close } = await visit('entry focus');
      await untilState(page, 'idle');
      await page.waitForTimeout(1300);
      await page.focus('[data-project="quorum"]');
      await page.waitForTimeout(400);
      const got = await page.evaluate(() => ({ armed: document.querySelector('#flagships').classList.contains('is-unbuilt'), row: getComputedStyle(document.querySelector('[data-project="quorum"]')).opacity, list: getComputedStyle(document.querySelector('#flag-list')).opacity }));
      report.ok(!got.armed && got.row === '1' && got.list === '1', 'focusing something in a waiting section builds it at once', got);
      await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
      await page.click('#nav-lab');
      await page.waitForFunction(() => window.__noor.minis.history.some((h) => h.name === 'lab'), null, { timeout: 9000 });
      report.ok(true, 'a nav link still gets the show on arrival');
      await close();
    }

    {
      const { page, close } = await visit('entry timeline');
      await untilState(page, 'idle');
      await page.waitForTimeout(1300);
      await scrollTo(page, 'timeline', 0.45);
      await page.waitForTimeout(1200);
      const midway = await page.evaluate(() => ({ shown: document.querySelectorAll('.tl__item.is-in').length, fill: document.querySelector('.tl__axis i').style.transform }));
      await page.evaluate(() => window.scrollTo(0, document.querySelector('.tl').getBoundingClientRect().bottom + scrollY - innerHeight * 0.5));
      await page.waitForTimeout(1200);
      const end = await page.evaluate(() => ({ shown: document.querySelectorAll('.tl__item.is-in').length, fill: document.querySelector('.tl__axis i').style.transform }));
      report.ok(midway.shown >= 1 && midway.shown < 9 && end.shown === 9 && /scaleY\(1/.test(end.fill), `the timeline fills as you scroll (${midway.shown} → ${end.shown} entries)`, { midway, end });
      await close();
    }

    report.section('Sections on a phone');
    const { page, close } = await visit('entry phone', PHONE);
    await untilState(page, 'idle');
    await scrollTo(page, 'lab', 0.1);
    await page.waitForFunction(() => document.querySelector('[data-state]').textContent === 'finished' && document.querySelectorAll('.term__line.is-in').length === 9, null, { timeout: 12000 });
    report.ok(true, 'phone: the terminal runs once it is on screen');
    for (const name of ['about', 'architecture', 'contact']) {
      await scrollTo(page, name, 0.15);
      await page.waitForFunction((n) => window.__noor.minis.state.find((s) => s.name === n).state === 'done', name, { timeout: 12000, polling: 50 });
      const made = await page.evaluate((n) => window.__noor.minis.history.find((h) => h.name === n), name);
      report.ok(made && made.ms <= 1500 && made.agents.every((a) => ['scout', 'forge', 'pixel'].includes(a)), `${name}: ${made?.ms} ms by ${made?.agents.join(' + ')}`, made);
      await whole(page, `phone #${name}`, `#${name}`);
    }
    const big = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, overlay: document.getElementById('agents').offsetHeight, scroll: document.documentElement.scrollHeight }));
    report.ok(big.wide <= 390 && big.overlay === big.scroll, 'no sideways scroll, agent layer fits', big);
    const out = await page.evaluate(clipped, 'all');
    report.ok(out.length === 0, 'nothing pokes out of the sides on a phone', out);
    await noShift(page, 'phone sections');
    await close();
  },

  async static() {
    report.section('Sections without agents');
    const { page, close } = await visit('static reduced', { ...DESKTOP, reducedMotion: 'reduce' });
    await page.waitForLoadState('load');
    await page.waitForTimeout(900);
    await whole(page, 'reduced motion, whole page', 'all');
    const still = await page.evaluate(() => ({
      armed: document.querySelectorAll('.is-unbuilt').length,
      run: getComputedStyle(document.querySelector('.marquee__run')).animationName,
      copy: getComputedStyle(document.querySelectorAll('.marquee__list')[1]).display,
      again: getComputedStyle(document.querySelector('[data-again]')).display,
      lines: [...document.querySelectorAll('.term__line')].every((l) => getComputedStyle(l).opacity === '1'),
      items: [...document.querySelectorAll('.tl__item')].every((l) => getComputedStyle(l).opacity === '1'),
      overlay: document.querySelectorAll('#agents').length,
    }));
    report.ok(still.armed === 0 && still.overlay === 0, 'reduced motion: nothing waits, no agents', still);
    report.ok(still.run === 'none' && still.copy === 'none', 'reduced motion: the marquee stands still and lists each tool once', still);
    report.ok(still.again === 'none' && still.lines && still.items, 'reduced motion: the whole run and timeline are simply there', still);
    await page.click('.mail').catch(() => {});
    await close();

    const bare = await visit('static no-js', { ...DESKTOP, javaScriptEnabled: false });
    await bare.page.waitForLoadState('load');
    await whole(bare.page, 'JavaScript off, whole page', 'all');
    const text = await bare.page.evaluate(() => document.querySelector('main').innerText);
    for (const phrase of ['I build the part that keeps running', 'boring at three in the morning', 'Autonomous Core', 'Quorum', 'Five parts, one loop', 'Planner', 'dakky run swarm', 'split goal into 14 tasks', '2016', 'Autonomous Core 1.0', 'Rust', 'llama.cpp', 'dakky@dakky.example', 'Phone']) {
      report.ok(text.includes(phrase), `JavaScript off: reads "${phrase}"`);
    }
    report.ok((await bare.page.evaluate(() => [...document.querySelectorAll('.row__diagram')].every((d) => d.querySelector('svg')))) === true, 'JavaScript off: every flagship carries its diagram');
    await bare.close();
  },
};

const wanted = process.argv.slice(2);
for (const [name, suite] of Object.entries(SUITES)) {
  if (wanted.length && !wanted.includes(name)) continue;
  try {
    await suite();
  } catch (error) {
    report.ok(false, `suite "${name}" stopped: ${error.message.split('\n')[0]}`);
  }
}

await browser.close();
await server.close();
report.finish(problems);
