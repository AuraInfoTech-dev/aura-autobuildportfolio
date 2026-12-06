// Mini-builds: the first time a section scrolls into view, one or two agents
// build it. Each section is its own little unbuilt scope: the section element
// carries .is-unbuilt/.is-armed while it waits, so the rules in agents.css apply
// to it exactly as they do to the hero under <html>.
//
// One section plays at a time, and only once the hero has been built (or skipped)
// and no other run is using the agents. A section the visitor scrolls past is
// simply finished: no show for an empty room.

import { fit } from './sections.js';
import { type } from './steps.js';
import { clearMarks, modesOn } from './unbuilt.js';

const NEAR = '0px 0px -14% 0px'; // the trigger counts once it is in the upper 86% of the screen

export function createMini({ stage, scripts, roster, log, blocked = () => false, onSettled = () => {} }) {
  const items = scripts.map((s) => ({ ...s, el: null, state: 'idle', handle: null, observer: null, order: 0, took: 0 }));
  let ready = false;
  let counter = 0;
  const history = []; // what has played, for the check scripts

  const targetsOf = (item) => [...item.el.querySelectorAll('[data-build]')];
  const running = () => items.find((i) => i.state === 'running');

  /** Everything in the section, straight to its finished state. */
  function finish(item) {
    if (item.state === 'done' || item.state === 'idle') return;
    item.observer?.disconnect();
    if (item.handle) item.handle.finish();
    else for (const el of targetsOf(item)) for (const mode of modesOn(el)) stage.finishMode(el, mode);
    item.handle = null;
    item.state = 'done';
    item.el.classList.remove('is-unbuilt', 'is-armed');
    item.el.dispatchEvent(new CustomEvent('mini:built', { bubbles: true }));
  }

  function pump() {
    if (!ready || blocked() || running()) return;
    const next = items.filter((i) => i.state === 'queued').sort((a, b) => a.order - b.order)[0];
    if (!next) return;
    const r = next.el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) {
      finish(next); // already scrolled past (or away): nothing to watch
      pump();
      return;
    }
    next.state = 'running';
    const steps = fit(next.steps, roster());
    log('system', `building #${next.el.id}`);
    const handle = stage.start(steps);
    next.handle = handle;
    handle.done.then((result) => {
      if (result !== 'done' || next.handle !== handle) return;
      history.push({ name: next.name, agents: [...new Set(steps.map((s) => s.agent))], ms: Math.round(handle.run.duration), ops: handle.run.operations });
      next.handle = null;
      finish(next);
      pump();
      onSettled();
    });
  }

  function watch(item) {
    item.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        item.observer.disconnect();
        item.state = 'queued';
        item.order = counter += 1;
        pump();
      },
      { rootMargin: NEAR },
    );
    item.observer.observe(document.querySelector(item.trigger) ?? item.el);
  }

  /**
   * Something unbuilt that gets the focus must be there to see. The section itself
   * does not count: the nav focuses it as it scrolls there, and that is the show.
   */
  const pendingAround = (item, el) => {
    for (let n = el; n && n !== item.el; n = n.parentElement) {
      if (n.dataset?.build && modesOn(n).some((m) => !n.classList.contains(`b-${m}`))) return true;
    }
    return false;
  };
  const onFocus = (e) => {
    const item = items.find((i) => ['armed', 'queued', 'running'].includes(i.state) && i.el.contains(e.target) && pendingAround(i, e.target));
    if (!item) return;
    const wasRunning = item.state === 'running';
    finish(item);
    if (wasRunning) pump();
  };
  document.addEventListener('focusin', onFocus);

  function reset(item) {
    item.observer?.disconnect();
    item.handle?.cancel();
    item.handle = null;
    if (item.el) {
      item.el.classList.remove('is-unbuilt', 'is-armed');
      for (const el of targetsOf(item)) clearMarks(el);
    }
    item.state = 'idle';
  }

  return {
    /** Hide what the sections below the screen will build. Call with the hero armed. */
    arm() {
      for (const item of items) {
        reset(item);
        item.el = document.querySelector(item.scope);
        if (!item.el) continue;
        // Opened further down: what is already in view, or above it, is simply there.
        if (item.el.getBoundingClientRect().top < window.innerHeight * 0.85) {
          for (const el of targetsOf(item)) for (const mode of modesOn(el)) stage.finishMode(el, mode);
          continue;
        }
        item.state = 'armed';
        item.el.classList.add('is-unbuilt');
        stage.arm(item.steps);
        item.el.classList.add('is-armed');
        watch(item);
      }
    },

    /** The hero is done: sections may start playing. */
    ready(value = true) {
      ready = value;
      if (value) pump();
    },

    pump,

    /** Called every frame: a section the visitor has left behind finishes at once. */
    tick() {
      const item = running();
      if (!item) return;
      const r = item.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) {
        finish(item);
        pump();
        onSettled();
      }
    },

    /** Type an element's text again, now (the terminal's "Run again"). Resolves when done. */
    retype(target, agent = 'lint') {
      const el = document.querySelector(target);
      if (!el) return Promise.resolve('missing');
      const [step] = fit([type(agent, target, { cps: 70, approach: 120 })], roster());
      if (stage.isBusy(step.agent)) return Promise.resolve('busy'); // another show has this agent
      el.classList.remove('b-type');
      return stage.start([step]).done;
    },

    /** The one that is playing (if any), finished now; the next one may start. */
    finishRunning() {
      const item = running();
      if (!item) return;
      finish(item);
      pump();
    },

    /** Every section built, nothing left hidden. */
    finishAll() {
      for (const item of items) finish(item);
    },

    /** Back to unbuilt for a replay. */
    rearm() {
      this.arm();
    },

    get running() {
      return !!running();
    },

    get state() {
      return items.map((i) => ({ name: i.name, state: i.state }));
    },

    get history() {
      return history;
    },

    destroy() {
      document.removeEventListener('focusin', onFocus);
      this.finishAll();
      ready = false;
    },
  };
}
