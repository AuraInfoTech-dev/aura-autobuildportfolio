// The choreography. To re-brand or re-stage the build, edit this file: it is the
// single source of truth. The markup plugin reads it at build time to work out
// which elements start unbuilt, so nothing else needs to change.
//
// Steps naming the same agent run in order; different agents run in parallel.
// signal()/waitFor() line tracks up. Targets are b('id') → [data-b="id"] in
// index.html. See README "Script format". Rough timings (s) are noted per track.

import { b, create, count, deselect, duplicate, fill, move, nudge, recolor, select, signal, stroke, type, wait, waitFor } from './steps.js';

/** The cast. `enter` is the edge each agent flies in from, and how far along it. */
export const agents = {
  scout: { color: '#22D3EE', enter: ['top', 0.72] },
  forge: { color: '#FFD43B', enter: ['left', 0.22] },
  pixel: { color: '#FF6B9A', enter: ['left', 0.7] },
  lint: { color: '#A78BFA', enter: ['bottom', 0.18] },
  router: { color: '#34D399', enter: ['right', 0.56] },
};

/** Phones get a shorter build with three of them. */
export const compactCast = ['scout', 'forge', 'pixel'];

/** The colour the DAKKY block is before pixel paints it red. */
const BLANK_BLOCK = '#2e2e37';
const RED = '#E5383B';

/** Retype one of the duplicated cards with its own words. */
const retype = (agent, n) => [
  type(agent, b(`card-${n}-tag`), { cps: 44, approach: 150 }),
  type(agent, b(`card-${n}-title`), { cps: 56, approach: 110 }),
  type(agent, b(`card-${n}-copy`), { cps: 150, approach: 90 }),
  signal(agent, `card-${n}`),
];

function wide() {
  return [
    // scout: the navigation (0 – 3.6)
    wait('scout', 40),
    create('scout', b('nav'), { duration: 360 }),
    create('scout', b('nav-mark'), { from: 'pop', approach: 170 }),
    type('scout', b('nav-name'), { cps: 28, approach: 120 }),
    type('scout', b('nav-about'), { cps: 36, approach: 120 }),
    type('scout', b('nav-flagships'), { cps: 40, approach: 110 }),
    type('scout', b('nav-lab'), { cps: 24, approach: 110 }),
    type('scout', b('nav-contact'), { cps: 36, approach: 110 }),
    create('scout', b('nav-status'), { from: 'pop', approach: 180 }),
    create('scout', b('nav-dispatch'), { from: 'pop', approach: 180 }),
    type('scout', b('nav-dispatch-text'), { cps: 40, approach: 100 }),
    move('scout', b('tag'), { at: [1.04, -0.2], duration: 520 }),
    // …and a final alignment pass once the cards are done (≈ 6.8)
    waitFor('scout', 'card-2'),
    waitFor('scout', 'card-3'),
    nudge('scout', b('cards'), -12, 0, { approach: 260 }),

    // forge: the giant word, then the first card and its copies (0 – 5.4)
    wait('forge', 90),
    select('forge', b('wordmark'), { duration: 380, approach: 420 }),
    stroke('forge', b('wordmark'), { stagger: 118, each: 400, approach: 150 }),
    deselect('forge'),
    create('forge', b('card-1'), { duration: 300, approach: 380 }),
    type('forge', b('card-1-title'), { cps: 48, approach: 130 }),
    type('forge', b('card-1-copy'), { cps: 150, approach: 100 }),
    create('forge', b('card-1-tag'), { from: 'pop', approach: 160, duration: 90 }),
    type('forge', b('card-1-tag'), { cps: 40, approach: 70 }),
    duplicate('forge', b('card-1'), 2, { into: [b('card-2'), b('card-3')], approach: 200 }),
    signal('forge', 'copies'),

    // pixel: hello, the name block, then card two (0.2 – 6.6)
    wait('pixel', 200),
    type('pixel', b('hello'), { cps: 18, approach: 440 }),
    create('pixel', b('name'), { duration: 320, approach: 240 }),
    type('pixel', b('name-text'), { cps: 13, approach: 120 }),
    recolor('pixel', b('name'), 'background-color', RED, { from: BLANK_BLOCK, approach: 200 }),
    nudge('pixel', b('name'), 10, 0, { approach: 220 }),
    move('pixel', b('name'), { at: [1.5, 0.3], duration: 520 }),
    waitFor('pixel', 'copies'),
    ...retype('pixel', 2),

    // lint: the tag, the paragraph, the links, then card three (0.6 – 6.7)
    wait('lint', 620),
    create('lint', b('tag'), { from: 'pop', approach: 420 }),
    type('lint', b('tag-text'), { cps: 48, approach: 120 }),
    type('lint', b('lede'), { cps: 82, approach: 150 }),
    create('lint', b('cta-dispatch'), { from: 'pop', approach: 190, duration: 100 }),
    type('lint', b('cta-dispatch-text'), { cps: 52, approach: 80 }),
    type('lint', b('cta-explore'), { cps: 56, approach: 130 }),
    waitFor('lint', 'copies'),
    ...retype('lint', 3),

    // router: the portrait, then the numbers (0.3 – 7.0)
    wait('router', 330),
    create('router', b('frame'), { duration: 640, approach: 430 }),
    wait('router', 120),
    fill('router', b('portrait'), '/img/portrait-420.webp', { approach: 210 }),
    move('router', b('stats'), { at: [0.72, -0.9], duration: 640 }),
    waitFor('router', 'copies'),
    count('router', b('stat-builds'), { duration: 430, approach: 260 }),
    count('router', b('stat-layers'), { duration: 260, approach: 160 }),
    count('router', b('stat-uptime'), { duration: 360, approach: 170 }),
  ];
}

