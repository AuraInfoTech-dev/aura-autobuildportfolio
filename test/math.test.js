import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arc, overshootEase, moveDuration, rng } from '../src/agents/math.js';

test('overshootEase starts at 0, ends at 1 and runs past by about the amount asked', () => {
  for (const amount of [0.004, 0.02, 0.08]) {
    const ease = overshootEase(amount);
    assert.equal(ease(0).toFixed(6), '0.000000');
    assert.equal(ease(1), 1);
    let peak = 0;
    for (let t = 0; t <= 1; t += 0.001) peak = Math.max(peak, ease(t));
    assert.ok(Math.abs(peak - 1 - amount) < amount * 0.05 + 1e-4, `peak ${peak - 1} vs ${amount}`);
  }
});

test('arc ends exactly on its endpoints and bends to one side', () => {
  const path = arc({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.2);
  assert.deepEqual(path(0), { x: 0, y: 0 });
  assert.deepEqual(path(1), { x: 100, y: 0 });
  assert.equal(path(0.5).y, 10);
});

test('moveDuration grows with distance inside human limits', () => {
  assert.ok(moveDuration(0) >= 180);
  assert.ok(moveDuration(500) > moveDuration(100));
  assert.ok(moveDuration(5000) <= 620);
});

test('rng is deterministic per seed', () => {
  const a = rng(7);
  const b = rng(7);
  const run = (r) => Array.from({ length: 5 }, r);
  assert.deepEqual(run(a), run(b));
  assert.ok(run(rng(8))[0] !== run(rng(7))[0]);
});
