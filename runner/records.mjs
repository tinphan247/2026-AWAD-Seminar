/**
 * Converts the browser's raw output into run.json, clock.json and client.jsonl
 * contents (docs/LOG_SCHEMA.md, sections 3-5).
 */
export function toRunFiles(raw, { batchId, kind, pair, protocol, orderInPair, observedProtocol, count }) {
  const setupOk = raw.setupError === null;
  const clientRecords = setupOk
    ? raw.records
    : Array.from({ length: count }, (_, id) => (
      { id, due_ms: null, send_ms: null, status: 'not_sent', error: 'setup_failed' }));

  const sendTimes = clientRecords.map((row) => row.send_ms).filter((ms) => ms !== null);
  const interrupted = setupOk && raw.disconnectReason !== null;
  let status = 'ok';
  if (!setupOk) status = 'setup_failed';
  else if (interrupted) status = 'interrupted';

  const run = {
    batch_id: batchId,
    kind,
    pair,
    protocol,
    order_in_pair: orderInPair,
    observed_protocol: observedProtocol,
    payload_sha256: raw.payloadSha256,
    open_ms: raw.openMs,
    ready_ms: raw.readyMs,
    setup_ok: setupOk,
    setup_error: raw.setupError,
    t0_ms: raw.t0Ms,
    last_send_ms: sendTimes.length > 0 ? Math.max(...sendTimes) : null,
    cutoff_client_ms: raw.cutoffMs,
    disconnected_early: interrupted,
    disconnect_reason: interrupted ? raw.disconnectReason : null,
    status,
    error: null,
    max_in_flight: raw.maxInFlight,
    max_buffered_amount: raw.maxBufferedAmount,
  };
  return { run, clock: { before: raw.before, after: raw.after }, clientRecords };
}
