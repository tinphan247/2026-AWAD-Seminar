#!/usr/bin/env node
import { resolve } from 'node:path';
import { analyzeBatchDir, formatSummaryReport } from './analyze.mjs';

function parseArgs(argv) {
  const args = argv.slice(2);
  let batchDir = null;
  let writeOutputs = true;
  let strict = false;
  let jsonOnly = false;

  for (const arg of args) {
    if (arg === '--no-write') {
      writeOutputs = false;
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--json') {
      jsonOnly = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node analyzer/cli.mjs <batch-dir> [--no-write] [--strict] [--json]');
      process.exit(0);
    } else if (!batchDir) {
      batchDir = arg;
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }

  if (!batchDir) {
    console.error('Error: missing <batch-dir>. Usage: node analyzer/cli.mjs <batch-dir> [--no-write] [--strict] [--json]');
    process.exit(2);
  }

  return { batchDir: resolve(batchDir), writeOutputs, strict, jsonOnly };
}

function main() {
  const { batchDir, writeOutputs, strict, jsonOnly } = parseArgs(process.argv);
  const { summary } = analyzeBatchDir(batchDir, { writeOutputs });

  if (jsonOnly) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(formatSummaryReport(summary));
    if (writeOutputs) {
      console.log(`\nWrote ${resolve(batchDir, 'runs.csv')} and ${resolve(batchDir, 'summary.json')}`);
    }
  }

  if (strict) {
    const failed = summary.measurement_error_runs > 0 || summary.valid_paired_p95_count < 5;
    if (failed) {
      console.error(`Strict check failed: ${summary.warnings.join(', ')}`);
      process.exit(1);
    }
  }
}

main();
