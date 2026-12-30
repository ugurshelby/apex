/**
 * Cron: notify-sessions (watchdog tick)
 *
 * Runs on Upstash QStash every 30 min (lib/cron/qstashSchedules.ts) to execute
 * post-session watchdogs — currently the Faz 21.10 race-story completeness check
 * (`watchMissingRaceStories`) — with Jolpica→stored-snapshot calendar fallback.
 *
 * Legacy Expo mobile push notifications (`push_subscriptions`) were removed
 * with the shelved mobile app (2026-12-04); the route path stays stable so
 * existing QStash schedules and GitHub workflow triggers need no rename.
 */

import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized, isCronTriggerAllowed } from '@/lib/cronAuth';
import { withCronRun } from '@/lib/cron/runRecord';
import { CURRENT_SEASON, type CalendarRace } from '@/lib/f1Calendar';
import { fetchCalendar } from '@/lib/f1/sources/jolpica';
import { CACHE_TAGS } from '@/lib/cache/pageCache';
import { revalidatePages } from '@/lib/cache/revalidate';
import { getSupabaseAdmin } from '@/lib/supabase';
import { watchMissingRaceStories } from '@/lib/watch/raceStory';
import type { Json } from '@/types/database';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MIN_TRIGGER_INTERVAL_MS = 60_000;

type DbError = { code?: string; message: string } | null;

interface WatchdogDb {
  from(table: 'f1_snapshots'): {
    select(columns: 'data'): {
      eq(column: 'season', value: number): {
        eq(column: 'type', value: 'calendar'): {
          is(column: 'round', value: null): {
            order(column: 'fetched_at', opts: { ascending: false }): {
              limit(n: 1): {
                maybeSingle(): Promise<{ data: { data: Json } | null; error: DbError }>;
              };
            };
          };
        };
      };
    };
  };
}

/**
 * Season calendar: live Jolpica first, else the last stored `f1_snapshots`
 * calendar so a Jolpica outage never blinds the post-race watchdog.
 */
async function loadCalendarRaces(
  db: WatchdogDb,
): Promise<{ races: CalendarRace[]; source: 'jolpica' | 'snapshot' }> {
  const racesOf = (data: unknown): CalendarRace[] =>
    (data as { MRData?: { RaceTable?: { Races?: CalendarRace[] } } })?.MRData?.RaceTable?.Races ?? [];
  try {
    return { races: racesOf(await fetchCalendar(CURRENT_SEASON)), source: 'jolpica' };
  } catch (err) {
    const { data, error } = await db
      .from('f1_snapshots')
      .select('data')
      .eq('season', CURRENT_SEASON)
      .eq('type', 'calendar')
      .is('round', null)
      .order('fetched_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) throw err;
    console.error('[cron notify-sessions] Jolpica calendar failed, using stored snapshot:', err);
    return { races: racesOf(data.data), source: 'snapshot' };
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!(await isCronAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!(await isCronTriggerAllowed('notify-sessions', MIN_TRIGGER_INTERVAL_MS))) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  return withCronRun('notify-sessions', async (ctx) => {
    const startedAt = Date.now();

    try {
      const now = Date.now();
      const db = getSupabaseAdmin() as unknown as WatchdogDb;
      const { races, source: calendarSource } = await loadCalendarRaces(db);

      // Watchdog (Faz 21.10): verify recently finished races have a race_stories row
      // (at most one retry per round per hour; never fails the cron run).
      const watch = await watchMissingRaceStories({ season: CURRENT_SEASON, races, now });
      if (watch.retried.length > watch.missing.length) revalidatePages('notify-sessions', [CACHE_TAGS.currentSeason]);

      return NextResponse.json({
        ok: true,
        calendarSource,
        racesChecked: races.length,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      console.error('[cron notify-sessions] failed:', err);
      ctx.setErrorCount(1);
      return NextResponse.json(
        { error: 'Watchdog check failed', durationMs: Date.now() - startedAt },
        { status: 500 },
      );
    }
  });
}

/** QStash schedules deliver via POST (empty body); same handler and auth as GET. */
export const POST = GET;
