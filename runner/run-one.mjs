import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { analyzeClock, parseNetworkTxt } from '../analyzer/metrics.mjs';
import { computePayloadSha256 } from '../analyzer/payload.mjs';
import { measureInPage } from './page.mjs';
import { toRunFiles } from './records.mjs';
import { runSchedule } from './schedule.mjs';

const TLS_DIR = '/tmp/d3-tls';
const SERVER_START_TIMEOUT_MS = 10000;
const PAGE_TIMEOUT_MS = 60000;

export const netem = (mode) => execFileSync('d3-netem', [mode], { encoding: 'utf8' });

export function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

export function observedProtocol(serverOutput) {
  if (/ ws HTTP\/1\.1 /.test(serverOutput)) return 'websocket/http1.1';
  if (/ wt HTTP\/3 /.test(serverOutput)) return 'webtransport/h3';
  return null;
}

/**
 * Returns the reasons this run cannot be trusted. Slow messages, lost messages
 * and failed setups are results, so they are not listed here.
 */
export function checkRun({ run, clock, serverRecords, networkText, mode, expectedSha256 }) {
  const errors = [];
  if (run.payload_sha256 !== expectedSha256) errors.push('payload_hash_mismatch');
  errors.push(...analyzeClock(clock).errors);
  // tc leaves dropped packets out of "Sent", so count both.
  const network = parseNetworkTxt(networkText);
  if (mode !== 'off' && !(network.netem_sent_pkts + network.netem_dropped_pkts > 0)) errors.push('netem_not_traversed');
  if (run.setup_ok && !run.observed_protocol) errors.push('protocol_not_confirmed');
  if (run.protocol === 'wt') {
    const idByStream = new Map();
    const reused = serverRecords.filter((row) => row.valid).some((row) => {
      const known = idByStream.get(row.stream_id);
      idByStream.set(row.stream_id, row.id);
      return known !== undefined && known !== row.id;
    });
    if (reused) errors.push('wt_stream_reused');
  }
  return errors;
}

// Reads the kernel's socket tables, so the check sends no packets through netem.
function serverIsListening() {
  const hasPort = (table, port) => readFileSync(`/proc/net/${table}`, 'utf8')
    .includes(`0100007F:${port.toString(16).toUpperCase().padStart(4, '0')} 00000000:0000`);
  return hasPort('tcp', 8443) && hasPort('tcp', 4443) && hasPort('udp', 4443);
}

async function startServer(dir) {
  const output = openSync(join(dir, 'server.txt'), 'wx');
  const child = spawn('d3-server', [dir], { stdio: ['ignore', output, output] });
  closeSync(output);
  const exited = new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve(code ?? signal));
    child.once('error', (err) => resolve(err.message));
  });
  let stopped = false;
  exited.then(() => { stopped = true; });
  const stop = () => {
    child.kill('SIGTERM');
    return exited;
  };
  const deadline = Date.now() + SERVER_START_TIMEOUT_MS;
  while (!serverIsListening()) {
    if (stopped || Date.now() > deadline) {
      await stop();
      throw new Error('server_not_ready');
    }
    await delay(50);
  }
  return { stop };
}

/**
 * Chromium sometimes drops its first connections while it is still starting,
 * for example with ERR_CERT_VERIFIER_CHANGED. Nothing is measured until this
 * page has loaded, so a retry cannot affect the results.
 * No new attempt starts once `signal` is aborted.
 */
export async function openControlPage(browser, signal, attempts = 3) {
  for (let attempt = 1; ; attempt += 1) {
    signal?.throwIfAborted();
    const page = await browser.newPage();
    try {
      await page.goto('https://127.0.0.1:8443/');
      return page;
    } catch (err) {
      await page.close();
      if (attempt >= attempts || !err.message.includes('net::ERR_')) throw err;
      console.warn(`Control page retry: ${err.message.split('\n')[0]}`);
    }
  }
}

async function measureInChromium({ protocol, count, dir, signal }) {
  const { chromium } = await import('playwright-core');
  const spki = readFileSync(join(TLS_DIR, 'spki'), 'utf8');
  const certHash = [...createHash('sha256').update(readFileSync(join(TLS_DIR, 'cert.der'))).digest()];
  const networkFile = join(dir, 'network.txt');

  // Each launch uses a new temporary profile.
  const browser = await chromium.launch({
    executablePath: chromium.executablePath(),
    args: [`--ignore-certificate-errors-spki-list=${spki}`],
    handleSIGINT: false,
    handleSIGTERM: false,
  });
  const limit = AbortSignal.any([signal, AbortSignal.timeout(PAGE_TIMEOUT_MS)]);
  const stopped = new Promise((_, reject) => {
    const stop = () => reject(new Error(signal.aborted ? 'cancelled' : 'page_timeout'));
    if (limit.aborted) stop();
    else limit.addEventListener('abort', stop, { once: true });
  });
  // Closing the browser rejects work that is still pending after a stop; the race already handles that.
  const orStopped = (work) => Promise.race([stopped, work]);
  try {
    const page = await orStopped(openControlPage(browser, limit));
    await orStopped(page.evaluate(`globalThis.runSchedule = ${runSchedule.toString()}`));

    writeFileSync(networkFile, `=== BEFORE ===\n${netem('status')}`);
    try {
      return await orStopped(page.evaluate(measureInPage, { protocol, count, certHash }));
    } finally {
      writeFileSync(networkFile, `=== AFTER ===\n${netem('status')}`, { flag: 'a' });
    }
  } finally {
    await browser.close();
  }
}

const NOT_MEASURED = {
  payloadSha256: null, before: [], after: [], openMs: null, readyMs: null, setupError: 'not_measured',
  t0Ms: null, records: [], cutoffMs: null, disconnectReason: null, maxInFlight: null, maxBufferedAmount: null,
};

/**
 * Measures one protocol once, with its own server process and browser.
 * Files are written even when the measurement fails. `errors` lists the reasons.
 */
export async function runOne({ dir, mode, protocol, count, batchId, kind, pair, orderInPair, signal }) {
  mkdirSync(dirname(dir), { recursive: true });
  mkdirSync(dir); // Fails if this run already has a folder.

  const errors = [];
  let raw = NOT_MEASURED;
  try {
    signal.throwIfAborted();
    netem(mode);
    const server = await startServer(dir);
    try {
      raw = await measureInChromium({ protocol, count, dir, signal });
    } finally {
      const exit = await server.stop();
      if (exit !== 0) errors.push(`server_exit_${exit}`);
    }
  } catch (err) {
    errors.push(signal.aborted ? 'cancelled' : err.message.split('\n')[0]);
  }

  const readText = (name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : '');
  const serverRecords = readText('server.jsonl').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const { run, clock, clientRecords } = toRunFiles(raw, {
    batchId, kind, pair, protocol, orderInPair, count, observedProtocol: observedProtocol(readText('server.txt')),
  });
  if (raw !== NOT_MEASURED) {
    errors.push(...checkRun({
      run, clock, serverRecords, networkText: readText('network.txt'), mode, expectedSha256: computePayloadSha256(count),
    }));
  }
  if (errors.length > 0) {
    run.status = 'measurement_error';
    run.error = errors.join('; ');
  }

  writeJson(join(dir, 'run.json'), run);
  writeJson(join(dir, 'clock.json'), clock);
  writeFileSync(join(dir, 'client.jsonl'), clientRecords.map((row) => JSON.stringify(row)).join('\n') + '\n');
  return { run, clock, clientRecords, serverRecords, errors };
}
