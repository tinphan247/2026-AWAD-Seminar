import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computePayloadSha256, MESSAGE_COUNT, PAYLOAD_BYTES } from '../analyzer/payload.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, 'spec-example-1000');

const PAYLOAD_SHA256 = computePayloadSha256(MESSAGE_COUNT);
const OFFSET_MS = 50000.0; // server_ms = client_ms + 50000.0

function makeClockSamples(startClientMs, offsetMs) {
  const samples = [];
  for (let k = 0; k < 20; k += 1) {
    const c0 = startClientMs + k * 2.0;
    const rtt = k === 7 ? 0.4 : 0.8 + (k % 5) * 0.2;
    const serverWork = 0.1;
    const s1 = c0 + offsetMs + rtt / 2;
    const s2 = s1 + serverWork;
    const c3 = c0 + rtt + serverWork;
    samples.push({ c0, s1, s2, c3 });
  }
  return samples;
}

function makeNetworkTxt(sentAfter, droppedAfter) {
  return [
    '=== BEFORE ===',
    'qdisc prio 1: root refcnt 2 bands 3 priomap 1 2 2 2 1 2 0 0 1 1 1 1 1 1 1 1',
    ' Sent 10000 bytes 100 pkt (dropped 0, overlimits 0 requeues 0)',
    'qdisc netem 10: parent 1:1 limit 1000 delay 100ms loss 2%',
    ' Sent 0 bytes 0 pkt (dropped 0, overlimits 0 requeues 0)',
    '=== AFTER ===',
    'qdisc prio 1: root refcnt 2 bands 3 priomap 1 2 2 2 1 2 0 0 1 1 1 1 1 1 1 1',
    ` Sent ${10000 + sentAfter * 140} bytes ${100 + sentAfter} pkt (dropped ${droppedAfter}, overlimits 0 requeues 0)`,
    'qdisc netem 10: parent 1:1 limit 1000 delay 100ms loss 2%',
    ` Sent ${sentAfter * 140} bytes ${sentAfter} pkt (dropped ${droppedAfter}, overlimits 0 requeues 0)`,
    '',
  ].join('\n');
}

/**
 * Generates a synthetic run matching the SPEC §5 example:
 * - WS: 950 on-time (<= 150 ms), 40 late (> 150 ms), 10 missing -> 4% late, 1% missing, 5% missed deadline.
 *   Latencies are strictly increasing by ID:
 *   IDs 0..949 -> 100.00..149.95 ms (on-time; ID 940 is the 941st element of 990 received -> exact p95)
 *   IDs 950..989 -> 155.00..233.00 ms (40 late)
 *   IDs 990..999 -> not received (10 missing: 2 send_error, 8 sent_but_unreceived)
 * - WT: 970 on-time, 25 late, 5 missing -> 2.5% late, 0.5% missing, 3.0% missed deadline.
 */
