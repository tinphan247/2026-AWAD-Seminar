import test from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildMessageBuffer,
  verifyMessageBuffer,
  computePayloadSha256,
  MESSAGE_COUNT,
  PAYLOAD_BYTES,
} from '../payload.mjs';
import {
  percentileCeil,
  computeMedian,
  analyzeClock,
  parseNetworkTxt,
  analyzeRunData,
  aggregatePairs,
} from '../metrics.mjs';
import { analyzeBatchDir } from '../analyze.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = join(__dirname, '..', '..', 'fixtures', 'spec-example-1000');

function makeValidClock(offsetBefore = 1000, offsetAfter = 1000, rtt = 0.6) {
  const sample = (c0, offset) => ({
    c0,
    s1: c0 + offset + rtt / 2,
    s2: c0 + offset + rtt / 2 + 0.1,
    c3: c0 + rtt + 0.1,
  });
  return {
    before: [sample(100, offsetBefore), sample(110, offsetBefore)],
    after: [sample(20000, offsetAfter), sample(20010, offsetAfter)],
  };
}

function makeBaseRun(overrides = {}) {
  return {
    batch_id: 'unit-test',
    kind: 'test',
    pair: 1,
    protocol: 'ws',
    order_in_pair: 1,
    observed_protocol: 'websocket/http1.1',
    open_ms: 100,
    ready_ms: 250,
    setup_ok: true,
    setup_error: null,
    t0_ms: 350,
    last_send_ms: 10340,
    cutoff_client_ms: 15340,
    disconnected_early: false,
    disconnect_reason: null,
    status: 'ok',
    error: null,
    ...overrides,
  };
}

function makeClientRecords(count = MESSAGE_COUNT, t0 = 350, jitterFn = () => 0) {
  const recs = [];
  for (let id = 0; id < count; id += 1) {
    const dueMs = t0 + id * 10;
    recs.push({
      id,
      due_ms: dueMs,
      send_ms: dueMs + jitterFn(id),
      status: 'sent',
      error: null,
    });
  }
  return recs;
}

test('payload: 100-byte layout, verification, and canonical SHA-256', () => {
  const buf0 = buildMessageBuffer(0);
  assert.equal(buf0.length, PAYLOAD_BYTES);
  assert.equal(buf0.readUInt32BE(0), 0);
  assert.equal(buf0[4], 0);
  assert.equal(buf0[99], 95);
  assert.deepEqual(verifyMessageBuffer(buf0), { valid: true, id: 0, error: null });

  const buf999 = buildMessageBuffer(999);
  assert.equal(buf999.readUInt32BE(0), 999);
  assert.equal(buf999[4], 999 & 0xff);
  assert.deepEqual(verifyMessageBuffer(buf999), { valid: true, id: 999, error: null });

  // Corrupted payload
  const bad = Buffer.from(buf999);
  bad[50] ^= 0xff;
  assert.deepEqual(verifyMessageBuffer(bad), { valid: false, id: 999, error: 'bad_payload' });

  // Wrong size & short header
  assert.equal(verifyMessageBuffer(Buffer.alloc(3)).error, 'short_header');
  assert.equal(verifyMessageBuffer(Buffer.alloc(99)).error, 'wrong_size');

  // Unknown ID >= 1000
  const buf1000 = buildMessageBuffer(1000);
  assert.deepEqual(verifyMessageBuffer(buf1000), { valid: false, id: 1000, error: 'unknown_id' });

  // Canonical SHA-256 matches documented value
  assert.equal(
    computePayloadSha256(MESSAGE_COUNT),
    '815c03e291fa34415703bcc73d9e2c790032e2887c6b43617c13ea4b6f58fecf',
  );
});

