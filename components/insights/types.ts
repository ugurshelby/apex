import type { Edge } from '@/lib/insights/schema';

export interface InsightsTranslator {
  (key: string, values?: Record<string, string | number>): string;
}

export interface SkillPlotDriver {
  id: string;
  name: string;
  from: number;
  to: number;
  starts: number;
  wins: number;
  skill: number;
  se: number;
  lo: number;
  hi: number;
  rank: number | null;
  pBest?: number;
}

/** Compact tuple passed to the client duel explorer to keep the payload well under 60 KB gzip. */
export type DuelDriverTuple = readonly [
  id: string,
  name: string,
  from: number,
  to: number,
  starts: number,
  wins: number,
  skill: number,
  se: number,
];

export interface DuelDriver {
  index: number;
  id: string;
  name: string;
  from: number;
  to: number;
  starts: number;
  wins: number;
  skill: number;
  se: number;
}

export interface TeammateChainLink {
  fromIndex: number;
  toIndex: number;
  year: number;
  constructorId: string;
  races: number;
}

export interface TeammateChain {
  path: number[];
  links: TeammateChainLink[];
}

export type DuelState =
  | {
      kind: 'unknown';
      unknownIds: string[];
      a: DuelDriver | null;
      b: DuelDriver | null;
    }
  | {
      kind: 'same';
      driver: DuelDriver;
      probabilityA: number;
    }
  | {
      kind: 'no-path';
      a: DuelDriver;
      b: DuelDriver;
      probabilityA: number;
    }
  | {
      kind: 'pair';
      a: DuelDriver;
      b: DuelDriver;
      probabilityA: number;
      chain: TeammateChain;
    };

export interface TrimmedSkillPlotData {
  current: SkillPlotDriver[];
  allTime: SkillPlotDriver[];
  lastSeason: number;
}

export interface TrimmedDuelData {
  drivers: DuelDriverTuple[];
  teammates: Edge[];
  noiseVar: number;
  defaultPair: [string, string];
}

export interface SkillPlotLabels {
  eyebrow: string;
  title: string;
  subtitle: string;
  tabCurrent: string;
  tabAllTime: string;
  tabListAria: string;
  overlapSummary: string;
  noOverlapSummary: string;
  axisAverage: string;
  axisCaption: string;
  legendDot: string;
  legendInterval: string;
  hoverHint: string;
  detailYears: string;
  detailStarts: string;
  detailWins: string;
  detailInterval: string;
  detailPBest: string;
  detailPBestSmall: string;
  rankHeader: string;
  driverHeader: string;
  skillHeader: string;
  tableCaption: string;
}

export interface DuelLabels {
  eyebrow: string;
  title: string;
  subtitle: string;
  driverALabel: string;
  driverBLabel: string;
  searchPlaceholder: string;
  swapLabel: string;
  noMatch: string;
  resultHeadline: string;
  equalCarsNote: string;
  driverMeta: string;
  sameDriverTitle: string;
  sameDriverBody: string;
  unknownDriverTitle: string;
  unknownDriverBody: string;
  chainHeading: string;
  chainSteps: string;
  chainSingleStep: string;
  noPathTitle: string;
  noPathBody: string;
  chainRacesTitle: string;
  urlHint: string;
}
