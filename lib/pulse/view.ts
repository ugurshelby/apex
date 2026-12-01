/**
 * Pure view derivations for the round page "race story" section (Faz 21.7).
 *
 * Turns stored `race_stories` rows, OpenF1 `lap_positions` snapshots, official
 * race classifications, and paddock news clusters into render-ready structures
 * (key moments, server-computed SVG lap chart paths, movers, paddock reaction).
 */

import { resolveTeamUiColor } from '@/config/team-colors';
import type { NewsItem } from '@/lib/data/types';
import type { RaceResultRow } from '@/lib/f1/mrdata';
import type { LapPositionsSnapshot } from '@/lib/f1/raceEvents';
import type { RaceFacts } from '@/lib/pulse/facts';
import type { RaceNarrative } from '@/lib/pulse/narrate';
import { isFinisher } from '@/lib/pulse/raceSummary';

export interface MoverItem {
  driverName: string;
  driverCode: string;
  driverId?: string;
  constructorName: string;
  constructorId?: string;
  grid: number;
  finish: number;
  /** Positive = places gained; negative = places lost. */
  delta: number;
  color: string;
}

export interface MoversResult {
  gainers: MoverItem[];
  losers: MoverItem[];
}

function positiveInt(raw: string | null | undefined): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Top gainers and biggest losers from grid vs finishing position (excludes pit-lane starts). */
export function deriveMovers(
  rows: readonly RaceResultRow[],
  season: number,
  limit = 3,
): MoversResult {
  const gainers: MoverItem[] = [];
  const losers: MoverItem[] = [];

  for (const row of rows) {
    const grid = positiveInt(row.grid);
    const finish = positiveInt(row.position);
    if (grid === null || finish === null) continue;
    const delta = grid - finish;
    if (delta === 0) continue;
    const item: MoverItem = {
      driverName: row.driverName,
      driverCode: row.driverCode.toUpperCase() || row.driverName.slice(0, 3).toUpperCase(),
      driverId: row.driverId,
      constructorName: row.constructorName,
      constructorId: row.constructorId,
      grid,
      finish,
      delta,
      color: resolveTeamUiColor(row.constructorId, row.constructorName, season),
    };
    if (delta > 0 && isFinisher(row.status)) {
      gainers.push(item);
    } else if (delta < 0) {
      losers.push(item);
    }
  }

  gainers.sort((a, b) => b.delta - a.delta || a.finish - b.finish);
  losers.sort((a, b) => a.delta - b.delta || b.finish - a.finish);

  return {
    gainers: gainers.slice(0, limit),
    losers: losers.slice(0, limit),
  };
}

export type KeyMomentKind =
  | 'narrative'
  | 'red_flag'
  | 'safety_car'
  | 'vsc'
  | 'penalty'
  | 'incident'
  | 'lead_change';

export interface KeyMomentItem {
  lap: number | null;
  kind: KeyMomentKind;
  text: string;
}

/**
 * Derives the timeline of key race moments.
 * Prefers the published bilingual narrative when available (tagging laps that
 * match red flags / safety cars / penalties), and falls back cleanly to
 * structured `RaceFacts` events when `narrative` is null (`facts_only`).
 */