test('SPEC §5 example: 950 on-time, 40 late, 10 missing -> 4% / 1% / 5% and 941st of 990', () => {
  const offset = 1000;
  const clientRecords = makeClientRecords(1000);
  const serverRecords = [];

  // 990 received with distinct latencies:
  // IDs 0..949: 50.0 + id * 0.1 -> 50.0 .. 144.9 (950 on-time)
  // IDs 950..989: 151.0 + (id - 950) -> 151.0 .. 190.0 (40 late)
  // IDs 990..999: missing (10)
  for (let id = 0; id < 990; id += 1) {
    const lat = id < 950 ? 50 + id * 0.1 : 151 + (id - 950);
    serverRecords.push({
      id,
      recv_ms: clientRecords[id].send_ms + offset + lat,
      bytes: 100,
      valid: true,
      error: null,
      stream_id: null,
    });
  }

  const res = analyzeRunData({
    run: makeBaseRun(),
    clock: makeValidClock(offset, offset),
    clientRecords,
    serverRecords,
  });

  assert.equal(res.counts.on_time_o, 950);
  assert.equal(res.counts.late_l, 40);
  assert.equal(res.counts.missing_m, 10);
  assert.equal(res.counts.received_valid_r, 990);
  assert.equal(res.counts.on_time_o + res.counts.late_l + res.counts.missing_m, 1000);

  assert.equal(res.metrics.late_pct, 4);
  assert.equal(res.metrics.missing_pct, 1);
  assert.equal(res.metrics.missed_deadline_pct, 5);

  // ceil(0.95 * 990) = 941st element (1-indexed) -> id = 940 -> 50 + 940 * 0.1 = 144.0
  assert.ok(Math.abs(res.metrics.p95_ms - 144.0) < 1e-9);
});

test('fixture spec-example-1000 reproduces SPEC §5 rates from disk', () => {
  const { summary } = analyzeBatchDir(FIXTURE_DIR, { writeOutputs: false });
  assert.equal(summary.batch_id, 'spec-example-1000');
  assert.equal(summary.kind, 'test');

  const ws = summary.pairs[0].ws;
  assert.equal(ws.counts.on_time_o, 950);
  assert.equal(ws.counts.late_l, 40);
  assert.equal(ws.counts.missing_m, 10);
  assert.equal(ws.metrics.late_pct, 4);
  assert.equal(ws.metrics.missing_pct, 1);
  assert.equal(ws.metrics.missed_deadline_pct, 5);
  assert.equal(ws.metrics.setup_ms, 210);

  const delta = summary.pairs[0].delta_wt_minus_ws;
  assert.equal(delta.late_pct, -1.5);
  assert.equal(delta.missing_pct, -0.5);
  assert.equal(delta.missed_deadline_pct, -2);
  assert.equal(delta.setup_ms, 35);
});

test('boundary latencies: 149.99 ms and 150.00 ms are on-time; 150.01 ms is late', () => {
  const offset = 500;
  const clientRecords = makeClientRecords(3);
  const latencies = [149.99, 150.0, 150.01];
  const serverRecords = latencies.map((lat, id) => ({
    id,
    recv_ms: clientRecords[id].send_ms + offset + lat,
    bytes: 100,
    valid: true,
    error: null,
    stream_id: id * 4,
  }));

  const res = analyzeRunData({
    run: makeBaseRun({ last_send_ms: clientRecords[2].send_ms, cutoff_client_ms: clientRecords[2].send_ms + 5000 }),
    clock: makeValidClock(offset, offset),
    clientRecords,
    serverRecords,
    params: { message_count: 3 },
  });

  assert.equal(res.counts.received_valid_r, 3);
  assert.equal(res.counts.on_time_o, 2); // 149.99 and 150.00
  assert.equal(res.counts.late_l, 1); // 150.01
  assert.equal(res.counts.missing_m, 0);
});

