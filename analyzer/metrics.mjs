import { MESSAGE_COUNT, PAYLOAD_BYTES } from './payload.mjs';

export const FLOAT_EPS = 1e-9;

export const DEFAULT_PARAMS = {
  message_count: MESSAGE_COUNT,
  payload_bytes: PAYLOAD_BYTES,
  interval_ms: 10,
  deadline_ms: 150,
  settle_ms: 5000,
  max_clock_r_ms: 4,
  max_clock_drift_ms: 2,
  max_schedule_jitter_p95_ms: 5,
};

/**
 * Computes ceil(p * n)-th smallest element (1-indexed) on raw values.
 * Returns null if values is empty.
 */
export function percentileCeil(values, p) {
  if (!Array.isArray(values) || values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const rank1Based = Math.ceil(p * sorted.length);
  const idx = Math.min(Math.max(rank1Based - 1, 0), sorted.length - 1);
  return sorted[idx];
}

/**
 * Computes exact median: for even n, average of the two middle elements.
 */
export function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarizeNumbers(values) {
  const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) {
    return { count: 0, median: null, min: null, max: null };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  return {
    count: sorted.length,
    median: computeMedian(sorted),
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

function pickBestClockSample(samples) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return null;
  }
  let best = null;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (
      s == null ||
      typeof s.c0 !== 'number' ||
      typeof s.s1 !== 'number' ||
      typeof s.s2 !== 'number' ||
      typeof s.c3 !== 'number'
    ) {
      continue;
    }
    const r = (s.c3 - s.c0) - (s.s2 - s.s1);
    const offset = ((s.s1 - s.c0) + (s.s2 - s.c3)) / 2;
    if (!Number.isFinite(r) || !Number.isFinite(offset) || r < 0) {
      continue;
    }
    if (best === null || r < best.r) {
      best = { index: i, r, offset, sample: s };
    }
  }
  return best;
}

/**
 * Analyzes clock.json according to SPEC §4.1.
 */
export function analyzeClock(clockJson, { maxClockRMs = 4, maxClockDriftMs = 2 } = {}) {
  const errors = [];
  const before = pickBestClockSample(clockJson?.before);
  const after = pickBestClockSample(clockJson?.after);

  if (!before) {
    errors.push('missing_valid_before_clock_sample');
  }
  if (!after) {
    errors.push('missing_valid_after_clock_sample');
  }

  if (!before || !after) {
    return {
      valid: false,
      before_r_ms: before?.r ?? null,
      before_offset_ms: before?.offset ?? null,
      after_r_ms: after?.r ?? null,
      after_offset_ms: after?.offset ?? null,
      offset_ms: null,
      drift_ms: null,
      errors,
    };
  }

  const offsetMs = (before.offset + after.offset) / 2;
  const driftMs = Math.abs(after.offset - before.offset);

  if (before.r > maxClockRMs + FLOAT_EPS) {
    errors.push(`before_r_exceeds_${maxClockRMs}ms`);
  }
  if (after.r > maxClockRMs + FLOAT_EPS) {
    errors.push(`after_r_exceeds_${maxClockRMs}ms`);
  }
  if (driftMs > maxClockDriftMs + FLOAT_EPS) {
    errors.push(`clock_drift_exceeds_${maxClockDriftMs}ms`);
  }

  return {
    valid: errors.length === 0,
    before_r_ms: before.r,
    before_offset_ms: before.offset,
    after_r_ms: after.r,
    after_offset_ms: after.offset,
    offset_ms: offsetMs,
    drift_ms: driftMs,
    errors,
  };
}

/**
 * Extracts netem packet counters (Sent pkt & dropped) delta from network.txt if present.
 */
