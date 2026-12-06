import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../src/agents/steps.js';

const { b } = s;

test('b() and idOf() round-trip, other targets have no id', () => {
  assert.equal(b('nav-about'), '[data-b="nav-about"]');
  assert.equal(s.idOf(b('nav-about')), 'nav-about');
  assert.equal(s.idOf('.card'), null);
  assert.equal(s.idOf({ vx: 0.5, vy: 0.5 }), null);
});

test('constructors match the brief signatures', () => {
  const t = s.type('pixel', b('name'), 'NOOR.', { cps: 14 });
  assert.deepEqual([t.op, t.agent, t.target, t.text, t.cps], ['type', 'pixel', b('name'), 'NOOR.', 14]);
  const t2 = s.type('pixel', b('name'), { cps: 20 });
  assert.equal(t2.text, undefined);
  assert.equal(t2.cps, 20);
  assert.equal(s.create('lint', b('tag')).from, 'drag');
  assert.equal(s.create('lint', b('tag'), { from: 'pop' }).from, 'pop');
  const d = s.duplicate('forge', b('card-1'), 2, { into: [b('card-2'), b('card-3')] });
  assert.equal(d.count, 2);
  const n = s.nudge('scout', b('name'), 8, -4);
  assert.deepEqual([n.dx, n.dy], [8, -4]);
  const r = s.recolor('pixel', b('name'), 'background-color', '#E5383B', { from: '#333' });
  assert.deepEqual([r.prop, r.value, r.from], ['background-color', '#E5383B', '#333']);
  assert.deepEqual(s.wait('a', 90), { op: 'wait', agent: 'a', ms: 90 });
});

test('collectModes unions modes across scripts', () => {
  const modes = s.collectModes(
    [s.create('a', b('name')), s.type('a', b('name-text')), s.recolor('a', b('name'), 'color', 'red')],
    [s.duplicate('a', b('card-1'), 1, { into: [b('card-2')] }), s.select('a', b('name'))],
  );
  assert.deepEqual([...modes.get('name')].sort(), ['create', 'recolor']);
  assert.deepEqual([...modes.get('name-text')], ['type']);
  assert.deepEqual([...modes.get('card-2')], ['dup']);
  assert.equal(modes.has('card-1'), false, 'the original of a duplicate is not hidden by it');
});

test('collectModes rejects targets without a build id', () => {
  assert.throws(() => s.collectModes([s.create('a', '.card')]), /needs a b\('id'\) target/);
});

test('unbuiltRules holds the before-look of recolor and nudge', () => {
  const css = s.unbuiltRules([
    s.recolor('a', b('name'), 'background-color', '#E5383B', { from: '#2c2c33' }),
    s.nudge('a', b('name'), 8, -4),
  ]);
  assert.match(css, /\.is-unbuilt \[data-b="name"\]:not\(\.b-recolor\)\{background-color:#2c2c33 !important\}/);
  assert.match(css, /\.is-unbuilt \[data-b="name"\]:not\(\.b-nudge\)\{translate:-8px 4px\}/);
});

test('referencedIds includes duplicate destinations and pointed-at targets', () => {
  const ids = s.referencedIds([s.move('a', b('x')), s.duplicate('a', b('y'), 1, { into: [b('z')] }), s.scatter('a')]);
  assert.deepEqual([...ids].sort(), ['x', 'y', 'z']);
});
