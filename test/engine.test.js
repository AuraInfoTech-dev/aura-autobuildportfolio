import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRun, validateSteps, groupTracks } from '../src/agents/engine.js';
import { wait, signal, waitFor } from '../src/agents/steps.js';
import { advance, settle } from './helpers.js';

const work = (agent, name, ms) => ({ op: 'work', agent, name, ms });

function recorder() {
  const log = [];
  const ops = {
    async work(ctx, s) {
      log.push(`start ${s.name} @${Math.round(ctx.time)}`);
      await ctx.sleep(s.ms);
      log.push(`end ${s.name} @${Math.round(ctx.time)}`);
    },
  };
  return { log, ops };
}

test('steps of one agent run in order, different agents in parallel', async () => {
  const { log, ops } = recorder();
  const run = createRun([work('a', 'a1', 100), work('b', 'b1', 40), work('a', 'a2', 20)], { ops });
  run.start();
  await settle();
  assert.deepEqual(log, ['start a1 @0', 'start b1 @0']);
  await advance(run, 200);
  assert.deepEqual(log, ['start a1 @0', 'start b1 @0', 'end b1 @40', 'end a1 @100', 'start a2 @100', 'end a2 @120']);
  assert.equal(run.finished, true);
  assert.equal(await run.done, 'done');
});

test('a track keeps an exact timeline however coarse the frames are', async () => {
  const { ops } = recorder();
  const steps = Array.from({ length: 20 }, (_, i) => work('a', `s${i}`, 33));
  const run = createRun(steps, { ops });
  run.start();
  await advance(run, 1200, 100);
  assert.equal(run.finished, true);
  assert.equal(run.duration, 660); // 20 × 33, no per-step frame rounding added
});

test('tween reports progress from 0 to exactly 1', async () => {
  const seen = [];
  const run = createRun([{ op: 'fade', agent: 'a' }], {
    ops: { fade: (ctx) => ctx.tween(100, (p) => seen.push(p)) },
  });
  run.start();
  await advance(run, 160, 30);
  assert.ok(seen.length >= 3);
  assert.deepEqual([...seen].sort((x, y) => x - y), seen, 'never goes backwards');
  assert.equal(seen.at(-1), 1);
});

test('waitFor holds a track until another signals, and lines the clocks up', async () => {
  const { log, ops } = recorder();
  const run = createRun(
    [waitFor('b', 'ready'), work('b', 'after', 10), work('a', 'first', 80), signal('a', 'ready'), wait('a', 5)],
    { ops },
  );
  run.start();
  await advance(run, 60);
  assert.ok(!log.some((l) => l.startsWith('start after')));
  await advance(run, 100);
  assert.ok(log.includes('start after @80'));
  assert.equal(await run.done, 'done');
});

test('operations counts real ops only', async () => {
  const { ops } = recorder();
  const run = createRun([work('a', 'x', 1), wait('a', 1), signal('a', 's'), waitFor('b', 's'), work('b', 'y', 1)], { ops });
  run.start();
  await advance(run, 50);
  assert.equal(run.operations, 2);
});

test('cancel settles everything at once and nothing else runs', async () => {
  const { log, ops } = recorder();
  const run = createRun([work('a', 'a1', 500), work('a', 'a2', 10), waitFor('b', 'never-in-time'), signal('c', 'never-in-time')], {
    ops,
  });
  run.start();
  await advance(run, 50);
  run.cancel();
  assert.equal(await run.done, 'cancelled');
  await advance(run, 1000);
  assert.ok(!log.includes('start a2 @500'));
  assert.equal(run.finished, false);
});

test('a failing step is reported and the track carries on', async () => {
  const errors = [];
  const { log, ops } = recorder();
  const run = createRun([{ op: 'boom', agent: 'a' }, { op: 'nonsense', agent: 'a' }, work('a', 'next', 5)], {
    ops: { ...ops, boom: async () => { throw new Error('boom'); } },
    onError: (error) => errors.push(error.message),
  });
  run.start();
  await advance(run, 50);
  assert.deepEqual(errors, ['boom', 'unknown op "nonsense"']);
  assert.ok(log.includes('end next @5'));
  assert.equal(await run.done, 'done');
});

test('validateSteps catches waits that can never end', () => {
  assert.deepEqual(validateSteps([signal('a', 'x'), waitFor('b', 'x')]), []);
  assert.equal(validateSteps([waitFor('b', 'missing')]).length, 1);
  const deadlock = [waitFor('a', 'one'), signal('a', 'two'), waitFor('b', 'two'), signal('b', 'one')];
  assert.equal(validateSteps(deadlock).length, 2);
});

test('groupTracks keeps order within an agent', () => {
  const tracks = groupTracks([work('a', '1', 0), work('b', '2', 0), work('a', '3', 0)]);
  assert.deepEqual([...tracks.keys()], ['a', 'b']);
  assert.deepEqual(tracks.get('a').map((s) => s.name), ['1', '3']);
});
