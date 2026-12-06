// Exercises each step type on its own, in a real browser, on harness/steps.html:
// the state before, halfway, at the end, and after being skipped halfway.
//
//   npm run check:steps [-- case ...]

import { LAYOUT_SHIFT_PROBE, SHOTS, createReport, launch, serveDev, watch } from './lib/browser.mjs';

const report = createReport();
const problems = [];
const server = await serveDev();
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 1180 } });
await page.addInitScript(LAYOUT_SHIFT_PROBE);
watch(page, problems, 'harness');

/** In-page helpers, available to every inspection. */
const HELPERS = () => {
  window.q = (s) => document.querySelector(s);
  window.css = (s, prop) => getComputedStyle(q(s))[prop];
  window.hidden = () => [...(CSS.highlights.get('unbuilt') ?? [])].map((r) => r.toString());
  window.hiddenIn = (s) =>
    [...(CSS.highlights.get('unbuilt') ?? [])]
      .filter((r) => q(s).contains(r.startContainer))
      .reduce((n, r) => n + r.toString().replace(/\s+/g, ' ').trim().length, 0);
  window.box = (agent) => {
    const i = window.harness.stage.cast.get(agent).selection;
    return { on: i.active, label: i.label, ...i.rect };
  };
  window.size = (s) => {
    const r = q(s).getBoundingClientRect();
    return `${Math.round(r.width)} × ${Math.round(r.height)}`;
  };
  window.pos = (agent) => {
    const c = window.harness.stage.cast.get(agent).cursor;
    return { x: c.x, y: c.y };
  };
  window.overlayNodes = (cls) => document.querySelectorAll(`#agents .${cls}`).length;
  window.inline = (s) => q(s).getAttribute('style') || '';
};

