import { duelProbability } from '@/lib/insights/probability';
import type { DriverCar, Edge } from '@/lib/insights/schema';
import type {
  DuelDriver,
  DuelDriverTuple,
  DuelState,
  SkillPlotDriver,
  TeammateChain,
  TeammateChainLink,
  TrimmedDuelData,
  TrimmedSkillPlotData,
} from './types';

export type ValidationMethodKey = 'model' | 'rawAverage' | 'careerWins' | 'coin';
export type BaselineKey = Exclude<ValidationMethodKey, 'model'>;
export type ValidationMetricKey = 'accuracy' | 'brier' | 'logLoss';

export interface OverlapCluster {
  start: number;
  end: number;
  count: number;
}

export interface ValidationLoss {
  metric: ValidationMetricKey;
  winner: BaselineKey;
  winnerValue: number;
  modelValue: number;
}

export interface ValidationSummary {
  bestByMetric: Record<ValidationMetricKey, ValidationMethodKey>;
  losses: ValidationLoss[];
  wins: ValidationMetricKey[];
}

const DEFAULT_DRIVER_A = 'juan-manuel-fangio';
const DEFAULT_DRIVER_B = 'kimi-antonelli';

const CONSTRUCTOR_NAMES = new Map<string, string>([
  ['afm', 'AFM'],
  ['ags', 'AGS'],
  ['alfa-romeo', 'Alfa Romeo'],
  ['alpha-tauri', 'AlphaTauri'],
  ['alphatauri', 'AlphaTauri'],
  ['aston-martin', 'Aston Martin'],
  ['ats', 'ATS'],
  ['bar', 'BAR'],
  ['bmw', 'BMW'],
  ['bmw-sauber', 'BMW Sauber'],
  ['brm', 'BRM'],
  ['emw', 'EMW'],
  ['era', 'ERA'],
  ['force-india', 'Force India'],
  ['hrt', 'HRT'],
  ['hwm', 'HWM'],
  ['kick-sauber', 'Kick Sauber'],
  ['mclaren', 'McLaren'],
  ['mf1', 'MF1'],
  ['osca', 'OSCA'],
  ['racing-bulls', 'Racing Bulls'],
  ['racing-point', 'Racing Point'],
  ['rb', 'RB'],
  ['red-bull', 'Red Bull'],
  ['super-aguri', 'Super Aguri'],
  ['toro-rosso', 'Toro Rosso'],
]);

export function pickOpeningEras(eras: DriverCar['eras']): {
  earliest: DriverCar['eras'][number] | undefined;
  latest: DriverCar['eras'][number] | undefined;
} {
  const full = eras.filter((era) => !era.partial);
  return {
    earliest: full.at(0) ?? eras.at(0),
    latest: full.at(-1) ?? eras.at(-1),
  };
}

/**
 * Formats a decade with native Turkish vowel harmony (`1950'lerde`, `2010'larda`)
 * or English (`1950s`, `2010s`).
 */
export function formatDecade(
  decade: number,
  locale: string,
  form: 'nom' | 'loc' = 'nom',
): string {
  if (locale !== 'tr') {
    return `${String(decade)}s`;
  }
  const tens = Math.abs(decade) % 100;
  const backVowel =
    tens === 10 || tens === 30 || tens === 40 || tens === 60 || tens === 90;
  if (form === 'loc') {
    return `${String(decade)}'${backVowel ? 'larda' : 'lerde'}`;
  }
  return `${String(decade)}'${backVowel ? 'lar' : 'ler'}`;
}

export function formatPctNumber(value: number, decimals = 0): string {
  return (value * 100).toFixed(decimals);
}

export function formatPercent(value: number, locale: string, decimals = 0): string {
  const raw = formatPctNumber(value, decimals);
  if (locale === 'tr') {
    return `%${raw.replace('.', ',')}`;
  }
  return `${raw}%`;
}

export function formatPercentRange(
  lo: number,
  hi: number,
  locale: string,
  decimals = 0,
): string {
  const low = formatPctNumber(lo, decimals);
  const high = formatPctNumber(hi, decimals);
  if (locale === 'tr') {
    return `%${low.replace('.', ',')}–%${high.replace('.', ',')}`;
  }
  return `${low}–${high}%`;
}

export function formatInteger(value: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'tr' ? 'tr-TR' : 'en-US').format(
    Math.round(value),
  );
}

export function formatSigned(value: number, decimals = 2): string {
  const sign = value >= 0 ? '+' : '−';
  return `${sign}${Math.abs(value).toFixed(decimals)}`;
}

export function formatConstructorName(constructorId: string): string {
  const mapped = CONSTRUCTOR_NAMES.get(constructorId);
  if (mapped) return mapped;
  return constructorId
    .split('-')
    .filter(Boolean)
    .map((word) =>
      word.length <= 2
        ? word.toUpperCase()
        : `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`,
    )
    .join(' ');
}