test('duplicate IDs, out-of-order arrival, after-cutoff, and corrupt server records', () => {
  const offset = 1000;
  const clientRecords = makeClientRecords(5);
  const lastSend = clientRecords[4].send_ms; // 390
  const cutoffServer = lastSend + 5000 + offset; // 6390

  const serverRecords = [
    // ID 2 arrives first (out-of-order), latency 110
    { id: 2, recv_ms: clientRecords[2].send_ms + offset + 110, bytes: 100, valid: true, error: null, stream_id: 10 },
    // ID 0 arrives twice: second is earlier (100 ms) than first (160 ms) -> earliest valid (100 ms) wins
    { id: 0, recv_ms: clientRecords[0].send_ms + offset + 160, bytes: 100, valid: true, error: null, stream_id: 2 },
    { id: 0, recv_ms: clientRecords[0].send_ms + offset + 100, bytes: 100, valid: true, error: null, stream_id: 4 },
    // ID 1 arrives exactly AT cutoff -> accepted (late)
    { id: 1, recv_ms: cutoffServer, bytes: 100, valid: true, error: null, stream_id: 6 },
    // ID 3 arrives AFTER cutoff -> rejected as after_cutoff
    { id: 3, recv_ms: cutoffServer + 0.01, bytes: 100, valid: true, error: null, stream_id: 8 },
    // ID 4 has wrong size and bad payload -> missing
    { id: 4, recv_ms: clientRecords[4].send_ms + offset + 105, bytes: 99, valid: false, error: 'wrong_size', stream_id: 12 },
    { id: 4, recv_ms: clientRecords[4].send_ms + offset + 106, bytes: 100, valid: false, error: 'bad_payload', stream_id: 14 },
    // Unknown IDs
    { id: 99, recv_ms: clientRecords[0].send_ms + offset + 105, bytes: 100, valid: true, error: null, stream_id: 16 },
    { id: null, recv_ms: clientRecords[0].send_ms + offset + 105, bytes: 2, valid: false, error: 'short_header', stream_id: 18 },
  ];

  const res = analyzeRunData({
    run: makeBaseRun({ last_send_ms: lastSend, cutoff_client_ms: lastSend + 5000 }),
    clock: makeValidClock(offset, offset),
    clientRecords,
    serverRecords,
    params: { message_count: 5 },
  });

  assert.equal(res.counts.received_valid_r, 3); // IDs 0, 1, 2
  assert.equal(res.counts.on_time_o, 2); // ID 0 (100 ms) and ID 2 (110 ms)
  assert.equal(res.counts.late_l, 1); // ID 1 (at cutoff -> > 150 ms)
  assert.equal(res.counts.missing_m, 2); // IDs 3 and 4
  assert.equal(res.counts.duplicate_server_count, 1);
  assert.equal(res.counts.after_cutoff_count, 1);
  assert.equal(res.counts.wrong_size_count, 1);
  assert.equal(res.counts.invalid_payload_count, 1);
  assert.equal(res.counts.unknown_id_count, 2);
});

test('all messages missing (R = 0): 100% missed deadline and p95 is null', () => {
  const clientRecords = makeClientRecords(10);
  const res = analyzeRunData({
    run: makeBaseRun({ last_send_ms: clientRecords[9].send_ms, cutoff_client_ms: clientRecords[9].send_ms + 5000 }),
    clock: makeValidClock(),
    clientRecords,
    serverRecords: [],
    params: { message_count: 10 },
  });

  assert.equal(res.counts.received_valid_r, 0);
  assert.equal(res.metrics.p95_ms, null);
  assert.equal(res.metrics.late_pct, 0);
  assert.equal(res.metrics.missing_pct, 100);
  assert.equal(res.metrics.missed_deadline_pct, 100);
  assert.ok(res.flags.includes('no_valid_messages_received'));
});