const CASES = {
  move: {
    before: () => ({ cursor: pos('scout') }),
    end: () => {
      const r = q('#h-move').getBoundingClientRect();
      return { cursor: pos('scout'), want: { x: r.x + r.width / 2, y: r.y + scrollY + r.height / 2 } };
    },
    check(s) {
      const d = Math.hypot(s.end.cursor.x - s.end.want.x, s.end.cursor.y - s.end.want.y);
      report.ok(d < 0.5, 'cursor arrives exactly on the target', d);
      report.ok(s.path.over > 0 && s.path.over <= 6, `overshoot is tiny (${s.path.over.toFixed(2)} px)`, s.path.over);
      report.ok(s.path.bow > 8, `path is curved (bows ${s.path.bow.toFixed(0)} px)`, s.path.bow);
    },
  },
  select: {
    mid: () => ({ box: box('forge') }),
    done: () => ({ box: box('forge'), size: size('#h-select') }),
    end: () => ({ box: box('forge') }),
    check(s) {
      report.ok(s.mid.box.on && s.mid.box.w < s.done.box.w, 'box grows while dragging', s.mid.box);
      report.ok(s.done.box.on && s.done.box.label === s.done.size, `badge reads the element size (${s.done.box.label})`, s.done);
      report.ok(!s.end.box.on, 'selection clears once the run settles', s.end.box);
    },
  },
  type: {
    before: () => ({ hidden: hiddenIn('#h-type'), full: q('#h-type').textContent.replace(/\s+/g, ' ').trim().length }),
    mid: () => ({ hidden: hiddenIn('#h-type'), caret: overlayNodes('caret.is-on'), boxes: q('#h-type').getClientRects().length }),
    end: () => ({ hidden: hiddenIn('#h-type'), built: q('#h-type').classList.contains('b-type'), caret: overlayNodes('caret.is-on') }),
    check(s) {
      report.ok(s.before.hidden === s.before.full, 'all text is hidden before typing', s.before);
      report.ok(s.mid.hidden > 0 && s.mid.hidden < s.before.full, `half typed halfway (${s.mid.hidden} of ${s.before.full} still hidden)`, s.mid);
      report.ok(s.mid.caret === 1, 'a caret is showing while typing', s.mid);
      report.ok(s.end.hidden === 0 && s.end.built, 'nothing left hidden at the end', s.end);
      report.ok(s.end.caret === 0, 'caret goes away afterwards', s.end);
    },
  },
  create: {
    before: () => ({ opacity: css('#h-create', 'opacity') }),
    mid: () => ({ clip: q('#h-create').style.clipPath, child: css('#h-create .card__title', 'opacity'), box: box('forge'), opacity: css('#h-create', 'opacity') }),
    end: () => ({ opacity: css('#h-create', 'opacity'), child: css('#h-create .card__title', 'opacity'), style: inline('#h-create'), drawing: q('#h-create').classList.contains('is-drawing'), size: size('#h-create') }),
    check(s) {
      report.ok(s.before.opacity === '0', 'invisible before', s.before);
      report.ok(s.mid.clip.startsWith('inset(') && s.mid.opacity === '1', 'revealed through a growing clip while dragging', s.mid);
      report.ok(s.mid.child === '0', 'contents wait for the release', s.mid);
      report.ok(s.mid.box.on && /^\d+ × \d+$/.test(s.mid.box.label) && s.mid.box.label !== s.end.size, `badge counts up while dragging (${s.mid.box.label})`, s.mid.box);
      report.ok(s.end.opacity === '1' && s.end.child === '1' && !s.end.drawing && !s.end.style, 'fully visible with no inline styles left', s.end);
    },
  },
  pop: {
    before: () => ({ opacity: css('#h-pop', 'opacity') }),
    end: () => ({ opacity: css('#h-pop', 'opacity'), style: inline('#h-pop'), transform: css('#h-pop', 'transform') }),
    check(s) {
      report.ok(s.before.opacity === '0', 'invisible before', s.before);
      report.ok(s.end.opacity === '1' && !s.end.style && s.end.transform === 'none', 'popped in and cleaned up', s.end);
    },
  },
  fill: {
    before: () => ({ cover: css('#h-fill .portrait__cover', 'display'), frame: css('#h-fill .portrait__frame', 'display') }),
    mid: () => ({ frameClip: css('#h-fill .portrait__frame', 'clipPath'), redClip: css('#h-fill .portrait__red', 'clipPath') }),
    midAt: 0.62,
    end: () => ({ cover: css('#h-fill .portrait__cover', 'display'), frame: css('#h-fill .portrait__frame', 'display'), red: css('#h-fill .portrait__red', 'display'), styles: [...document.querySelectorAll('#h-fill [data-wipe]')].map((n) => n.getAttribute('style') || '').join('') }),
    check(s) {
      report.ok(s.before.cover === 'block' && s.before.frame === 'block', 'empty frame covers the image before', s.before);
      report.ok(s.mid.frameClip !== 'none', 'frame is wiping away halfway', s.mid);
      report.ok(s.end.cover === 'none' && s.end.frame === 'none' && s.end.red === 'none' && !s.end.styles, 'image fully revealed, covers gone', s.end);
    },
  },
  duplicate: {
    before: () => ({ two: css('#h-card-2', 'opacity'), three: css('#h-card-3', 'opacity') }),
    mid: () => ({ ghosts: overlayNodes('ghost'), ids: document.querySelectorAll('#agents [id], #agents [data-b], #agents [data-build], #agents a[href]').length }),
    midAt: 0.2,
    end: () => ({ two: css('#h-card-2', 'opacity'), three: css('#h-card-3', 'opacity'), ghosts: overlayNodes('ghost'), hidden: hiddenIn('#h-card-2') }),
    check(s) {
      report.ok(s.before.two === '0' && s.before.three === '0', 'destinations empty before', s.before);
      report.ok(s.mid.ghosts === 2, 'two copies in flight', s.mid);
      report.ok(s.mid.ids === 0, 'copies carry no ids, targets or links', s.mid);
      report.ok(s.end.two === '1' && s.end.three === '1', 'both destinations built', s.end);
      report.ok(s.end.ghosts === 0 && s.end.hidden === 0, 'copies removed once the real text is typed', s.end);
    },
  },
  nudge: {
    before: () => ({ translate: css('#h-nudge', 'translate') }),
    mid: () => ({ translate: css('#h-nudge', 'translate') }),
    end: () => ({ translate: css('#h-nudge', 'translate'), style: inline('#h-nudge') }),
    midAt: 0.65,
    check(s) {
      report.ok(s.before.translate === '-14px 10px', 'starts offset by the nudge', s.before);
      report.ok(s.mid.translate !== s.before.translate && s.mid.translate !== 'none', 'on its way halfway', s.mid);
      report.ok(s.end.translate === 'none' && !s.end.style, 'settles exactly into place', s.end);
    },
  },
  recolor: {
    before: () => ({ bg: css('#h-recolor', 'backgroundColor') }),
    mid: () => ({ swatch: overlayNodes('swatch') }),
    midAt: 0.6,
    end: () => ({ bg: css('#h-recolor', 'backgroundColor'), swatch: overlayNodes('swatch'), style: inline('#h-recolor') }),
    check(s) {
      report.ok(s.before.bg === 'rgb(43, 43, 51)', 'starts in the before colour', s.before);
      report.ok(s.mid.swatch === 1, 'colour swatch shows by the pointer', s.mid);
      report.ok(s.end.bg === 'rgb(229, 56, 59)' && s.end.swatch === 0 && !s.end.style, 'ends in the final colour', s.end);
    },
  },
  stroke: {
    before: () => ({ offsets: [...document.querySelectorAll('#h-stroke .wm-lines path')].map((p) => getComputedStyle(p).strokeDashoffset), glow: css('#h-stroke .wm-glow', 'opacity') }),
    mid: () => ({ offsets: [...document.querySelectorAll('#h-stroke .wm-lines path')].map((p) => parseFloat(getComputedStyle(p).strokeDashoffset)) }),
    midAt: 0.55,
    end: () => ({ dash: [...document.querySelectorAll('#h-stroke .wm-lines path')].map((p) => getComputedStyle(p).strokeDasharray), glow: css('#h-stroke .wm-glow', 'opacity') }),
    check(s) {
      report.ok(s.before.offsets.every((o) => o === '1px') && s.before.glow === '0', 'no ink before', s.before);
      const o = s.mid.offsets;
      const ordered = o.every((v, i) => i === 0 || v >= o[i - 1]);
      report.ok(ordered && o[0] < 0.05 && o.at(-1) === 1 && o.some((v) => v > 0.05 && v < 0.95), 'letters draw one after another', o);
      report.ok(s.end.dash.every((d) => d === 'none') && s.end.glow === '1', 'solid outlines and glow at the end', s.end);
    },
  },
  count: {
    before: () => ({ opacity: css('#h-count', 'opacity') }),
    mid: () => ({ live: q('#h-count [data-live]').textContent, width: q('#h-count').getBoundingClientRect().width }),
    midAt: 0.5,
    end: () => ({ live: q('#h-count [data-live]').textContent, width: q('#h-count').getBoundingClientRect().width }),
    check(s) {
      report.ok(s.before.opacity === '0', 'hidden before', s.before);
      report.ok(parseInt(s.mid.live, 10) < 100, `counting halfway (${s.mid.live})`, s.mid);
      report.ok(s.end.live === '100%', 'ends on the real figure', s.end);
      report.ok(s.mid.width === s.end.width, 'width never changes while counting', [s.mid.width, s.end.width]);
    },
  },
  sync: {
    mid: () => ({ chip: css('#h-pop', 'opacity') }),
    midAt: 0.15,
    end: () => ({ chip: css('#h-pop', 'opacity'), log: window.harness.log }),
    check(s) {
      report.ok(s.mid.chip === '0', 'the waiting agent holds back', s.mid);
      const move = s.end.log.findIndex((l) => l.startsWith('scout → move'));
      const make = s.end.log.findIndex((l) => l.startsWith('lint → create'));
      report.ok(move >= 0 && make > move && s.end.chip === '1', 'and goes once signalled', s.end.log);
    },
  },
};

