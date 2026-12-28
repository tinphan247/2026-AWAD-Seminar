import test from 'node:test';
import assert from 'node:assert/strict';

import { toRunFiles } from '../records.mjs';

const COUNT = 1000;
const meta = {
  batchId: 'unit-test', kind: 'test', pair: 2, protocol: 'wt', orderInPair: 1,
  observedProtocol: 'webtransport/h3', count: COUNT,
};
const clockSamples = (start) => Array.from({ length: 20 }, (_, i) => (
  { c0: start + i, s1: start + i + 500.2, s2: start + i + 500.3, c3: start + i + 0.6 }));

function makeRaw(overrides = {}) {
  return {
    payloadSha256: 'abc', before: clockSamples(10), after: clockSamples(16000),
    openMs: 100, readyMs: 250, setupError: null, t0Ms: 350,
    records: Array.from({ length: COUNT }, (_, id) => (
      { id, due_ms: 350 + id * 10, send_ms: 350.5 + id * 10, status: 'sent', error: null, in_flight: 1 })),
    cutoffMs: 15340.5, disconnectReason: null, maxInFlight: 4, maxBufferedAmount: null,
    ...overrides,
  };
}

test('a normal run follows the log schema', () => {
  const { run, clientRecords } = toRunFiles(makeRaw(), meta);
  assert.deepEqual(run, {
    batch_id: 'unit-test', kind: 'test', pair: 2, protocol: 'wt', order_in_pair: 1,
    observed_protocol: 'webtransport/h3', payload_sha256: 'abc',
    open_ms: 100, ready_ms: 250, setup_ok: true, setup_error: null,
    t0_ms: 350, last_send_ms: 10340.5, cutoff_client_ms: 15340.5,
    disconnected_early: false, disconnect_reason: null, status: 'ok', error: null,
    max_in_flight: 4, max_buffered_amount: null,
  });
  assert.equal(clientRecords.length, COUNT);
  assert.equal(clientRecords[7].in_flight, 1);
});

test('a failed setup still produces every client row', () => {
  const { run, clientRecords } = toRunFiles(makeRaw({
    readyMs: null, setupError: 'setup_timeout', t0Ms: null, records: [], cutoffMs: null,
  }), meta);
  assert.equal(run.status, 'setup_failed');
  assert.equal(run.setup_ok, false);
  assert.equal(run.setup_error, 'setup_timeout');
  for (const key of ['ready_ms', 't0_ms', 'last_send_ms', 'cutoff_client_ms']) assert.equal(run[key], null, key);
  assert.equal(clientRecords.length, COUNT);
  assert.deepEqual(clientRecords[999], { id: 999, due_ms: null, send_ms: null, status: 'not_sent', error: 'setup_failed' });
});

test('a dropped connection is interrupted and keeps every row', () => {
  const raw = makeRaw({ disconnectReason: 'closed:1006' });
  for (const row of raw.records.slice(600)) Object.assign(row, { send_ms: null, status: 'not_sent', error: 'connection_closed' });
  const { run, clientRecords } = toRunFiles(raw, meta);
  assert.equal(run.status, 'interrupted');
  assert.equal(run.disconnected_early, true);
  assert.equal(run.disconnect_reason, 'closed:1006');
  assert.equal(run.last_send_ms, 350.5 + 599 * 10);
  assert.equal(clientRecords.length, COUNT);
});

test('a connection dropped before the first send has no last send', () => {
  const raw = makeRaw({ disconnectReason: 'closed:1006', cutoffMs: null });
  for (const row of raw.records) Object.assign(row, { send_ms: null, status: 'not_sent', error: 'connection_closed' });
  assert.equal(toRunFiles(raw, meta).run.last_send_ms, null);
});

test('clock samples are kept unchanged', () => {
  const { clock } = toRunFiles(makeRaw(), meta);
  assert.deepEqual(clock, { before: clockSamples(10), after: clockSamples(16000) });
});
