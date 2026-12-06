// Frame labels and the nav's "you are here". Both are small and run from the start.
//
// Each section is labelled like a frame in a design tool, with its real size. The
// label is absolutely placed, so updating it can never move anything.

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function initFrames() {
  const frames = [...document.querySelectorAll('.frame')];
  if ('ResizeObserver' in window) {
    const sizes = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const out = entry.target.querySelector('[data-size]');
        const box = entry.borderBoxSize?.[0];
        if (!out || !box) continue;
        out.replaceChildren(`${Math.round(box.inlineSize)} × ${Math.round(box.blockSize)}`);
      }
    });
    for (const frame of frames) sizes.observe(frame);
  }

  // The link of the section across the middle of the screen gets aria-current.
  const links = new Map([...document.querySelectorAll('.nav__links a[href^="#"]')].map((a) => [a.getAttribute('href').slice(1), a]));
  const sections = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  if (!sections.length || !('IntersectionObserver' in window)) return;
  const visible = new Set();
  const spy = new IntersectionObserver(
    (entries) => {
      for (const e of entries) (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id));
      const current = sections.find((s) => visible.has(s.id));
      for (const [id, a] of links) {
        if (current?.id === id) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      }
    },
    { rootMargin: '-45% 0px -50% 0px' },
  );
  for (const s of sections) spy.observe(s);
}

export { clamp };
