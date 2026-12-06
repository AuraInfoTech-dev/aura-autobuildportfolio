// The timeline: a red line fills as you scroll and each entry slides in when the
// line reaches its dot. Entries are visible by default; only once this script is
// here do they wait for the line.

const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));

export function init(section, { reduced }) {
  const tl = section.querySelector('.tl');
  if (!tl || reduced.matches) return;
  const fill = tl.querySelector('.tl__axis i');
  const items = [...tl.querySelectorAll('.tl__item')];
  const HEAD = 0.72; // the line's tip sits this far down the screen
  let waiting = new Set(items);
  let frameId = 0;

  tl.classList.add('has-motion');

  function reveal(item, instant) {
    waiting.delete(item);
    if (instant) {
      item.style.transition = 'none';
      item.classList.add('is-in');
      // Back on after the first paint, so later changes animate again.
      requestAnimationFrame(() => requestAnimationFrame(() => (item.style.transition = '')));
    } else {
      item.classList.add('is-in');
    }
  }

  function update(instant = false) {
    frameId = 0;
    const box = tl.getBoundingClientRect();
    if (box.bottom < -400 || box.top > innerHeight + 400) {
      // Far off: leave it fully drawn above the screen, empty below.
      fill.style.transform = `scaleY(${box.bottom < 0 ? 1 : 0})`;
      if (box.bottom < 0) for (const item of [...waiting]) reveal(item, true);
      return;
    }
    const head = innerHeight * HEAD;
    fill.style.transform = `scaleY(${clamp((head - box.top) / box.height).toFixed(4)})`;
    for (const item of [...waiting]) {
      if (item.getBoundingClientRect().top < head - 12) reveal(item, instant);
    }
  }
  const schedule = () => {
    if (!frameId) frameId = requestAnimationFrame(() => update());
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  update(true); // whatever is already above the tip is just there
}
