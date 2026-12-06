// A design-tool selection box: 1 px blue edges, four corner handles and a size
// badge underneath. Built from scaled and translated pieces, so resizing it
// never touches layout.

const EDGES = ['top', 'right', 'bottom', 'left'];
const CORNERS = ['nw', 'ne', 'sw', 'se'];

export function createSelection(overlay) {
  const root = document.createElement('div');
  root.className = 'sel';
  const make = (cls) => {
    const n = document.createElement('i');
    n.className = cls;
    root.appendChild(n);
    return n;
  };
  const edges = EDGES.map((e) => make(`sel__e sel__e--${e}`));
  const handles = CORNERS.map((c) => make(`sel__h sel__h--${c}`));
  const badge = make('sel__badge');
  overlay.layer.appendChild(root);

  const s = { x: 0, y: 0, w: 0, h: 0, fixed: false, on: false, el: null, version: 0, ttl: null, dirty: true, label: '' };

  function apply(x, y, w, h, fixed) {
    Object.assign(s, { x, y, w, h, fixed, dirty: true });
  }

  const box = {
    get rect() {
      return { x: s.x, y: s.y, w: s.w, h: s.h, fixed: s.fixed };
    },
    get active() {
      return s.on;
    },
    get element() {
      return s.el;
    },
    get label() {
      return s.label;
    },
    show() {
      s.on = true;
      s.ttl = null;
      root.classList.add('is-on');
    },
    /** Draw an explicit rectangle (while dragging one out). */
    set(x, y, w, h, fixed = false) {
      s.el = null;
      apply(x, y, w, h, fixed);
      box.show();
    },
    /** Wrap an element, and keep wrapping it if the layout changes. */
    attach(el) {
      const r = overlay.rect(el);
      s.el = el;
      s.version = overlay.version;
      apply(r.x, r.y, r.w, r.h, r.fixed);
      box.show();
    },
    release() {
      if (!s.on) return;
      s.on = false;
      s.el = null;
      s.ttl = null;
      root.classList.remove('is-on');
    },
    releaseAfter(ms) {
      s.ttl = ms;
    },
    render(dt, scrollX, scrollY) {
      if (!s.on) return;
      if (s.ttl !== null && (s.ttl -= dt) <= 0) {
        box.release();
        return;
      }
      if (s.el && s.version !== overlay.version) {
        s.version = overlay.version;
        const r = overlay.rect(s.el);
        apply(r.x, r.y, r.w, r.h, r.fixed);
      }
      if (!s.dirty && !s.fixed) return;
      s.dirty = false;
      const x = Math.round(s.x + (s.fixed ? scrollX : 0));
      const y = Math.round(s.y + (s.fixed ? scrollY : 0));
      const w = Math.max(1, Math.round(s.w));
      const h = Math.max(1, Math.round(s.h));
      edges[0].style.transform = `translate(${x}px, ${y}px) scaleX(${w})`;
      edges[1].style.transform = `translate(${x + w - 1}px, ${y}px) scaleY(${h})`;
      edges[2].style.transform = `translate(${x}px, ${y + h - 1}px) scaleX(${w})`;
      edges[3].style.transform = `translate(${x}px, ${y}px) scaleY(${h})`;
      const points = [
        [x, y],
        [x + w, y],
        [x, y + h],
        [x + w, y + h],
      ];
      handles.forEach((n, i) => (n.style.transform = `translate(${points[i][0] - 4}px, ${points[i][1] - 4}px)`));
      const label = `${w} × ${h}`;
      if (label !== s.label) badge.textContent = s.label = label;
      badge.style.transform = `translate(${x + w / 2}px, ${y + h + 8}px) translateX(-50%)`;
    },
    destroy() {
      root.remove();
    },
  };
  return box;
}
