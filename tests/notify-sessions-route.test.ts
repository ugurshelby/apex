/**
 * Watchdog tick tests for /api/cron/notify-sessions: verifies Jolpica calendar
 * read, fallback to stored f1_snapshots calendar on Jolpica outage, and
 * watchMissingRaceStories execution.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockFetchCalendar = vi.fn();
const mockSnapshotRead = vi.fn();
const mockWatchStories = vi.fn();

vi.mock('@/lib/cronAuth', () => ({
  isCronAuthorized: () => true,
  isCronTriggerAllowed: () => Promise.resolve(true),
}));

vi.mock('@/lib/f1/sources/jolpica', () => ({
  fetchCalendar: (...a: unknown[]) => mockFetchCalendar(...a),
}));

vi.mock('@/lib/watch/raceStory', () => ({
  watchMissingRaceStories: (...a: unknown[]) => mockWatchStories(...a),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'f1_snapshots') {
        const chain = {
          eq: () => chain,
          is: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: () => mockSnapshotRead(),
        };
        return { select: () => chain };
      }
      throw new Error(`Unexpected table read: ${table}`);
    },
  }),
}));

const { GET } = await import('@/app/api/cron/notify-sessions/route');

function sampleCalendar() {
  return {
    MRData: {
      RaceTable: {
        Races: [{ round: '17', raceName: 'Singapore Grand Prix', date: '2026-10-04', time: '12:00:00Z' }],
      },
    },
  };
}

function request() {
  return new NextRequest('http://localhost/api/cron/notify-sessions', {
    headers: { authorization: 'Bearer test' },
  });
}

beforeEach(() => {
  mockFetchCalendar.mockResolvedValue(sampleCalendar());
  mockSnapshotRead.mockResolvedValue({ data: null, error: null });
  mockWatchStories.mockResolvedValue({ checked: 1, retried: [], missing: [] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('/api/cron/notify-sessions (watchdog tick)', () => {
  it('loads the calendar from Jolpica and runs the race story watchdog', async () => {
    const res = await GET(request());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; calendarSource: string; racesChecked: number };
    expect(body).toMatchObject({ ok: true, calendarSource: 'jolpica', racesChecked: 1 });
    expect(mockWatchStories).toHaveBeenCalledTimes(1);
  });

  it('falls back to the stored calendar snapshot when Jolpica fails', async () => {
    mockFetchCalendar.mockRejectedValue(new Error('Jolpica exhausted retries for 2026.json'));
    mockSnapshotRead.mockResolvedValue({ data: { data: sampleCalendar() }, error: null });
    const res = await GET(request());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; calendarSource: string; racesChecked: number };
    expect(body).toMatchObject({ ok: true, calendarSource: 'snapshot', racesChecked: 1 });
    expect(mockWatchStories).toHaveBeenCalledTimes(1);
  });

  it('reports 500 when both Jolpica and the stored snapshot are unavailable', async () => {
    mockFetchCalendar.mockRejectedValue(new Error('Jolpica exhausted retries'));
    mockSnapshotRead.mockResolvedValue({ data: null, error: null });
    const res = await GET(request());
    expect(res.status).toBe(500);
    expect(mockWatchStories).not.toHaveBeenCalled();
  });
});
