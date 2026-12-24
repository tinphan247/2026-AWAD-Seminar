import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { analyzeRunData, aggregatePairs } from './metrics.mjs';

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function readJsonl(filePath) {
  if (!existsSync(filePath)) {
    return [];
  }
  const content = readFileSync(filePath, 'utf8');
  const records = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    records.push(JSON.parse(line));
  }
  return records;
}

function loadRunDir(runDir, params) {
  if (!existsSync(join(runDir, 'run.json'))) {
    return null;
  }
  const run = readJson(join(runDir, 'run.json'));
  const clockPath = join(runDir, 'clock.json');
  const clock = existsSync(clockPath) ? readJson(clockPath) : null;
  const clientRecords = readJsonl(join(runDir, 'client.jsonl'));
  const serverRecords = readJsonl(join(runDir, 'server.jsonl'));
  const networkPath = join(runDir, 'network.txt');
  const networkText = existsSync(networkPath) ? readFileSync(networkPath, 'utf8') : null;

  return analyzeRunData({
    run,
    clock,
    clientRecords,
    serverRecords,
    networkText,
    params,
  });
}

function discoverPairs(batchDir, manifest) {
  if (Array.isArray(manifest?.pairs) && manifest.pairs.length > 0) {
    return manifest.pairs;
  }
  const entries = readdirSync(batchDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^pair-\d+$/i.test(d.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  return entries.map((d, idx) => ({
    pair: idx + 1,
    dir: d.name,
    order: idx % 2 === 0 ? ['ws', 'wt'] : ['wt', 'ws'],
  }));
}

function csvEscape(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildRunsCsv(analyzedRuns) {
  const headers = [
    'batch_id',
    'kind',
    'pair',
    'protocol',
    'order_in_pair',
    'observed_protocol',
    'setup_ok',
    'measurement_valid',
    'status',
    'expected_n',
    'received_valid_r',
    'on_time_o',
    'late_l',
    'missing_m',
    'sent_but_unreceived',
    'send_error_count',
    'not_sent_count',
    'duplicate_server_count',
    'after_cutoff_count',
    'wrong_size_count',
    'invalid_payload_count',
    'unknown_id_count',
    'unique_stream_ids',
    'p95_ms',
    'late_pct',
    'missing_pct',
    'missed_deadline_pct',
    'setup_ms',
    'clock_offset_ms',
    'clock_drift_ms',
    'clock_before_r_ms',
    'clock_after_r_ms',
    'schedule_jitter_p95_ms',
    'send_span_ms',
    'netem_sent_pkts',
    'netem_dropped_pkts',
    'flags',
    'log_dir',
  ];

  const lines = [headers.join(',')];
  for (const { result, relPath } of analyzedRuns) {
    const row = [
      result.batch_id,
      result.kind,
      result.pair,
      result.protocol,
      result.order_in_pair,
      result.observed_protocol,
      result.setup_ok,
      result.measurement_valid,
      result.status,
      result.counts.expected_n,
      result.counts.received_valid_r,
      result.counts.on_time_o,
      result.counts.late_l,
      result.counts.missing_m,
      result.counts.sent_but_unreceived,
      result.counts.send_error_count,
      result.counts.not_sent_count,
      result.counts.duplicate_server_count,
      result.counts.after_cutoff_count,
      result.counts.wrong_size_count,
      result.counts.invalid_payload_count,
      result.counts.unknown_id_count,
      result.counts.unique_stream_ids,
      result.metrics.p95_ms,
      result.metrics.late_pct,
      result.metrics.missing_pct,
      result.metrics.missed_deadline_pct,
      result.metrics.setup_ms,
      result.clock.offset_ms,
      result.clock.drift_ms,
      result.clock.before_r_ms,
      result.clock.after_r_ms,
      result.metrics.schedule_jitter_p95_ms,
      result.metrics.send_span_ms,
      result.network.netem_sent_pkts,
      result.network.netem_dropped_pkts,
      result.flags.join(';'),
      relPath,
    ];
    lines.push(row.map(csvEscape).join(','));
  }
  return lines.join('\n') + '\n';
}

/**
 * Analyzes an entire results/<batch-id> directory and optionally writes runs.csv and summary.json.
 */
export function analyzeBatchDir(batchDir, { writeOutputs = true } = {}) {
  const manifestPath = join(batchDir, 'manifest.json');
  const manifest = existsSync(manifestPath) ? readJson(manifestPath) : null;
  const params = manifest?.params ?? {};
  const pairSpecs = discoverPairs(batchDir, manifest);

  const pairResults = [];
  const flatRuns = [];

  for (const spec of pairSpecs) {
    const pairDir = join(batchDir, spec.dir);
    const wsDir = join(pairDir, 'ws');
    const wtDir = join(pairDir, 'wt');

    const ws = loadRunDir(wsDir, params);
    const wt = loadRunDir(wtDir, params);

    const wsRel = relative(batchDir, wsDir).replaceAll('\\', '/');
    const wtRel = relative(batchDir, wtDir).replaceAll('\\', '/');

    if (ws) flatRuns.push({ result: ws, relPath: wsRel });
    if (wt) flatRuns.push({ result: wt, relPath: wtRel });

    pairResults.push({
      pair: spec.pair,
      dir: spec.dir,
      order: spec.order,
      ws,
      wt,
      ws_path: ws ? wsRel : null,
      wt_path: wt ? wtRel : null,
    });
  }

  const aggregated = aggregatePairs(pairResults);
  const summary = {
    batch_id: manifest?.batch_id ?? null,
    kind: manifest?.kind ?? null,
    analyzed_at: new Date().toISOString(),
    git_commit: manifest?.git_commit ?? null,
    params,
    ...aggregated,
  };

  const runsCsv = buildRunsCsv(flatRuns);

  if (writeOutputs) {
    writeFileSync(join(batchDir, 'runs.csv'), runsCsv, 'utf8');
    writeFileSync(join(batchDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }

  return { summary, runsCsv, flatRuns };
}

function fmt(val, digits = 2, signed = false) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = signed && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}`;
}

function fmtRange(stat, digits = 2, signed = false) {
  if (!stat || stat.count === 0) return '— (n=0)';
  return `${fmt(stat.median, digits, signed)} [${fmt(stat.min, digits, signed)}, ${fmt(stat.max, digits, signed)}] (n=${stat.count})`;
}

export function formatSummaryReport(summary) {
  const lines = [];
  lines.push(`Batch: ${summary.batch_id ?? '(unknown)'} | kind=${summary.kind ?? '(unknown)'} | pairs=${summary.pair_count}`);
  lines.push(
    `Setup success: WS ${summary.setup_success.ws.succeeded}/${summary.setup_success.ws.attempted}, WT ${summary.setup_success.wt.succeeded}/${summary.setup_success.wt.attempted}`,
  );
  lines.push('');
  lines.push('Per-pair results (Δ = WT - WS):');
  lines.push('Pair | Order   | WS p95(ms) | WT p95(ms) | Δ p95(ms) | WS late% | WT late% | Δ late(pp) | WS miss% | WT miss% | Δ setup(ms)');
  lines.push('-----|---------|------------|------------|-----------|----------|----------|------------|----------|----------|------------');

  for (const p of summary.pairs) {
    const ws = p.ws?.metrics ?? {};
    const wt = p.wt?.metrics ?? {};
    const d = p.delta_wt_minus_ws ?? {};
    lines.push(
      [
        String(p.pair).padStart(4),
        (p.order ?? []).join('→').padEnd(7),
        fmt(ws.p95_ms).padStart(10),
        fmt(wt.p95_ms).padStart(10),
        fmt(d.p95_ms, 2, true).padStart(9),
        fmt(ws.late_pct).padStart(8),
        fmt(wt.late_pct).padStart(8),
        fmt(d.late_pct, 2, true).padStart(10),
        fmt(ws.missed_deadline_pct).padStart(8),
        fmt(wt.missed_deadline_pct).padStart(8),
        fmt(d.setup_ms, 2, true).padStart(11),
      ].join(' | '),
    );
  }

  lines.push('');
  lines.push('Batch summary — median [min, max] (n):');
  const rows = [
    ['p95 latency (ms)', summary.metrics.p95_ms],
    ['Late > 150 ms (%) / Δ (pp)', summary.metrics.late_pct],
    ['Missing (%) / Δ (pp)', summary.metrics.missing_pct],
    ['Missed deadline (%) / Δ (pp)', summary.metrics.missed_deadline_pct],
    ['Setup time (ms)', summary.metrics.setup_ms],
  ];

  for (const [label, m] of rows) {
    lines.push(`- ${label}:`);
    lines.push(`    WS      : ${fmtRange(m.ws)}`);
    lines.push(`    WT      : ${fmtRange(m.wt)}`);
    lines.push(`    Δ WT-WS : ${fmtRange(m.delta_wt_minus_ws, 2, true)} ${m.delta_unit}`);
  }

  if (summary.warnings.length > 0) {
    lines.push('');
    lines.push(`Warnings: ${summary.warnings.join(', ')}`);
  }

  return lines.join('\n');
}