const only = process.argv.slice(2);
const names = only.length ? only : Object.keys(CASES);

async function open(name) {
  await page.goto(`${server.url}/harness/steps.html?case=${name}`);
  await page.waitForFunction(() => window.harness);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.evaluate(HELPERS);
  await page.waitForTimeout(350);
  // Only shifts caused by the step count, not the bench page loading.
  await page.evaluate(() => {
    window.__cls = 0;
    window.__shifts = [];
  });
}

const reach = (fraction) =>
  page.waitForFunction((f) => window.harness.finished || window.harness.time >= window.harness.duration * f, fraction, { polling: 'raf' });

/** Run the case once to learn how long it takes (virtual ms). */
async function measure(name) {
  await open(name);
  await page.evaluate((n) => window.harness.start(n), name);
  await page.waitForFunction(() => window.harness.finished, null, { timeout: 15000 });
  return page.evaluate(() => window.harness.duration);
}

for (const name of names) {
  const spec = CASES[name];
  report.section(name);
  const length = await measure(name);

  await open(name);
  const state = {};
  if (spec.before) state.before = await page.evaluate(spec.before);
  if (name === 'move') {
    // Record the whole path of the cursor, frame by frame.
    await page.evaluate(() => {
      window.__path = [];
      const tick = () => {
        window.__path.push(pos('scout'));
        if (!window.harness.finished) requestAnimationFrame(tick);
      };
      window.harness.start('move');
      window.__from = pos('scout');
      requestAnimationFrame(tick);
    });
  } else await page.evaluate((n) => window.harness.start(n), name);

  const midAt = spec.midAt ?? 0.5;
  const target = length * midAt;
  if (spec.mid) {
    await page.waitForFunction((t) => window.harness.finished || window.harness.time >= t, target, { polling: 'raf' });
    state.mid = await page.evaluate(spec.mid);
    await page.screenshot({ path: `${SHOTS}step-${name}-mid.png` });
  }
  await page.waitForFunction(() => window.harness.finished, null, { timeout: 15000, polling: 'raf' });
  if (spec.done) state.done = await page.evaluate(spec.done);
  const leftovers = await page.evaluate(() => window.harness.leftovers());
  await page.waitForTimeout(950);
  state.end = await page.evaluate(spec.end);
  if (name === 'move') {
    state.path = await page.evaluate(() => {
      const a = window.__from;
      const b = window.__path.at(-1);
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / d;
      const uy = (b.y - a.y) / d;
      let over = 0;
      let bow = 0;
      for (const p of window.__path) {
        over = Math.max(over, (p.x - a.x) * ux + (p.y - a.y) * uy - d);
        bow = Math.max(bow, Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux));
      }
      return { over, bow };
    });
  }
  await page.screenshot({ path: `${SHOTS}step-${name}-end.png` });
  report.ok(leftovers.length === 0, `finishes its own work (${Math.round(length)} ms)`, leftovers);
  spec.check(state);
  const cls = await page.evaluate(() => ({ cls: window.__cls, shifts: window.__shifts }));
  report.ok(cls.cls === 0, 'no layout shift', cls.shifts);

  // Skipped halfway, it must land in exactly the same end state.
  await open(name);
  await page.evaluate((n) => window.harness.start(n), name);
  await reach(0.45);
  await page.evaluate(() => window.harness.skip());
  await page.waitForTimeout(500);
  const skipped = await page.evaluate(() => ({
    leftovers: window.harness.leftovers(),
    ghosts: overlayNodes('ghost'),
    swatches: overlayNodes('swatch'),
    boxes: overlayNodes('sel.is-on'),
    carets: overlayNodes('caret.is-on'),
    drawing: document.querySelectorAll('.is-drawing').length,
    styles: [...document.querySelectorAll('.bench [data-b], .bench [data-b] [data-wipe], .bench .wm-lines path, .bench .wm-glow')]
      .map((n) => n.getAttribute('style'))
      .filter(Boolean),
    live: q('#h-count [data-live]').textContent,
  }));
  report.ok(
    !skipped.leftovers.length && !skipped.ghosts && !skipped.swatches && !skipped.boxes && !skipped.carets && !skipped.drawing && !skipped.styles.length && skipped.live === '100%',
    'skipped halfway: end state, nothing left over',
    skipped,
  );
}

await browser.close();
await server.close();
report.finish(problems);
