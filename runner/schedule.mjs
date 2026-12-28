/**
 * One row of client.jsonl (docs/LOG_SCHEMA.md, section 5).
 * @typedef {Object} SendRecord
 * @property {number} id
 * @property {number} due_ms            Planned send time on the client clock
 * @property {number|null} send_ms      Actual time just before startSend(id); null if never started
 * @property {'sent'|'send_error'|'not_sent'} status
 * @property {string|null} error        err.message, 'connection_closed' for not_sent, or null
 */

/**
 * @typedef {Object} ScheduleOptions
 * @property {number} t0                              Due time of ID 0
 * @property {number} count                           Number of messages
 * @property {number} intervalMs                      Planned gap between messages
 * @property {() => number} now                       Current client time in ms
 * @property {(ms: number) => Promise<void>} sleep    May wake slightly early or late
 * @property {() => boolean} isOpen                   False once the connection is lost
 * @property {(id: number) => (void|Promise<void>)} startSend
 *   WS returns nothing. WT returns a promise that settles when its stream finishes.
 *   Either may throw synchronously.
 */

/**
 * Sends IDs 0..count-1 on schedule and returns one record per ID, in ID order.
 * `pending` holds the unfinished sends. Promise.all(pending) must never reject,
 * and once it resolves every record has its final status.
 *
 * Keep this function self-contained (no imports): it will run inside Chromium.
 *
 * @param {ScheduleOptions} options
 * @returns {Promise<{ records: SendRecord[], pending: Promise<void>[] }>}
 */
export async function runSchedule({ t0, count, intervalMs, now, sleep, isOpen, startSend }) {
  const records = [];
  const pending = [];

  for (let id = 0; id < count; id += 1) {
    const due = t0 + id * intervalMs;
    // A timer may wake early, so trust the clock rather than the sleep.
    while (now() < due) await sleep(due - now());

    const record = { id, due_ms: due, send_ms: null, status: 'not_sent', error: 'connection_closed' };
    records.push(record);
    if (!isOpen()) continue;

    const fail = (err) => {
      record.status = 'send_error';
      record.error = err instanceof Error ? err.message : String(err);
    };
    record.status = 'sent';
    record.error = null;
    record.send_ms = now();
    try {
      // Not awaited: a slow send must never delay the next message.
      const finished = startSend(id);
      if (finished) pending.push(finished.catch(fail));
    } catch (err) {
      fail(err);
    }
  }

  return { records, pending };
}
