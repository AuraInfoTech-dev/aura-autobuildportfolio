import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allSteps, renderPage } from '../scripts/site-markup.mjs';
import { agents } from '../src/agents/script.js';
import { validateSteps } from '../src/agents/engine.js';
import { allSectionSteps, fit, sectionScripts } from '../src/agents/sections.js';
import { collectModes, referencedIds } from '../src/agents/steps.js';
import { diagramSvg, layout } from '../src/effects/diagram.js';
import projects from '../src/data/projects.json' with { type: 'json' };
import timeline from '../src/data/timeline.json' with { type: 'json' };

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
// The stamped <style> block mentions every id again; only the markup counts.
const page = renderPage(html).replace(/<style[\s\S]*?<\/style>/g, '');
const scripts = sectionScripts();
const count = (needle) => page.split(needle).length - 1;

test('no section script can deadlock, and each uses one or two agents on the cast', () => {
  for (const { name, steps } of scripts) {
    assert.deepEqual(validateSteps(steps), [], name);
    const who = new Set(steps.map((s) => s.agent));
    assert.ok(who.size >= 1 && who.size <= 2, `${name}: ${[...who]}`);
    for (const agent of who) assert.ok(agent in agents, `${name}: ${agent}`);
  }
});

test('sections vary the technique instead of repeating one', () => {
  const ops = scripts.map(({ steps }) => [...new Set(steps.map((s) => s.op))].sort().join('+'));
  assert.ok(new Set(ops).size >= 5, ops.join(' | '));
  const all = new Set(allSectionSteps().map((s) => s.op));
  for (const op of ['type', 'create', 'recolor', 'nudge', 'stroke']) assert.ok(all.has(op), op);
});

test('every section target and trigger is in the page exactly once, in its own section', () => {
  for (const { name, scope, trigger, steps } of scripts) {
    const id = scope.slice(1);
    const section = page.slice(page.indexOf(`id="${id}"`));
    const end = section.indexOf('</section>');
    const body = section.slice(0, end);
    assert.equal(count(`id="${id}"`), 1, `${name}: the section`);
    for (const target of referencedIds(steps)) {
      assert.equal(count(`data-b="${target}"`), 1, `${name}: ${target} appears once`);
      assert.ok(body.includes(`data-b="${target}"`), `${name}: ${target} is inside #${id}`);
    }
    assert.ok(body.includes(trigger.slice(1, -1)) || body.includes(trigger.replace(/^\[data-b="|"\]$/g, '')), `${name}: trigger ${trigger}`);
  }
});

test('the page stamps each section target with the modes its script builds', () => {
  const modes = collectModes(allSteps());
  assert.ok(modes.size > collectModes(allSectionSteps()).size);
  for (const [id, set] of collectModes(allSectionSteps())) {
    assert.ok(page.includes(`data-b="${id}" data-build="${[...modes.get(id)].join(' ')}"`), `${id}: ${[...set]}`);
  }
});

test('a script is moved onto the agents that are on stage, parallel tracks staying parallel', () => {
  const steps = scripts.find((s) => s.name === 'architecture').steps; // scout + router
  const fitted = fit(steps, ['scout', 'forge', 'pixel']);
  assert.deepEqual([...new Set(fitted.map((s) => s.agent))].sort(), ['forge', 'scout']);
  assert.deepEqual(fit(steps, Object.keys(agents)), steps, 'a full cast changes nothing');
  assert.deepEqual(validateSteps(fitted), []);
  for (const { steps: s } of scripts) assert.deepEqual(validateSteps(fit(s, ['scout', 'forge', 'pixel'])), []);
});

test('the six flagships and nine timeline entries are in the page without JavaScript', () => {
  assert.equal(projects.length, 6);
  for (const p of projects) {
    assert.ok(page.includes(p.title), p.title);
    assert.ok(page.includes(`data-project="${p.id}"`), p.id);
  }
  assert.equal(timeline.length, 9);
  assert.equal(timeline.filter((t) => t.now).length, 1);
  assert.equal(count('class="tl__item'), 9);
});

test('the flagship diagrams are seeded: same project, same drawing, every time', () => {
  for (const p of projects) {
    assert.equal(diagramSvg(p), diagramSvg(p), p.id);
    const nodes = layout(p);
    assert.equal(nodes.length, p.nodes.length, p.id);
    for (const n of nodes) assert.ok(n.x >= 0 && n.y >= 0 && n.x <= 360 && n.y <= 204, `${p.id} ${n.x},${n.y}`);
  }
  assert.notEqual(diagramSvg(projects[0]), diagramSvg(projects[1]));
});

test('each flagship row carries its own diagram in the HTML', () => {
  assert.equal(count('class="row__diagram"'), 6);
  assert.equal(count('class="arch__item"'), 7);
});
