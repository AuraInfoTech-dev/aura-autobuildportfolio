// The flagship rows: a preview of the system's diagram follows the pointer (or
// docks beside the row for keyboard users). On touch screens the thumbnails are
// already inline in the page, so there is nothing to do.
//
// The panel is fixed-position and moved with a transform on the shared frame
// loop, which only runs while the panel is moving.

import { cancelFrame, frame } from 'motion';

const WIDTH = 372;
const follow = (dt, ms) => 1 - Math.exp(-dt / ms);

export function init(section, { reduced }) {
  const list = section.querySelector('.rows');
  const wide = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 901px)');
  if (!list) return;

  const panel = document.createElement('div');
  panel.className = 'preview';
  panel.setAttribute('aria-hidden', 'true');
  document.body.appendChild(panel);

  let row = null;
  let at = { x: 0, y: 0 }; // where the panel is
  let goal = { x: 0, y: 0 }; // where it is headed
  let last = { x: 0, y: 0 }; // the pointer, as last seen
  let running = false;

  const draw = () => {
    panel.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
  };

  const tick = ({ delta }) => {
    const k = reduced.matches ? 1 : follow(delta, 85);
    at.x += (goal.x - at.x) * k;
    at.y += (goal.y - at.y) * k;
    draw();
    if (Math.abs(goal.x - at.x) < 0.3 && Math.abs(goal.y - at.y) < 0.3 && !panel.classList.contains('is-on')) stop();
  };
  const run = () => {
    if (running) return;
    running = true;
    frame.update(tick, true);
  };
  const stop = () => {
    running = false;
    cancelFrame(tick);
  };

  /** Beside the pointer, flipped when it would leave the screen. */
  function aim(x, y) {
    const h = panel.offsetHeight || 230;
    goal.x = x + 30 + WIDTH > innerWidth - 12 ? x - 30 - WIDTH : x + 30;
    goal.y = Math.min(Math.max(12, y - 40), innerHeight - h - 12);
  }

  function show(next) {
    if (next === row) return;
    row = next;
    if (!row) {
      panel.classList.remove('is-on');
      return;
    }
    const wasOn = panel.classList.contains('is-on');
    panel.replaceChildren();
    panel.insertAdjacentHTML('afterbegin', row.querySelector('.row__diagram').innerHTML);
    if (!wasOn) {
      at = { ...goal }; // appear where it is meant to be, not flying in from elsewhere
      draw();
    }
    panel.classList.add('is-on');
    run();
  }

  const rowAt = (target) => (target instanceof Element ? target.closest('.row') : null);

  list.addEventListener('pointermove', (e) => {
    if (!wide.matches || e.pointerType !== 'mouse') return;
    last = { x: e.clientX, y: e.clientY };
    aim(last.x, last.y);
    show(rowAt(e.target));
  });
  list.addEventListener('pointerleave', () => !list.matches(':focus-within') && show(null));
  // Smooth scrolling moves rows under a still pointer: keep the panel on the right one.
  window.addEventListener(
    'scroll',
    () => {
      if (!row || !wide.matches || list.matches(':focus-within')) return;
      show(rowAt(document.elementFromPoint(last.x, last.y)));
    },
    { passive: true },
  );

  // Keyboard: dock the panel inside the row's right-hand side.
  list.addEventListener('focusin', (e) => {
    const target = rowAt(e.target);
    if (!target || !wide.matches || !target.matches(':focus-visible')) return;
    const r = target.getBoundingClientRect();
    aim(r.right - WIDTH - 60, r.top + 40);
    goal.x = Math.min(goal.x, r.right - WIDTH - 24);
    show(target);
  });
  list.addEventListener('focusout', (e) => {
    if (!list.contains(e.relatedTarget)) show(null);
  });
}
