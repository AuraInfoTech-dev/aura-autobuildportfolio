// Mini-builds: when a section first scrolls into view, one or two agents build it
// in under 1.5 s. Same step vocabulary as script.js, same rule: everything is
// already in its final place and the agents only reveal it.
//
// Each entry names its section (`scope`), the element whose arrival starts the
// show (`trigger`) and the steps. Agents that are not on stage (phones have
// three) are swapped for ones that are by fit() below.

import { b, create, nudge, recolor, stroke, type, wait } from './steps.js';

const RED = '#E5383B';
const BLANK = '#2e2e37';

const NODES = ['planner', 'worker-a', 'worker-b', 'worker-c', 'tools', 'memory', 'evaluator'];

export function sectionScripts() {
  return [
    {
      name: 'about',
      scope: '#about',
      trigger: b('about-title'),
      steps: [
        type('scout', b('about-quote'), { cps: 62, approach: 260 }),
        create('pixel', b('about-facts'), { duration: 380, approach: 240 }),
        recolor('pixel', b('about-pill'), 'background-color', RED, { from: BLANK, approach: 120, pick: 160 }),
      ],
    },
    {
      name: 'flagships',
      scope: '#flagships',
      trigger: b('flag-title'),
      steps: [
        type('lint', b('flag-title'), { cps: 40, approach: 240 }),
        create('forge', b('flag-list'), { duration: 620, approach: 260 }),
      ],
    },
    {
      name: 'architecture',
      scope: '#architecture',
      trigger: b('arch-title'),
      steps: [
        ...NODES.map((id, i) => create('scout', b(`node-${id}`), { from: 'pop', approach: i ? 100 : 220, duration: 50 })),
        wait('router', 160),
        stroke('router', b('arch-edges'), { each: 240, stagger: 70, approach: 160 }),
      ],
    },
    {
      name: 'lab',
      scope: '#lab',
      trigger: b('lab-title'),
      steps: [
        create('lint', b('lab-term'), { duration: 340, approach: 200 }),
        type('lint', b('lab-cmd'), { cps: 85, approach: 110 }),
      ],
    },
    {
      name: 'timeline',
      scope: '#timeline',
      trigger: b('tl-title'),
      steps: [
        type('scout', b('tl-title'), { cps: 45, approach: 240 }),
        create('pixel', b('tl-start'), { from: 'pop', approach: 300, duration: 120 }),
      ],
    },
    {
      name: 'stack',
      scope: '#stack',
      trigger: b('stack-title'),
      steps: [
        type('pixel', b('stack-title'), { cps: 42, approach: 240 }),
        create('forge', b('stack-grid'), { duration: 480, approach: 260 }),
        nudge('forge', b('stack-marquee'), 20, 0, { approach: 160, duration: 260 }),
      ],
    },
    {
      name: 'contact',
      scope: '#contact',
      trigger: b('contact-title'),
      steps: [
        create('pixel', b('contact-title'), { duration: 620, approach: 300 }),
        create('router', b('contact-mail'), { from: 'pop', approach: 250, duration: 100 }),
        create('router', b('contact-form'), { duration: 480, approach: 160 }),
      ],
    },
  ];
}

/** Every step of every section, to stamp the page. */
export const allSectionSteps = () => sectionScripts().flatMap((s) => s.steps);

/**
 * Put a script on the agents that are on stage. A missing agent is replaced by
 * one the script does not use already, so two parallel tracks stay parallel.
 */
export function fit(steps, roster) {
  const used = new Set(steps.map((s) => s.agent));
  const missing = [...used].filter((a) => !roster.includes(a));
  if (!missing.length) return steps;
  const free = roster.filter((a) => !used.has(a));
  const swap = new Map(missing.map((a, i) => [a, free[i % free.length] ?? roster[0]]));
  return steps.map((s) => (swap.has(s.agent) ? { ...s, agent: swap.get(s.agent) } : s));
}
