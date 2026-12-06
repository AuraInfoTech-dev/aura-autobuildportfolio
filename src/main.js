import { cancelFrame, frame } from 'motion';
import Lenis from 'lenis';
import { createDirector } from './agents/director.js';
import { initFrames } from './effects/frames.js';
import { lazy } from './effects/lazy.js';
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
initFrames();

/** Each section's effect loads when the section comes near the screen. */
function initSections({ director = null } = {}) {
  const ctx = {
    reduced,
    announce: (text) => {
      document.getElementById('announce').textContent = text;
    },
    play: director ? () => director.retype('[data-b="lab-cmd"]') : null,
    onBuilt: director ? (fn) => director.subscribe(fn) : null,
  };
  lazy('#flagships', () => import('./effects/flagships.js'), ctx);
  lazy('#architecture', () => import('./effects/architecture.js'), ctx);
  lazy('#lab', () => import('./effects/terminal.js'), ctx);
  lazy('#timeline', () => import('./effects/timeline.js'), ctx);
  lazy('#stack', () => import('./effects/stack.js'), ctx);
  lazy('#contact', () => import('./effects/contact.js'), ctx);
  lazy('.foot', () => import('./effects/footer.js'), ctx);
}

if (reduced.matches) {
  // No build, no agents, native scrolling: just the finished page.
  root.classList.remove('is-unbuilt');
  root.classList.add('is-static');
  initAnchors(() => null);
  initSections();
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

  initSections({ director });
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
