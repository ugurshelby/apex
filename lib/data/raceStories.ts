/**
 * Reader for `race_stories` (Faz 21.4): the facts, milestones and narrative of
 * one finished session. Public read through the anon client (RLS); the builder
 * in lib/pulse/buildStory.ts is the only writer. A failed read is `null`, never
 * a throw, so a page without a story simply draws no story section.
 */

import { expirePageSoon } from '@/lib/cache/pageCache';
import { getSupabaseClient } from '@/lib/supabase';
import type { LapPositionsSnapshot } from '@/lib/f1/raceEvents';
import type { RaceStoryRow, RaceStorySession } from '@/types/database';

export async function getRaceStory(
  season: number,
  round: number,
  session: RaceStorySession,
): Promise<RaceStoryRow | null> {
  const tag = [season, round, session].join('/');
  try {
    const { data, error } = await getSupabaseClient()
      .from('race_stories')
      .select('*')
      .eq('season', season)
      .eq('round', round)
      .eq('session', session)
      .maybeSingle();
    if (error) {
      console.warn(`[race_stories] read failed (${tag}): ${error.message}`);
      await expirePageSoon();
      return null;
    }
    return data;
  } catch (err) {
    console.warn(`[race_stories] read failed (${tag}):`, err instanceof Error ? err.message : err);
    await expirePageSoon();
    return null;
  }
}

/** Public read of a round's OpenF1 `lap_positions` snapshot for the lap chart (fail-soft to null). */
export async function getRoundLapPositions(
  season: number,
  round: number,
): Promise<LapPositionsSnapshot | null> {
  const tag = `${String(season)}/${String(round)}`;
  try {
    const { data, error } = await getSupabaseClient()
      .from('f1_snapshots')
      .select('data')
      .eq('season', season)
      .eq('round', round)
      .eq('type', 'lap_positions')
      .maybeSingle();
    if (error || !data) {
      if (error) {
        console.warn(`[lap_positions] read failed (${tag}): ${error.message}`);
        await expirePageSoon();
      }
      return null;
    }
    const raw = data.data as { drivers?: unknown; laps?: unknown } | null;
    if (!raw || !Array.isArray(raw.drivers) || typeof raw.laps !== 'number') return null;
    return raw as unknown as LapPositionsSnapshot;
  } catch (err) {
    console.warn(`[lap_positions] read failed (${tag}):`, err instanceof Error ? err.message : err);
    await expirePageSoon();
    return null;
  }
}
