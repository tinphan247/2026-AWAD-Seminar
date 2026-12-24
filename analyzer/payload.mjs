import { createHash } from 'node:crypto';

export const MESSAGE_COUNT = 1000;
export const PAYLOAD_BYTES = 100;

/**
 * Builds the deterministic 100-byte payload for a given message ID (0..999).
 * Bytes 0..3: uint32 big-endian ID
 * Bytes 4..99: (id + j) mod 256 for j = 0..95
 */
export function buildMessageBuffer(id) {
  if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) {
    throw new RangeError(`Invalid message ID: ${id}`);
  }
  const buf = Buffer.allocUnsafe(PAYLOAD_BYTES);
  buf.writeUInt32BE(id, 0);
  for (let j = 0; j < PAYLOAD_BYTES - 4; j += 1) {
    buf[4 + j] = (id + j) & 0xff;
  }
  return buf;
}

/**
 * Verifies a received buffer matches the expected 100-byte layout.
 * Returns { valid, id, error }.
 */
export function verifyMessageBuffer(buf, expectedCount = MESSAGE_COUNT) {
  if (!Buffer.isBuffer(buf)) {
    buf = Buffer.from(buf);
  }
  if (buf.length < 4) {
    return { valid: false, id: null, error: 'short_header' };
  }
  const id = buf.readUInt32BE(0);
  if (buf.length !== PAYLOAD_BYTES) {
    return { valid: false, id, error: 'wrong_size' };
  }
  if (id >= expectedCount) {
    return { valid: false, id, error: 'unknown_id' };
  }
  for (let j = 0; j < PAYLOAD_BYTES - 4; j += 1) {
    if (buf[4 + j] !== ((id + j) & 0xff)) {
      return { valid: false, id, error: 'bad_payload' };
    }
  }
  return { valid: true, id, error: null };
}

/**
 * Computes the canonical SHA-256 hex digest of all N message buffers concatenated by ID 0..N-1.
 */
export function computePayloadSha256(count = MESSAGE_COUNT) {
  const hash = createHash('sha256');
  for (let id = 0; id < count; id += 1) {
    hash.update(buildMessageBuffer(id));
  }
  return hash.digest('hex');
}
