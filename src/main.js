import { cancelFrame, frame } from 'motion';
import Lenis from 'lenis';
import { createDirector } from './agents/director.js';
import { initAnchors, initNav } from './effects/nav.js';

// The app arrived: call off the head script's "it never booted" failsafe. If the
// failsafe already fired, the page is showing built and must stay that way.
clearTimeout(window.__noorFailsafe);
const root = document.documentElement;
root.classList.remove('is-stalled');

const query = (q) => window.matchMedia(q);
const reduced = query('(prefers-reduced-motion: reduce)');
const small = query('(max-width: 720px)');

initNav();

if (reduced.matches) {
  // No build, no agents, native scrolling: just the finished page.
  root.classList.remove('is-unbuilt');
  root.classList.add('is-static');
  initAnchors(() => null);
} else {
  let lenis = new Lenis({ lerp: 0.12 });
  const director = createDirector({
    isCompact: () => small.matches,
    lenis,
    consoleRoot: document.getElementById('console'),
    announcer: document.getElementById('announce'),
  });
  initAnchors(() => lenis);

  // One frame loop for everything that moves: scroll first, then the agents.
  const scrolling = ({ timestamp }) => lenis?.raf(timestamp);
  const acting = ({ delta }) => director.tick(delta);
  frame.update(scrolling, true);
  frame.update(acting, true);

  director.boot();
  small.addEventListener('change', () => director.layoutChanged());
  reduced.addEventListener('change', (e) => {
    if (!e.matches || !lenis) return;
    cancelFrame(scrolling);
    cancelFrame(acting);
    director.stillness();
    lenis.destroy();
    lenis = null;
  });

  if (new URLSearchParams(location.search).has('debug')) window.__noor = director.debug;
}