export function parseNetworkTxt(text) {
  if (!text || typeof text !== 'string') {
    return { parsed: false, netem_sent_pkts: null, netem_dropped_pkts: null };
  }
  const beforeMatch = text.match(/===\s*BEFORE\s*===([\s\S]*?)===\s*AFTER\s*===/i);
  const afterMatch = text.match(/===\s*AFTER\s*===([\s\S]*)$/i);
  if (!beforeMatch || !afterMatch) {
    return { parsed: false, netem_sent_pkts: null, netem_dropped_pkts: null };
  }

  const extractNetem = (section) => {
    const netemBlock = section.match(/qdisc\s+netem[^\n]*\n\s*Sent\s+\d+\s+bytes\s+(\d+)\s+pkt\s+\(dropped\s+(\d+)/i);
    if (!netemBlock) return null;
    return {
      sent: Number(netemBlock[1]),
      dropped: Number(netemBlock[2]),
    };
  };

  const b = extractNetem(beforeMatch[1]);
  const a = extractNetem(afterMatch[1]);
  if (!b || !a) {
    return { parsed: false, netem_sent_pkts: null, netem_dropped_pkts: null };
  }
  return {
    parsed: true,
    netem_sent_pkts: a.sent - b.sent,
    netem_dropped_pkts: a.dropped - b.dropped,
  };
}

/**
 * Analyzes a single WS or WT run from parsed JSON/JSONL records.
 */
export function analyzeRunData({
  run,
  clock,
  clientRecords = [],
  serverRecords = [],
  networkText = null,
  params = {},
}) {
  const cfg = { ...DEFAULT_PARAMS, ...params };
  const N = cfg.message_count;
  const deadlineMs = cfg.deadline_ms;
  const settleMs = cfg.settle_ms;
  const expectedBytes = cfg.payload_bytes;

  const clockResult = analyzeClock(clock, {
    maxClockRMs: cfg.max_clock_r_ms,
    maxClockDriftMs: cfg.max_clock_drift_ms,
  });
  const network = parseNetworkTxt(networkText);

  const flags = [];
  const measurementErrors = [];

  if (!clockResult.valid) {
    flags.push('clock_invalid');
    measurementErrors.push(...clockResult.errors);
  }
  if (run?.status === 'measurement_error') {
    flags.push('measurement_error');
    if (run.error) measurementErrors.push(run.error);
  }

  const setupOk = Boolean(run?.setup_ok);
  const setupMs =
    setupOk && typeof run?.open_ms === 'number' && typeof run?.ready_ms === 'number'
      ? run.ready_ms - run.open_ms
      : null;

  if (!setupOk) {
    flags.push('setup_failed');
  }
  if (run?.disconnected_early || run?.status === 'interrupted') {
    flags.push('interrupted');
  }

  // Index client records by ID 0..N-1
  const clientById = new Map();
  let duplicateClientIdCount = 0;
  let lastSendMs = typeof run?.last_send_ms === 'number' ? run.last_send_ms : null;
  let firstSendMs = null;
  const jitters = [];

  for (const rec of clientRecords) {
    if (!rec || !Number.isInteger(rec.id) || rec.id < 0 || rec.id >= N) {
      continue;
    }
    if (clientById.has(rec.id)) {
      duplicateClientIdCount += 1;
      continue;
    }
    clientById.set(rec.id, rec);

    if (typeof rec.send_ms === 'number' && Number.isFinite(rec.send_ms)) {
      if (firstSendMs === null || rec.send_ms < firstSendMs) {
        firstSendMs = rec.send_ms;
      }
      if (lastSendMs === null || rec.send_ms > lastSendMs) {
        lastSendMs = rec.send_ms;
      }
      if (typeof rec.due_ms === 'number' && Number.isFinite(rec.due_ms)) {
        jitters.push(rec.send_ms - rec.due_ms);
      }
    }
  }

  if (setupOk && clientById.size !== N) {
    flags.push('client_record_count_mismatch');
  }
  if (duplicateClientIdCount > 0) {
    flags.push('duplicate_client_id');
  }

  const scheduleJitterP95Ms = percentileCeil(jitters, 0.95);
  if (scheduleJitterP95Ms !== null && scheduleJitterP95Ms > cfg.max_schedule_jitter_p95_ms) {
    flags.push('schedule_jitter_high');
  }

  const id0Send = clientById.get(0)?.send_ms ?? null;
  const idLastSend = clientById.get(N - 1)?.send_ms ?? null;
  const sendSpanMs =
    typeof id0Send === 'number' && typeof idLastSend === 'number'
      ? idLastSend - id0Send
      : firstSendMs !== null && lastSendMs !== null
        ? lastSendMs - firstSendMs
        : null;

  // When setup failed, SPEC §5: leave setup, p95 and message rates empty (null)
  if (!setupOk) {
    return {
      batch_id: run?.batch_id ?? null,
      kind: run?.kind ?? null,
      pair: run?.pair ?? null,
      protocol: run?.protocol ?? null,
      order_in_pair: run?.order_in_pair ?? null,
      observed_protocol: run?.observed_protocol ?? null,
      setup_ok: false,
      setup_error: run?.setup_error ?? null,
      setup_ms: null,
      status: run?.status ?? 'setup_failed',
      measurement_valid: measurementErrors.length === 0,
      measurement_errors: measurementErrors,
      clock: clockResult,
      network,
      counts: {
        expected_n: N,
        received_valid_r: 0,
        on_time_o: 0,
        late_l: 0,
        missing_m: 0,
        sent_but_unreceived: 0,
        send_error_count: 0,
        not_sent_count: 0,
        duplicate_server_count: 0,
        after_cutoff_count: 0,
        wrong_size_count: 0,
        invalid_payload_count: 0,
        unknown_id_count: 0,
        unique_stream_ids: 0,
      },
      metrics: {
        p95_ms: null,
        late_pct: null,
        missing_pct: null,
        missed_deadline_pct: null,
        setup_ms: null,
        schedule_jitter_p95_ms: null,
        send_span_ms: null,
      },
      cutoff_server_ms: null,
      flags,
      per_id_latencies_ms: null,
    };
  }

  const cutoffClientMs =
    typeof run?.cutoff_client_ms === 'number'
      ? run.cutoff_client_ms
      : lastSendMs !== null
        ? lastSendMs + settleMs
        : null;

  const cutoffServerMs =
    cutoffClientMs !== null && clockResult.offset_ms !== null
      ? cutoffClientMs + clockResult.offset_ms
      : null;

  // Validate and classify server records
  let unknownIdCount = 0;
  let wrongSizeCount = 0;
  let invalidPayloadCount = 0;
  let afterCutoffCount = 0;
  let duplicateServerCount = 0;

  // Collect valid candidates before/at cutoff first, then pick earliest recv_ms per ID
  const validCandidatesById = new Map();
  const uniqueStreams = new Set();

  for (let idx = 0; idx < serverRecords.length; idx += 1) {
    const rec = serverRecords[idx];
    if (!rec || typeof rec.recv_ms !== 'number' || !Number.isFinite(rec.recv_ms)) {
      invalidPayloadCount += 1;
      continue;
    }

    const idValid = Number.isInteger(rec.id) && rec.id >= 0 && rec.id < N;
    if (!idValid) {
      unknownIdCount += 1;
      continue;
    }

    if (rec.bytes !== expectedBytes) {
      wrongSizeCount += 1;
      continue;
    }

    if (rec.valid !== true) {
      invalidPayloadCount += 1;
      continue;
    }

    if (cutoffServerMs !== null && rec.recv_ms > cutoffServerMs + FLOAT_EPS) {
      afterCutoffCount += 1;
      continue;
    }

    if (!validCandidatesById.has(rec.id)) {
      validCandidatesById.set(rec.id, []);
    }
    validCandidatesById.get(rec.id).push({ rec, idx });
  }

  // Keep only the earliest valid reception per ID; count extras as duplicates
  const acceptedById = new Map();
  for (const [id, candidates] of validCandidatesById.entries()) {
    candidates.sort((a, b) => a.rec.recv_ms - b.rec.recv_ms || a.idx - b.idx);
    acceptedById.set(id, candidates[0].rec);
    if (candidates.length > 1) {
      duplicateServerCount += candidates.length - 1;
    }
    if (candidates[0].rec.stream_id !== null && candidates[0].rec.stream_id !== undefined) {
      uniqueStreams.add(candidates[0].rec.stream_id);
    }
  }

  // Match client + server by ID 0..N-1
  const latencies = [];
  let onTimeCount = 0;
  let lateCount = 0;
  let sentButUnreceived = 0;
  let sendErrorCount = 0;
  let notSentCount = 0;

  for (let id = 0; id < N; id += 1) {
    const c = clientById.get(id);
    const s = acceptedById.get(id);

    const hasValidSend = c && typeof c.send_ms === 'number' && Number.isFinite(c.send_ms);
    if (s && hasValidSend && clockResult.offset_ms !== null) {
      const latencyMs = s.recv_ms - (c.send_ms + clockResult.offset_ms);
      latencies.push(latencyMs);
      if (latencyMs > deadlineMs + FLOAT_EPS) {
        lateCount += 1;
      } else {
        onTimeCount += 1;
      }
    } else {
      // Missing / not validly received
      if (!c || c.status === 'not_sent' || c.send_ms === null || c.send_ms === undefined) {
        notSentCount += 1;
      } else if (c.status === 'send_error') {
        sendErrorCount += 1;
      } else {
        sentButUnreceived += 1;
      }
    }
  }

  const R = latencies.length;
  const L = lateCount;
  const O = onTimeCount;
  const M = N - R;

  const p95Ms = R > 0 ? percentileCeil(latencies, 0.95) : null;
  const latePct = (100 * L) / N;
  const missingPct = (100 * M) / N;
  const missedDeadlinePct = (100 * (L + M)) / N;

  if (R === 0) {
    flags.push('no_valid_messages_received');
  }

  return {
    batch_id: run?.batch_id ?? null,
    kind: run?.kind ?? null,
    pair: run?.pair ?? null,
    protocol: run?.protocol ?? null,
    order_in_pair: run?.order_in_pair ?? null,
    observed_protocol: run?.observed_protocol ?? null,
    setup_ok: true,
    setup_error: null,
    setup_ms: setupMs,
    status: run?.status ?? 'ok',
    measurement_valid: measurementErrors.length === 0,
    measurement_errors: measurementErrors,
    clock: clockResult,
    network,
    counts: {
      expected_n: N,
      received_valid_r: R,
      on_time_o: O,
      late_l: L,
      missing_m: M,
      sent_but_unreceived: sentButUnreceived,
      send_error_count: sendErrorCount,
      not_sent_count: notSentCount,
      duplicate_server_count: duplicateServerCount,
      after_cutoff_count: afterCutoffCount,
      wrong_size_count: wrongSizeCount,
      invalid_payload_count: invalidPayloadCount,
      unknown_id_count: unknownIdCount,
      unique_stream_ids: uniqueStreams.size,
    },
    metrics: {
      p95_ms: p95Ms,
      late_pct: latePct,
      missing_pct: missingPct,
      missed_deadline_pct: missedDeadlinePct,
      setup_ms: setupMs,
      schedule_jitter_p95_ms: scheduleJitterP95Ms,
      send_span_ms: sendSpanMs,
    },
    cutoff_server_ms: cutoffServerMs,
    flags,
  };
}

const AGGREGATED_METRICS = [
  { key: 'p95_ms', unit: 'ms', delta_unit: 'ms' },
  { key: 'late_pct', unit: '%', delta_unit: 'pp' },
  { key: 'missing_pct', unit: '%', delta_unit: 'pp' },
  { key: 'missed_deadline_pct', unit: '%', delta_unit: 'pp' },
  { key: 'setup_ms', unit: 'ms', delta_unit: 'ms' },
];

/**
 * Aggregates analyzed pairs into pairwise deltas (WT - WS) and batch median / [min, max].
 */
export function aggregatePairs(pairs) {
  const pairSummaries = [];
  const wsValues = Object.fromEntries(AGGREGATED_METRICS.map((m) => [m.key, []]));
  const wtValues = Object.fromEntries(AGGREGATED_METRICS.map((m) => [m.key, []]));
  const deltaValues = Object.fromEntries(AGGREGATED_METRICS.map((m) => [m.key, []]));

  let wsSetupAttempts = 0;
  let wsSetupSuccess = 0;
  let wtSetupAttempts = 0;
  let wtSetupSuccess = 0;
  let measurementErrorRuns = 0;

  for (const p of pairs) {
    const ws = p.ws;
    const wt = p.wt;

    if (ws) {
      wsSetupAttempts += 1;
      if (ws.setup_ok) wsSetupSuccess += 1;
      if (!ws.measurement_valid) measurementErrorRuns += 1;
    }
    if (wt) {
      wtSetupAttempts += 1;
      if (wt.setup_ok) wtSetupSuccess += 1;
      if (!wt.measurement_valid) measurementErrorRuns += 1;
    }

    const deltas = {};
    for (const m of AGGREGATED_METRICS) {
      const wsVal = ws && ws.measurement_valid ? ws.metrics[m.key] : null;
      const wtVal = wt && wt.measurement_valid ? wt.metrics[m.key] : null;

      if (typeof wsVal === 'number' && Number.isFinite(wsVal)) {
        wsValues[m.key].push(wsVal);
      }
      if (typeof wtVal === 'number' && Number.isFinite(wtVal)) {
        wtValues[m.key].push(wtVal);
      }
      if (
        typeof wsVal === 'number' &&
        Number.isFinite(wsVal) &&
        typeof wtVal === 'number' &&
        Number.isFinite(wtVal)
      ) {
        const d = wtVal - wsVal;
        deltas[m.key] = d;
        deltaValues[m.key].push(d);
      } else {
        deltas[m.key] = null;
      }
    }

    pairSummaries.push({
      pair: p.pair,
      dir: p.dir,
      order: p.order,
      ws: ws
        ? {
            setup_ok: ws.setup_ok,
            measurement_valid: ws.measurement_valid,
            metrics: ws.metrics,
            counts: ws.counts,
            flags: ws.flags,
            path: p.ws_path ?? null,
          }
        : null,
      wt: wt
        ? {
            setup_ok: wt.setup_ok,
            measurement_valid: wt.measurement_valid,
            metrics: wt.metrics,
            counts: wt.counts,
            flags: wt.flags,
            path: p.wt_path ?? null,
          }
        : null,
      delta_wt_minus_ws: deltas,
    });
  }

  const metricsSummary = {};
  for (const m of AGGREGATED_METRICS) {
    metricsSummary[m.key] = {
      unit: m.unit,
      delta_unit: m.delta_unit,
      ws: summarizeNumbers(wsValues[m.key]),
      wt: summarizeNumbers(wtValues[m.key]),
      delta_wt_minus_ws: summarizeNumbers(deltaValues[m.key]),
    };
  }

  const validPairedP95Count = metricsSummary.p95_ms.delta_wt_minus_ws.count;
  const warnings = [];
  if (measurementErrorRuns > 0) {
    warnings.push(`measurement_error_runs:${measurementErrorRuns}`);
  }
  if (validPairedP95Count < 5) {
    warnings.push(`insufficient_valid_pairs:${validPairedP95Count}<5`);
  }

  return {
    pair_count: pairs.length,
    valid_paired_p95_count: validPairedP95Count,
    measurement_error_runs: measurementErrorRuns,
    setup_success: {
      ws: {
        succeeded: wsSetupSuccess,
        attempted: wsSetupAttempts,
        rate_pct: wsSetupAttempts > 0 ? (100 * wsSetupSuccess) / wsSetupAttempts : null,
      },
      wt: {
        succeeded: wtSetupSuccess,
        attempted: wtSetupAttempts,
        rate_pct: wtSetupAttempts > 0 ? (100 * wtSetupSuccess) / wtSetupAttempts : null,
      },
    },
    metrics: metricsSummary,
    pairs: pairSummaries,
    warnings,
  };
}
