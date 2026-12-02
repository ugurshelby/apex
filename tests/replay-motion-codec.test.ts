import { describe, expect, it } from 'vitest';
import {
  APXM_HEADER_BYTES,
  BIT_DRS,
  BIT_OFFLINE,
  decodeMotionChunk,
  decodeMotionValue,
  encodeMotionChunk,
  encodeMotionValue,
  MOTION_MISSING,
  PROGRESS_MAX,
} from '@/lib/replay/motionCodec';

describe('Replay APXM motion codec (S11.2 §4.4)', () => {
  it('round-trips progress, DRS bit 14, off-line bit 15, and 0xFFFF missing sentinel', () => {
    expect(encodeMotionValue(null, true)).toBe(MOTION_MISSING);
    expect(decodeMotionValue(MOTION_MISSING)).toBeNull();

    const p0 = encodeMotionValue({ progress: 0.5, drs: true, offLine: false }, true);
    expect((p0 & BIT_DRS) !== 0).toBe(true);
    expect((p0 & BIT_OFFLINE) !== 0).toBe(false);
    const d0 = decodeMotionValue(p0);
    expect(d0?.drs).toBe(true);
    expect(d0?.offLine).toBe(false);
    expect(d0?.progress).toBeCloseTo(0.5, 3);

    // When allowDrs is false (2026 season), bit 14 is always forced to 0.
    const noDrs = encodeMotionValue({ progress: 0.25, drs: true, offLine: true }, false);
    expect((noDrs & BIT_DRS) !== 0).toBe(false);
    expect((noDrs & BIT_OFFLINE) !== 0).toBe(true);
    const dNoDrs = decodeMotionValue(noDrs);
    expect(dNoDrs?.drs).toBe(false);
    expect(dNoDrs?.offLine).toBe(true);
    expect(dNoDrs?.progress).toBeCloseTo(0.25, 3);

    // Guard against 0xFFFF collision at max progress + drs + offLine.
    const edge = encodeMotionValue({ progress: 1 - 1e-6, drs: true, offLine: true }, true);
    expect(edge).not.toBe(MOTION_MISSING);
    const dEdge = decodeMotionValue(edge);
    expect(dEdge).not.toBeNull();
    expect(dEdge?.progress).toBeGreaterThan((PROGRESS_MAX - 2) / PROGRESS_MAX);
  });

  it('encodes and decodes APXM binary chunks accurately and rejects corrupt bytes', () => {
    const values = new Uint16Array([
      encodeMotionValue({ progress: 0.1, drs: false, offLine: false }, false),
      MOTION_MISSING,
      encodeMotionValue({ progress: 0.9, drs: false, offLine: true }, false),
      encodeMotionValue({ progress: 0.4, drs: true, offLine: false }, true),
    ]);
    const chunk = encodeMotionChunk({
      carCount: 2,
      sampleCount: 2,
      t0Ms: 120_000,
      dtMs: 500,
      values,
    });
    expect(chunk.byteLength).toBe(APXM_HEADER_BYTES + 4 * 2);

    const decoded = decodeMotionChunk(chunk);
    expect(decoded.version).toBe(1);
    expect(decoded.carCount).toBe(2);
    expect(decoded.sampleCount).toBe(2);
    expect(decoded.t0Ms).toBe(120_000);
    expect(decoded.dtMs).toBe(500);
    expect(Array.from(decoded.values)).toEqual(Array.from(values));

    const badMagic = new Uint8Array(chunk);
    badMagic[0] = 0x00;
    expect(() => decodeMotionChunk(badMagic)).toThrow(/magic/);
    expect(() => decodeMotionChunk(chunk.slice(0, 6))).toThrow(/short/);

    // Reject zero dtMs / carCount / sampleCount header fields (prevents div-by-zero in interpolator).
    const zeroDt = new Uint8Array(APXM_HEADER_BYTES);
    zeroDt.set([0x41, 0x50, 0x58, 0x4d, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(() => decodeMotionChunk(zeroDt)).toThrow(/dtMs|carCount|sampleCount/);
  });
});
