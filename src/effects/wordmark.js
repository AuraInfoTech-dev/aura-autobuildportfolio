// Markup for the giant stroked word. Pure string building, used at build time by
// scripts/site-markup.mjs and by the step harness.
//
// Two stacked SVGs: .wm-glow is a soft inner light (the outlines stroked wide and
// clipped to the letter shapes, no filters), .wm-lines are the outlines that get
// drawn in, one path per letter with pathLength="1".

export function wordmarkMarkup(data, id = 'wm') {
  const box = `0 0 ${data.width} ${data.height}`;
  const all = data.letters.map((l) => l.d).join('');
  // Many faint, narrowing strokes add up to a soft falloff without a filter.
  const glow = [30, 25, 20.5, 16.5, 13, 10, 7.5, 5.5, 3.8].map((w) => `<use href="#${id}-all" stroke-width="${w}"/>`).join('');
  const lines = data.letters.map((l) => `<path pathLength="1" d="${l.d}"/>`).join('');
  return (
    `<svg class="wm-glow" viewBox="${box}" aria-hidden="true" focusable="false">` +
    `<defs><path id="${id}-all" d="${all}"/><clipPath id="${id}-clip"><use href="#${id}-all"/></clipPath></defs>` +
    `<g clip-path="url(#${id}-clip)">${glow}</g></svg>` +
    `<svg class="wm-lines" viewBox="${box}" aria-hidden="true" focusable="false">${lines}</svg>`
  );
}