function writeRun(runDir, { pair, protocol, orderInPair, setupMs, onTimeCount, lateCount, missingCount, sendErrorCount }) {
  mkdirSync(runDir, { recursive: true });

  const openMs = 1000.0;
  const readyMs = openMs + setupMs;
  const t0Ms = readyMs + 100.0;

  const clientLines = [];
  const serverLines = [];

  const receivedCount = onTimeCount + lateCount;
  if (receivedCount + missingCount !== MESSAGE_COUNT) {
    throw new Error('Counts must sum to 1000');
  }

  let lastSendMs = null;

  for (let id = 0; id < MESSAGE_COUNT; id += 1) {
    const dueMs = t0Ms + id * 10.0;
    const jitter = (id % 5) * 0.2; // <= 0.8 ms (well below 5 ms flag)
    const sendMs = Number((dueMs + jitter).toFixed(3));
    lastSendMs = sendMs;

    const isMissing = id >= receivedCount;
    const isSendError = isMissing && id >= MESSAGE_COUNT - sendErrorCount;

    clientLines.push(
      JSON.stringify({
        id,
        due_ms: Number(dueMs.toFixed(3)),
        send_ms: sendMs,
        status: isSendError ? 'send_error' : 'sent',
        error: isSendError ? 'mock_send_error' : null,
        ...(protocol === 'ws' ? { buffered_amount: 0 } : { in_flight: 1 }),
      }),
    );

    if (!isMissing) {
      let latencyMs;
      if (id < onTimeCount) {
        // 100.00 to 149.50 (strictly <= 150.00)
        latencyMs = 100.0 + (id / Math.max(1, onTimeCount - 1)) * 49.5;
      } else {
        // > 150.00 (155.00 to 233.00)
        const lateIdx = id - onTimeCount;
        latencyMs = 155.0 + lateIdx * 2.0;
      }
      const recvMs = Number((sendMs + OFFSET_MS + latencyMs).toFixed(4));
      serverLines.push(
        JSON.stringify({
          id,
          recv_ms: recvMs,
          bytes: PAYLOAD_BYTES,
          valid: true,
          error: null,
          stream_id: protocol === 'wt' ? id * 4 + 2 : null,
        }),
      );
    }
  }

  const runJson = {
    batch_id: 'spec-example-1000',
    kind: 'test',
    pair,
    protocol,
    order_in_pair: orderInPair,
    observed_protocol: protocol === 'ws' ? 'websocket/http1.1' : 'webtransport/h3',
    payload_sha256: PAYLOAD_SHA256,
    open_ms: openMs,
    ready_ms: readyMs,
    setup_ok: true,
    setup_error: null,
    t0_ms: t0Ms,
    last_send_ms: lastSendMs,
    cutoff_client_ms: Number((lastSendMs + 5000.0).toFixed(3)),
    disconnected_early: false,
    disconnect_reason: null,
    status: 'ok',
    error: null,
    max_in_flight: protocol === 'wt' ? 3 : null,
    max_buffered_amount: protocol === 'ws' ? 100 : null,
  };

  const clockJson = {
    before: makeClockSamples(900.0, OFFSET_MS),
    after: makeClockSamples(lastSendMs + 5100.0, OFFSET_MS + 0.1),
  };

  writeFileSync(join(runDir, 'run.json'), JSON.stringify(runJson, null, 2) + '\n');
  writeFileSync(join(runDir, 'clock.json'), JSON.stringify(clockJson, null, 2) + '\n');
  writeFileSync(join(runDir, 'network.txt'), makeNetworkTxt(1050, 21));
  writeFileSync(join(runDir, 'client.jsonl'), clientLines.join('\n') + '\n');
  writeFileSync(join(runDir, 'server.jsonl'), serverLines.join('\n') + '\n');
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(join(OUT_DIR, 'checks'), { recursive: true });

  const manifest = {
    batch_id: 'spec-example-1000',
    kind: 'test',
    created_at: '2026-12-19T00:00:00Z',
    git_commit: 'fixture',
    note: 'Synthetic 1,000-ID test fixture matching SPEC.md Section 5 (WS: 950 on-time, 40 late, 10 missing). NOT real measurement data.',
    machine: { os: 'fixture', kernel: 'fixture', cpu: 'fixture', ram_gb: 0, container_limits: 'none' },
    versions: { node: process.version, playwright: 'fixture', chromium: 'fixture', go: 'fixture', coder_websocket: 'fixture', webtransport_go: 'fixture', iproute2: 'fixture' },
    params: {
      message_count: MESSAGE_COUNT,
      payload_bytes: PAYLOAD_BYTES,
      interval_ms: 10,
      deadline_ms: 150,
      settle_ms: 5000,
      setup_timeout_ms: 15000,
      netem_delay_ms: 100,
      netem_loss_pct: 2,
      payload_sha256: PAYLOAD_SHA256,
    },
    pairs: [
      { pair: 1, dir: 'pair-01', order: ['ws', 'wt'] },
    ],
  };

  writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // WS matches exact SPEC §5 example: 950 on-time, 40 late, 10 missing -> 4%, 1%, 5%, p95 = 941st of 990
  writeRun(join(OUT_DIR, 'pair-01', 'ws'), {
    pair: 1,
    protocol: 'ws',
    orderInPair: 1,
    setupMs: 210.0,
    onTimeCount: 950,
    lateCount: 40,
    missingCount: 10,
    sendErrorCount: 2,
  });

  // WT synthetic companion for pair-01
  writeRun(join(OUT_DIR, 'pair-01', 'wt'), {
    pair: 1,
    protocol: 'wt',
    orderInPair: 2,
    setupMs: 245.0,
    onTimeCount: 970,
    lateCount: 25,
    missingCount: 5,
    sendErrorCount: 1,
  });

  console.log(`Generated fixture at ${OUT_DIR}`);
  console.log(`Canonical payload SHA-256: ${PAYLOAD_SHA256}`);
}

main();
