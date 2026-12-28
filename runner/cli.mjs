#!/usr/bin/env node
// Runs the whole study inside the `measure` container. See README.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';

import { analyzeBatchDir, formatSummaryReport } from '../analyzer/analyze.mjs';
import { DEFAULT_PARAMS } from '../analyzer/metrics.mjs';
import { computePayloadSha256 } from '../analyzer/payload.mjs';
import { checkDelay, medianLatency, pairSpec, runBatch } from './batch.mjs';
import { describeCode } from './provenance.mjs';
import { netem, runOne, writeJson } from './run-one.mjs';

const RESULTS_DIR = '/results';
const CHECK_COUNT = 100;
const LIMITS = {
  main: { target: 6, minimum: 5, maximum: 10 },
  pilot: { target: 1, minimum: 1, maximum: 1 },
};

const output = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function attempt(read, fallback = 'unknown') {
  try {
    return read();
  } catch {
    return fallback;
  }
}

function createBatchDir(kind) {
  const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z').replaceAll(':', '');
  for (let n = 1; ; n += 1) {
    const batchId = `${stamp}-${kind}-${String(n).padStart(2, '0')}`;
    try {
      mkdirSync(join(RESULTS_DIR, batchId));
      return { batchId, batchDir: join(RESULTS_DIR, batchId) };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

async function describeEnvironment() {
  const { chromium } = await import('playwright-core');
  const serverBuild = attempt(() => readFileSync('/opt/d3/server-versions.txt', 'utf8'), '');
  const goModule = (name) => serverBuild.match(new RegExp(`\\s${name}\\s+(v\\S+)`))?.[1] ?? 'unknown';
  const cgroup = (name) => attempt(() => readFileSync(`/sys/fs/cgroup/${name}`, 'utf8').trim());
  return {
    ...describeCode('/repo'),
    machine: {
      os: attempt(() => readFileSync('/etc/os-release', 'utf8').match(/^PRETTY_NAME="(.*)"$/m)[1]),
      kernel: os.release(),
      cpu: os.cpus()[0]?.model.trim() ?? 'unknown',
      logical_cpus: os.cpus().length,
      ram_gb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
      container_limits: `cpu.max=${cgroup('cpu.max')}; memory.max=${cgroup('memory.max')}`,
    },
    versions: {
      node: process.version,
      playwright: createRequire(import.meta.url)('playwright-core/package.json').version,
      chromium: output(chromium.executablePath(), ['--version']),
      go: serverBuild.match(/go\d+\.\d+(\.\d+)?/)?.[0] ?? 'unknown',
      coder_websocket: goModule('github.com/coder/websocket'),
      quic_go: goModule('github.com/quic-go/quic-go'),
      webtransport_go: goModule('github.com/quic-go/webtransport-go'),
      iproute2: output('tc', ['-V']),
    },
  };
}

async function checkNetwork({ batchDir, batchId, signal }) {
  const report = {};
  for (const mode of ['off', 'delay']) {
    for (const [index, protocol] of ['ws', 'wt'].entries()) {
      console.log(`Network check: ${mode} ${protocol}`);
      const result = await runOne({
        dir: join(batchDir, 'checks', mode, protocol), mode, protocol, count: CHECK_COUNT,
        batchId, kind: 'pilot', pair: null, orderInPair: index + 1, signal,
      });
      const problem = result.errors[0] ?? result.run.setup_error ?? result.run.disconnect_reason;
      if (problem) throw new Error(`Network check ${mode}/${protocol} failed: ${problem}`);
      report[protocol] = { ...report[protocol], [`${mode}_median_ms`]: medianLatency(result) };
    }
  }
  for (const row of Object.values(report)) {
    row.added_ms = row.delay_median_ms - row.off_median_ms;
    row.passed = checkDelay(row.off_median_ms, row.delay_median_ms);
  }
  writeJson(join(batchDir, 'checks', 'summary.json'), report);
  for (const [protocol, row] of Object.entries(report)) {
    console.log(`Network check: ${protocol} delay added ${row.added_ms.toFixed(2)} ms`);
    if (!row.passed) throw new Error(`${protocol} added ${row.added_ms.toFixed(2)} ms, expected 90-110 ms`);
  }
}

async function main() {
  // The entrypoint hides new files from other users to protect the TLS key.
  // Results must stay readable on the host.
  process.umask(0o022);

  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--pilot')) {
    console.error('Usage: node runner/cli.mjs [--pilot]');
    return 2;
  }
  const kind = args.includes('--pilot') ? 'pilot' : 'main';
  const limits = LIMITS[kind];

  const controller = new AbortController();
  const { signal } = controller;
  for (const name of ['SIGINT', 'SIGTERM']) {
    process.on(name, () => {
      console.error(`${name} received, cleaning up...`);
      controller.abort();
    });
  }

  const { batchId, batchDir } = createBatchDir(kind);
  const statusFile = join(batchDir, 'status.json');
  console.log(`Batch ${batchId}`);
  try {
    const pairs = Array.from({ length: limits.target }, (_, i) => pairSpec(i + 1));
    const manifest = {
      batch_id: batchId,
      kind,
      created_at: new Date().toISOString(),
      ...await describeEnvironment(),
      params: {
        ...DEFAULT_PARAMS, setup_timeout_ms: 15000, netem_delay_ms: 100, netem_loss_pct: 2,
        payload_sha256: computePayloadSha256(),
      },
      pairs,
    };
    const saveManifest = () => writeJson(join(batchDir, 'manifest.json'), manifest);
    saveManifest();
    if (manifest.git_dirty !== false) {
      console.warn('Warning: the measured code does not match a commit. Commit it before a run you will report.');
    }

    await checkNetwork({ batchDir, batchId, signal });

    const { usable } = await runBatch({
      ...limits,
      countUsablePairs: () => analyzeBatchDir(batchDir, { writeOutputs: false }).summary.valid_paired_p95_count,
      runPair: async (spec) => {
        if (spec.pair > pairs.length) {
          pairs.push(spec);
          saveManifest();
        }
        for (const [index, protocol] of spec.order.entries()) {
          console.log(`Pair ${spec.pair}: ${protocol}`);
          const { errors } = await runOne({
            dir: join(batchDir, spec.dir, protocol), mode: 'loss', protocol, count: DEFAULT_PARAMS.message_count,
            batchId, kind, pair: spec.pair, orderInPair: index + 1, signal,
          });
          if (errors.length > 0) throw new Error(`Pair ${spec.pair} ${protocol}: ${errors.join('; ')}`);
        }
      },
    });

    const { summary } = analyzeBatchDir(batchDir);
    console.log(`\n${formatSummaryReport(summary)}\n`);
    if (usable < limits.minimum) throw new Error(`Only ${usable} usable pairs, need ${limits.minimum}`);
    writeJson(statusFile, { status: 'passed', usable_pairs: usable });
    console.log(`Passed. Files are in results/${batchId}`);
    return 0;
  } catch (err) {
    const reason = signal.aborted ? 'cancelled' : err.message;
    writeJson(statusFile, { status: 'failed', error: reason });
    console.error(`Failed: ${reason}\nLogs are kept in results/${batchId}`);
    return signal.aborted ? 130 : 1;
  } finally {
    attempt(() => netem('off'));
  }
}

process.exitCode = await main();
