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
const whole = async (page, label) => {
  await page.waitForTimeout(600); // let the last transition finish
  const bad = await page.evaluate(audit);
  report.ok(bad.length === 0, `${label}: nothing left unbuilt`, bad.slice(0, 8));
};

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
    for (const phrase of ['Hello, I', 'NOOR.', 'SYSTEM ARCHITECT', 'No frameworks', 'Relaylab Takeover', 'Sub-50ms', '478', 'UPTIME']) {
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
