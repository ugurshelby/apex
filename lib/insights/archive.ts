import { normalCdf } from './probability';
import type { Row } from './model';

interface Result {
  driverId: string;
  constructorId: string;
  positionNumber: number | null;
  sharedCar: boolean;
  driverNumber: string | null;
}

interface SeasonEntrantDriver {
  driverId: string;
  rounds?: number[] | null;
  testDriver?: boolean;
}

interface SeasonEntrantConstructor {
  constructorId: string;
  drivers?: SeasonEntrantDriver[] | null;
}

interface SeasonEntrant {
  entrantId: string;
  constructors?: SeasonEntrantConstructor[] | null;
}

export interface Archive {
  races: { year: number; round: number; grandPrixId: string; raceResults: Result[] | null }[];
  drivers: { id: string; name: string; nationalityCountryId: string }[];
  constructors: { id: string; name: string }[];
  entrants?: { id: string; name: string }[];
  seasons?: { year: number; entrants?: SeasonEntrant[] | null }[];
}

export interface Finish extends Row {
  year: number;
  round: number;
  constructorId: string;
  entrantId: string | null;
  win: boolean;
}

export interface EntrantCounts {
  entrantResolved: number;
  entrantAmbiguous: number;
  entrantMissing: number;
}

function addEntrantCandidate(map: Map<string, Set<string>>, key: string, entrantId: string): void {
  const existing = map.get(key);
  if (existing) existing.add(entrantId);
  else map.set(key, new Set([entrantId]));
}

/**
 * Indexes (season, round, driver, constructor) -> candidate entrantIds from season entry lists.
 * Race entries take precedence over testDriver entries; testDriver entries with explicit `rounds`
 * still resolve reserve drivers who substituted in actual championship races (e.g. Bearman, Colapinto).
 */
function buildEntrantIndex(seasons: Archive['seasons']) {
  const raceEntrants = new Map<string, Set<string>>();
  const testEntrants = new Map<string, Set<string>>();

  for (const season of seasons ?? []) {
    for (const entrant of season.entrants ?? []) {
      for (const constructorEntry of entrant.constructors ?? []) {
        for (const driverEntry of constructorEntry.drivers ?? []) {
          const target = driverEntry.testDriver ? testEntrants : raceEntrants;
          for (const round of driverEntry.rounds ?? []) {
            const key = `${String(season.year)}:${String(round)}:${driverEntry.driverId}:${constructorEntry.constructorId}`;
            addEntrantCandidate(target, key, entrant.entrantId);
          }
        }
      }
    }
  }

  return { raceEntrants, testEntrants };
}

/**
 * Filters race results to classified non-shared non-Indy500 finishes, computes Blom normal scores
 * per race, and resolves car = entrant + constructor + season (falling back to constructor + season
 * whenever the entrant is missing or ambiguous).
 */
