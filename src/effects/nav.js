// The phone menu, and in-page anchors scrolled through Lenis.

export function initNav() {
  const button = document.getElementById('nav-menu');
  const list = document.getElementById('nav-links');
  const isOpen = () => button.getAttribute('aria-expanded') === 'true';
  const set = (open) => {
    button.setAttribute('aria-expanded', String(open));
    list.classList.toggle('is-open', open);
  };
  button.addEventListener('click', () => set(!isOpen()));
  list.addEventListener('click', (e) => e.target.closest('a') && set(false));
  document.addEventListener('pointerdown', (e) => isOpen() && !e.target.closest('.nav') && set(false));
  // Registered before the build's own Escape handler, so Escape closes the menu first.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    e.preventDefault();
    set(false);
    button.focus();
  });
}

/** @param {() => (import('lenis').default | null)} scroller */
export function initAnchors(scroller) {
  document.addEventListener('click', (e) => {
    const link = e.target.closest?.('a[href^="#"]');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const id = link.getAttribute('href').slice(1);
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    const lenis = scroller();
    if (lenis) lenis.scrollTo(id === 'top' ? 0 : target, { offset: id === 'top' ? 0 : -72 });
    else target.scrollIntoView();
    history.pushState(null, '', id === 'top' ? location.pathname + location.search : `#${id}`);
    if (id !== 'top') {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  });
}
