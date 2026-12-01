/**
 * Drivers' title maths and the "youngest champion" comparison.
 * Pure functions: the data layer (lib/data/pulse.ts) feeds them snapshot rows.
 *
 * A title is decided after a round when the leader's lead over EVERY other
 * driver is larger than the most points still on offer (a win in every
 * remaining race and sprint). A tie on points is not counted as decided:
 * the count-back is not computed here, so the result can only be late, never early.
 */

/** Most points one driver can score per Grand Prix and per sprint. */
export interface PointsRules {
  race: number;
  sprint: number;
}

/** Current rules (2025 on: no fastest-lap point). Older seasons pass their own (2008: win 10, no sprint). */
export const CURRENT_POINTS: PointsRules = { race: 25, sprint: 8 };

export interface CalendarRound {
  round: number;
  date: string;
  raceName: string;
  hasSprint: boolean;
}

/** Points scored per driver in one round (race + sprint). */
export interface RoundPoints {
  round: number;
  points: ReadonlyMap<string, number>;
  /** False when only a sprint classification exists for this round and the Grand Prix has not yet run. */
  hasRace?: boolean;
}

export function maxPointsAfter(calendar: readonly CalendarRound[], round: number, rules: PointsRules = CURRENT_POINTS): number {
  return calendar
    .filter((r) => r.round > round)
    .reduce((sum, r) => sum + rules.race + (r.hasSprint ? rules.sprint : 0), 0);
}

export interface TitleDecider {
  championId: string;
  round: number;
  date: string;
  raceName: string;
  /** Standing after the deciding round. */
  championPoints: number;
  rivalId: string;
  rivalPoints: number;
  /** Most points still available after the deciding round. */
  pointsLeft: number;
  racesLeft: number;
}

export interface ClinchScenario {
  leaderId: string;
  rivalId: string;
  leaderPoints: number;
  rivalPoints: number;
  gap: number;
  nextRound: number;
  raceName: string;
  /** Minimum net points the leader must outscore (or can afford to concede when negative) the rival by at `nextRound` to clinch. */
  outscoreBy: number;
  maxPointsAfterNext: number;
}

/** The first round after which the title could no longer be lost; null while it is open. */
export function findTitleDecider(
  calendar: readonly CalendarRound[],
  rounds: readonly RoundPoints[],
  rules: PointsRules = CURRENT_POINTS,
): TitleDecider | null {
  const totals = new Map<string, number>();
  const byRound = [...rounds].sort((a, b) => a.round - b.round);
  const completedRaceRounds = new Set<number>();
  for (const r of byRound) {
    if (r.hasRace !== false) completedRaceRounds.add(r.round);
  }

  for (const { round, points, hasRace } of byRound) {
    for (const [id, p] of points) totals.set(id, (totals.get(id) ?? 0) + p);
    const ranked = [...totals].sort((a, b) => b[1] - a[1]);
    if (ranked.length < 2) continue;
    const [[leaderId, leaderPts], [rivalId, rivalPts]] = ranked;

    // Missing earlier GP rounds still carry uncounted GP points: never declare an early clinch on partial history.
    const uncountedEarlierPts = calendar
      .filter((c) => c.round < round && !completedRaceRounds.has(c.round))
      .reduce((sum, c) => sum + rules.race + (c.hasSprint ? rules.sprint : 0), 0);
    // A sprint-only round has NOT spent its Grand Prix's 25 points yet.
    const thisRoundPendingRacePts = hasRace === false ? rules.race : 0;
    const pointsLeft = maxPointsAfter(calendar, round, rules) + thisRoundPendingRacePts + uncountedEarlierPts;

    if (leaderPts - rivalPts > pointsLeft) {
      const race = calendar.find((r) => r.round === round);
      if (!race) return null;
      return {
        championId: leaderId,
        round,
        date: race.date,
        raceName: race.raceName,
        championPoints: leaderPts,
        rivalId,
        rivalPoints: rivalPts,
        pointsLeft,
        racesLeft: calendar.filter((r) => r.round > round).length + (hasRace === false ? 1 : 0),
      };
    }
  }
  return null;
}

