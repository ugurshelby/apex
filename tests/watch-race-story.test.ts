import { describe, expect, it, vi } from 'vitest';
import { RACE_LIVE_WINDOW_MS, type CalendarRace } from '@/lib/f1Calendar';
import {
  WATCH_AFTER_FINISH_MS,
  racesDueForStoryWatch,
  watchMissingRaceStories,
  type WatchDeps,
} from '@/lib/watch/raceStory';

const RACE_START = Date.parse('2026-11-01T20:00:00Z');
const RACES: CalendarRace[] = [
  { round: '19', raceName: 'Mexico City Grand Prix', date: '2026-11-01', time: '20:00:00Z' },
  { round: '20', raceName: 'Brazilian Grand Prix', date: '2026-11-08', time: '17:00:00Z' },
];

const DUE_NOW = RACE_START + RACE_LIVE_WINDOW_MS + WATCH_AFTER_FINISH_MS + 60_000;

describe('racesDueForStoryWatch', () => {
  it('ignores live races and races finished less than 2 hours ago', () => {
    const tooEarly = RACE_START + RACE_LIVE_WINDOW_MS + WATCH_AFTER_FINISH_MS - 60_000;
    expect(racesDueForStoryWatch(RACES, tooEarly)).toEqual([]);
  });

  it('selects races finished at least 2 hours ago and within 7 days', () => {
    expect(racesDueForStoryWatch(RACES, DUE_NOW)).toEqual([19]);
  });
});

describe('watchMissingRaceStories', () => {
  it('tries buildRaceStory on an empty table and logs an error if still missing', async () => {
    const build = vi.fn(() => Promise.resolve('no-results' as const));
    const reportMissing = vi.fn();
    const deps: WatchDeps = {
      hasStory: () => Promise.resolve(false),
      claimAttempt: () => Promise.resolve(true),
      build,
      reportMissing,
    };

    const res = await watchMissingRaceStories({ season: 2026, races: RACES, now: DUE_NOW }, deps);
    expect(res).toEqual({ checked: 1, retried: [19], missing: [19] });
    expect(build).toHaveBeenCalledWith(2026, 19);
    expect(reportMissing).toHaveBeenCalledWith(2026, 19);
  });

  it('stays completely silent when the story row already exists', async () => {
    const build = vi.fn(() => Promise.resolve('written' as const));
    const reportMissing = vi.fn();
    const deps: WatchDeps = {
      hasStory: () => Promise.resolve(true),
      claimAttempt: () => Promise.resolve(true),
      build,
      reportMissing,
    };

    const res = await watchMissingRaceStories({ season: 2026, races: RACES, now: DUE_NOW }, deps);
    expect(res).toEqual({ checked: 1, retried: [], missing: [] });
    expect(build).not.toHaveBeenCalled();
    expect(reportMissing).not.toHaveBeenCalled();
  });

  it('does not alert when the retry build succeeds in writing the story', async () => {
    const build = vi.fn(() => Promise.resolve('written' as const));
    const reportMissing = vi.fn();
    const deps: WatchDeps = {
      hasStory: () => Promise.resolve(false),
      claimAttempt: () => Promise.resolve(true),
      build,
      reportMissing,
    };

    const res = await watchMissingRaceStories({ season: 2026, races: RACES, now: DUE_NOW }, deps);
    expect(res).toEqual({ checked: 1, retried: [19], missing: [] });
    expect(reportMissing).not.toHaveBeenCalled();
  });

  it('attempts at most once per hour for the same round', async () => {
    const claimed = new Set<string>();
    const build = vi.fn(() => Promise.resolve('no-results' as const));
    const reportMissing = vi.fn();
    const deps: WatchDeps = {
      hasStory: () => Promise.resolve(false),
      claimAttempt: (season, round) => {
        const key = `${String(season)}:${String(round)}`;
        if (claimed.has(key)) return Promise.resolve(false);
        claimed.add(key);
        return Promise.resolve(true);
      },
      build,
      reportMissing,
    };

    const first = await watchMissingRaceStories({ season: 2026, races: RACES, now: DUE_NOW }, deps);
    const second = await watchMissingRaceStories(
      { season: 2026, races: RACES, now: DUE_NOW + 10 * 60_000 },
      deps,
    );

    expect(first.retried).toEqual([19]);
    expect(second.retried).toEqual([]);
    expect(build).toHaveBeenCalledTimes(1);
    expect(reportMissing).toHaveBeenCalledTimes(1);
  });
});
