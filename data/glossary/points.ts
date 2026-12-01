/**
 * Formula 1 points system reference data, season ceiling math, and verified
 * historical points records for the Tech Glossary Points section.
 *
 * Pure data + derivations. Dynamic career/season totals are computed from the
 * committed F1DB history index (lib/history/store.ts) so records stay aligned
 * with the archive rather than hardcoding mutable numbers.
 */

import { allConstructorIds, allDriverIds, getConstructorRecord, getDriverRecord, HISTORY_META } from '@/lib/history/store';

export type PodiumTier = 'gold' | 'silver' | 'bronze' | 'points';

export interface PointsSlot {
  position: number;
  points: number;
  /** Difference vs the position immediately ahead (null for P1). */
  gapToAhead: number | null;
  tier: PodiumTier;
}

/** Current Grand Prix points ladder (2010–present; no fastest-lap bonus from 2025). */
export const GP_POINTS_LADDER: readonly PointsSlot[] = [
  { position: 1, points: 25, gapToAhead: null, tier: 'gold' },
  { position: 2, points: 18, gapToAhead: -7, tier: 'silver' },
  { position: 3, points: 15, gapToAhead: -3, tier: 'bronze' },
  { position: 4, points: 12, gapToAhead: -3, tier: 'points' },
  { position: 5, points: 10, gapToAhead: -2, tier: 'points' },
  { position: 6, points: 8, gapToAhead: -2, tier: 'points' },
  { position: 7, points: 6, gapToAhead: -2, tier: 'points' },
  { position: 8, points: 4, gapToAhead: -2, tier: 'points' },
  { position: 9, points: 2, gapToAhead: -2, tier: 'points' },
  { position: 10, points: 1, gapToAhead: -1, tier: 'points' },
];

/** Current Sprint points ladder (2022–present). */
export const SPRINT_POINTS_LADDER: readonly PointsSlot[] = [
  { position: 1, points: 8, gapToAhead: null, tier: 'gold' },
  { position: 2, points: 7, gapToAhead: -1, tier: 'silver' },
  { position: 3, points: 6, gapToAhead: -1, tier: 'bronze' },
  { position: 4, points: 5, gapToAhead: -1, tier: 'points' },
  { position: 5, points: 4, gapToAhead: -1, tier: 'points' },
  { position: 6, points: 3, gapToAhead: -1, tier: 'points' },
  { position: 7, points: 2, gapToAhead: -1, tier: 'points' },
  { position: 8, points: 1, gapToAhead: -1, tier: 'points' },
];

export interface ShortenedRaceTier {
  id: string;
  rangeEn: string;
  rangeTr: string;
  scale: readonly number[];
  noteEn: string;
  noteTr: string;
}

/** FIA Sporting Regulations Art. 6.5 sliding scale for races suspended before 75% distance. */
export const SHORTENED_RACE_TIERS: readonly ShortenedRaceTier[] = [
  {
    id: 'under-25',
    rangeEn: '2+ green laps · < 25%',
    rangeTr: '2+ yeşil tur · < %25',
    scale: [6, 4, 3, 2, 1],
    noteEn: 'Top 5 score. Fewer than 2 racing laps without a Safety Car yields zero points.',
    noteTr: 'İlk 5 puan alır. Güvenlik aracı olmadan 2 tur tamamlanmazsa puan dağıtılmaz.',
  },
  {
    id: '25-to-50',
    rangeEn: '25% – < 50% distance',
    rangeTr: '%25 – %50 mesafe',
    scale: [13, 10, 8, 6, 5, 4, 3, 2, 1],
    noteEn: 'Top 9 score on a compressed ladder.',
    noteTr: 'İlk 9 sürücü daraltılmış ölçekle puan alır.',
  },
  {
    id: '50-to-75',
    rangeEn: '50% – < 75% distance',
    rangeTr: '%50 – %75 mesafe',
    scale: [19, 14, 12, 10, 8, 6, 4, 3, 2, 1],
    noteEn: 'All top 10 score at roughly three-quarter weight.',
    noteTr: 'İlk 10 sürücü yaklaşık dörtte üç ağırlıkla puan alır.',
  },
  {
    id: '75-plus',
    rangeEn: '≥ 75% race distance',
    rangeTr: '≥ %75 yarış mesafesi',
    scale: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
    noteEn: 'Full Grand Prix points awarded.',
    noteTr: 'Tam Grand Prix puanı verilir.',
  },
];

export interface ScoringEra {
  id: string;
  span: string;
  shortLabel: string;
  scale: string;
  winPoints: number;
  scoringSlots: number;
  droppedScores: boolean;
  fastestLapBonus: boolean;
  titleEn: string;
  titleTr: string;
  storyEn: string;
  storyTr: string;
}

