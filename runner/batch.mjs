import { analyzeClock, computeMedian } from '../analyzer/metrics.mjs';

export function pairSpec(pair) {
  return {
    pair,
    dir: `pair-${String(pair).padStart(2, '0')}`,
    order: pair % 2 === 1 ? ['ws', 'wt'] : ['wt', 'ws'],
  };
}

/**
 * Runs `target` pairs, then adds whole pairs while fewer than `minimum` are
 * usable, up to `maximum`. runPair throws on a measurement error, which stops
 * the batch.
 */
export async function runBatch({ runPair, countUsablePairs, target = 6, minimum = 5, maximum = 10 }) {
  let pairsRun = 0;
  while (pairsRun < target || (pairsRun < maximum && countUsablePairs() < minimum)) {
    await runPair(pairSpec(pairsRun + 1));
    pairsRun += 1;
  }
  return { pairsRun, usable: countUsablePairs() };
}

export function medianLatency({ clock, clientRecords, serverRecords }) {
  const { offset_ms: offset } = analyzeClock(clock);
  const sendById = new Map(clientRecords.map((row) => [row.id, row.send_ms]));
  return computeMedian(serverRecords
    .filter((row) => row.valid && typeof sendById.get(row.id) === 'number')
    .map((row) => row.recv_ms - sendById.get(row.id) - offset));
}

/** The configured delay is 100 ms. SPEC section 3 accepts 90-110 ms. */
export function checkDelay(offMedian, delayMedian) {
  if (offMedian === null || delayMedian === null) return false;
  const added = delayMedian - offMedian;
  return added >= 90 && added <= 110;
}
