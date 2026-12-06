// Section effects load when their section first comes near the screen, so the
// first paint carries only the hero. Each effect module exports init(element, ctx).

/**
 * @param {string} selector  the section (or footer) the effect belongs to
 * @param {() => Promise<{ init: (el: Element, ctx: object) => void }>} load
 * @param {object} ctx  handed to init()
 */
export function lazy(selector, load, ctx, margin = '800px 0px') {
  const el = document.querySelector(selector);
  if (!el) return;
  const start = () =>
    load()
      .then((mod) => mod.init(el, ctx))
      .catch((error) => console.error(`[effects] ${selector}:`, error));
  if (!('IntersectionObserver' in window)) {
    start();
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      start();
    },
    { rootMargin: margin },
  );
  io.observe(el);
}
