// The architecture graph: packets travel along the edges while the section is on
// screen, and pointing at (or tabbing to) a part lights up its connections and
// shows what it is. The SVG is decorative; the buttons under it are the real,
// keyboard-reachable list of the same parts.

import { cancelFrame, frame } from 'motion';

const NS = 'http://www.w3.org/2000/svg';
const SPEED = 190; // viewBox units per second

export function init(section, { reduced }) {
  const root = section.querySelector('.arch');
  const svg = root?.querySelector('.arch__svg');
  if (!svg) return;
  const stage = root.querySelector('.arch__stage');
  const layer = svg.querySelector('.packets');
  const tip = root.querySelector('.arch__tip');
  const nodes = new Map([...svg.querySelectorAll('.node')].map((n) => [n.dataset.node, n]));
  const edges = [...svg.querySelectorAll('.edge')].map((g) => ({ g, from: g.dataset.from, to: g.dataset.to, path: g.querySelector('path') }));
  const buttons = new Map([...root.querySelectorAll('.arch__item')].map((b) => [b.dataset.node, b]));
  const info = new Map(
    [...buttons].map(([id, b]) => [id, { label: b.querySelector('b').textContent, text: b.querySelector('span').textContent, meta: b.dataset.meta ?? '' }]),
  );

  /* ---------------------------------------------------------------- packets */

  const packets = [];
  for (const edge of edges) {
    const length = edge.path.getTotalLength();
    const count = length > 260 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const el = document.createElementNS(NS, 'circle');
      el.setAttribute('r', '3.4');
      layer.appendChild(el);
      packets.push({ edge, el, length, t: (i + Math.random() * 0.4) / count, speed: SPEED * (0.85 + Math.random() * 0.3) });
    }
  }
  layer.style.opacity = '0';

  let running = false;
  const place = (p) => {
    const q = p.edge.path.getPointAtLength(p.t * p.length);
    p.el.setAttribute('cx', q.x.toFixed(1));
    p.el.setAttribute('cy', q.y.toFixed(1));
  };
  const tick = ({ delta }) => {
    if (reduced.matches || document.hidden) return;
    for (const p of packets) {
      p.t += (delta / 1000) * (p.speed / p.length);
      if (p.t >= 1) p.t -= 1;
      place(p);
    }
  };
  const go = () => {
    if (running || reduced.matches) return;
    running = true;
    frame.update(tick, true);
  };
  const halt = () => {
    running = false;
    cancelFrame(tick);
  };

  // Packets only start once the graph is built (an agent may still be drawing it).
  const built = () => !section.classList.contains('is-unbuilt');
  let onScreen = false;
  const sync = () => {
    const live = onScreen && built() && !reduced.matches;
    layer.style.opacity = live ? '1' : '0';
    if (live) go();
    else halt();
  };
  new IntersectionObserver(
    (entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      sync();
    },
    { threshold: 0.1 },
  ).observe(svg);
  section.addEventListener('mini:built', sync);
  for (const p of packets) place(p);

  /* -------------------------------------------------------------- highlight */

  let pinned = null;
  let hovered = null;

  function neighbours(id) {
    const hot = new Set([id]);
    const hotEdges = edges.filter((e) => e.from === id || e.to === id);
    for (const e of hotEdges) {
      hot.add(e.from);
      hot.add(e.to);
    }
    return { hot, hotEdges: new Set(hotEdges) };
  }

  function showTip(id) {
    const node = nodes.get(id);
    const { label, text, meta } = info.get(id);
    tip.querySelector('b').replaceChildren(label);
    tip.querySelector('span').replaceChildren(text);
    tip.querySelector('i').replaceChildren(meta);
    const s = stage.getBoundingClientRect();
    const n = node.getBoundingClientRect();
    const h = tip.offsetHeight || 96;
    const w = tip.offsetWidth || 244;
    let x = n.left - s.left + n.width / 2 - w / 2;
    x = Math.max(8, Math.min(x, s.width - w - 8));
    let y = n.top - s.top - h - 10;
    if (y < 4) y = n.bottom - s.top + 10;
    tip.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    tip.classList.add('is-on');
  }

  function apply() {
    const id = hovered ?? pinned;
    root.classList.toggle('has-focus', !!id);
    const { hot, hotEdges } = id ? neighbours(id) : { hot: new Set(), hotEdges: new Set() };
    for (const [nid, el] of nodes) el.classList.toggle('is-hot', hot.has(nid));
    for (const e of edges) e.g.classList.toggle('is-hot', hotEdges.has(e));
    for (const p of packets) p.el.classList.toggle('is-hot', hotEdges.has(p.edge));
    if (id) showTip(id);
    else tip.classList.remove('is-on');
  }

  const hover = (id) => {
    hovered = id;
    apply();
  };

  for (const [id, node] of nodes) {
    node.addEventListener('pointerenter', () => hover(id));
    node.addEventListener('pointerleave', () => hover(null));
  }
  for (const [id, button] of buttons) {
    button.addEventListener('pointerenter', () => hover(id));
    button.addEventListener('pointerleave', () => hover(null));
    button.addEventListener('focus', () => button.matches(':focus-visible') && hover(id));
    button.addEventListener('blur', () => hover(null));
    button.addEventListener('click', () => {
      pinned = pinned === id ? null : id;
      for (const [other, b] of buttons) b.setAttribute('aria-pressed', String(other === pinned));
      apply();
    });
  }
  // A tooltip sitting over a scrolled-away graph would be strange.
  window.addEventListener('scroll', () => hovered && !root.matches(':hover') && hover(null), { passive: true });
}