export function deriveKeyMoments(
  facts: RaceFacts,
  narrative: RaceNarrative | null,
  locale: string,
): KeyMomentItem[] {
  const isTr = locale === 'tr';
  const redFlagLaps = new Set(
    facts.neutralisations.filter((n) => n.kind === 'red_flag' && n.startLap !== null).map((n) => n.startLap as number),
  );
  const scLaps = new Set(
    facts.neutralisations.filter((n) => n.kind === 'safety_car' && n.startLap !== null).map((n) => n.startLap as number),
  );
  const vscLaps = new Set(
    facts.neutralisations.filter((n) => n.kind === 'vsc' && n.startLap !== null).map((n) => n.startLap as number),
  );
  const penaltyLaps = new Set(
    facts.penalties.filter((p) => p.issuedLap !== null).map((p) => p.issuedLap as number),
  );

  const kindForLap = (lap: number | null): KeyMomentKind => {
    if (lap !== null) {
      if (redFlagLaps.has(lap)) return 'red_flag';
      if (scLaps.has(lap)) return 'safety_car';
      if (vscLaps.has(lap)) return 'vsc';
      if (penaltyLaps.has(lap)) return 'penalty';
    }
    return 'narrative';
  };

  if (narrative) {
    const loc = isTr ? narrative.tr : narrative.en;
    if (loc.moments.length > 0) {
      return loc.moments.map((m) => ({
        lap: m.lap ?? null,
        kind: kindForLap(m.lap ?? null),
        text: m.text,
      }));
    }
  }

  const out: KeyMomentItem[] = [];
  for (const n of facts.neutralisations) {
    const text =
      n.kind === 'red_flag'
        ? isTr
          ? 'Yarış kırmızı bayrakla durduruldu.'
          : 'Race suspended under red flag.'
        : n.kind === 'safety_car'
          ? isTr
            ? 'Güvenlik aracı piste çıktı.'
            : 'Safety car deployed.'
          : isTr
            ? 'Sanal güvenlik aracı devreye girdi.'
            : 'Virtual safety car deployed.';
    out.push({ lap: n.startLap, kind: n.kind, text });
  }
  for (const p of facts.penalties) {
    const desc =
      p.kind === 'drive_through'
        ? isTr
          ? 'pitten geçme cezası'
          : 'drive-through penalty'
        : p.seconds !== null
          ? isTr
            ? `${String(p.seconds)} sn ceza`
            : `${String(p.seconds)}s penalty`
          : isTr
            ? 'zaman cezası'
            : 'time penalty';
    const text = isTr
      ? `${p.driver.name}: ${desc}${p.reason ? ` — ${p.reason}` : ''}`
      : `${p.driver.name}: ${desc}${p.reason ? ` — ${p.reason}` : ''}`;
    out.push({ lap: p.issuedLap, kind: 'penalty', text });
  }
  for (const inc of facts.incidents.slice(0, 3)) {
    const names = inc.drivers.map((d) => d.name).join(' / ');
    if (!names) continue;
    const turnStr =
      inc.turn !== null ? (isTr ? `${String(inc.turn)}. viraj` : `Turn ${String(inc.turn)}`) : '';
    const text = isTr
      ? `${names}${turnStr ? ` (${turnStr})` : ''} teması incelendi.`
      : `${names}${turnStr ? ` (${turnStr})` : ''} incident reviewed by stewards.`;
    out.push({ lap: inc.lap, kind: 'incident', text });
  }
  for (const lc of facts.leadChanges.slice(0, 4)) {
    const text = isTr
      ? `${lc.to.name}, ${lc.from.name} önünden liderliği aldı.`
      : `${lc.to.name} took the lead from ${lc.from.name}.`;
    out.push({ lap: lc.lap, kind: 'lead_change', text });
  }

  return out.sort((a, b) => (a.lap ?? 9999) - (b.lap ?? 9999));
}

export interface PositionChartSeries {
  code: string;
  driverName: string;
  color: string;
  startPos: number;
  finishPos: number;
  /** Precomputed SVG polyline path (`M x y L ...`) in viewBox coordinates. */
  pathD: string;
  endX: number;
  endY: number;
}

export interface PositionChartData {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
  laps: number;
  maxPos: number;
  lapTicks: number[];
  series: PositionChartSeries[];
}

const CHART_W = 760;
const CHART_H = 300;
const PAD_L = 34;
const PAD_R = 54;
const PAD_T = 18;
const PAD_B = 28;

/**
 * Precomputes SVG paths for the top-N finishers from `lap_positions` so the
 * chart renders completely on the server and needs only hover/focus state on the client.
 */
