// The sheet the agents live on: document-sized, click-through, inert and hidden
// from assistive tech. Everything on it is positioned with transforms, so nothing
// on the page can ever shift because of it.

/** A point inside (or around) a rect. at = [fx, fy] as fractions of its size. */
export const anchor = (r, [fx, fy], dx = 0, dy = 0) => ({
  x: r.x + r.w * fx + dx,
  y: r.y + r.h * fy + dy,
  fixed: r.fixed,
});

export function createOverlay() {
  const layer = document.createElement('div');
  layer.id = 'agents';
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  document.body.appendChild(layer);

  let version = 1; // bumped whenever things may have moved
  let width = document.documentElement.clientWidth;
  const fixed = new WeakMap();

  const bump = () => {
    version += 1;
  };
  const onResize = () => {
    const next = document.documentElement.clientWidth;
    if (next === width) return;
    width = next;
    bump();
  };
  window.addEventListener('resize', onResize);
  // A webfont arriving late can nudge text; live carets and boxes re-measure.
  document.fonts?.addEventListener?.('loadingdone', bump);

  function isFixed(el) {
    if (fixed.has(el)) return fixed.get(el);
    let result = false;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).position === 'fixed') {
        result = true;
        break;
      }
    }
    fixed.set(el, result);
    return result;
  }

  /** In document coordinates, or viewport coordinates for fixed elements. */
  function rect(el) {
    const r = el.getBoundingClientRect();
    const pinned = isFixed(el);
    return {
      x: r.left + (pinned ? 0 : window.scrollX),
      y: r.top + (pinned ? 0 : window.scrollY),
      w: r.width,
      h: r.height,
      fixed: pinned,
    };
  }

  return {
    layer,
    rect,
    isFixed,
    bump,
    get version() {
      return version;
    },
    get width() {
      return width;
    },
    destroy() {
      window.removeEventListener('resize', onResize);
      document.fonts?.removeEventListener?.('loadingdone', bump);
      layer.remove();
    },
  };
}
