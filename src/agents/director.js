// The life of the build: boot → building → idle, with skip, replay, the parts
// that wait below the fold on phones, and remembering that this session has seen
// it. The engine plays steps; the director decides which, and when.

import { createConsole } from './console.js';
import { createIdle } from './idle.js';
import { createMini } from './mini.js';
import { createOverlay } from './overlay.js';
import { agents, buildScript, compactCast, deferred } from './script.js';
import { sectionScripts } from './sections.js';
import { createStage } from './stage.js';
import { collectModes, modesOf } from './steps.js';
import { supportsHighlight } from './typer.js';
import { clearMarks, modesOn } from './unbuilt.js';

export const SESSION_KEY = 'noor:built';
const SCRIPT_LIMIT = 20000; // a build that has played this long (ms) is forced to finish

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}
function writeSession(value) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
  } catch {
    /* private mode: the build just plays again next time */
  }
}

export function createDirector({ isCompact, lenis, consoleRoot, announcer }) {
  const root = document.documentElement;
  let compact = isCompact();
  const roster = () => (compact ? compactCast : Object.keys(agents));
  const overlay = createOverlay();
  const panel = createConsole(consoleRoot, { onSkip: () => skip(), onReplay: () => replay() });
  const log = (who, what, options) => panel.log(who, what, agents[who]?.color, options);
  const stage = createStage({ overlay, agents, onLog: (who, what) => log(who, what) });
  const idle = createIdle({ stage, overlay, log, roster });
  // The sections below the hero build themselves as they scroll into view.
  const minis = createMini({
    stage,
    scripts: sectionScripts(),
    roster,
    log,
    blocked: () => parts.some((p) => p.handle && !p.done),
    onSettled: () => pumpParts(),
  });

  let state = 'boot';
  let generation = 0; // bumped by every replay and skip, so stale callbacks stand down
  let build = null;
  let parts = [];
  let ops = 0;
  let stats = null;
  const subscribers = new Set();

  const heroScript = () => buildScript({ compact });
  const laterParts = () => deferred({ compact });
  const everything = () => [...heroScript(), ...laterParts().flatMap((p) => p.steps)];
  // The hero's own targets: sections keep theirs (see mini.js).
  const targets = () => [...document.querySelectorAll('.nav-wrap [data-build], .hero [data-build]')];

  function reveal(el, modes = modesOn(el)) {
    for (const mode of modes) stage.finishMode(el, mode);
  }

  /** Hide what the scripts for this layout will build; show everything else at once. */
  function arm() {
    if (!supportsHighlight()) root.classList.add('no-highlight');
    const needed = collectModes(everything());
    for (const el of targets()) reveal(el, modesOn(el).filter((m) => !needed.get(el.dataset.b)?.has(m)));
    stage.arm(everything());
    root.classList.add('is-armed');
  }

  /** Drop all the unbuilt bookkeeping once nothing is waiting any more. */
  function unlock() {
    root.classList.remove('is-unbuilt', 'is-armed');
    for (const el of targets()) clearMarks(el);
  }

  function unlockWhenDone() {
    const mine = generation;
    setTimeout(() => {
      if (mine === generation && state === 'idle' && parts.every((p) => p.done)) unlock();
    }, 900);
  }

  const say = (text) => (announcer.textContent = text);
  const summary = (s) => `${s.agents} agents · ${s.ops} ops · ${s.skipped ? 'skipped' : `${s.seconds.toFixed(1)}s`}`;

  /* ---------------------------------------------------------- deferred parts */

  function dropParts() {
    for (const p of parts) {
      p.observer?.disconnect();
      p.handle?.cancel();
    }
    parts = [];
  }

  function finishPart(part) {
    if (part.done) return;
    part.observer?.disconnect();
    if (part.handle) part.handle.finish();
    else for (const s of part.steps) for (const [target, mode] of modesOf(s)) stage.finishMode(stage.find(target), mode);
    part.done = true;
  }

  function pumpParts() {
    if (state !== 'idle' || minis.running || parts.some((p) => p.handle && !p.done)) return;
    const part = parts.find((p) => p.queued && !p.done && !p.handle);
    if (!part) return;
    if (document.querySelector(part.trigger).getBoundingClientRect().bottom < 0) {
      finishPart(part); // already scrolled past: no show for an empty room
      pumpParts();
      unlockWhenDone();
      return;
    }
    const mine = generation;
    part.handle = stage.start(part.steps);
    part.handle.done.then((result) => {
      if (result !== 'done' || mine !== generation) return;
      part.done = true;
      pumpParts();
      minis.pump();
      unlockWhenDone();
    });
  }

  function watchParts() {
    dropParts();
    parts = laterParts().map((p) => ({ ...p, queued: false, done: false, handle: null, observer: null }));
    for (const part of parts) {
      part.observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          part.observer.disconnect();
          part.queued = true;
          pumpParts();
        },
        { threshold: 0.3 },
      );
      part.observer.observe(document.querySelector(part.trigger));
    }
  }

  /* --------------------------------------------------------------- lifecycle */

  function run() {
    // Sections get their turn only now, once it is known where the page opened.
    minis.arm();
    state = 'building';
    ops = 0;
    panel.setBuilding(true);
    panel.status('building · 0 ops');
    for (const name of roster()) stage.stationOffscreen(name);
    watchParts();
    const handle = stage.start(heroScript(), {
      onStep: () => panel.status(`building · ${(ops += 1)} ops`),
    });
    build = handle;
    handle.done.then((result) => {
      if (result === 'done' && build === handle) complete({ skipped: false });
    });
  }

  function complete({ skipped }) {
    // Time the agents spent working: a hidden tab pauses the show and is not counted.
    const seconds = (skipped ? build.run.time : Math.min(build.run.time, build.run.duration)) / 1000;
    const leftovers = skipped ? [] : build.leftovers();
    if (leftovers.length) console.warn('[agents] the script left these unbuilt:', leftovers);
    stats = { agents: roster().length, ops, seconds: Number(seconds.toFixed(2)), skipped, leftovers: leftovers.length };
    state = 'idle';
    panel.setBuilding(false);
    panel.status(summary(stats));
    log('system', skipped ? 'build skipped, page ready' : `page built in ${seconds.toFixed(1)}s`);
    say('Page built');
    writeSession(stats);
    panel.settle();
    idle.start();
    pumpParts();
    minis.ready();
    unlockWhenDone();
    for (const fn of subscribers) fn(stats);
  }

  /**
   * No show: this session has seen it, the page opened already scrolled past it,
   * or it was skipped before it began. `remember` records that for next time.
   */
  function showBuilt(reason, { remember = false } = {}) {
    // A first visit: the sections below still get their turn, from wherever the page is.
    const fresh = root.classList.contains('is-unbuilt');
    generation += 1;
    state = 'idle';
    dropParts();
    for (const el of targets()) reveal(el);
    unlock();
    panel.setBuilding(false);
    if (remember) {
      stats = { agents: roster().length, ops: 0, seconds: 0, skipped: true, leftovers: 0 };
      writeSession(stats);
    }
    const past = readSession();
    stats = past ?? stats;
    panel.status(past ? summary(past) : `${roster().length} agents standing by`);
    log('system', reason);
    panel.settle(1600);
    if (fresh) minis.arm();
    minis.ready();
    setTimeout(() => state === 'idle' && idle.start(), 500);
    for (const fn of subscribers) if (stats) fn(stats);
  }

  async function boot() {
    if (!root.classList.contains('is-unbuilt')) {
      showBuilt(readSession() ? 'already built this session' : 'page ready');
      return;
    }
    try {
      await opening();
    } catch (error) {
      console.error('[agents] the build could not start:', error);
      showBuilt('page ready');
    }
  }

  async function opening() {
    const mine = generation;
    arm();
    // Give fonts and the portrait a moment, but never keep anyone waiting long.
    const portrait = document.getElementById('portrait');
    await Promise.race([Promise.all([document.fonts.ready, portrait?.decode().catch(() => {})]), wait(1200)]);
    await nextFrame();
    if (mine !== generation || state !== 'boot') return;
    const hero = document.querySelector('.hero');
    if (window.scrollY > hero.offsetHeight * 0.4) showBuilt('opened further down, hero ready', { remember: true });
    else run();
  }

  function skip() {
    if (state === 'boot') {
      showBuilt('build skipped, page ready', { remember: true });
      say('Page built');
    } else if (state === 'building') {
      build.finish();
      for (const part of parts) finishPart(part);
      complete({ skipped: true });
    }
  }

  function scrollToTop() {
    if (window.scrollY < 2) return Promise.resolve();
    if (!lenis) {
      window.scrollTo(0, 0);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      lenis.scrollTo(0, { duration: 0.7, lock: true, force: true, onComplete: resolve });
      setTimeout(resolve, 1600);
    });
  }

  async function replay() {
    if (state !== 'idle') return;
    const mine = (generation += 1);
    state = 'boot';
    idle.stop();
    minis.ready(false);
    dropParts();
    build?.cancel();
    stage.reset();
    for (const name of stage.names) stage.cast.get(name).cursor.hide();
    panel.clear();
    panel.setBuilding(true);
    panel.status('rewinding…');
    say('');
    await scrollToTop();
    if (mine !== generation) return;
    compact = isCompact();
    for (const el of targets()) clearMarks(el);
    root.classList.remove('is-armed');
    root.classList.add('is-unbuilt');
    arm();
    run();
  }

  /* ------------------------------------------------------------------ inputs */

  const onKey = (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (state === 'building' || state === 'boot') skip();
    else minis.finishRunning();
  };
  // Tabbing onto something that is not there yet: finish the page for them.
  const pending = (el) => modesOn(el).some((m) => !el.classList.contains(`b-${m}`));
  const onFocus = (e) => {
    if (state !== 'building' || panel.contains(e.target) || !root.classList.contains('is-unbuilt')) return;
    const around = [e.target, ...e.target.querySelectorAll('[data-build]')];
    for (let n = e.target.parentElement; n; n = n.parentElement) around.push(n);
    if (around.some((n) => n.dataset?.build && pending(n))) skip();
  };
  window.addEventListener('keydown', onKey);
  document.addEventListener('focusin', onFocus);

  return {
    boot,
    skip,
    replay,
    tick(dt) {
      if (state === 'static') return;
      idle.tick(dt);
      stage.tick(dt);
      minis.tick();
      if (state === 'building' && build.run.time > SCRIPT_LIMIT) skip();
    },
    /** Phone ↔ desktop mid-show: just finish. */
    layoutChanged() {
      overlay.bump();
      minis.finishRunning();
      if (state === 'building' || state === 'boot') skip();
      for (const part of parts) finishPart(part);
      if (state !== 'idle') return;
      unlockWhenDone();
      // Phones keep a smaller cast.
      const wasRunning = idle.running;
      idle.stop();
      stage.reset();
      for (const name of stage.names) stage.cast.get(name).cursor.hide();
      compact = isCompact();
      if (wasRunning) idle.start();
    },
    /** The visitor asked for less motion while the page was open. */
    stillness() {
      skip();
      for (const part of parts) finishPart(part);
      minis.destroy();
      idle.destroy();
      stage.destroy();
      overlay.destroy();
      unlock();
      state = 'static';
      root.classList.add('is-static');
    },
    subscribe(fn) {
      subscribers.add(fn);
      if (stats) fn(stats);
    },
    /** Have an agent type an element's text again (the lab's "Run again"). */
    retype: (target, agent) => (state === 'idle' && !minis.running ? minis.retype(target, agent) : Promise.resolve('busy')),
    /** For the check scripts (?debug). */
    debug: {
      get state() {
        return state;
      },
      get stats() {
        return stats;
      },
      get time() {
        return build?.run.time ?? 0;
      },
      get duration() {
        return build?.run.duration ?? 0;
      },
      get parts() {
        return parts.map((p) => ({ name: p.name, done: p.done, running: !!p.handle && !p.done }));
      },
      get log() {
        return panel.lines;
      },
      minis,
      skip: () => skip(),
      replay: () => replay(),
      stage,
      idle,
    },
  };
}
