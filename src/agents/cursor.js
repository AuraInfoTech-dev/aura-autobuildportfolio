// A multiplayer cursor: an arrow in the agent's colour and a name tag that
// trails slightly behind it.

import { follow } from './math.js';

const ARROW =
  '<svg viewBox="0 0 16 20" width="16" height="20"><path d="M1.2 1.2v15.4l4.1-3.9 2.7 6.1 3.3-1.5-2.7-5.9h5.8z" fill="currentColor" stroke="#0b0b0d" stroke-width="1.2" stroke-linejoin="round"/></svg>';

export function createCursor(overlay, name, color) {
  const arrow = document.createElement('div');
  arrow.className = 'cursor';
  arrow.dataset.agent = name;
  arrow.style.color = color;
  arrow.innerHTML = ARROW;
  const glyph = arrow.firstElementChild;

  const tag = document.createElement('div');
  tag.className = 'cursor-tag';
  tag.dataset.agent = name;
  tag.style.setProperty('--c', color);
  tag.textContent = name;
  overlay.layer.append(arrow, tag);

  // Monospace, so the width follows from the name and never needs measuring.
  const tagWidth = name.length * 6.6 + 14;
  const s = { x: -80, y: -80, fixed: false, tx: -68, ty: -62, visible: false, wrote: '' };

  return {
    name,
    color,
    get x() {
      return s.x;
    },
    get y() {
      return s.y;
    },
    get fixed() {
      return s.fixed;
    },
    get visible() {
      return s.visible;
    },
    set(x, y) {
      s.x = x;
      s.y = y;
    },
    /** Jump without animating, tag included. */
    place(x, y, fixed = false) {
      Object.assign(s, { x, y, fixed, tx: x + 12, ty: y + 18 });
    },
    /** Re-express the position in viewport (fixed) or document coordinates. */
    toSpace(fixed) {
      if (fixed === s.fixed) return;
      const dx = fixed ? -window.scrollX : window.scrollX;
      const dy = fixed ? -window.scrollY : window.scrollY;
      s.x += dx;
      s.y += dy;
      s.tx += dx;
      s.ty += dy;
      s.fixed = fixed;
    },
    show() {
      if (s.visible) return;
      s.visible = true;
      arrow.classList.add('is-on');
      tag.classList.add('is-on');
    },
    hide() {
      s.visible = false;
      arrow.classList.remove('is-on');
      tag.classList.remove('is-on');
    },
    press(down) {
      glyph.style.scale = down ? '0.82' : '';
    },
    click() {
      glyph.animate([{ scale: 1 }, { scale: 0.74 }, { scale: 1 }], { duration: 190, easing: 'ease-out' });
    },
    render(dt, scrollX, scrollY) {
      const ox = s.fixed ? scrollX : 0;
      const oy = s.fixed ? scrollY : 0;
      // Near the right edge the tag swings round to the left of the pointer.
      const flip = s.x + ox + 12 + tagWidth > overlay.width - 4;
      const k = follow(dt, 55);
      s.tx += (s.x + (flip ? -tagWidth : 12) - s.tx) * k;
      s.ty += (s.y + 18 - s.ty) * k;
      const key = `${(s.x + ox).toFixed(1)},${(s.y + oy).toFixed(1)},${(s.tx + ox).toFixed(1)},${(s.ty + oy).toFixed(1)}`;
      if (key === s.wrote) return;
      s.wrote = key;
      arrow.style.transform = `translate3d(${s.x + ox}px, ${s.y + oy}px, 0)`;
      tag.style.transform = `translate3d(${s.tx + ox}px, ${s.ty + oy}px, 0)`;
    },
    destroy() {
      arrow.remove();
      tag.remove();
    },
  };
}