/**
 * When the championship is still mathematically open, computes whether the
 * leader can clinch at `nextRound`. Returns null if already decided, if no
 * rival exists, or if clinching at `nextRound` is mathematically impossible.
 */
export function computeClinchScenario(
  calendar: readonly CalendarRound[],
  rounds: readonly RoundPoints[],
  nextRound: number,
  rules: PointsRules = CURRENT_POINTS,
): ClinchScenario | null {
  if (findTitleDecider(calendar, rounds, rules) !== null) return null;
  const target = calendar.find((r) => r.round === nextRound);
  if (!target) return null;

  const totals = new Map<string, number>();
  for (const { points } of rounds) {
    for (const [id, p] of points) totals.set(id, (totals.get(id) ?? 0) + p);
  }
  const ranked = [...totals].sort((a, b) => b[1] - a[1]);
  if (ranked.length < 2) return null;
  const [[leaderId, leaderPoints], [rivalId, rivalPoints]] = ranked;
  const gap = leaderPoints - rivalPoints;
  const maxAtNext = rules.race + (target.hasSprint ? rules.sprint : 0);
  const maxPointsAfterNext = maxPointsAfter(calendar, nextRound, rules);

  // Leader clinches if final gap > maxPointsAfterNext → gap + delta >= maxPointsAfterNext + 1
  const outscoreBy = maxPointsAfterNext + 1 - gap;
  if (outscoreBy > maxAtNext) return null;

  return {
    leaderId,
    rivalId,
    leaderPoints,
    rivalPoints,
    gap,
    nextRound,
    raceName: target.raceName,
    outscoreBy,
    maxPointsAfterNext,
  };
}

export interface Age {
  years: number;
  days: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validated age calculation: returns null on missing, malformed, or out-of-range dates. */
export function safeAgeOn(dateOfBirth: string | null | undefined, date: string | null | undefined): Age | null {
  if (!dateOfBirth || !date) return null;
  if (!ISO_DATE_RE.test(dateOfBirth) || !ISO_DATE_RE.test(date)) return null;
  const birth = new Date(`${dateOfBirth}T00:00:00Z`);
  const day = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(birth.getTime()) || !Number.isFinite(day.getTime())) return null;
  if (day.getTime() <= birth.getTime()) return null;
  const birthdayIn = (y: number) => Date.UTC(y, birth.getUTCMonth(), birth.getUTCDate());
  let years = day.getUTCFullYear() - birth.getUTCFullYear();
  if (birthdayIn(birth.getUTCFullYear() + years) > day.getTime()) years -= 1;
  if (years < 15 || years > 85) return null;
  const days = Math.round((day.getTime() - birthdayIn(birth.getUTCFullYear() + years)) / 86_400_000);
  if (!Number.isFinite(days) || days < 0 || days > 366) return null;
  return { years, days };
}

/** Age in whole years plus days since the last birthday, both dates as `YYYY-MM-DD` (UTC). */
export function ageOn(dateOfBirth: string, date: string): Age {
  const birth = new Date(`${dateOfBirth}T00:00:00Z`);
  const day = new Date(`${date}T00:00:00Z`);
  const birthdayIn = (y: number) => Date.UTC(y, birth.getUTCMonth(), birth.getUTCDate());
  let years = day.getUTCFullYear() - birth.getUTCFullYear();
  if (birthdayIn(birth.getUTCFullYear() + years) > day.getTime()) years -= 1;
  const days = Math.round((day.getTime() - birthdayIn(birth.getUTCFullYear() + years)) / 86_400_000);
  return { years, days };
}

function ageKey(a: Age): number {
  return a.years * 400 + a.days;
}

export interface ChampionRecord {
  season: number;
  driverId: string;
  name: string;
  dateOfBirth: string;
  decidedRound: number;
  decidedDate: string;
}

export interface RankedChampion {
  season: number;
  name: string;
  age: Age;
  /** True for the champion being ranked (the live season). */
  current: boolean;
}