test('interrupted run distinguishes sent_but_unreceived, send_error, and not_sent', () => {
  const offset = 1000;
  const clientRecords = [
    { id: 0, due_ms: 350, send_ms: 350, status: 'sent', error: null },
    { id: 1, due_ms: 360, send_ms: 360, status: 'sent', error: null },
    { id: 2, due_ms: 370, send_ms: 370, status: 'send_error', error: 'write_failed' },
    { id: 3, due_ms: 380, send_ms: null, status: 'not_sent', error: 'connection_closed' },
    { id: 4, due_ms: 390, send_ms: null, status: 'not_sent', error: 'connection_closed' },
  ];
  const serverRecords = [
    { id: 0, recv_ms: 350 + offset + 120, bytes: 100, valid: true, error: null, stream_id: null },
  ];

  const res = analyzeRunData({
    run: makeBaseRun({
      disconnected_early: true,
      disconnect_reason: 'peer_reset',
      status: 'interrupted',
      last_send_ms: 370,
      cutoff_client_ms: 5370,
    }),
    clock: makeValidClock(offset, offset),
    clientRecords,
    serverRecords,
    params: { message_count: 5 },
  });

  assert.equal(res.metrics.setup_ms, 150);
  assert.equal(res.counts.received_valid_r, 1);
  assert.equal(res.counts.missing_m, 4);
  assert.equal(res.counts.sent_but_unreceived, 1);
  assert.equal(res.counts.send_error_count, 1);
  assert.equal(res.counts.not_sent_count, 2);
  assert.ok(res.flags.includes('interrupted'));
});

test('setup failure leaves setup, p95, and message rates null', () => {
  const res = analyzeRunData({
    run: makeBaseRun({
      setup_ok: false,
      ready_ms: null,
      setup_error: 'timeout_15s',
      status: 'setup_failed',
    }),
    clock: makeValidClock(),
    clientRecords: [],
    serverRecords: [],
  });

  assert.equal(res.setup_ok, false);
  assert.equal(res.metrics.setup_ms, null);
  assert.equal(res.metrics.p95_ms, null);
  assert.equal(res.metrics.late_pct, null);
  assert.equal(res.metrics.missing_pct, null);
  assert.equal(res.metrics.missed_deadline_pct, null);
  assert.ok(res.flags.includes('setup_failed'));
});

test('clock validation flags r > 4 ms and drift > 2 ms', () => {
  const good = analyzeClock(makeValidClock(1000, 1002, 4.0));
  assert.equal(good.valid, true);
  assert.equal(good.offset_ms, 1001);
  assert.equal(good.drift_ms, 2);

  const badRtt = analyzeClock(makeValidClock(1000, 1000, 4.1));
  assert.equal(badRtt.valid, false);
  assert.ok(badRtt.errors.includes('before_r_exceeds_4ms'));

  const badDrift = analyzeClock(makeValidClock(1000, 1002.1, 0.5));
  assert.equal(badDrift.valid, false);
  assert.ok(badDrift.errors.includes('clock_drift_exceeds_2ms'));
});

test('schedule jitter > 5 ms triggers schedule_jitter_high flag', () => {
  const clientRecords = makeClientRecords(20, 350, (id) => (id >= 18 ? 7.5 : 0.2));
  const res = analyzeRunData({
    run: makeBaseRun({ last_send_ms: clientRecords[19].send_ms, cutoff_client_ms: clientRecords[19].send_ms + 5000 }),
    clock: makeValidClock(),
    clientRecords,
    serverRecords: [],
    params: { message_count: 20 },
  });

  assert.equal(res.metrics.schedule_jitter_p95_ms, 7.5);
  assert.ok(res.flags.includes('schedule_jitter_high'));
});