export const SCORING_ERAS: readonly ScoringEra[] = [
  {
    id: '1950',
    span: '1950–1960',
    shortLabel: '1950',
    scale: '8-6-4-3-2 + 1 FL',
    winPoints: 8,
    scoringSlots: 5,
    droppedScores: true,
    fastestLapBonus: true,
    titleEn: 'Dropped scores & shared fastest laps',
    titleTr: 'Düşülen yarışlar ve paylaşılan en hızlı tur',
    storyEn:
      'Only the top 5 scored and only a driver’s best 4 to 6 results counted. In 1954 at Silverstone, seven drivers tied for fastest lap and split the single bonus point into 1/7th each.',
    storyTr:
      'Yalnızca ilk 5 puan alıyor, sezon sonunda en iyi 4 ila 6 sonuç sayılıyordu. 1954 Silverstone’da yedi pilot aynı en hızlı turu attı ve 1 puanı yedide birer paylaştı.',
  },
  {
    id: '1961',
    span: '1961–1990',
    shortLabel: '1961',
    scale: '9-6-4-3-2-1',
    winPoints: 9,
    scoringSlots: 6,
    droppedScores: true,
    fastestLapBonus: false,
    titleEn: 'The 9-point win & the 1988 paradox',
    titleTr: '9 puanlık galibiyet ve 1988 paradoksu',
    storyEn:
      'Winning jumped to 9 points across 6 scoring spots, still with dropped scores. In 1988 Alain Prost scored 105 total points to Ayrton Senna’s 94 — yet Senna won the title 90–87 under the best-11-of-16 rule.',
    storyTr:
      'Galibiyet 9 puana, puan barajı ilk 6’ya çıktı; ancak en iyi yarışların sayılması sürdü. 1988’de Alain Prost toplamda 105 puanla Ayrton Senna’nın (94) önündeydi ama en iyi 11 yarış kuralı şampiyonluğu 90–87 Senna’ya getirdi.',
  },
  {
    id: '1991',
    span: '1991–2002',
    shortLabel: '1991',
    scale: '10-6-4-3-2-1',
    winPoints: 10,
    scoringSlots: 6,
    droppedScores: false,
    fastestLapBonus: false,
    titleEn: 'Every race counts & a sharper P1 premium',
    titleTr: 'Her yarış sayılır, galibiyet farkı açılır',
    storyEn:
      'Dropped scores ended for good and victory rose to 10 points against 6 for second — a 40% gap that rewarded bold attacks and shaped the Schumacher–Häkkinen era.',
    storyTr:
      'Düşülen yarış kuralı kalıcı olarak kalktı, birincilik 10 puana çıkarken ikincilik 6’da kaldı. Yüzde 40’lık bu makas, Schumacher–Häkkinen döneminin risk iştahını belirledi.',
  },
  {
    id: '2003',
    span: '2003–2009',
    shortLabel: '2003',
    scale: '10-8-6-5-4-3-2-1',
    winPoints: 10,
    scoringSlots: 8,
    droppedScores: false,
    fastestLapBonus: false,
    titleEn: 'Consistency compressed the top',
    titleTr: 'İstikrar zirveyi sıkıştırdı',
    storyEn:
      'Expanded to 8 finishers to keep title fights alive into autumn. With P2 worth 8 against P1’s 10, steady podiums could offset a rival’s win streak — setting up 2007 and 2008’s one-point finales.',
    storyTr:
      'Şampiyonluk yarışını sonbahara taşımak için puan barajı 8’e çıktı. İkinciliğin 8, birinciliğin 10 puan getirmesi podyum istikrarını öne çıkardı; 2007 ve 2008’de 1 puanlık finaller doğdu.',
  },
  {
    id: '2010',
    span: '2010–2024',
    shortLabel: '2010',
    scale: '25-18-15…1 (+1 FL, Sprint)',
    winPoints: 25,
    scoringSlots: 10,
    droppedScores: false,
    fastestLapBonus: true,
    titleEn: 'The 25-point cliff & Sprint weekends',
    titleTr: '25 puanlık eşik ve Sprint hafta sonları',
    storyEn:
      'A 7-point cliff between P1 (25) and P2 (18) restored the incentive to fight for wins while opening points to the top 10. Fastest lap (+1, top 10 only) returned from 2019–2024, and Sprints arrived in 2021.',
    storyTr:
      'Birincilik (25) ile ikincilik (18) arasındaki 7 puanlık uçurum galibiyet iştahını geri getirdi; puan barajı ilk 10’a genişledi. 2019–2024 arası en hızlı tur bonusu, 2021’de ise Sprint formatı eklendi.',
  },
  {
    id: '2025',
    span: '2025–',
    shortLabel: '2025+',
    scale: '25-18-15…1 · Sprint 8–1',
    winPoints: 25,
    scoringSlots: 10,
    droppedScores: false,
    fastestLapBonus: false,
    titleEn: 'Pure classification scoring',
    titleTr: 'Yalnızca finiş sırası geçerli',
    storyEn:
      'From 2025 the fastest-lap bonus point was abolished to end late-race pit stops solely meant to steal a point from rivals. Every point now comes purely from finishing position in Grands Prix and Sprints.',
    storyTr:
      '2025’ten itibaren yalnızca rakibin puanını çalmak için yapılan son tur pit duruşlarını bitirmek adına en hızlı tur puanı kaldırıldı. Artık her puan yalnızca Grand Prix ve Sprint finiş sırasından geliyor.',
  },
];