export function derivePositionChart(
  snapshot: LapPositionsSnapshot | null,
  results: readonly RaceResultRow[],
  season: number,
  maxDrivers = 10,
): PositionChartData | null {
  if (!snapshot || snapshot.laps < 2 || snapshot.drivers.length === 0) return null;

  const byCode = new Map<string, RaceResultRow>();
  for (const r of results) {
    const code = r.driverCode.toUpperCase();
    if (code) byCode.set(code, r);
  }

  const enriched = snapshot.drivers
    .filter((d) => d.positions.length > 0)
    .map((d) => {
      const code = (d.code ?? String(d.driverNumber)).toUpperCase();
      const res = byCode.get(code);
      const finishPos =
        positiveInt(res?.position) ??
        d.positions.at(-1) ??
        20;
      return {
        code,
        driverName: res?.driverName ?? code,
        color: resolveTeamUiColor(res?.constructorId, res?.constructorName ?? '', season),
        grid: d.grid ?? d.positions.at(0) ?? finishPos,
        positions: d.positions,
        finishPos,
      };
    })
    .sort((a, b) => a.finishPos - b.finishPos)
    .slice(0, maxDrivers);

  if (enriched.length === 0) return null;

  const laps = snapshot.laps;
  let maxPos = 10;
  for (const d of enriched) {
    if (d.grid > maxPos) maxPos = d.grid;
    for (const p of d.positions) {
      if (p > maxPos) maxPos = p;
    }
  }
  maxPos = Math.min(22, Math.max(maxPos, enriched.length));

  const plotW = CHART_W - PAD_L - PAD_R;
  const plotH = CHART_H - PAD_T - PAD_B;
  const xForLap = (lap: number) => PAD_L + (lap / laps) * plotW;
  const yForPos = (pos: number) =>
    PAD_T + ((Math.min(maxPos, Math.max(1, pos)) - 1) / Math.max(1, maxPos - 1)) * plotH;

  const series: PositionChartSeries[] = enriched.map((d) => {
    const pts: Array<[number, number]> = [[xForLap(0), yForPos(d.grid)]];
    d.positions.forEach((pos, idx) => {
      pts.push([xForLap(idx + 1), yForPos(pos)]);
    });
    const pathD = pts
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ');
    const last = pts.at(-1) ?? [PAD_L, PAD_T];
    return {
      code: d.code,
      driverName: d.driverName,
      color: d.color,
      startPos: d.grid,
      finishPos: d.finishPos,
      pathD,
      endX: last[0],
      endY: last[1],
    };
  });

  const step = laps <= 20 ? 5 : laps <= 50 ? 10 : 15;
  const lapTicks: number[] = [1];
  for (let l = step; l < laps; l += step) lapTicks.push(l);
  if (lapTicks[lapTicks.length - 1] !== laps) lapTicks.push(laps);

  return {
    width: CHART_W,
    height: CHART_H,
    padLeft: PAD_L,
    padRight: PAD_R,
    padTop: PAD_T,
    padBottom: PAD_B,
    laps,
    maxPos,
    lapTicks,
    series,
  };
}

const PADDOCK_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * Selects up to `limit` paddock news clusters published between the race start
 * and +48 hours, ranked by outlet/source count (tie-break: newest first).
 */
export function selectPaddockReaction(
  items: readonly NewsItem[],
  raceStartMs: number | null,
  limit = 3,
): NewsItem[] {
  if (raceStartMs === null || !Number.isFinite(raceStartMs) || items.length === 0) return [];
  const endMs = raceStartMs + PADDOCK_WINDOW_MS;
  return items
    .filter((item) => item.publishedTs >= raceStartMs && item.publishedTs <= endMs)
    .sort((a, b) => {
      const aSources = Math.max(a.sources.length, a.sourceLinks?.length ?? 0);
      const bSources = Math.max(b.sources.length, b.sourceLinks?.length ?? 0);
      return bSources - aSources || b.publishedTs - a.publishedTs;
    })
    .slice(0, limit);
}