function compact() {
  return [
    // scout: nav, then the portrait (0 – 4.1)
    wait('scout', 40),
    create('scout', b('nav'), { duration: 300, approach: 360 }),
    create('scout', b('nav-mark'), { from: 'pop', approach: 130, duration: 90 }),
    type('scout', b('nav-name'), { cps: 40, approach: 80 }),
    create('scout', b('nav-status'), { from: 'pop', approach: 150, duration: 90 }),
    create('scout', b('nav-dispatch'), { from: 'pop', approach: 130, duration: 90 }),
    type('scout', b('nav-dispatch-text'), { cps: 48, approach: 70 }),
    create('scout', b('nav-menu'), { from: 'pop', approach: 130, duration: 90 }),
    create('scout', b('frame'), { duration: 480, approach: 340 }),
    fill('scout', b('portrait'), '/img/portrait-420.webp', { approach: 160, duration: 440 }),

    // forge: the giant word, then the tag and paragraph (0.1 – 4.1)
    wait('forge', 80),
    select('forge', b('wordmark'), { duration: 300, approach: 360 }),
    stroke('forge', b('wordmark'), { stagger: 100, each: 340, approach: 120 }),
    deselect('forge'),
    create('forge', b('tag'), { from: 'pop', approach: 330, duration: 100 }),
    type('forge', b('tag-text'), { cps: 74, approach: 90 }),
    type('forge', b('lede'), { cps: 140, approach: 120 }),

    // pixel: hello, the name block and the links (0.2 – 4.3)
    wait('pixel', 180),
    type('pixel', b('hello'), { cps: 24, approach: 380 }),
    create('pixel', b('name'), { duration: 280, approach: 200 }),
    type('pixel', b('name-text'), { cps: 16, approach: 90 }),
    recolor('pixel', b('name'), 'background-color', RED, { from: BLANK_BLOCK, approach: 170, pick: 180 }),
    nudge('pixel', b('name'), 10, 0, { approach: 180 }),
    create('pixel', b('cta-dispatch'), { from: 'pop', approach: 260, duration: 90 }),
    type('pixel', b('cta-dispatch-text'), { cps: 56, approach: 70 }),
    type('pixel', b('cta-explore'), { cps: 60, approach: 110 }),
  ];
}

export const buildScript = ({ compact: small = false } = {}) => (small ? compact() : wide());

/**
 * Parts of the hero that sit below the fold on phones. Each is built the first
 * time its trigger scrolls into view.
 */
export function deferred({ compact: small = false } = {}) {
  if (!small) return [];
  return [
    {
      name: 'cards',
      trigger: b('card-1'),
      steps: [
        create('forge', b('card-1'), { duration: 220, approach: 260 }),
        type('forge', b('card-1-title'), { cps: 90, approach: 70 }),
        type('forge', b('card-1-copy'), { cps: 320, approach: 50 }),
        create('forge', b('card-1-tag'), { from: 'pop', approach: 90, duration: 50 }),
        type('forge', b('card-1-tag'), { cps: 80, approach: 40 }),
        duplicate('forge', b('card-1'), 2, { into: [b('card-2'), b('card-3')], approach: 120, duration: 260, stagger: 100 }),
        signal('forge', 'copies'),
        waitFor('pixel', 'copies'),
        type('pixel', b('card-2-tag'), { cps: 80, approach: 80 }),
        type('pixel', b('card-2-title'), { cps: 110, approach: 50 }),
        type('pixel', b('card-2-copy'), { cps: 320, approach: 40 }),
        waitFor('scout', 'copies'),
        type('scout', b('card-3-tag'), { cps: 80, approach: 120 }),
        type('scout', b('card-3-title'), { cps: 110, approach: 50 }),
        type('scout', b('card-3-copy'), { cps: 320, approach: 40 }),
      ],
    },
    {
      name: 'stats',
      trigger: b('stats'),
      steps: [
        count('pixel', b('stat-builds'), { duration: 480, approach: 280 }),
        count('scout', b('stat-layers'), { duration: 380, approach: 340 }),
        count('forge', b('stat-uptime'), { duration: 440, approach: 320 }),
      ],
    },
  ];
}

/** Everything the hero can build, in any layout. Used to stamp the HTML. */
export const allHeroSteps = () => [
  ...wide(),
  ...compact(),
  ...deferred({ compact: true }).flatMap((part) => part.steps),
];
