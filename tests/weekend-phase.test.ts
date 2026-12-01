// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import tr from '@/messages/tr.json';
import en from '@/messages/en.json';
import { RACE_LIVE_WINDOW_MS, type CalendarRace } from '@/lib/f1Calendar';
import { AFTER_RACE_WINDOW_MS, weekendPhase } from '@/lib/home/weekendPhase';
import { getLastRaceResult, getStandingsRound } from '@/lib/f1/mrdata';
import { computeClinchScenario, findTitleDecider } from '@/lib/pulse/championship';
import { RaceStoryHero } from '@/components/home/RaceStoryHero';
import { MEXICO_2026_CALENDAR, MEXICO_2026_ROUND_POINTS } from '@/tests/fixtures/mexico-2026';

vi.mock('@/i18n/routing', () => ({
  Link: ({ href, children, ...props }: { href: string; children?: React.ReactNode }) =>
    React.createElement('a', { href, ...props }, children),
}));

const Provider = NextIntlClientProvider as unknown as React.ComponentType<{
  locale: string;
  messages: unknown;
  timeZone: string;
  children?: React.ReactNode;
}>;

const SAMPLE_CALENDAR: CalendarRace[] = [
  { round: '1', raceName: 'Australian Grand Prix', date: '2026-03-08', time: '04:00:00Z' },
  { round: '2', raceName: 'Chinese Grand Prix', date: '2026-03-15', time: '07:00:00Z' },
  { round: '3', raceName: 'Japanese Grand Prix', date: '2026-03-29', time: '05:00:00Z' },
];

describe('weekendPhase', () => {
  it('returns before before the opening race with 0 completed', () => {
    const res = weekendPhase(Date.parse('2026-03-08T03:59:00Z'), SAMPLE_CALENDAR);
    expect(res.phase).toBe('before');
    expect(res.race?.round).toBe('1');
    expect(res.completedCount).toBe(0);
    expect(res.lastCompletedRace).toBeNull();
  });

  it('stays live during the race window without prematurely incrementing completedCount or dropping previous winner', () => {
    const r2Start = Date.parse('2026-03-15T07:00:00Z');
    const res = weekendPhase(r2Start + 45 * 60 * 1000, SAMPLE_CALENDAR);
    expect(res.phase).toBe('live');
    expect(res.race?.round).toBe('2');
    expect(res.completedCount).toBe(1);
    expect(res.lastCompletedRace?.round).toBe('1');
  });

  it('graduates immediately to after when official classification publishes inside the live window', () => {
    const r2Start = Date.parse('2026-03-15T07:00:00Z');
    const res = weekendPhase(r2Start + 2 * 60 * 60 * 1000, SAMPLE_CALENDAR, {
      publishedRounds: new Set([2]),
    });
    expect(res.phase).toBe('after');
    expect(res.race?.round).toBe('2');
    expect(res.completedCount).toBe(2);
    expect(res.lastCompletedRace?.round).toBe('2');
  });

  it('stays in after for 72 hours after finish, then moves to before for the next round', () => {
    const r2Finish = Date.parse('2026-03-15T07:00:00Z') + RACE_LIVE_WINDOW_MS;
    const within = weekendPhase(r2Finish + AFTER_RACE_WINDOW_MS - 60_000, SAMPLE_CALENDAR);
    expect(within.phase).toBe('after');
    expect(within.race?.round).toBe('2');
    expect(within.nextRace?.round).toBe('3');

    const later = weekendPhase(r2Finish + AFTER_RACE_WINDOW_MS + 60_000, SAMPLE_CALENDAR);
    expect(later.phase).toBe('before');
    expect(later.race?.round).toBe('3');
    expect(later.completedCount).toBe(2);
  });

  it('returns idle after the season finale once the 72-hour post-race window closes', () => {
    const r3Finish = Date.parse('2026-03-29T05:00:00Z') + RACE_LIVE_WINDOW_MS;
    const res = weekendPhase(r3Finish + AFTER_RACE_WINDOW_MS + 1_000, SAMPLE_CALENDAR);
    expect(res.phase).toBe('idle');
    expect(res.nextRace).toBeNull();
    expect(res.completedCount).toBe(3);
  });
});