export function prepare(db: Archive) {
  const excluded = { indy500: 0, sharedDrive: 0, notClassified: 0 };
  const entrants: EntrantCounts = { entrantResolved: 0, entrantAmbiguous: 0, entrantMissing: 0 };
  const { raceEntrants, testEntrants } = buildEntrantIndex(db.seasons);
  const races: Finish[][] = [];
  let results = 0;

  for (const race of [...db.races].sort((a, b) => a.year - b.year || a.round - b.round)) {
    const rows = race.raceResults;
    if (!rows?.length) continue;
    results += rows.length;
    if (race.year <= 1960 && race.grandPrixId === 'indianapolis') {
      excluded.indy500 += rows.length;
      continue;
    }

    const drivers = new Set<string>();
    const repeated = new Set<string>();
    const shared = new Set<string>();
    for (const r of rows) {
      if (drivers.has(r.driverId)) repeated.add(r.driverId);
      drivers.add(r.driverId);
      if (r.driverNumber && r.sharedCar) shared.add(r.driverNumber);
    }

    const kept = rows
      .filter((r) => {
        if (
          r.sharedCar ||
          repeated.has(r.driverId) ||
          (r.driverNumber && shared.has(r.driverNumber))
        ) {
          excluded.sharedDrive++;
          return false;
        }
        if (!r.positionNumber) {
          excluded.notClassified++;
          return false;
        }
        return true;
      })
      .sort((a, b) => Number(a.positionNumber) - Number(b.positionNumber));

    const n = kept.length;
    if (!n) continue;

    // Blom normal scores for finishing rank 1..n (higher is better), inverted by bisection.
    const scores = new Float64Array(n);
    for (let i = 0; i < Math.floor(n / 2); i++) {
      const p = (n - i - 0.375) / (n + 0.25);
      let low = 0;
      let high = 8;
      for (let step = 0; step < 32; step++) {
        const mid = (low + high) / 2;
        if (normalCdf(mid) < p) low = mid;
        else high = mid;
      }
      scores.set([high], i);
      scores[n - 1 - i] = -high;
    }

    races.push(
      kept.map((r, i) => {
        const lookupKey = `${String(race.year)}:${String(race.round)}:${r.driverId}:${r.constructorId}`;
        const candidates = raceEntrants.get(lookupKey) ?? testEntrants.get(lookupKey);
        let entrantId: string | null = null;
        if (!candidates || candidates.size === 0) {
          entrants.entrantMissing++;
        } else if (candidates.size > 1) {
          entrants.entrantAmbiguous++;
        } else {
          entrants.entrantResolved++;
          entrantId = [...candidates][0] ?? null;
        }

        // Start car keys with `year:` so chronological ordering stays intact for sparse fill-in.
        const car = entrantId
          ? `${String(race.year)}:${r.constructorId}:${entrantId}`
          : `${String(race.year)}:${r.constructorId}`;

        return {
          driver: r.driverId,
          constructorId: r.constructorId,
          entrantId,
          year: race.year,
          round: race.round,
          car,
          win: r.positionNumber === 1,
          y: Number(scores.at(i)),
        };
      }),
    );
  }

  return { races, results, excluded, entrants };
}

/** Pairs teammates who raced for the same entrant and constructor in the same race. */
export function pairs(race: Finish[]): [Finish, Finish][] {
  const result: [Finish, Finish][] = [];
  for (const a of race) {
    for (const b of race) {
      if (a.car === b.car && a.driver < b.driver) result.push([a, b]);
    }
  }
  return result;
}

/** Counts distinct (season, constructor) entries and how many split into multiple cars/entrants. */
export function countMultiEntrantConstructors(rows: Finish[]): {
  constructorSeasons: number;
  multiEntrantConstructors: number;
} {
  const carsByConstructorSeason = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = `${String(row.year)}:${row.constructorId}`;
    const existing = carsByConstructorSeason.get(key);
    if (existing) existing.add(row.car);
    else carsByConstructorSeason.set(key, new Set([row.car]));
  }
  let multiEntrantConstructors = 0;
  for (const carSet of carsByConstructorSeason.values()) {
    if (carSet.size > 1) multiEntrantConstructors++;
  }
  return {
    constructorSeasons: carsByConstructorSeason.size,
    multiEntrantConstructors,
  };
}

/** Official career wins from every result, including shared drives and the Indy 500 the model leaves out. */
export function officialWins(db: Archive): Map<string, number> {
  const wins = new Map<string, number>();
  for (const race of db.races) {
    for (const r of race.raceResults ?? []) {
      if (r.positionNumber === 1) wins.set(r.driverId, (wins.get(r.driverId) ?? 0) + 1);
    }
  }
  return wins;
}

export function histories(rows: Finish[]) {
  const stats = new Map<
    string,
    { starts: number; wins: number; sum: number; from: number; to: number }
  >();
  for (const r of rows) {
    const item = stats.get(r.driver) ?? { starts: 0, wins: 0, sum: 0, from: r.year, to: r.year };
    item.starts++;
    item.wins += Number(r.win);
    item.sum += r.y;
    item.to = r.year;
    stats.set(r.driver, item);
  }
  return stats;
}
