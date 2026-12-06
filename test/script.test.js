import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { renderPage, stamp } from '../scripts/site-markup.mjs';
import { validateSteps } from '../src/agents/engine.js';
import { agents, allHeroSteps, buildScript, compactCast, deferred } from '../src/agents/script.js';
import { b, collectModes, referencedIds, type } from '../src/agents/steps.js';
import { listCharacters, typingSchedule } from '../src/agents/typer.js';
import { rng } from '../src/agents/math.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const used = (steps) => [...new Set(steps.map((s) => s.agent))].sort();
const lists = {
  wide: buildScript(),
  compact: buildScript({ compact: true }),
  ...Object.fromEntries(deferred({ compact: true }).map((p) => [p.name, p.steps])),
};

test('no script can deadlock', () => {
  for (const [name, steps] of Object.entries(lists)) assert.deepEqual(validateSteps(steps), [], name);
});

test('desktop uses all five agents, phones only their three', () => {
  assert.deepEqual(used(lists.wide), Object.keys(agents).sort());
  assert.deepEqual(used(lists.compact), [...compactCast].sort());
  for (const part of deferred({ compact: true })) for (const agent of used(part.steps)) assert.ok(compactCast.includes(agent), agent);
  assert.deepEqual(deferred({ compact: false }), []);
});

test('every script target is in the page exactly once, and gets its unbuilt modes', () => {
  const page = renderPage(html);
  const modes = collectModes(allHeroSteps());
  for (const id of referencedIds(allHeroSteps())) {
    const found = page.match(new RegExp(`\\sdata-b="${id}"`, 'g')) ?? [];
    assert.equal(found.length, 1, id);
    if (modes.has(id)) assert.ok(page.includes(`data-b="${id}" data-build="${[...modes.get(id)].join(' ')}"`), id);
  }
});

test('the markup step ignores selectors inside style tags, and reports a missing target', () => {
  const steps = [type('pixel', b('x'))];
  const out = stamp('<style>[data-b="x"]{}</style><p data-b="x">hi</p>', steps);
  assert.equal(out, '<style>[data-b="x"]{}</style><p data-b="x" data-build="type">hi</p>');
  assert.throws(() => stamp('<p>nothing</p>', steps), /"x" appears 0 times/);
});

test('every typed element holds its text in the HTML', () => {
  const page = renderPage(html);
  for (const s of allHeroSteps().filter((step) => step.op === 'type')) {
    const id = /data-b="([^"]+)"/.exec(s.target)[1];
    const text = new RegExp(`\\sdata-b="${id}"[^>]*>([\\s\\S]*?)</`).exec(page)?.[1] ?? '';
    assert.ok(text.replace(/<[^>]*>/g, '').trim().length > 0, id);
  }
});

test('the hero copy matches the brief', () => {
  for (const line of [
    "Hello, I'm",
    'SYSTEM ARCHITECT &amp; AUTONOMOUS OPERATOR',
    'INITIATE DISPATCH →',
    'EXPLORE ARCHITECTURE',
    'Local-first agent runtime with multi-provider model routing. Zero cloud lock-in.',
    "Agent swarm that rebuilt a retail platform's checkout in 9 days.",
    'Deterministic execution engine for real-time agents.',
    'UPTIME (LAST 90 DAYS)',
  ]) {
    assert.ok(html.includes(line), line);
  }
});

test('collapsed whitespace is skipped when typing', () => {
  const chars = listCharacters(['\n  Hi ', ' there\n ']);
  assert.equal(chars.filter((c) => !c.skip).map((c) => c.ch).join(''), 'Hi there');
});

test('typing runs forwards at roughly the asked speed', () => {
  const chars = listCharacters(['the quick brown fox jumps over the lazy dog, twice. then again']);
  const times = typingSchedule(chars, 30, rng(3));
  assert.equal(times.length, chars.length);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] >= times[i - 1]);
  const rate = (chars.length / times.at(-1)) * 1000;
  assert.ok(rate > 22 && rate < 33, `${rate.toFixed(1)} cps`);
});