test('aggregation: even-count median, min/max, Δ = WT - WS sign, and one-sided pair handling', () => {
  assert.equal(computeMedian([10, 20, 30, 40]), 25);
  assert.equal(computeMedian([10, 20, 30]), 20);
  assert.equal(percentileCeil([10, 20, 30, 40, 50], 0.95), 50);

  const makeMockRun = (protocol, p95, late, setup, setupOk = true) => ({
    protocol,
    setup_ok: setupOk,
    measurement_valid: true,
    metrics: setupOk
      ? { p95_ms: p95, late_pct: late, missing_pct: 0, missed_deadline_pct: late, setup_ms: setup }
      : { p95_ms: null, late_pct: null, missing_pct: null, missed_deadline_pct: null, setup_ms: null },
    counts: {},
    flags: [],
  });

  const pairs = [
    { pair: 1, dir: 'pair-01', order: ['ws', 'wt'], ws: makeMockRun('ws', 200, 10, 200), wt: makeMockRun('wt', 140, 4, 230) }, // Δp95=-60, Δlate=-6, Δsetup=+30
    { pair: 2, dir: 'pair-02', order: ['wt', 'ws'], ws: makeMockRun('ws', 220, 12, 205), wt: makeMockRun('wt', 150, 5, 245) }, // Δp95=-70, Δlate=-7, Δsetup=+40
    { pair: 3, dir: 'pair-03', order: ['ws', 'wt'], ws: makeMockRun('ws', 190, 8, 198), wt: makeMockRun('wt', 145, 3, 218) }, // Δp95=-45, Δlate=-5, Δsetup=+20
    { pair: 4, dir: 'pair-04', order: ['wt', 'ws'], ws: makeMockRun('ws', 210, 11, 202), wt: makeMockRun('wt', 155, 6, 252) }, // Δp95=-55, Δlate=-5, Δsetup=+50
    { pair: 5, dir: 'pair-05', order: ['ws', 'wt'], ws: makeMockRun('ws', 205, 9, 201), wt: makeMockRun('wt', 148, 4, 236) }, // Δp95=-57, Δlate=-5, Δsetup=+35
    { pair: 6, dir: 'pair-06', order: ['wt', 'ws'], ws: makeMockRun('ws', 215, 10, 203), wt: makeMockRun('wt', 142, 2, 228) }, // Δp95=-73, Δlate=-8, Δsetup=+25
    // Pair 7: WT failed setup -> WS stays in WS stats (n=7), Δ omitted (n=6)
    { pair: 7, dir: 'pair-07', order: ['ws', 'wt'], ws: makeMockRun('ws', 230, 15, 210), wt: makeMockRun('wt', null, null, null, false) },
  ];

  const agg = aggregatePairs(pairs);
  assert.equal(agg.valid_paired_p95_count, 6);
  assert.equal(agg.warnings.length, 0);
  assert.equal(agg.setup_success.ws.succeeded, 7);
  assert.equal(agg.setup_success.wt.succeeded, 6);

  // Δ p95 sorted: [-73, -70, -60, -57, -55, -45] -> even median = (-60 + -57) / 2 = -58.5
  assert.equal(agg.metrics.p95_ms.delta_wt_minus_ws.count, 6);
  assert.equal(agg.metrics.p95_ms.delta_wt_minus_ws.median, -58.5);
  assert.equal(agg.metrics.p95_ms.delta_wt_minus_ws.min, -73);
  assert.equal(agg.metrics.p95_ms.delta_wt_minus_ws.max, -45);

  // WS p95 has n=7 (includes pair 7), WT p95 has n=6
  assert.equal(agg.metrics.p95_ms.ws.count, 7);
  assert.equal(agg.metrics.p95_ms.wt.count, 6);
  assert.equal(agg.pairs[6].delta_wt_minus_ws.p95_ms, null);

  // Δ setup sorted: [20, 25, 30, 35, 40, 50] -> median = 32.5
  assert.equal(agg.metrics.setup_ms.delta_wt_minus_ws.median, 32.5);
});

test('parseNetworkTxt extracts netem packet and drop deltas', () => {
  const txt = [
    '=== BEFORE ===',
    'qdisc netem 10: parent 1:1 limit 1000 delay 100ms loss 2%',
    ' Sent 1000 bytes 10 pkt (dropped 1, overlimits 0 requeues 0)',
    '=== AFTER ===',
    'qdisc netem 10: parent 1:1 limit 1000 delay 100ms loss 2%',
    ' Sent 151000 bytes 1060 pkt (dropped 24, overlimits 0 requeues 0)',
  ].join('\n');

  assert.deepEqual(parseNetworkTxt(txt), {
    parsed: true,
    netem_sent_pkts: 1050,
    netem_dropped_pkts: 23,
  });
});