describe('getLastRaceResult podium & provisional rules (§8)', () => {
  it('picks P1 by published position even when P2 appears before P1 in the raw array', () => {
    const data = {
      MRData: {
        apexProvisional: true,
        RaceTable: {
          Races: [
            {
              season: '2026',
              round: '19',
              raceName: 'Mexico City Grand Prix',
              Results: [
                { position: '2', Driver: { driverId: 'hamilton', givenName: 'Lewis', familyName: 'Hamilton', code: 'HAM' }, Constructor: { name: 'Ferrari' } },
                { position: '1', Driver: { driverId: 'max_verstappen', givenName: 'Max', familyName: 'Verstappen', code: 'VER' }, Constructor: { name: 'Red Bull' } },
                { position: '3', Driver: { driverId: 'antonelli', givenName: 'Andrea Kimi', familyName: 'Antonelli', code: 'ANT' }, Constructor: { name: 'Mercedes' } },
              ],
            },
          ],
        },
      },
    };
    const recap = getLastRaceResult(data);
    expect(recap?.podium[0]?.driverId).toBe('max_verstappen');
    expect(recap?.podium[1]?.driverId).toBe('hamilton');
    expect(recap?.podium[2]?.driverId).toBe('antonelli');
    expect(recap?.provisional).toBe(true);
  });

  it('returns null when P1 is missing instead of promoting P2 to winner', () => {
    const data = {
      MRData: {
        RaceTable: {
          Races: [
            {
              season: '2026',
              round: '19',
              raceName: 'Mexico City Grand Prix',
              Results: [
                { position: '2', Driver: { driverId: 'hamilton', givenName: 'Lewis', familyName: 'Hamilton', code: 'HAM' }, Constructor: { name: 'Ferrari' } },
              ],
            },
          ],
        },
      },
    };
    expect(getLastRaceResult(data)).toBeNull();
  });

  it('extracts standings round cleanly', () => {
    expect(getStandingsRound({ MRData: { StandingsTable: { StandingsLists: [{ round: '20' }] } } })).toBe(20);
    expect(getStandingsRound(null)).toBeNull();
  });
});

describe('championship edge cases (§8)', () => {
  it('does not deduct Grand Prix points when only the sprint has been run for a round', () => {
    const calendar = [
      { round: 1, date: '2026-03-08', raceName: 'A', hasSprint: false },
      { round: 2, date: '2026-03-15', raceName: 'B', hasSprint: true },
    ];
    // After R1 (25-0) + R2 Sprint only (8-0) = 33-0, wait R2 GP (25 pts) is still unplayed,
    // wait: 33 > 25 WOULD clinch if GP is worth 25, so test gap = 24 with R2 sprint done and R2 GP unplayed:
    const rounds = [
      { round: 1, points: new Map([['a', 18], ['b', 0]]), hasRace: true },
      { round: 2, points: new Map([['a', 6], ['b', 0]]), hasRace: false },
    ];
    expect(findTitleDecider(calendar, rounds)).toBeNull();
  });

  it('does not declare a clinch when an earlier round is missing from history', () => {
    const calendar = [
      { round: 1, date: '2026-03-08', raceName: 'A', hasSprint: false },
      { round: 2, date: '2026-03-15', raceName: 'B', hasSprint: false },
      { round: 3, date: '2026-03-29', raceName: 'C', hasSprint: false },
    ];
    const rounds = [
      // Round 1 missing!
      { round: 2, points: new Map([['a', 26], ['b', 0]]), hasRace: true },
    ];
    expect(findTitleDecider(calendar, rounds)).toBeNull();
  });

  it('computes the exact pre-race clinching scenario before Mexico 2026', () => {
    const scenario = computeClinchScenario(
      MEXICO_2026_CALENDAR,
      MEXICO_2026_ROUND_POINTS.slice(0, 18),
      19,
    );
    expect(scenario).not.toBeNull();
    expect(scenario?.leaderId).toBe('antonelli');
    expect(scenario?.nextRound).toBe(19);
    // Remaining after R19 = 100 pts (4 GPs). Gap after R18 is 123 vs Russell → needs >= -22 (protect within 22 pts).
    expect(scenario?.maxPointsAfterNext).toBe(100);
  });
});

describe('RaceStoryHero SSR', () => {
  it('renders deterministic fallback copy when narrative is null (TR and EN)', () => {
    const htmlTr = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(RaceStoryHero, {
          season: 2026,
          round: 19,
          raceNameRaw: 'Mexico City Grand Prix',
          circuitCoverSrc: null,
          summaryFallback: {
            winner: { driverName: 'Max Verstappen', constructorName: 'Red Bull', grid: 5 },
            poleSitter: { driverName: 'Lewis Hamilton', constructorName: 'Ferrari', position: 2, finished: true },
            fastestLap: { driverName: 'Lewis Hamilton', constructorName: 'Ferrari' },
            biggestGain: { driverName: 'Liam Lawson', constructorName: 'RB F1 Team', grid: 22, position: 7, gain: 15 },
            dnf: [],
          },
          milestones: [{ kind: 'youngest-champion', driverId: 'antonelli', age: { years: 20, days: 68 }, previous: null }],
        }),
      ),
    );
    expect(htmlTr).toContain('MAX VERSTAPPEN');
    expect(htmlTr).toContain('En Genç Şampiyon');
    expect(htmlTr).toContain('/season/2026/round/19');

    const htmlEn = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(RaceStoryHero, {
          season: 2026,
          round: 19,
          raceNameRaw: 'Mexico City Grand Prix',
          circuitCoverSrc: null,
          summaryFallback: {
            winner: { driverName: 'Max Verstappen', constructorName: 'Red Bull', grid: 5 },
            poleSitter: null,
            fastestLap: null,
            biggestGain: null,
            dnf: [],
          },
        }),
      ),
    );
    expect(htmlEn).toContain('MAX VERSTAPPEN');
    expect(htmlEn).toContain('Full race story');
  });
});
