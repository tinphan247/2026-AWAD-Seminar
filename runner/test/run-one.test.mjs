import test from 'node:test';
import assert from 'node:assert/strict';

import { checkRun, observedProtocol } from '../run-one.mjs';

const samples = (offset) => Array.from({ length: 20 }, (_, i) => (
  { c0: i, s1: i + offset + 0.3, s2: i + offset + 0.4, c3: i + 0.7 }));

const snapshot = (sent, dropped = 0) => [
  'qdisc prio 1: root refcnt 2 bands 3',
  ` Sent 999 bytes ${sent + 5} pkt (dropped 0, overlimits 0 requeues 0)`,
  'qdisc netem 20: parent 1:2 limit 1000 delay 100ms loss 2%',
  ` Sent 500 bytes ${sent} pkt (dropped ${dropped}, overlimits 0 requeues 0)`,
].join('\n');
const network = (before, after) => `=== BEFORE ===\n${snapshot(before)}\n=== AFTER ===\n${snapshot(after)}\n`;
const receipt = (id, streamId) => ({ id, recv_ms: 600 + id, bytes: 100, valid: true, error: null, stream_id: streamId });

function input(overrides = {}) {
  return {
    run: { protocol: 'wt', setup_ok: true, status: 'ok', payload_sha256: 'abc', observed_protocol: 'webtransport/h3' },
    clock: { before: samples(500), after: samples(500) },
    serverRecords: [receipt(0, 2), receipt(1, 6)],
    networkText: network(0, 40),
    mode: 'loss',
    expectedSha256: 'abc',
    ...overrides,
  };
}
const withRun = (changes) => input({ run: { ...input().run, ...changes } });

test('a valid run has no errors', () => assert.deepEqual(checkRun(input()), []));

test('detects a different payload', () => {
  assert.deepEqual(checkRun(withRun({ payload_sha256: 'other' })), ['payload_hash_mismatch']);
});

test('detects clock drift above 2 ms', () => {
  const errors = checkRun(input({ clock: { before: samples(500), after: samples(503) } }));
  assert.ok(errors.includes('clock_drift_exceeds_2ms'), String(errors));
});

test('requires traffic through netem only when netem is on', () => {
  assert.deepEqual(checkRun(input({ networkText: network(40, 40) })), ['netem_not_traversed']);
  assert.deepEqual(checkRun(input({ networkText: network(40, 40), mode: 'off' })), []);
});

test('packets dropped by netem also count as traffic', () => {
  const networkText = `=== BEFORE ===\n${snapshot(0)}\n=== AFTER ===\n${snapshot(0, 8)}\n`;
  assert.deepEqual(checkRun(input({ networkText })), []);
});

test('requires the server to confirm the protocol', () => {
  assert.deepEqual(checkRun(withRun({ observed_protocol: null })), ['protocol_not_confirmed']);
});

test('detects two WebTransport IDs on one stream', () => {
  assert.deepEqual(checkRun(input({ serverRecords: [receipt(0, 2), receipt(1, 2)] })), ['wt_stream_reused']);
});

test('a failed setup is a result, not a measurement error', () => {
  assert.deepEqual(checkRun({
    ...withRun({ setup_ok: false, status: 'setup_failed', observed_protocol: null }), serverRecords: [],
  }), []);
});

test('reads the negotiated protocol from the server output', () => {
  assert.equal(observedProtocol('2026/12/20 07:44:16 ws HTTP/1.1 TLS=304\n'), 'websocket/http1.1');
  assert.equal(observedProtocol('2026/12/20 07:44:24 wt HTTP/3 TLS=304\n'), 'webtransport/h3');
  assert.equal(observedProtocol('2026/12/20 07:44:24 wt upgrade: failed\n'), null);
});