export interface YoungestComparison {
  /** 1 = youngest champion ever. */
  rank: number;
  /** Youngest champion of the other seasons: the record before this one. */
  previousYoungest: RankedChampion | null;
  /** Youngest champions overall, this one included, youngest first. */
  top: RankedChampion[];
}

/**
 * Ranks a champion's age on the deciding day against the champions of every
 * EARLIER season (the record as it stood that day; one entry per season, so a
 * driver with several titles appears several times).
 */
export function compareChampionAge(
  season: number,
  name: string,
  age: Age,
  records: readonly ChampionRecord[],
  topN = 5,
): YoungestComparison {
  const others: RankedChampion[] = records
    .filter((r) => r.season < season)
    .map((r) => {
      const parsedAge = safeAgeOn(r.dateOfBirth, r.decidedDate);
      return parsedAge ? { season: r.season, name: r.name, age: parsedAge, current: false } : null;
    })
    .filter((r): r is RankedChampion => r !== null);
  const self: RankedChampion = { season, name, age, current: true };
  const all = [...others, self].sort((a, b) => ageKey(a.age) - ageKey(b.age) || a.season - b.season);
  const previousYoungest = [...others].sort((a, b) => ageKey(a.age) - ageKey(b.age))[0] ?? null;
  return { rank: all.indexOf(self) + 1, previousYoungest, top: all.slice(0, topN) };
}

export interface SeasonMostWinsRecord {
  wins: number;
  season: number;
  name: string;
}

export type ChampionMilestone =
  | {
    kind: 'youngest';
    rank: number;
    age: Age;
    previousYoungest: RankedChampion | null;
    top: RankedChampion[];
  }
  | {
    kind: 'season_wins';
    wins: number;
    previousRecord: SeasonMostWinsRecord;
    isNewRecord: boolean;
  }
  | {
    kind: 'early_clinch';
    racesLeft: number;
    round: number;
    totalRounds: number;
  };

/** Threshold for surfacing an "early clinch" spotlight when no historical age/wins record was set. */
export const EARLY_CLINCH_MIN_RACES_LEFT = 3;

/** Maximum rank on the all-time youngest list that qualifies as a notable historical milestone. */
export const YOUNGEST_MILESTONE_MAX_RANK = 5;

/**
 * Selects at most one genuine historical or season milestone for the champion band.
 * Standard championship seasons (no age top-5, no wins record, clinched within the
 * final 2 rounds) return null so the UI stays concise without forced filler rows.
 */
export function deriveChampionMilestone(input: {
  age: Age | null;
  youngest: YoungestComparison | null;
  wins: number;
  seasonMostWins?: SeasonMostWinsRecord | null;
  racesLeft: number;
  round: number;
  totalRounds: number;
}): ChampionMilestone | null {
  const { age, youngest, wins, seasonMostWins, racesLeft, round, totalRounds } = input;

  // 1. All-time youngest champion record (rank 1) always leads.
  if (age && youngest && youngest.rank === 1 && youngest.top.length > 0) {
    return {
      kind: 'youngest',
      rank: youngest.rank,
      age,
      previousYoungest: youngest.previousYoungest,
      top: youngest.top,
    };
  }

  // 2. Season wins record (tied or broken).
  if (seasonMostWins && wins > 0 && wins >= seasonMostWins.wins) {
    return {
      kind: 'season_wins',
      wins,
      previousRecord: seasonMostWins,
      isNewRecord: wins > seasonMostWins.wins,
    };
  }

  // 3. Top-5 youngest champion in F1 history.
  if (age && youngest && youngest.rank <= YOUNGEST_MILESTONE_MAX_RANK && youngest.top.length > 0) {
    return {
      kind: 'youngest',
      rank: youngest.rank,
      age,
      previousYoungest: youngest.previousYoungest,
      top: youngest.top,
    };
  }

  // 4. Dominant early clinch (3+ races to spare).
  if (racesLeft >= EARLY_CLINCH_MIN_RACES_LEFT && totalRounds > round) {
    return {
      kind: 'early_clinch',
      racesLeft,
      round,
      totalRounds,
    };
  }

  return null;
}
