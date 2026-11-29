import { describe, expect, it } from 'vitest';
import recordsIndex from '@/data/records/index.json';
import {
  ageOn,
  compareChampionAge,
  deriveChampionMilestone,
  findTitleDecider,
  maxPointsAfter,
  safeAgeOn,
  type ChampionRecord,
} from '@/lib/pulse/championship';
import { MEXICO_2026_CALENDAR, MEXICO_2026_ROUND_POINTS } from './fixtures/mexico-2026';

const records = recordsIndex.champions as ChampionRecord[];

describe('title maths (Mexico 2026)', () => {
  it('counts races and sprints still to run', () => {
    expect(maxPointsAfter(MEXICO_2026_CALENDAR, 19)).toBe(100); // four races, no sprint left
    expect(maxPointsAfter(MEXICO_2026_CALENDAR, 16)).toBe(25 * 7 + 8);
  });

  it('settles the title at Mexico, not at Austin', () => {
    const decider = findTitleDecider(MEXICO_2026_CALENDAR, MEXICO_2026_ROUND_POINTS);
    expect(decider).toMatchObject({
      championId: 'antonelli',
      round: 19,
      date: '2026-11-01',
      championPoints: 380,
      rivalId: 'max_verstappen',
      rivalPoints: 261,
      pointsLeft: 100,
      racesLeft: 4,
    });
  });

  it('keeps the title open while any rival is within reach', () => {
    // After Austin Russell was 123 behind with 125 points left.
    expect(findTitleDecider(MEXICO_2026_CALENDAR, MEXICO_2026_ROUND_POINTS.slice(0, 18))).toBeNull();
  });

  it('never calls a tie on points decided', () => {
    const calendar = [
      { round: 1, date: '2030-03-01', raceName: 'A', hasSprint: false },
      { round: 2, date: '2030-03-08', raceName: 'B', hasSprint: false },
    ];
    const rounds = [{ round: 1, points: new Map([['x', 25], ['y', 0]]) }];
    expect(findTitleDecider(calendar, rounds)).toBeNull();
  });
});

describe('champion age', () => {
  it('measures years and days on the deciding day', () => {
    expect(ageOn('2006-08-25', '2026-11-01')).toEqual({ years: 20, days: 68 });
    expect(ageOn('1987-07-03', '2010-11-14')).toEqual({ years: 23, days: 134 }); // Vettel 2010
    expect(ageOn('1985-01-07', '2008-11-02')).toEqual({ years: 23, days: 300 }); // Hamilton 2008
  });

  it('ranks Antonelli as the youngest champion, ahead of Vettel 2010 and Hamilton 2008', () => {
    const cmp = compareChampionAge(2026, 'Kimi Antonelli', { years: 20, days: 68 }, records);
    expect(cmp.rank).toBe(1);
    expect(cmp.previousYoungest).toMatchObject({ season: 2010, name: 'Sebastian Vettel', age: { years: 23, days: 134 } });
    expect(cmp.top.map((c) => c.season)).toEqual([2026, 2010, 2008, 2005, 2021]);
  });

  it('has one decided record per finished season since 1950', () => {
    expect(records[0].season).toBe(1950);
    expect(new Set(records.map((r) => r.season)).size).toBe(records.length);
    expect(records.every((r) => r.season < 2026)).toBe(true);
  });

  it('rejects missing, malformed, or out-of-range dates in safeAgeOn', () => {
    expect(safeAgeOn(null, '2026-11-01')).toBeNull();
    expect(safeAgeOn('not-a-date', '2026-11-01')).toBeNull();
    expect(safeAgeOn('2027-01-01', '2026-11-01')).toBeNull();
    expect(safeAgeOn('2020-01-01', '2026-11-01')).toBeNull();
    expect(safeAgeOn('2006-08-25', '2026-11-01')).toEqual({ years: 20, days: 68 });
  });
});

describe('conditional champion milestone derivation', () => {
  const mostWinsRecord = { wins: 19, season: 2023, name: 'Max Verstappen' };

  it('picks youngest record when rank is 1', () => {
    const age = { years: 20, days: 68 };
    const youngest = compareChampionAge(2026, 'Kimi Antonelli', age, records);
    const milestone = deriveChampionMilestone({
      age,
      youngest,
      wins: 12,
      seasonMostWins: mostWinsRecord,
      racesLeft: 4,
      round: 19,
      totalRounds: 23,
    });
    expect(milestone?.kind).toBe('youngest');
    if (milestone?.kind === 'youngest') {
      expect(milestone.rank).toBe(1);
      expect(milestone.previousYoungest?.season).toBe(2010);
    }
  });

  it('returns null for a standard veteran championship clinched near the finale', () => {
    const age = { years: 31, days: 120 };
    const youngest = compareChampionAge(2027, 'Experienced Driver', age, records);
    expect(youngest.rank).toBeGreaterThan(5);
    const milestone = deriveChampionMilestone({
      age,
      youngest,
      wins: 7,
      seasonMostWins: mostWinsRecord,
      racesLeft: 1,
      round: 22,
      totalRounds: 23,
    });
    expect(milestone).toBeNull();
  });

  it('surfaces early_clinch when a non-record-age champion settles with 3+ races left', () => {
    const age = { years: 29, days: 40 };
    const youngest = compareChampionAge(2027, 'Dominant Driver', age, records);
    const milestone = deriveChampionMilestone({
      age,
      youngest,
      wins: 14,
      seasonMostWins: mostWinsRecord,
      racesLeft: 4,
      round: 19,
      totalRounds: 23,
    });
    expect(milestone).toEqual({
      kind: 'early_clinch',
      racesLeft: 4,
      round: 19,
      totalRounds: 23,
    });
  });

  it('surfaces season_wins when a driver ties or breaks the single-season win record', () => {
    const age = { years: 28, days: 10 };
    const youngest = compareChampionAge(2027, 'Record Winner', age, records);
    const milestone = deriveChampionMilestone({
      age,
      youngest,
      wins: 20,
      seasonMostWins: mostWinsRecord,
      racesLeft: 4,
      round: 19,
      totalRounds: 23,
    });
    expect(milestone).toEqual({
      kind: 'season_wins',
      wins: 20,
      previousRecord: mostWinsRecord,
      isNewRecord: true,
    });
  });
});
