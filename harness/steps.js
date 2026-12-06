// Dev-only bench: runs one step type at a time on small fixtures, so each can be
// checked on its own before it takes part in a whole build.
// Open /harness/steps.html?case=type with `npm run dev`, or run `npm run check:steps`.

import { frame } from 'motion';
import wordmark from '../src/assets/wordmark.json';
import { createOverlay } from '../src/agents/overlay.js';
import { createStage } from '../src/agents/stage.js';
import * as s from '../src/agents/steps.js';
import { wordmarkMarkup } from '../src/effects/wordmark.js';

const { b } = s;

const agents = {
  pixel: { color: '#FF6B9A', enter: ['left', 0.3] },
  forge: { color: '#FFD43B', enter: ['top', 0.2] },
  scout: { color: '#22D3EE', enter: ['top', 0.8] },
  lint: { color: '#A78BFA', enter: ['bottom', 0.3] },
  router: { color: '#34D399', enter: ['right', 0.6] },
};

export const cases = {
  move: [s.move('scout', b('h-move'), { duration: 500, at: [0.5, 0.5] })],
  select: [s.select('forge', b('h-select'), { duration: 400 })],
  type: [s.type('lint', b('h-type'), { cps: 60 })],
  create: [s.create('forge', b('h-create'), { duration: 450 })],
  pop: [s.create('pixel', b('h-pop'), { from: 'pop' })],
  fill: [s.fill('router', b('h-fill'))],
  duplicate: [
    s.duplicate('forge', b('h-card-1'), 2, { into: [b('h-card-2'), b('h-card-3')], duration: 420, stagger: 200 }),
    s.wait('forge', 300),
    s.type('pixel', b('h-card-2-title'), { cps: 40 }),
    s.waitFor('pixel', 'never'), // replaced below
  ],
  nudge: [s.nudge('scout', b('h-nudge'), 14, -10)],
  recolor: [s.recolor('pixel', b('h-recolor'), 'background-color', '#E5383B', { from: '#2b2b33' })],
  stroke: [s.stroke('forge', b('h-stroke'), { stagger: 130, each: 400 })],
  count: [s.count('router', b('h-count'), { duration: 700 })],
  sync: [
    s.waitFor('lint', 'moved'),
    s.create('lint', b('h-pop'), { from: 'pop' }),
    s.move('scout', b('h-move'), { duration: 300 }),
    s.signal('scout', 'moved'),
    s.scatter('scout', { duration: 300 }),
  ],
};
cases.duplicate = [
  s.duplicate('forge', b('h-card-1'), 2, { into: [b('h-card-2'), b('h-card-3')], duration: 420, stagger: 200 }),
  s.signal('forge', 'copied'),
  s.waitFor('pixel', 'copied'),
  s.type('pixel', b('h-card-2-tag'), { cps: 24 }),
  s.type('pixel', b('h-card-2-title'), { cps: 36 }),
];

document.getElementById('h-stroke').innerHTML = wordmarkMarkup(wordmark, 'h-wm');

const style = document.createElement('style');
style.textContent = s.unbuiltRules(Object.values(cases).flat());
document.head.appendChild(style);

const overlay = createOverlay();
const log = [];
const stage = createStage({ overlay, agents, onLog: (agent, text) => log.push(`${agent} → ${text}`) });
stage.arm(Object.values(cases).flat());
document.querySelector('.bench').classList.add('is-armed');
frame.update(({ delta }) => stage.tick(delta), true);

let current = null;
const harness = {
  cases: Object.keys(cases),
  log,
  stage,
  start(name) {
    for (const agent of new Set(cases[name].map((x) => x.agent))) stage.stationOffscreen(agent);
    current = stage.start(cases[name]);
    return true;
  },
  get time() {
    return current?.run.time ?? 0;
  },
  get duration() {
    return current?.run.duration ?? 0;
  },
  get finished() {
    return current?.run.finished ?? false;
  },
  leftovers: () => current.leftovers(),
  skip: () => current.finish(),
};
window.harness = harness;

const bar = document.getElementById('bar');
for (const name of harness.cases) {
  const button = document.createElement('button');
  button.textContent = name;
  button.addEventListener('click', () => harness.start(name));
  bar.appendChild(button);
}
const reload = document.createElement('button');
reload.textContent = 'reset';
reload.addEventListener('click', () => location.reload());
bar.appendChild(reload);