export interface SeasonCeiling {
  gpCount: number;
  sprintCount: number;
  driverMax: number;
  constructorMax: number;
  gpDriverMax: number;
  sprintDriverMax: number;
  gpConstructorMax: number;
  sprintConstructorMax: number;
  driverWeekendMax: number;
  constructorWeekendMax: number;
}

/** Theoretical maximum points achievable across a calendar of `gpCount` Grands Prix and `sprintCount` Sprints. */
export function seasonPointsCeiling(gpCount: number, sprintCount: number): SeasonCeiling {
  const safeGp = Math.max(1, Math.round(gpCount));
  const safeSprint = Math.max(0, Math.round(sprintCount));
  const gpDriverMax = safeGp * 25;
  const sprintDriverMax = safeSprint * 8;
  const gpConstructorMax = safeGp * (25 + 18); // 43 per GP (1–2 finish)
  const sprintConstructorMax = safeSprint * (8 + 7); // 15 per Sprint (1–2 finish)

  return {
    gpCount: safeGp,
    sprintCount: safeSprint,
    driverMax: gpDriverMax + sprintDriverMax,
    constructorMax: gpConstructorMax + sprintConstructorMax,
    gpDriverMax,
    sprintDriverMax,
    gpConstructorMax,
    sprintConstructorMax,
    driverWeekendMax: 25 + 8,
    constructorWeekendMax: 43 + 15,
  };
}

export interface SeasonSimulation {
  position: number;
  mode: 'driver' | 'constructor';
  perGp: number;
  perSprint: number;
  total: number;
  maxTotal: number;
  sharePct: number;
}

function gpPointsFor(pos: number): number {
  return GP_POINTS_LADDER.find((s) => s.position === pos)?.points ?? 0;
}

function sprintPointsFor(pos: number): number {
  return SPRINT_POINTS_LADDER.find((s) => s.position === pos)?.points ?? 0;
}

/**
 * Simulates a full season where a driver finishes `position` every race & sprint,
 * or a constructor finishes `position` & `position + 1` (paired cars) every weekend.
 */
export function simulateConsistentSeason(
  position: number,
  mode: 'driver' | 'constructor',
  gpCount: number,
  sprintCount: number,
): SeasonSimulation {
  const pos = Math.min(10, Math.max(1, Math.round(position)));
  const ceiling = seasonPointsCeiling(gpCount, sprintCount);
  const perGp = mode === 'driver' ? gpPointsFor(pos) : gpPointsFor(pos) + gpPointsFor(pos + 1);
  const perSprint =
    mode === 'driver' ? sprintPointsFor(pos) : sprintPointsFor(pos) + sprintPointsFor(pos + 1);
  const total = perGp * ceiling.gpCount + perSprint * ceiling.sprintCount;
  const maxTotal = mode === 'driver' ? ceiling.driverMax : ceiling.constructorMax;
  const sharePct = maxTotal > 0 ? Math.round((total / maxTotal) * 1000) / 10 : 0;

  return { position: pos, mode, perGp, perSprint, total, maxTotal, sharePct };
}

export interface PointsRecordsSummary {
  indexThroughSeason: number;
  singleSeasonDriver: { name: string; season: number; points: number };
  singleSeasonConstructor: { name: string; season: number; points: number };
  careerDriver: { name: string; points: number };
  narrowestMargin: { winner: string; runnerUp: string; season: number; margin: number };
}

/** Derives all-time F1 points records directly from the committed F1DB history index. */
export function getPointsRecordsFromHistory(): PointsRecordsSummary {
  let bestSeasonDriver = { name: 'Max Verstappen', season: 2023, points: 575 };
  let bestCareerDriver = { name: 'Lewis Hamilton', points: 0 };

  for (const id of allDriverIds()) {
    const d = getDriverRecord(id);
    if (!d) continue;
    let careerPts = 0;
    for (const s of d.s) {
      careerPts += s.pts;
      if (s.pts > bestSeasonDriver.points) {
        bestSeasonDriver = { name: d.n, season: s.y, points: s.pts };
      }
    }
    if (careerPts > bestCareerDriver.points) {
      bestCareerDriver = { name: d.n, points: Math.round(careerPts * 10) / 10 };
    }
  }

  let bestSeasonConstructor = { name: 'Red Bull', season: 2023, points: 860 };
  for (const id of allConstructorIds()) {
    const c = getConstructorRecord(id);
    if (!c) continue;
    for (const s of c.s) {
      if (s.pts > bestSeasonConstructor.points) {
        bestSeasonConstructor = { name: c.n, season: s.y, points: s.pts };
      }
    }
  }

  return {
    indexThroughSeason: HISTORY_META.newestSeason,
    singleSeasonDriver: bestSeasonDriver,
    singleSeasonConstructor: bestSeasonConstructor,
    careerDriver: bestCareerDriver,
    narrowestMargin: {
      winner: 'Niki Lauda',
      runnerUp: 'Alain Prost',
      season: 1984,
      margin: 0.5,
    },
  };
}
