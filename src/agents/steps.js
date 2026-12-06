// Step constructors: the vocabulary a script is written in. DOM-free, so the
// build-time markup plugin and the tests can read a script too.
//
// A step is a plain object: { op, agent, target, ...options }.
// A target is a CSS selector (usually b('some-id')), or a point:
//   { vx: 0..1, vy: 0..1 }  a spot given as fractions of the viewport.

/** Selector for an element marked data-b="id" in the HTML. */
export const b = (id) => `[data-b="${id}"]`;

const ID = /^\[data-b="([^"]+)"\]$/;
export const idOf = (target) => (typeof target === 'string' ? (ID.exec(target)?.[1] ?? null) : null);

const step = (op, agent, rest) => ({ ...rest, op, agent });

/** Glide to a target. Options: duration (ms), curve (sideways bend, fraction of distance), at: [fx, fy]. */
export const move = (agent, target, options = {}) => step('move', agent, { ...options, target });

/** Draw a selection box around an element. Options: drag (default true), duration, hold (ms, then release). */
export const select = (agent, target, options = {}) => step('select', agent, { ...options, target });

export const deselect = (agent) => step('deselect', agent, {});

/**
 * Type an element's own text, character by character, behind a caret.
 * type(agent, target, { cps }) or type(agent, target, 'text', { cps }).
 * The text must already be in the HTML; the argument is only checked against it.
 */
export function type(agent, target, text, options = {}) {
  if (text && typeof text === 'object') [options, text] = [text, undefined];
  return step('type', agent, { ...options, target, text });
}

/** Bring an element into being. from: 'drag' (draw out its box) or 'pop'. */
export const create = (agent, target, options = {}) => step('create', agent, { from: 'drag', ...options, target });

/** Wipe an image into an empty frame. src is optional: the image normally already sits in the HTML. */
export const fill = (agent, target, src, options = {}) => step('fill', agent, { ...options, target, src });

/** Slide count copies of an element into the places listed in `into`. */
export const duplicate = (agent, target, count, options = {}) =>
  step('duplicate', agent, { ...options, target, count });

/** Move an element by (dx, dy) into its final place. Until then it sits that far off. */
export const nudge = (agent, target, dx, dy, options = {}) => step('nudge', agent, { ...options, target, dx, dy });

/** Change a CSS property to its final value. `from` is what it looks like before. */
export const recolor = (agent, target, prop, value, options = {}) =>
  step('recolor', agent, { ...options, target, prop, value });

/** Stroke in the letters of an SVG wordmark, one after another. Options: stagger, each (ms). */
export const stroke = (agent, target, options = {}) => step('stroke', agent, { ...options, target });

/** Count a number up from zero. */
export const count = (agent, target, options = {}) => step('count', agent, { ...options, target });

/** Wander off to a random spot, clearing any selection. */
export const scatter = (agent, options = {}) => step('scatter', agent, options);

export const wait = (agent, ms) => step('wait', agent, { ms });

/** Raise a flag other agents can wait for. */
export const signal = (agent, label) => step('signal', agent, { label });
export const waitFor = (agent, label) => step('waitFor', agent, { label });

/**
 * Which elements a step leaves "unbuilt" until it runs, and in what way.
 * @returns {Array<[string, string]>} [target selector, mode]
 */
export function modesOf(s) {
  switch (s.op) {
    case 'create':
    case 'type':
    case 'fill':
    case 'recolor':
    case 'nudge':
    case 'stroke':
    case 'count':
      return [[s.target, s.op]];
    case 'duplicate':
      return s.into.map((target) => [target, 'dup']);
    default:
      return [];
  }
}

/** id -> Set of modes, across any number of step lists. */
export function collectModes(...lists) {
  const modes = new Map();
  for (const s of lists.flat()) {
    for (const [target, mode] of modesOf(s)) {
      const id = idOf(target);
      if (!id) throw new Error(`${s.op} needs a b('id') target, got ${JSON.stringify(target)}`);
      if (!modes.has(id)) modes.set(id, new Set());
      modes.get(id).add(mode);
    }
  }
  return modes;
}

/**
 * Where "unbuilt" applies. <html> carries it for the nav and hero only; a section
 * carries its own. Content further down a page opened part-way is never hidden by
 * the hero's class.
 */
export const UNBUILT_SCOPE = ':is(html.is-unbuilt .nav-wrap, html.is-unbuilt .hero, .frame.is-unbuilt)';

/** Every b('id') a script mentions, including ones it only points at. */
export function referencedIds(...lists) {
  const ids = new Set();
  for (const s of lists.flat()) {
    for (const target of [s.target, ...(s.into ?? [])]) {
      const id = idOf(target);
      if (id) ids.add(id);
    }
  }
  return ids;
}

/**
 * CSS for the "before" look of recolor and nudge steps, whose values live in the
 * script. Everything else unbuilt is styled by mode in agents.css.
 */
export function unbuiltRules(steps, scope = '.is-unbuilt') {
  const rules = [];
  for (const s of steps) {
    if (s.op === 'recolor' && s.from) {
      rules.push(`${scope} ${s.target}:not(.b-recolor){${s.prop}:${s.from} !important}`);
    }
    if (s.op === 'nudge') {
      rules.push(`${scope} ${s.target}:not(.b-nudge){translate:${-s.dx}px ${-s.dy}px}`);
    }
  }
  return [...new Set(rules)].join('\n');
}
