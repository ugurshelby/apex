/**
 * Title decision for the live season (champion band): reads the
 * calendar, every finished round's race and sprint classification and the
 * driver standings, then runs the pure maths in lib/pulse/championship.ts.
 * Only the points of the current rules are modelled, so callers use it for
 * CURRENT_SEASON; finished seasons come from data/records/index.json.
 */

import { cache } from 'react';
import recordsIndex from '@/data/records/index.json';
import {
  fetchAllRoundResults,
  fetchAllRoundSprints,
  fetchSeasonSnapshotTyped,
  type MrData,
} from '@/lib/data/f1';
import { getDriverStandings, getRacesFromCalendar, getStandingsRound } from '@/lib/f1/mrdata';
import {
  compareChampionAge,
  computeClinchScenario,
  deriveChampionMilestone,
  findTitleDecider,
  maxPointsAfter,
  safeAgeOn,
  YOUNGEST_MILESTONE_MAX_RANK,
  type Age,
  type CalendarRound,
  type ChampionMilestone,
  type ChampionRecord,
  type RoundPoints,
  type SeasonMostWinsRecord,
  type YoungestComparison,
} from '@/lib/pulse/championship';

export interface TitleDecision {
  season: number;
  driverId: string;
  driverName: string;
  familyName: string;
  permanentNumber: string | null;
  constructorId: string | null;
  constructorName: string;
  /** Deciding round and total rounds in the season calendar. */
  round: number;
  totalRounds: number;
  raceName: string;
  date: string;
  /** Points of the champion and the nearest rival after the deciding round. */
  points: number;
  /** Current total points and race wins from live standings (falls back to deciding points / 0). */
  currentPoints: number;
  /** Live standings round (when present upstream), so deciding round and latest standings stay distinct. */
  standingsRound?: number | null;
  /** Current live points of the runner-up in standings (when available). */
  currentRivalPoints?: number | null;
  wins: number;
  rivalName: string | null;
  rivalPoints: number;
  /** Races left after the deciding round and the most points they were worth. */
  racesLeft: number;
  /** Races remaining in the season right now (0 once the final round is complete). */
  liveRacesLeft?: number;
  /** True once every round in the calendar is finished or standings have reached the final round. */
  seasonComplete?: boolean;
  pointsLeft: number;
  /** Null when the birth date is missing or invalid upstream. */
  age: Age | null;
  /** Only populated when the champion ranks inside the all-time top-5 youngest list. */
  youngest: YoungestComparison | null;
  /** Single conditional milestone for notable seasons; null for standard championship runs. */
  milestone: ChampionMilestone | null;
}

export interface TitleScenarioSummary {
  leaderName: string;
  rivalName: string;
  gap: number;
  outscoreBy: number;
  nextRound: number;
  raceName: string;
  standingsRound: number | null;
}

interface RawRow {
  position?: string;
  points?: string;
  Driver?: { driverId?: string; dateOfBirth?: string };
}

function rowsOf(data: MrData, key: 'Results' | 'SprintResults'): RawRow[] {
  const races = (data.MRData as { RaceTable?: { Races?: Array<Record<string, unknown>> } } | undefined)?.RaceTable?.Races;
  const rows = races?.[0]?.[key];
  return Array.isArray(rows) ? (rows as RawRow[]) : [];
}

