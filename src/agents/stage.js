// The stage: the cast of agents and everything a run needs from the page. It
// starts runs, advances them, draws the cursors, and guarantees that however a
// run ends (finished, skipped or cancelled) no half-built state is left behind.

import { createCursor } from './cursor.js';
import { createRun } from './engine.js';
import { rng } from './math.js';
import { ops } from './ops.js';
import { createSelection } from './selection.js';
import { modesOf } from './steps.js';
import { createCaret, createTypeJob } from './typer.js';
import { counterParts, isBuilt, markBuilt } from './unbuilt.js';

const SETTLE_MS = 750; // longer than any reveal animation an op leaves running

export function createStage({ overlay, agents, onLog = () => {}, seed = 6 }) {
  const cast = new Map(
    Object.entries(agents).map(([name, def]) => [
      name,
      {
        name,
        def,
        selection: createSelection(overlay),
        caret: createCaret(overlay, def.color),
        cursor: createCursor(overlay, name, def.color),
      },
    ]),
  );
  const typeJobs = new Map(); // element -> typing state
  const ghosts = new Map(); // real element -> { part, node }
  const records = new Set(); // runs in progress
  const random = rng(seed);

  const maybe = (target) => (typeof target === 'string' ? document.querySelector(target) : null);

  function find(target) {
    const el = maybe(target);
    if (!el) throw new Error(`no element matches ${target}`);
    return el;
  }

  function typeJob(el) {
    let job = typeJobs.get(el);
    if (!job) typeJobs.set(el, (job = createTypeJob(el)));
    return job;
  }

  /** Hide the text that the type steps in a list will later type. */
  function arm(steps) {
    for (const s of steps) {
      if (s.op !== 'type') continue;
      const el = maybe(s.target);
      if (el && !isBuilt(el, 'type')) typeJob(el).hide();
    }
  }

  /** Put one element straight into its finished state for one mode. */
  function finishMode(el, mode) {
    if (mode === 'type') typeJobs.get(el)?.finish();
    if (mode === 'count') {
      const counter = counterParts(el);
      if (counter) counter.live.textContent = counter.final;
    }
    el.classList.remove('is-drawing');
    markBuilt(el, mode);
  }

  function dropGhost(node) {
    for (const [real, g] of ghosts) if (g.node === node) ghosts.delete(real);
    node.remove();
  }

  /** Someone is about to type under a copy: fade that piece of it away. */
  function releaseGhost(real) {
    const g = ghosts.get(real);
    if (!g) return;
    ghosts.delete(real);
    g.part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
    if (![...ghosts.values()].some((other) => other.node === g.node)) setTimeout(() => g.node.remove(), 220);
  }

  /** Drop the inline styles, animations and temporary nodes a run left behind. */
  function tidy(record) {
    for (const a of record.animations) a.cancel();
    record.animations.clear();
    for (const [el, props] of record.touched) {
      for (const p of props) el.style.removeProperty(p);
      el.classList.remove('is-drawing');
    }
    record.touched.clear();
    for (const fn of record.cleanups) fn();
    record.cleanups.clear();
  }

  function letGo(record) {
    for (const name of record.agents) {
      if (busy(name, record)) continue;
      const a = cast.get(name);
      a.selection.release();
      a.caret.hide();
      a.cursor.press(false);
    }
  }

  function complete(record) {
    clearTimeout(record.timer);
    for (const s of record.steps) {
      for (const [target, mode] of modesOf(s)) {
        const el = maybe(target);
        if (el) finishMode(el, mode);
      }
    }
    tidy(record);
    letGo(record);
    records.delete(record);
  }

  function busy(name, except = null) {
    for (const r of records) if (r !== except && r.agents.has(name) && !r.run.finished) return true;
    return false;
  }

  function context(agent, timing, record) {
    const actor = cast.get(agent);
    return Object.assign(timing, {
      agent,
      cursor: actor.cursor,
      selection: actor.selection,
      caret: actor.caret,
      overlay,
      layer: overlay.layer,
      random,
      find,
      rect: (el) => overlay.rect(el),
      log: (text) => onLog(agent, text, actor.def.color),
      typeJob,
      markBuilt,
      releaseGhost,
      dropGhost,
      addGhost: (real, part, node) => ghosts.set(real, { part, node }),
      touch(el, ...props) {
        let set = record.touched.get(el);
        if (!set) record.touched.set(el, (set = new Set()));
        for (const p of props) set.add(p);
      },
      native(el, keyframes, options) {
        const a = el.animate(keyframes, options);
        record.animations.add(a);
        return a;
      },
      cleanup(fn) {
        record.cleanups.add(fn);
        return () => record.cleanups.delete(fn);
      },
    });
  }

  /** Put a cursor just outside the viewport, on the side it flies in from. */
  function stationOffscreen(name) {
    const a = cast.get(name);
    const [side, at] = a.def.enter ?? ['left', 0.5];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const spot = {
      left: [-70, h * at],
      right: [w + 30, h * at],
      top: [w * at, -60],
      bottom: [w * at, h + 30],
    }[side];
    a.cursor.place(window.scrollX + spot[0], window.scrollY + spot[1]);
  }

  return {
    cast,
    names: [...cast.keys()],
    find,
    arm,
    typeJob,
    finishMode,
    stationOffscreen,
    isBusy: (name) => busy(name),

    /** Play a list of steps. Returns { done, run, finish, cancel, leftovers }. */
    start(steps, { onStep } = {}) {
      arm(steps);
      const record = {
        steps,
        agents: new Set(steps.map((s) => s.agent)),
        animations: new Set(),
        touched: new Map(),
        cleanups: new Set(),
        timer: 0,
      };
      record.run = createRun(steps, {
        ops,
        context: (agent, timing) => context(agent, timing, record),
        onStep,
        onError: (error, s) => console.warn(`[agents] ${s.agent} ${s.op} ${s.target ?? ''}:`, error),
      });
      records.add(record);
      const done = record.run.start().then((result) => {
        // Let the last reveals finish before clearing inline styles.
        if (result === 'done') record.timer = setTimeout(() => records.has(record) && complete(record), SETTLE_MS);
        return result;
      });
      return {
        done,
        run: record.run,
        /** [element, mode] pairs these steps should have revealed but have not. */
        leftovers() {
          const out = [];
          for (const s of record.steps) {
            for (const [target, mode] of modesOf(s)) {
              const el = maybe(target);
              if (el && !isBuilt(el, mode)) out.push([target, mode]);
            }
          }
          return out;
        },
        /** Jump to the end state. */
        finish() {
          record.run.cancel();
          complete(record);
        },
        /** Stop where it is (before a rebuild). */
        cancel() {
          clearTimeout(record.timer);
          record.run.cancel();
          tidy(record);
          records.delete(record);
          letGo(record);
        },
      };
    },

    tick(dt) {
      for (const record of records) record.run.tick(dt);
      const sx = window.scrollX;
      const sy = window.scrollY;
      for (const a of cast.values()) {
        a.cursor.render(dt, sx, sy);
        a.selection.render(dt, sx, sy);
        a.caret.render(dt, sx, sy);
      }
    },

    /** Clear every selection, caret and copy. */
    reset() {
      for (const a of cast.values()) {
        a.selection.release();
        a.caret.hide();
        a.cursor.press(false);
      }
      for (const g of [...ghosts.values()]) g.node.remove();
      ghosts.clear();
    },

    destroy() {
      for (const record of [...records]) {
        record.run.cancel();
        complete(record);
      }
      for (const a of cast.values()) {
        a.cursor.destroy();
        a.selection.destroy();
        a.caret.destroy();
      }
    },
  };
}