export function formatLimitFallback(limitKey: string): string {
  const spaced = limitKey
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  if (!spaced) return limitKey;
  return `${spaced.slice(0, 1).toUpperCase()}${spaced.slice(1)}`;
}

export function normalizeSearch(value: string): string {
  return value
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Finds the longest contiguous rank span (1-indexed) whose 90% intervals all
 * share a common overlap (`max(lo) <= min(hi)`). Ties favour higher ranks.
 */
export function findLargestOverlapCluster(
  rows: readonly Pick<SkillPlotDriver, 'lo' | 'hi'>[],
): OverlapCluster | null {
  let best: OverlapCluster | null = null;
  for (let i = 0; i < rows.length; i++) {
    const startRow = rows.at(i);
    if (!startRow) continue;
    let maxLo = startRow.lo;
    let minHi = startRow.hi;
    for (let j = i + 1; j < rows.length; j++) {
      const nextRow = rows.at(j);
      if (!nextRow) break;
      maxLo = Math.max(maxLo, nextRow.lo);
      minHi = Math.min(minHi, nextRow.hi);
      if (maxLo <= minHi) {
        const count = j - i + 1;
        if (!best || count > best.count) {
          best = { start: i + 1, end: j + 1, count };
        }
      } else {
        break;
      }
    }
  }
  return best;
}

/**
 * Shortest teammate path between two driver indices, preferring higher shared
 * race counts (matching `lib/insights/load.ts` without importing the JSON on the client).
 */
export function findTeammateChain(
  edges: readonly Edge[],
  fromIndex: number,
  toIndex: number,
): TeammateChain | null {
  if (fromIndex === toIndex) {
    return { path: [fromIndex], links: [] };
  }
  const sorted = [...edges].sort(
    (a, b) => b[4] - a[4] || a[0] - b[0] || a[1] - b[1],
  );
  const adjacent = new Map<number, number[]>();
  const edgeByPair = new Map<string, Edge>();

  for (const edge of sorted) {
    const [a, b] = edge;
    const listA = adjacent.get(a);
    if (listA) listA.push(b);
    else adjacent.set(a, [b]);

    const listB = adjacent.get(b);
    if (listB) listB.push(a);
    else adjacent.set(b, [a]);

    const key = `${String(Math.min(a, b))}:${String(Math.max(a, b))}`;
    if (!edgeByPair.has(key)) edgeByPair.set(key, edge);
  }

  const queue: number[][] = [[fromIndex]];
  const seen = new Set<number>([fromIndex]);
  let foundPath: number[] | null = null;

  for (const path of queue) {
    const node = path.at(-1);
    if (node === undefined) continue;
    if (node === toIndex) {
      foundPath = path;
      break;
    }
    for (const next of adjacent.get(node) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }

  if (!foundPath) return null;

  const links: TeammateChainLink[] = [];
  for (let i = 0; i < foundPath.length - 1; i++) {
    const u = foundPath.at(i);
    const v = foundPath.at(i + 1);
    if (u === undefined || v === undefined) continue;
    const key = `${String(Math.min(u, v))}:${String(Math.max(u, v))}`;
    const edge = edgeByPair.get(key);
    if (!edge) continue;
    links.push({
      fromIndex: u,
      toIndex: v,
      year: edge[2],
      constructorId: edge[3],
      races: edge[4],
    });
  }

  return { path: foundPath, links };
}

export function unpackDuelDriver(
  tuple: DuelDriverTuple,
  index: number,
): DuelDriver {
  return {
    index,
    id: tuple[0],
    name: tuple[1],
    from: tuple[2],
    to: tuple[3],
    starts: tuple[4],
    wins: tuple[5],
    skill: tuple[6],
    se: tuple[7],
  };
}

export function resolveDuelState(
  drivers: readonly DuelDriverTuple[],
  edges: readonly Edge[],
  noiseVar: number,
  idA: string,
  idB: string,
): DuelState {
  const byId = new Map<string, DuelDriver>();
  for (let i = 0; i < drivers.length; i++) {
    const tuple = drivers.at(i);
    if (!tuple) continue;
    byId.set(tuple[0], unpackDuelDriver(tuple, i));
  }

  const a = byId.get(idA) ?? null;
  const b = byId.get(idB) ?? null;

  if (!a || !b) {
    const unknownIds: string[] = [];
    if (!a && idA) unknownIds.push(idA);
    if (!b && idB && idB !== idA) unknownIds.push(idB);
    return { kind: 'unknown', unknownIds, a, b };
  }

  if (a.id === b.id) {
    return { kind: 'same', driver: a, probabilityA: 0.5 };
  }

  const probabilityA = duelProbability(
    { skill: a.skill, se: a.se },
    { skill: b.skill, se: b.se },
    noiseVar,
  );
  const chain = findTeammateChain(edges, a.index, b.index);
  if (!chain) {
    return { kind: 'no-path', a, b, probabilityA };
  }

  return { kind: 'pair', a, b, probabilityA, chain };
}

function readScore(
  scores: DriverCar['validation']['model'],
  metric: ValidationMetricKey,
): number {
  switch (metric) {
    case 'accuracy':
      return scores.accuracy;
    case 'brier':
      return scores.brier;
    case 'logLoss':
      return scores.logLoss;
  }
}

function readBaselineScores(
  validation: DriverCar['validation'],
  baseline: BaselineKey,
): DriverCar['validation']['model'] {
  switch (baseline) {
    case 'rawAverage':
      return validation.rawAverage;
    case 'careerWins':
      return validation.careerWins;
    case 'coin':
      return validation.coin;
  }
}

export function summarizeValidationOutcome(
  validation: DriverCar['validation'],
): ValidationSummary {
  const entries: readonly {
    key: ValidationMethodKey;
    scores: DriverCar['validation']['model'];
  }[] = [
    { key: 'model', scores: validation.model },
    { key: 'rawAverage', scores: validation.rawAverage },
    { key: 'careerWins', scores: validation.careerWins },
    { key: 'coin', scores: validation.coin },
  ];

  const pickBest = (
    metric: ValidationMetricKey,
    higherIsBetter: boolean,
  ): ValidationMethodKey => {
    let bestKey: ValidationMethodKey = 'model';
    let bestVal = readScore(validation.model, metric);
    for (const entry of entries) {
      const v = readScore(entry.scores, metric);
      if (higherIsBetter ? v > bestVal : v < bestVal) {
        bestVal = v;
        bestKey = entry.key;
      }
    }
    return bestKey;
  };

  const bestAccuracy = pickBest('accuracy', true);
  const bestBrier = pickBest('brier', false);
  const bestLogLoss = pickBest('logLoss', false);

  const bestByMetric: Record<ValidationMetricKey, ValidationMethodKey> = {
    accuracy: bestAccuracy,
    brier: bestBrier,
    logLoss: bestLogLoss,
  };

  const losses: ValidationLoss[] = [];
  const wins: ValidationMetricKey[] = [];
  const checks: readonly { metric: ValidationMetricKey; winner: ValidationMethodKey }[] = [
    { metric: 'accuracy', winner: bestAccuracy },
    { metric: 'brier', winner: bestBrier },
    { metric: 'logLoss', winner: bestLogLoss },
  ];

  for (const { metric, winner } of checks) {
    if (winner === 'model') {
      wins.push(metric);
    } else {
      losses.push({
        metric,
        winner,
        winnerValue: readScore(readBaselineScores(validation, winner), metric),
        modelValue: readScore(validation.model, metric),
      });
    }
  }

  return { bestByMetric, losses, wins };
}

export function trimInsightsForClient(data: DriverCar): {
  skillPlot: TrimmedSkillPlotData;
  duel: TrimmedDuelData;
} {
  const pBestById = new Map<string, number>();
  for (const entry of data.current) {
    pBestById.set(entry.id, entry.pBest);
  }

  const toPlotDriver = (
    d: DriverCar['drivers'][number],
    includePBest: boolean,
  ): SkillPlotDriver => ({
    id: d.id,
    name: d.name,
    from: d.from,
    to: d.to,
    starts: d.starts,
    wins: d.wins,
    skill: d.skill,
    se: d.se,
    lo: d.lo,
    hi: d.hi,
    rank: d.rank,
    ...(includePBest ? { pBest: pBestById.get(d.id) ?? 0 } : {}),
  });

  const current = data.drivers
    .filter((d) => d.current)
    .sort((a, b) => b.skill - a.skill)
    .map((d) => toPlotDriver(d, true));

  const allTime = data.drivers
    .filter((d) => d.rank !== null && d.rank <= 25)
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
    .map((d) => toPlotDriver(d, false));

  const duelDrivers: DuelDriverTuple[] = data.drivers.map((d) => [
    d.id,
    d.name,
    d.from,
    d.to,
    d.starts,
    d.wins,
    d.skill,
    d.se,
  ]);

  const idSet = new Set(data.drivers.map((d) => d.id));
  const fallbackA = data.drivers.at(0)?.id ?? DEFAULT_DRIVER_A;
  const fallbackB = data.drivers.at(1)?.id ?? fallbackA;
  const defaultPair: [string, string] = [
    idSet.has(DEFAULT_DRIVER_A) ? DEFAULT_DRIVER_A : fallbackA,
    idSet.has(DEFAULT_DRIVER_B) ? DEFAULT_DRIVER_B : fallbackB,
  ];

  return {
    skillPlot: {
      current,
      allTime,
      lastSeason: data.meta.seasons[1],
    },
    duel: {
      drivers: duelDrivers,
      teammates: data.teammates,
      noiseVar: data.variance.noise,
      defaultPair,
    },
  };
}