export const getTitleDecision = cache(async function getTitleDecision(season: number): Promise<TitleDecision | null> {
  const [calendarData, standingsData] = await Promise.all([
    fetchSeasonSnapshotTyped(season, 'calendar'),
    fetchSeasonSnapshotTyped(season, 'standings_drivers'),
  ]);
  const races = getRacesFromCalendar(calendarData);
  const calendar: CalendarRound[] = races
    .map((r) => ({ round: Number(r.round), date: r.date ?? '', raceName: r.raceName ?? '', hasSprint: Boolean(r.Sprint) }))
    .filter((r) => Number.isFinite(r.round) && r.round > 0 && r.date);
  if (calendar.length === 0) return null;

  const [results, sprints] = await Promise.all([fetchAllRoundResults(season, races), fetchAllRoundSprints(season, races)]);
  const perRound = new Map<number, { points: Map<string, number>; hasRace: boolean }>();
  const birthDates = new Map<string, string>();
  const winCounts = new Map<string, number>();
  const add = (round: number, rows: RawRow[], isRace: boolean) => {
    const entry = perRound.get(round) ?? { points: new Map<string, number>(), hasRace: false };
    if (isRace && rows.length > 0) entry.hasRace = true;
    for (const row of rows) {
      const id = row.Driver?.driverId;
      if (!id) continue;
      entry.points.set(id, (entry.points.get(id) ?? 0) + (Number(row.points) || 0));
      if (row.Driver?.dateOfBirth) birthDates.set(id, row.Driver.dateOfBirth);
      if (isRace && row.position === '1') {
        winCounts.set(id, (winCounts.get(id) ?? 0) + 1);
      }
    }
    perRound.set(round, entry);
  };
  for (const r of results) add(r.round, rowsOf(r.data, 'Results'), true);
  for (const s of sprints) add(s.round, rowsOf(s.data, 'SprintResults'), false);
  const rounds: RoundPoints[] = [...perRound].map(([round, entry]) => ({
    round,
    points: entry.points,
    hasRace: entry.hasRace,
  }));

  const decider = findTitleDecider(calendar, rounds);
  if (!decider) return null;

  const standings = getDriverStandings(standingsData);
  const standingsRound = getStandingsRound(standingsData);
  const champion = standings.find((s) => s.driverId === decider.championId);
  // Standings and classifications must agree: leader matches, standings are not
  // behind the deciding round, and live standings margin still clears remaining points.
  if (!champion || standings[0]?.driverId !== decider.championId) return null;
  if (standingsRound !== null && standingsRound < decider.round) return null;

  const rival = standings.find((s) => s.driverId === decider.rivalId) ?? standings.at(1);
  const parsedCurrentPoints = Number(champion.points);
  const parsedCurrentRival = rival ? Number(rival.points) : NaN;
  if (Number.isFinite(parsedCurrentPoints) && Number.isFinite(parsedCurrentRival)) {
    const refRound = standingsRound ?? decider.round;
    const liveRemaining = maxPointsAfter(calendar, refRound);
    if (parsedCurrentPoints - parsedCurrentRival <= liveRemaining) return null;
  }

  const dob = birthDates.get(decider.championId);
  const age = safeAgeOn(dob, decider.date);
  const rawYoungest = age
    ? compareChampionAge(season, champion.driverName, age, recordsIndex.champions as ChampionRecord[])
    : null;
  // Only expose the youngest-champions comparison when the champion genuinely makes the top-5 list.
  const youngest =
    rawYoungest && rawYoungest.rank <= YOUNGEST_MILESTONE_MAX_RANK ? rawYoungest : null;

  const currentPoints =
    Number.isFinite(parsedCurrentPoints) && parsedCurrentPoints >= decider.championPoints
      ? parsedCurrentPoints
      : decider.championPoints;
  const currentRivalPoints = Number.isFinite(parsedCurrentRival) ? parsedCurrentRival : null;
  const wins = winCounts.get(decider.championId) ?? 0;
  const totalRounds = calendar.length;
  const completedRaceCount = rounds.filter((r) => r.hasRace !== false).length;
  const latestRound = Math.max(standingsRound ?? 0, completedRaceCount);
  const seasonComplete = totalRounds > 0 && latestRound >= totalRounds;
  const liveRacesLeft = Math.max(0, totalRounds - latestRound);
  const seasonMostWins = (recordsIndex as { seasonMostWins?: SeasonMostWinsRecord }).seasonMostWins ?? null;

  const milestone = deriveChampionMilestone({
    age,
    youngest,
    wins,
    seasonMostWins,
    racesLeft: decider.racesLeft,
    round: decider.round,
    totalRounds,
  });

  return {
    season,
    driverId: champion.driverId,
    driverName: champion.driverName,
    familyName: champion.familyName,
    permanentNumber: champion.permanentNumber?.trim() || null,
    constructorId: champion.constructorId || null,
    constructorName: champion.constructorName,
    round: decider.round,
    totalRounds,
    raceName: decider.raceName,
    date: decider.date,
    points: decider.championPoints,
    currentPoints,
    standingsRound,
    currentRivalPoints,
    wins,
    rivalName: rival?.driverName ?? null,
    rivalPoints: decider.rivalPoints,
    racesLeft: decider.racesLeft,
    liveRacesLeft,
    seasonComplete,
    pointsLeft: decider.pointsLeft,
    age,
    youngest,
    milestone,
  };
});

/** Pre-race title clinching scenario for the `before` hero when the championship is open and match-point is live. */
export const getTitleScenario = cache(async function getTitleScenario(
  season: number,
  nextRound: number,
): Promise<TitleScenarioSummary | null> {
  const [calendarData, standingsData] = await Promise.all([
    fetchSeasonSnapshotTyped(season, 'calendar'),
    fetchSeasonSnapshotTyped(season, 'standings_drivers'),
  ]);
  const races = getRacesFromCalendar(calendarData);
  const calendar: CalendarRound[] = races
    .map((r) => ({ round: Number(r.round), date: r.date ?? '', raceName: r.raceName ?? '', hasSprint: Boolean(r.Sprint) }))
    .filter((r) => Number.isFinite(r.round) && r.round > 0 && r.date);
  if (calendar.length === 0) return null;

  const [results, sprints] = await Promise.all([fetchAllRoundResults(season, races), fetchAllRoundSprints(season, races)]);
  const perRound = new Map<number, { points: Map<string, number>; hasRace: boolean }>();
  const add = (round: number, rows: RawRow[], isRace: boolean) => {
    const entry = perRound.get(round) ?? { points: new Map<string, number>(), hasRace: false };
    if (isRace && rows.length > 0) entry.hasRace = true;
    for (const row of rows) {
      const id = row.Driver?.driverId;
      if (!id) continue;
      entry.points.set(id, (entry.points.get(id) ?? 0) + (Number(row.points) || 0));
    }
    perRound.set(round, entry);
  };
  for (const r of results) add(r.round, rowsOf(r.data, 'Results'), true);
  for (const s of sprints) add(s.round, rowsOf(s.data, 'SprintResults'), false);
  const rounds: RoundPoints[] = [...perRound].map(([round, entry]) => ({
    round,
    points: entry.points,
    hasRace: entry.hasRace,
  }));

  const scenario = computeClinchScenario(calendar, rounds, nextRound);
  if (!scenario) return null;

  const standings = getDriverStandings(standingsData);
  const standingsRound = getStandingsRound(standingsData);
  const leader = standings.find((s) => s.driverId === scenario.leaderId);
  const rival = standings.find((s) => s.driverId === scenario.rivalId);
  if (!leader || !rival) return null;

  return {
    leaderName: leader.familyName || leader.driverName,
    rivalName: rival.familyName || rival.driverName,
    gap: scenario.gap,
    outscoreBy: scenario.outscoreBy,
    nextRound: scenario.nextRound,
    raceName: scenario.raceName,
    standingsRound,
  };
});
