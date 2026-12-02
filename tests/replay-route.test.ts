import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getBuiltinMexicoReplayPack } from '@/lib/replay/builtinFixture';
import { decodeMotionChunk } from '@/lib/replay/motionCodec';

vi.mock('@/lib/rateLimit', () => ({
  applyRateLimit: () => Promise.resolve({ success: true, retryAfter: 0 }),
}));

const { GET } = await import('@/app/api/live-timing/route');

function makeReq(query: string): NextRequest {
  return new NextRequest(`http://localhost:3000/api/live-timing?${query}`);
}

describe('GET /api/live-timing replay frame and motion endpoints (Faz 32 / S11.3)', () => {
  const pack = getBuiltinMexicoReplayPack();
  const { packId, startT, durationS } = pack.manifest;

  it('returns an immutable v3 frame for a valid pack and aligned timestamp', async () => {
    const res = await GET(makeReq(`pack=${packId}&t=${String(startT)}`));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(res.headers.get('cache-control')).toContain('s-maxage=31536000');

    const body = (await res.json()) as { v: number; mode: string; live: boolean; replay?: { packId: string; t: number }; rows: unknown[] };
    expect(body.v).toBe(3);
    expect(body.mode).toBe('replay');
    expect(body.live).toBe(false);
    expect(body.replay?.packId).toBe(packId);
    expect(body.replay?.t).toBe(startT);
    expect(body.rows.length).toBeGreaterThanOrEqual(20);
  });

  it('rejects unaligned or out-of-range timestamps with 400 and unknown pack with 404', async () => {
    const badTick = await GET(makeReq(`pack=${packId}&t=3`));
    expect(badTick.status).toBe(400);

    const outOfRange = await GET(makeReq(`pack=${packId}&t=${String(durationS + 400)}`));
    expect(outOfRange.status).toBe(400);

    const unknownPack = await GET(makeReq('pack=2026-99-race-deadbeef&t=0'));
    expect(unknownPack.status).toBe(404);
  });

  it('serves immutable binary APXM motion chunks', async () => {
    const res = await GET(makeReq(`pack=${packId}&chunk=0`));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/octet-stream');
    expect(res.headers.get('cache-control')).toContain('immutable');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const decoded = decodeMotionChunk(bytes);
    expect(decoded.version).toBe(1);
    expect(decoded.carCount).toBe(pack.manifest.motion.cars.length);
  });
});
