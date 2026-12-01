import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { LiveTimingV2ResponseSchema } from '@/lib/live/types';

vi.mock('@/lib/rateLimit', () => ({
  applyRateLimit: vi.fn(() => Promise.resolve({ success: true, retryAfter: 0 })),
}));

function makeRequest(ip = '203.0.113.10'): NextRequest {
  return new NextRequest('https://apex.invalid/api/live-timing', {
    headers: { 'x-forwarded-for': ip },
  });
}

describe('GET /api/live-timing (Faz 25.3)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'log').mockImplementation(() => {
      /* silent */
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {
      /* silent */
    });
    vi.spyOn(console, 'error').mockImplementation(() => {
      /* silent */
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('without credentials on 401: returns exact legacy restricted body and 60s cache header', async () => {
    vi.stubEnv('OPENF1_USERNAME', '');
    vi.stubEnv('OPENF1_PASSWORD', '');
    vi.stubEnv('LIVE_SOURCE', '');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ detail: 'Live F1 session in progress.' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    );

    const { GET } = await import('@/app/api/live-timing/route');
    const res = await GET(makeRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(
      'public, s-maxage=60, stale-while-revalidate=60',
    );
    expect(await res.json()).toEqual({
      live: true,
      restricted: true,
      sessionName: null,
      circuitShortName: null,
      rows: [],
    });
  });

  it('ignores LIVE_SOURCE=replay when VERCEL_ENV=production', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('LIVE_SOURCE', 'replay');
    vi.stubEnv('OPENF1_USERNAME', '');
    vi.stubEnv('OPENF1_PASSWORD', '');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');

    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: 'Restricted' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { GET } = await import('@/app/api/live-timing/route');
    const res = await GET(makeRequest());
    const body = (await res.json()) as { restricted?: boolean; rows: unknown[] };
    expect(fetchMock).toHaveBeenCalled();
    expect(body.restricted).toBe(true);
    expect(body.rows).toHaveLength(0);
  });

  it('serves v2 replay payload with 4s CDN cache outside production when LIVE_SOURCE=replay', async () => {
    vi.stubEnv('VERCEL_ENV', 'development');
    vi.stubEnv('LIVE_SOURCE', 'replay');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');

    const { GET } = await import('@/app/api/live-timing/route');
    const res = await GET(makeRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(
      'public, s-maxage=4, stale-while-revalidate=10',
    );
    const body: unknown = await res.json();
    const parsed = LiveTimingV2ResponseSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.live).toBe(true);
      expect(parsed.data.circuitShortName).toBe('Mexico City');
    }
  });

  it('never leaks upstream provider error text on 502 failure', async () => {
    vi.stubEnv('VERCEL_ENV', 'development');
    vi.stubEnv('LIVE_SOURCE', '');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');

    vi.doMock('@/lib/live/engine', () => ({
      createLiveEngine: () => ({
        getLiveState: () =>
          Promise.reject(new Error('OpenF1 internal secret stacktrace api.openf1.org')),
      }),
    }));

    const { GET } = await import('@/app/api/live-timing/route');
    const res = await GET(makeRequest());
    expect(res.status).toBe(502);
    expect(res.headers.get('Retry-After')).toBe('15');
    const text = await res.text();
    expect(text).toContain('Live timing unavailable');
    expect(text).not.toContain('openf1');
    expect(text).not.toContain('secret');

    vi.doUnmock('@/lib/live/engine');
  });
});
