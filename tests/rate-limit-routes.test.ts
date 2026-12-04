/**
 * 14.1: every public API route goes through applyRateLimit, so a header-less
 * request is limited in the shared fallback bucket (max/5) instead of skipping
 * the limiter. NODE_ENV is stubbed to production because applyRateLimit exempts
 * 'test'; Upstash env is empty, so the in-memory limiter is used.
 */

import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const MEDIA_MAX = 120;

async function loadMediaRoute() {
  vi.resetModules();
  return (await import('@/app/api/media/route')).GET;
}

function mediaRequest(headers: Record<string, string> = {}) {
  // Missing query params: the route answers 400 after the limiter, never touching Supabase.
  return new NextRequest('http://localhost/api/media', { headers });
}

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/media rate limit', () => {
  it('limits header-less requests in the shared fallback bucket (max/5)', async () => {
    const GET = await loadMediaRoute();
    const fallbackMax = Math.floor(MEDIA_MAX / 5);

    for (let i = 0; i < fallbackMax; i++) {
      expect((await GET(mediaRequest())).status).toBe(400);
    }
    const blocked = await GET(mediaRequest());
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  it('gives a request with x-real-ip the full quota', async () => {
    const GET = await loadMediaRoute();
    const headers = { 'x-real-ip': '203.0.113.7' };

    for (let i = 0; i < MEDIA_MAX; i++) {
      expect((await GET(mediaRequest(headers))).status).toBe(400);
    }
    expect((await GET(mediaRequest(headers))).status).toBe(429);
  });
});
