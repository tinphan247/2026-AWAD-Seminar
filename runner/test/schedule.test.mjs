import test from 'node:test';
import assert from 'node:assert/strict';

import { runSchedule } from '../schedule.mjs';

// Fake clock: tests run instantly and give the same result every time.
function makeClock({ lateMs = 0, earlyMs = 0 } = {}) {
  let time = 0;
  let sleeps = 0;
  return {
    now: () => time,
    advance: (ms) => { time += ms; },
    sleep: async (ms) => {
      sleeps += 1;
      if (sleeps > 20000) throw new Error('Too many sleeps: possible infinite loop');
      const early = ms > earlyMs ? earlyMs : 0;
      time += Math.max(0, ms - early + lateMs);
    },
  };
}

function options(clock, overrides = {}) {
  return {
    t0: 100,
    count: 10,
    intervalMs: 10,
    now: clock.now,
    sleep: clock.sleep,
    isOpen: () => true,
    startSend: () => {},
    ...overrides,
  };
}

test('sends every ID once, in order, at its due time', async () => {
  const sent = [];
  const { records } = await runSchedule(options(makeClock(), { startSend: (id) => { sent.push(id); } }));
  assert.deepEqual(sent, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(records[3], { id: 3, due_ms: 130, send_ms: 130, status: 'sent', error: null });
});

test('late timers do not accumulate delay over 1,000 messages', async () => {
  const { records } = await runSchedule(options(makeClock({ lateMs: 1.5 }), { count: 1000 }));
  assert.equal(records.length, 1000);
  assert.equal(records[999].due_ms, 10090);
  assert.ok(records[999].send_ms - records[999].due_ms <= 1.5);
});

test('never sends before the due time when a timer wakes early', async () => {
  const { records } = await runSchedule(options(makeClock({ earlyMs: 0.5 })));
  assert.equal(records.length, 10);
  for (const r of records) assert.ok(r.send_ms >= r.due_ms, `ID ${r.id} was sent early`);
});

test('handles a 35 ms stall without changing due times or skipping IDs', async () => {
  const clock = makeClock();
  const { records } = await runSchedule(options(clock, {
    startSend: (id) => { if (id === 2) clock.advance(35); },
  }));
  assert.deepEqual(records.map((r) => r.due_ms), [100, 110, 120, 130, 140, 150, 160, 170, 180, 190]);
  assert.deepEqual(records.map((r) => r.send_ms), [100, 110, 120, 155, 155, 155, 160, 170, 180, 190]);
});

test('an unfinished send does not block later IDs', async () => {
  const { records } = await runSchedule(options(makeClock(), {
    startSend: (id) => (id === 1 ? new Promise(() => {}) : undefined),
  }));
  assert.equal(records.length, 10);
  assert.equal(records[2].send_ms, 120);
});

test('records sync and async send errors, then continues', async () => {
  const { records, pending } = await runSchedule(options(makeClock(), {
    startSend: (id) => {
      if (id === 3) throw new Error('sync_failure');
      if (id === 5) return Promise.reject(new Error('stream_open_failed'));
      return undefined;
    },
  }));
  await Promise.all(pending);
  assert.deepEqual(records[3], { id: 3, due_ms: 130, send_ms: 130, status: 'send_error', error: 'sync_failure' });
  assert.deepEqual(records[5], { id: 5, due_ms: 150, send_ms: 150, status: 'send_error', error: 'stream_open_failed' });
  assert.equal(records[9].status, 'sent');
});

test('still writes one record per ID after the connection closes', async () => {
  const sent = [];
  const { records } = await runSchedule(options(makeClock(), {
    isOpen: () => sent.length < 7,
    startSend: (id) => { sent.push(id); },
  }));
  assert.equal(records.length, 10);
  assert.deepEqual(sent, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(records[7], { id: 7, due_ms: 170, send_ms: null, status: 'not_sent', error: 'connection_closed' });
  assert.equal(records[9].status, 'not_sent');
});
