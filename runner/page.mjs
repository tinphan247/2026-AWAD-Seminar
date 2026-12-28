/**
 * Runs inside Chromium through page.evaluate, so it must not use imports.
 * runSchedule has to be installed as globalThis.runSchedule first.
 * All times are performance.now() values of this page.
 */
export async function measureInPage({ protocol, count, certHash }) {
  const CLOCK_SAMPLES = 20;
  const PAYLOAD_BYTES = 100;
  const INTERVAL_MS = 10;
  const START_DELAY_MS = 100;
  const SETTLE_MS = 5000;
  const SETUP_TIMEOUT_MS = 15000;

  const now = () => performance.now();
  // setTimeout drops fractions. Rounding up avoids an early wake followed by
  // a second timer, which Chromium may stretch to 4 ms.
  const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, Math.ceil(ms)); });

  // --- Clock calibration on the unshaped control port ---
  const control = new WebSocket('wss://127.0.0.1:8443/clock-stream');
  await new Promise((resolve, reject) => {
    control.onopen = resolve;
    control.onerror = () => reject(new Error('clock_connection_failed'));
  });
  async function sampleClock() {
    const samples = [];
    for (let i = 0; i < CLOCK_SAMPLES; i += 1) {
      const reply = new Promise((resolve, reject) => {
        control.onmessage = (event) => resolve({ c3: now(), data: event.data });
        control.onclose = () => reject(new Error('clock_connection_closed'));
      });
      const c0 = now();
      control.send('t');
      const { c3, data } = await reply;
      const { s1, s2 } = JSON.parse(data);
      samples.push({ c0, s1, s2, c3 });
    }
    return samples;
  }
  const before = await sampleClock();

  // --- Payloads: 4-byte big-endian ID, then (id + j) mod 256 ---
  const workload = new Uint8Array(count * PAYLOAD_BYTES);
  const view = new DataView(workload.buffer);
  const payloads = [];
  for (let id = 0; id < count; id += 1) {
    const start = id * PAYLOAD_BYTES;
    view.setUint32(start, id);
    for (let j = 0; j < PAYLOAD_BYTES - 4; j += 1) workload[start + 4 + j] = id + j;
    payloads.push(workload.subarray(start, start + PAYLOAD_BYTES));
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', workload));
  const payloadSha256 = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');

  // --- Connection setup ---
  let connection = null;
  let open = false;
  let disconnectReason = null;
  const lost = (reason) => {
    open = false;
    disconnectReason ??= reason;
  };
  const connect = () => new Promise((resolve, reject) => {
    if (protocol === 'ws') {
      connection = new WebSocket('wss://127.0.0.1:4443/ws');
      connection.onopen = resolve;
      connection.onerror = () => reject(new Error('websocket_open_failed'));
      connection.onclose = (event) => lost(`closed:${event.code}`);
    } else {
      connection = new WebTransport('https://127.0.0.1:4443/wt', {
        serverCertificateHashes: [{ algorithm: 'sha-256', value: new Uint8Array(certHash) }],
      });
      connection.closed.then(() => lost('closed'), (err) => lost(`closed:${err.message}`));
      connection.ready.then(resolve, reject);
    }
  });

  let setupTimer;
  let readyMs = null;
  let setupError = null;
  const openMs = now();
  try {
    await Promise.race([
      connect().then(() => { readyMs = now(); }),
      new Promise((_, reject) => {
        setupTimer = setTimeout(() => reject(new Error('setup_timeout')), SETUP_TIMEOUT_MS);
      }),
    ]);
    open = disconnectReason === null;
  } catch (err) {
    setupError = err.message || String(err);
  } finally {
    clearTimeout(setupTimer);
  }

  // --- Send, then wait for the cutoff ---
  let t0Ms = null;
  let cutoffMs = null;
  let records = [];
  let inFlight = 0;
  let maxInFlight = protocol === 'wt' ? 0 : null;
  let maxBufferedAmount = protocol === 'ws' ? 0 : null;
  const diagnostics = [];

  async function sendOnStream(payload) {
    try {
      const stream = await connection.createUnidirectionalStream();
      const writer = stream.getWriter();
      await writer.write(payload);
      await writer.close();
    } finally {
      inFlight -= 1;
    }
  }
  function startSend(id) {
    if (protocol === 'ws') {
      connection.send(payloads[id]);
      const amount = connection.bufferedAmount;
      maxBufferedAmount = Math.max(maxBufferedAmount, amount);
      diagnostics[id] = { buffered_amount: amount };
      return undefined;
    }
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    diagnostics[id] = { in_flight: inFlight };
    return sendOnStream(payloads[id]);
  }

  if (setupError === null) {
    t0Ms = readyMs + START_DELAY_MS;
    const schedule = await globalThis.runSchedule({
      t0: t0Ms, count, intervalMs: INTERVAL_MS, now, sleep, isOpen: () => open, startSend,
    });
    const lastSendMs = schedule.records.findLast((row) => row.send_ms !== null)?.send_ms ?? null;
    if (lastSendMs !== null) {
      cutoffMs = lastSendMs + SETTLE_MS;
      while (now() < cutoffMs) await sleep(cutoffMs - now());
    }
    // Copy now: closing the session below rejects unfinished sends, and those
    // failures are ours, not the network's.
    records = schedule.records.map((row) => ({ ...row, ...diagnostics[row.id] }));
  }
  const reasonAtCutoff = setupError === null ? disconnectReason : null;

  const after = await sampleClock();
  control.onclose = null;
  control.close();
  try { connection?.close(); } catch { /* already closed */ }

  return {
    payloadSha256, before, after, openMs,
    // A connection that opens after the timeout still counts as failed.
    readyMs: setupError === null ? readyMs : null, setupError,
    t0Ms, records, cutoffMs,
    disconnectReason: reasonAtCutoff, maxInFlight, maxBufferedAmount,
  };
}
