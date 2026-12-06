// Bookkeeping for "not built yet". Every element sits in its final layout from the
// first frame. An ancestor with .is-unbuilt hides whatever carries an unfinished
// mode in data-build (see agents.css), and adding the matching .b-<mode> class
// reveals it. Nothing here ever changes layout.

export const markBuilt = (el, mode) => el.classList.add(`b-${mode}`);
export const isBuilt = (el, mode) => el.classList.contains(`b-${mode}`);

export function clearMarks(el) {
  for (const c of [...el.classList]) if (c.startsWith('b-') || c === 'is-drawing') el.classList.remove(c);
}

export const modesOn = (el) => (el.dataset.build ?? '').split(' ').filter(Boolean);

/** A readable name for the log: h1#portfolio, img#portrait, p.card__tag. */
export function describe(el) {
  const tag = el.tagName.toLowerCase();
  if (el.id) return `${tag}#${el.id}`;
  const cls = el.classList[0];
  return cls ? `${tag}.${cls}` : tag;
}

/**
 * A counter holds its final text twice: [data-final] (invisible, reserves the
 * width) and [data-live] stacked on top, which is what counts up.
 */
export function counterParts(el) {
  const live = el.querySelector('[data-live]');
  const final = el.querySelector('[data-final]')?.textContent.trim();
  const match = final && /^(\D*)(\d+)(.*)$/.exec(final);
  if (!live || !match) return null;
  const [, prefix, digits, suffix] = match;
  return { live, final, value: Number(digits), format: (n) => `${prefix}${n}${suffix}` };
}
