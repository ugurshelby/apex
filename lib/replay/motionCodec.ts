/**
 * Binary motion track codec (`APXM` format, Faz 32 / Contract S11.2 §4.4).
 *
 * Header (14 bytes, little-endian):
 *   0..3   ASCII 'APXM'
 *   4      u8  version (1)
 *   5      u8  carCount
 *   6..7   u16 sampleCount
 *   8..11  u32 t0Ms (pack time of sample 0, milliseconds)
 *   12..13 u16 dtMs (interval between consecutive samples, e.g. 500ms at 2 Hz)
 *
 * Payload:
 *   Uint16 LE array of length `sampleCount * carCount` (sample-major order,
 *   cars ordered identically to `manifest.motion.cars`).
 *
 * Bit layout per Uint16 sample:
 *   0..13  Track progress along normalized centerline (0..16383)
 *   14     DRS open (0x4000; always 0 when `manifest.drs === false`)
 *   15     Off-line: pit lane, garage, or stopped car (0x8000)
 *   0xFFFF Missing sample (`MOTION_MISSING`)
 */

export const APXM_MAGIC = [0x41, 0x50, 0x58, 0x4d] as const; // 'APXM'
export const APXM_VERSION = 1;
export const APXM_HEADER_BYTES = 14;

export const PROGRESS_MASK = 0x3fff; // bits 0..13 (0..16383)
export const PROGRESS_MAX = 16_383;
export const BIT_DRS = 0x4000;
export const BIT_OFFLINE = 0x8000;
export const MOTION_MISSING = 0xffff;

export interface MotionSampleFlags {
  /** Normalized track progress in `[0, 1)`. */
  progress: number;
  drs: boolean;
  offLine: boolean;
}

export interface DecodedMotionChunk {
  version: number;
  carCount: number;
  sampleCount: number;
  t0Ms: number;
  dtMs: number;
  /** Raw packed Uint16 values (`sampleIndex * carCount + carIndex`). */
  values: Uint16Array;
}

/** Encodes a normalized sample into a 16-bit APXM value. */
export function encodeMotionValue(sample: MotionSampleFlags | null, allowDrs: boolean): number {
  if (!sample || !Number.isFinite(sample.progress)) return MOTION_MISSING;
  const wrapped = ((sample.progress % 1) + 1) % 1;
  const quantized = Math.min(PROGRESS_MAX, Math.max(0, Math.round(wrapped * PROGRESS_MAX)));
  let packed = quantized & PROGRESS_MASK;
  if (allowDrs && sample.drs) packed |= BIT_DRS;
  if (sample.offLine) packed |= BIT_OFFLINE;
  // Guard against accidental 0xFFFF collision (quantized === 0x3FFF && drs && offLine).
  if (packed === MOTION_MISSING) packed = (PROGRESS_MAX - 1) | BIT_DRS | BIT_OFFLINE;
  return packed;
}

/** Decodes a 16-bit APXM value back to `{ progress, drs, offLine }` or `null` for `0xFFFF`. */
export function decodeMotionValue(packed: number): MotionSampleFlags | null {
  if ((packed & 0xffff) === MOTION_MISSING) return null;
  const quantized = packed & PROGRESS_MASK;
  return {
    progress: quantized / PROGRESS_MAX,
    drs: (packed & BIT_DRS) !== 0,
    offLine: (packed & BIT_OFFLINE) !== 0,
  };
}

export function encodeMotionChunk(opts: {
  carCount: number;
  sampleCount: number;
  t0Ms: number;
  dtMs: number;
  values: Uint16Array;
}): Uint8Array {
  const { carCount, sampleCount, t0Ms, dtMs, values } = opts;
  if (carCount < 1 || carCount > 255) throw new RangeError('carCount must be in 1..255');
  if (sampleCount < 1 || sampleCount > 65_535) throw new RangeError('sampleCount must be in 1..65535');
  if (values.length !== carCount * sampleCount) {
    throw new RangeError(
      `values length (${String(values.length)}) must equal carCount * sampleCount (${String(carCount * sampleCount)})`,
    );
  }

  const totalBytes = APXM_HEADER_BYTES + values.length * 2;
  const buf = new Uint8Array(totalBytes);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  buf[0] = APXM_MAGIC[0];
  buf[1] = APXM_MAGIC[1];
  buf[2] = APXM_MAGIC[2];
  buf[3] = APXM_MAGIC[3];
  view.setUint8(4, APXM_VERSION);
  view.setUint8(5, carCount);
  view.setUint16(6, sampleCount, true);
  view.setUint32(8, Math.max(0, Math.round(t0Ms)), true);
  view.setUint16(12, Math.max(1, Math.round(dtMs)), true);

  for (let i = 0; i < values.length; i++) {
    view.setUint16(APXM_HEADER_BYTES + i * 2, values.at(i) ?? MOTION_MISSING, true);
  }

  return buf;
}

export function decodeMotionChunk(bytes: Uint8Array): DecodedMotionChunk {
  if (bytes.byteLength < APXM_HEADER_BYTES) {
    throw new Error('APXM chunk too short');
  }
  if (
    bytes[0] !== APXM_MAGIC[0] ||
    bytes[1] !== APXM_MAGIC[1] ||
    bytes[2] !== APXM_MAGIC[2] ||
    bytes[3] !== APXM_MAGIC[3]
  ) {
    throw new Error('Invalid APXM magic header');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(4);
  if (version !== APXM_VERSION) {
    throw new Error(`Unsupported APXM version: ${String(version)}`);
  }

  const carCount = view.getUint8(5);
  const sampleCount = view.getUint16(6, true);
  const t0Ms = view.getUint32(8, true);
  const dtMs = view.getUint16(12, true);
  if (carCount < 1 || sampleCount < 1 || dtMs < 1) {
    throw new Error('Invalid APXM header: carCount, sampleCount, and dtMs must be >= 1');
  }
  const expectedLen = carCount * sampleCount;
  const expectedBytes = APXM_HEADER_BYTES + expectedLen * 2;
  if (bytes.byteLength !== expectedBytes) {
    throw new Error(
      `APXM byte length mismatch: expected ${String(expectedBytes)}, got ${String(bytes.byteLength)}`,
    );
  }

  const values = new Uint16Array(expectedLen);
  for (let i = 0; i < expectedLen; i++) {
    values.set([view.getUint16(APXM_HEADER_BYTES + i * 2, true)], i);
  }

  return { version, carCount, sampleCount, t0Ms, dtMs, values };
}
