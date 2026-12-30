import { expect, it, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/f1-season/route';
import { CURRENT_SEASON, F1_SEASON_MIN } from '@/lib/f1Calendar';

const query = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ getSupabaseClient: () => ({ from: () => query }) }));
vi.mock('@/lib/rateLimit', () => ({ applyRateLimit: () => Promise.resolve({ success: true }) }));

function read(year: number) {
  return GET(new NextRequest('http://localhost/api/f1-season?path=' + String(year)));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
});
afterEach(() => { vi.unstubAllGlobals(); });

it.each([F1_SEASON_MIN - 1, CURRENT_SEASON + 1])('rejects %i before IO', async year => {
  expect((await read(year)).status).toBe(400);
  expect(query.select).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('reads only the newest historical snapshot', async () => {
  query.maybeSingle.mockResolvedValue({ data: { data: {}, fetched_at: '2001-01-01' } });
  expect((await read(F1_SEASON_MIN)).headers.get('x-data-source')).toBe('snapshot');
  expect(query.order).toHaveBeenCalledWith('fetched_at', { ascending: false });
  expect(query.limit).toHaveBeenCalledWith(1);
  expect(fetch).not.toHaveBeenCalled();
});

it.each(['503', 'timeout'])('serves the retained stale row on %s', async failure => {
  query.maybeSingle.mockResolvedValueOnce({ data: { data: { ok: true }, fetched_at: '2001-01-01' } });
  if (failure === 'timeout') vi.mocked(fetch).mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
  const res = await read(CURRENT_SEASON);
  expect(fetch).toHaveBeenCalledOnce();
  expect(query.maybeSingle).toHaveBeenCalledOnce();
  expect(res.headers.get('x-data-source')).toBe('snapshot-stale');
  expect(await res.json()).toEqual({ ok: true });
});

it.each([
  ['an empty table', () => Response.json({ MRData: { RaceTable: { Races: [] } } })],
  ['a 404', () => new Response(null, { status: 404 })],
])('keeps the stored row when upstream answers with %s', async (_name, upstream) => {
  query.maybeSingle.mockResolvedValueOnce({ data: { data: { ok: true }, fetched_at: '2001-01-01' } });
  vi.mocked(fetch).mockResolvedValueOnce(upstream());
  const res = await read(CURRENT_SEASON);
  expect(res.headers.get('x-data-source')).toBe('snapshot-stale');
  expect(await res.json()).toEqual({ ok: true });
});
