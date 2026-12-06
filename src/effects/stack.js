// The marquee only runs while it can be seen and the tab is in front.

export function init(section) {
  const marquee = section.querySelector('.marquee');
  if (!marquee || !('IntersectionObserver' in window)) return;
  let onScreen = false;
  const sync = () => marquee.classList.toggle('is-paused', !onScreen || document.hidden);
  new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    sync();
  }).observe(marquee);
  document.addEventListener('visibilitychange', sync);
  sync();
}
