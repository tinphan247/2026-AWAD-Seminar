import test from 'node:test';
import assert from 'node:assert/strict';

import { checkDelay, medianLatency, pairSpec, runBatch } from '../batch.mjs';

// Runs a batch where `isUsable(pair)` decides which pairs have both p95 values.
async function simulate(isUsable, options = {}) {
  const calls = [];
  let usable = 0;
  const result = await runBatch({
    runPair: async (spec) => {
      calls.push(spec.pair);
      if (isUsable(spec.pair)) usable += 1;
    },
    countUsablePairs: () => usable,
    ...options,
  });
  return { calls, result };
}

test('odd pairs run WS first and even pairs run WT first', () => {
  assert.deepEqual(pairSpec(1), { pair: 1, dir: 'pair-01', order: ['ws', 'wt'] });
  assert.deepEqual(pairSpec(2).order, ['wt', 'ws']);
  assert.equal(pairSpec(10).dir, 'pair-10');
});

test('runs six pairs when at least five are usable', async () => {
  assert.deepEqual((await simulate(() => true)).result, { pairsRun: 6, usable: 6 });
  assert.deepEqual((await simulate((n) => n !== 3)).result, { pairsRun: 6, usable: 5 });
});

test('adds pairs only until five are usable', async () => {
  const { calls, result } = await simulate((n) => n > 2);
  assert.deepEqual(calls, [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(result, { pairsRun: 7, usable: 5 });
});

test('stops at ten pairs', async () => {
  assert.deepEqual((await simulate(() => false)).result, { pairsRun: 10, usable: 0 });
});

test('a pilot runs one pair', async () => {
  assert.deepEqual((await simulate(() => true, { target: 1, minimum: 1, maximum: 1 })).calls, [1]);
});

test('a measurement error stops the batch', async () => {
  const calls = [];
  await assert.rejects(runBatch({
    runPair: async ({ pair }) => {
      calls.push(pair);
      if (pair === 3) throw new Error('clock_drift_exceeds_2ms');
    },
    countUsablePairs: () => calls.length,
  }), /clock_drift/);
  assert.deepEqual(calls, [1, 2, 3]);
});

test('the added delay must be between 90 and 110 ms', () => {
  assert.equal(checkDelay(1, 91), true);
  assert.equal(checkDelay(1, 111), true);
  assert.equal(checkDelay(0, 89.9), false);
  assert.equal(checkDelay(0, 110.1), false);
  assert.equal(checkDelay(0, null), false);
});

test('median latency corrects the clock offset and ignores invalid receipts', () => {
  const samples = [{ c0: 0, s1: 500.25, s2: 500.25, c3: 0.5 }];
  const latency = medianLatency({
    clock: { before: samples, after: samples },
    clientRecords: [{ id: 0, send_ms: 10 }, { id: 1, send_ms: 20 }, { id: 2, send_ms: 30 }],
    serverRecords: [
      { id: 1, recv_ms: 523, valid: true },
      { id: 0, recv_ms: 511, valid: true },
      { id: 2, recv_ms: 999, valid: false },
    ],
  });
  assert.equal(latency, 2);
});
