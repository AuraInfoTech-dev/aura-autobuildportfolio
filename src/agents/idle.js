// After the build the agents hang around: they drift, hover a link, select
// something, and one of them follows the visitor's pointer at a distance. They
// calm down while the visitor is busy, and never take an agent a run is using.

import { anchor } from './overlay.js';
import { arc, easeInOut, follow, rng } from './math.js';
import { describe } from './unbuilt.js';

const ACTIVE_FOR = 2000; // ms of calm after the last input
const HEARTBEAT = 4600;
const TARGETS = '.card, .intro__name, .intro__tag, .portrait, .stats li, [data-idle]';

export function createIdle({ stage, overlay, log, roster = () => stage.names, follower = 'scout' }) {
  const random = rng(41);
  const agents = new Map();
  let running = false;
  let clock = 0;
  let lastInput = -ACTIVE_FOR;
  let nextBeat = HEARTBEAT;
  let pointer = null; // viewport coordinates of the visitor's mouse
  let quiet = false;

  const busyNow = () => {
    lastInput = clock;
  };
  const onMove = (e) => {
    if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
    busyNow();
  };
  const onLeave = (e) => {
    if (!e.relatedTarget) pointer = null;
  };
  const passive = { passive: true };
  window.addEventListener('pointermove', onMove, passive);
  document.addEventListener('pointerout', onLeave, passive);
  for (const type of ['pointerdown', 'wheel', 'keydown', 'touchstart', 'scroll']) window.addEventListener(type, busyNow, passive);

  const state = (name) => {
    let s = agents.get(name);
    if (!s) agents.set(name, (s = { action: null, rest: 200 + random() * 1400, undo: null }));
    return s;
  };

  function release(s) {
    s.undo?.();
    s.undo = null;
    s.action = null;
  }

  function inView(r) {
    const top = r.fixed ? r.y : r.y - window.scrollY;
    // Page content must clear the nav pill; the pill's own links are fair game.
    return r.w > 0 && top > (r.fixed ? 0 : 66) && top + r.h < window.innerHeight - 20;
  }

  function pick(selector) {
    const found = [...document.querySelectorAll(selector)].filter(
      (el) => !el.closest('.console, .skip-link') && !el.closest('#agents') && inView(overlay.rect(el)) && getComputedStyle(el).visibility !== 'hidden',
    );
    return found[Math.floor(random() * found.length)] ?? null;
  }

  const READABLE = 'p, h2, h3, li, a, button, label, input, textarea, .card, .nav, .console';

  /** Would a pointer and its name tag resting here sit on something to read? */
  const covers = (x, y) => [[0, 0], [44, 24]].some(([dx, dy]) => document.elementFromPoint(x + dx, y + dy)?.closest(READABLE));

  /** A spot in the current viewport, mostly out towards the margins. */
  function wander() {
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 6; attempt++) {
      const edge = random() < 0.65;
      const vx = edge ? (random() < 0.5 ? 0.02 + random() * 0.14 : 0.8 + random() * 0.14) : 0.2 + random() * 0.6;
      x = vx * window.innerWidth;
      y = (0.1 + random() * 0.76) * window.innerHeight;
      if (!covers(x, y)) break;
    }
    return { x: window.scrollX + x, y: window.scrollY + y, fixed: false };
  }

  function glideTo(actor, s, dest, ms, then) {
    actor.cursor.toSpace(dest.fixed);
    const from = { x: actor.cursor.x, y: actor.cursor.y };
    const path = arc(from, dest, (0.1 + random() * 0.14) * (random() < 0.5 ? -1 : 1));
    s.action = { t: 0, ms, step: (p) => actor.cursor.set(path(easeInOut(p)).x, path(easeInOut(p)).y), then };
  }

  function hold(actor, s, ms, undo) {
    s.undo = undo;
    s.action = { t: 0, ms, step: null, then: () => release(s) };
  }

  function offscreen(actor) {
    if (actor.cursor.fixed) return false;
    const top = actor.cursor.y - window.scrollY;
    return top < -40 || top > window.innerHeight + 40;
  }

  function decide(actor, s) {
    const roll = random();
    if (!quiet && roll > 0.64 && roll <= 0.82) {
      const link = pick('a[href]');
      if (link) {
        const dest = anchor(overlay.rect(link), [0.5 + random() * 0.4, 0.7]);
        return glideTo(actor, s, dest, 1100 + random() * 700, () => {
          link.style.setProperty('--agent', actor.def.color);
          link.classList.add('agent-hover');
          log(actor.name, `hover ${describe(link)}`);
          hold(actor, s, 900 + random() * 500, () => {
            link.classList.remove('agent-hover');
            link.style.removeProperty('--agent');
          });
        });
      }
    }
    if (!quiet && roll > 0.82) {
      const el = pick(TARGETS);
      if (el) {
        const dest = anchor(overlay.rect(el), [1, 1], 2, 2);
        return glideTo(actor, s, dest, 1000 + random() * 600, () => {
          actor.selection.attach(el);
          log(actor.name, `select ${describe(el)}`);
          hold(actor, s, 900 + random() * 600, () => actor.selection.release());
        });
      }
    }
    return glideTo(actor, s, wander(), (quiet ? 3600 : 2100) + random() * 2200, () => {
      s.action = null;
      s.rest = (quiet ? 2600 : 900) + random() * 2800;
    });
  }

  function shadow(actor, s, dt) {
    // Hang about 80 px off the visitor's pointer, on whatever side we are already on.
    actor.cursor.toSpace(false);
    const px = pointer.x + window.scrollX;
    const py = pointer.y + window.scrollY;
    const dx = actor.cursor.x - px;
    const dy = actor.cursor.y - py;
    const d = Math.hypot(dx, dy) || 1;
    const goal = { x: px + (dx / d) * 82, y: py + (dy / d) * 82 + Math.sin(clock / 900) * 6 };
    const k = follow(dt, 430);
    actor.cursor.set(actor.cursor.x + (goal.x - actor.cursor.x) * k, actor.cursor.y + (goal.y - actor.cursor.y) * k);
    if (s.action) release(s);
  }

  return {
    start() {
      if (running) return;
      running = true;
      nextBeat = clock + 1800;
      for (const name of roster()) {
        const actor = stage.cast.get(name);
        if (!actor.cursor.visible) stage.stationOffscreen(name);
        actor.cursor.show();
        const s = state(name);
        release(s);
        s.rest = 60 + random() * 500;
      }
    },
    stop() {
      running = false;
      for (const s of agents.values()) release(s);
      overlay.layer.classList.remove('is-quiet');
    },
    get running() {
      return running;
    },
    tick(dt) {
      if (!running) return;
      clock += dt;
      const nowQuiet = clock - lastInput < ACTIVE_FOR;
      if (nowQuiet !== quiet) overlay.layer.classList.toggle('is-quiet', (quiet = nowQuiet));
      for (const name of roster()) {
        const actor = stage.cast.get(name);
        const s = state(name);
        if (stage.isBusy(name)) {
          release(s);
          s.rest = 500;
          continue;
        }
        if (name === follower && pointer) {
          shadow(actor, s, dt);
          continue;
        }
        // The visitor moved on: come along.
        if (!s.action?.catchingUp && offscreen(actor)) {
          release(s);
          glideTo(actor, s, wander(), 800 + random() * 500, () => {
            s.action = null;
            s.rest = 400 + random() * 900;
          });
          s.action.catchingUp = true;
        }
        if (s.action) {
          const a = s.action;
          a.t += dt;
          const p = Math.min(1, a.t / a.ms);
          a.step?.(p);
          if (p === 1 && s.action === a) {
            s.action = null;
            a.then?.();
          }
        } else if ((s.rest -= dt) <= 0) decide(actor, s);
      }
      if (clock >= nextBeat) {
        nextBeat = clock + HEARTBEAT;
        log('system', `♥ heartbeat · ${roster().length} agents idle`, { quiet: true });
      }
    },
    destroy() {
      this.stop();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerout', onLeave);
      for (const type of ['pointerdown', 'wheel', 'keydown', 'touchstart', 'scroll']) window.removeEventListener(type, busyNow);
    },
  };
}
