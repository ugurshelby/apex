import type { CheckStatus } from '@/lib/health/checks';
import {
  JOB_DOWN_FAILS,
  JOB_DOWN_MULTIPLIER,
  JOB_LATE_MULTIPLIER,
} from '@/lib/health/checks';
import type { SystemReport } from '@/lib/health/report';

export type OverallKind = 'unmeasured' | 'down' | 'late' | 'partial' | 'ok';

export interface OverallSummary {
  kind: OverallKind;
  measuredCount: number;
  totalCount: number;
  downCount: number;
  lateCount: number;
}

export type SystemJobItem = SystemReport['jobs'][number];
export type SystemSourceItem = SystemReport['sources'][number];
export type SystemSnapshotItem = SystemReport['snapshots'][number];

const DAY_MS = 24 * 60 * 60 * 1_000;

/**
 * Evaluates the single overall state from the six tracked checks.
 * Never returns `'ok'` unless all six checks have a passing measurement.
 */
export function summarizeOverallState(report: SystemReport): OverallSummary {
  const values: readonly CheckStatus[] = [
    report.checks.f1,
    report.checks.news,
    report.checks.media,
    report.checks.db,
    report.checks.story,
    report.checks.replay,
  ];
  const totalCount = values.length;
  let measuredCount = 0;
  let downCount = 0;
  let lateCount = 0;

  for (const status of values) {
    if (status !== 'unknown') measuredCount += 1;
    if (status === 'down') downCount += 1;
    if (status === 'late') lateCount += 1;
  }

  if (measuredCount === 0) {
    return { kind: 'unmeasured', measuredCount, totalCount, downCount, lateCount };
  }
  if (downCount > 0) {
    return { kind: 'down', measuredCount, totalCount, downCount, lateCount };
  }
  if (lateCount > 0) {
    return { kind: 'late', measuredCount, totalCount, downCount, lateCount };
  }
  if (measuredCount < totalCount) {
    return { kind: 'partial', measuredCount, totalCount, downCount, lateCount };
  }
  return { kind: 'ok', measuredCount, totalCount, downCount, lateCount };
}

/**
 * Mirrors `evaluateJobCheck` thresholds for individual job rows (including `notify-sessions`)
 * purely from the public `SystemJobSchema` fields + `report.at`.
 */
export function evaluatePublicJobState(job: SystemJobItem, reportAtIso: string): CheckStatus {
  if (job.fails !== undefined && job.fails >= JOB_DOWN_FAILS) {
    return 'down';
  }
  if (!job.lastOkAt) {
    return 'unknown';
  }
  const nowMs = Date.parse(reportAtIso);
  const okMs = Date.parse(job.lastOkAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(okMs)) {
    return 'unknown';
  }
  const ageMs = Math.max(0, nowMs - okMs);
  const everyMs = job.everyS * 1_000;
  if (ageMs > JOB_DOWN_MULTIPLIER * everyMs) return 'down';
  if (ageMs > JOB_LATE_MULTIPLIER * everyMs) return 'late';
  return 'ok';
}

export type SourceNodeState = 'ok' | 'warn' | 'down' | 'unknown';

/** Derives honest status for a source node from its latest run summary. */
export function evaluateSourceState(source: SystemSourceItem): SourceNodeState {
  if (source.n === undefined || !source.outcomes) return 'unknown';
  const errors = source.outcomes.http_error + source.outcomes.timeout + source.outcomes.invalid;
  if (errors === 0) return 'ok';
  if (source.outcomes.ok > 0) return 'warn';
  return 'down';
}

/** Returns an ordered array of `count` UTC YYYY-MM-DD strings ending on `reportAtIso`'s UTC date. */
export function buildUtcDateWindow(reportAtIso: string, count = 30): string[] {
  const parsed = Date.parse(reportAtIso);
  const baseMs = Number.isFinite(parsed) ? parsed : Date.now();
  const endUtc = new Date(baseMs);
  const endMidnightMs = Date.UTC(
    endUtc.getUTCFullYear(),
    endUtc.getUTCMonth(),
    endUtc.getUTCDate(),
  );
  const dates: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const d = new Date(endMidnightMs - offset * DAY_MS);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

/** Formats an ISO timestamp concisely in UTC: `2026-03-09 12:00 UTC`. */
export function formatUtcStamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const normalized = new Date(ms).toISOString();
  return `${normalized.slice(0, 10)} ${normalized.slice(11, 16)} UTC`;
}

/** Formats relative age between `thenIso` and `nowIso` in short technical units. */
export function formatRelativeAge(thenIso: string, nowIso: string, locale: string): string {
  const thenMs = Date.parse(thenIso);
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(thenMs) || !Number.isFinite(nowMs)) return formatUtcStamp(thenIso);

  const diffS = Math.max(0, Math.round((nowMs - thenMs) / 1_000));
  const isTr = locale === 'tr';

  if (diffS < 60) {
    return isTr ? `${String(diffS)} sn önce` : `${String(diffS)}s ago`;
  }
  const diffM = Math.round(diffS / 60);
  if (diffM < 60) {
    return isTr ? `${String(diffM)} dk önce` : `${String(diffM)}m ago`;
  }
  const diffH = Math.round(diffM / 60);
  if (diffH < 48) {
    return isTr ? `${String(diffH)} sa önce` : `${String(diffH)}h ago`;
  }
  const diffD = Math.round(diffH / 24);
  return isTr ? `${String(diffD)} gün önce` : `${String(diffD)}d ago`;
}

/** Formats a cron interval in seconds (`1800` -> `30m` / `30 dk`). */
export function formatIntervalS(seconds: number, locale: string): string {
  const isTr = locale === 'tr';
  if (seconds < 60) return isTr ? `${String(seconds)} sn` : `${String(seconds)}s`;
  const mins = seconds / 60;
  if (mins < 60) return isTr ? `${String(Math.round(mins))} dk` : `${String(Math.round(mins))}m`;
  const hours = mins / 60;
  if (hours < 24) {
    const val = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
    return isTr ? `${val} sa` : `${val}h`;
  }
  const days = Math.round(hours / 24);
  return isTr ? `${String(days)} g` : `${String(days)}d`;
}

/** Formats a duration in milliseconds (`420 ms` or `1.85 s`). */
export function formatDurationMs(ms: number, locale: string): string {
  if (ms < 1_000) return `${String(Math.round(ms))} ms`;
  const secs = (ms / 1_000).toFixed(ms >= 10_000 ? 1 : 2);
  const formatted = locale === 'tr' ? secs.replace('.', ',') : secs;
  return locale === 'tr' ? `${formatted} sn` : `${formatted} s`;
}

/** Computes a clean shared upper bound (ms) for the upstream p50/p95 range plots. */
export function computeLatencyScaleMax(sources: readonly SystemSourceItem[]): number {
  let peak = 0;
  for (const s of sources) {
    if (s.p95 !== undefined && s.p95 > peak) peak = s.p95;
    if (s.p50 !== undefined && s.p50 > peak) peak = s.p50;
  }
  if (peak <= 500) return 500;
  if (peak <= 1_000) return 1_000;
  if (peak <= 2_000) return 2_000;
  if (peak <= 5_000) return 5_000;
  if (peak <= 10_000) return 10_000;
  if (peak <= 20_000) return 20_000;
  return Math.ceil(peak / 5_000) * 5_000;
}

/** Formats axis tick values cleanly (`0`, `1s`, `2.5s`, `500ms`). */
export function formatAxisMs(ms: number): string {
  if (ms === 0) return '0';
  if (ms < 1_000) return `${String(ms)} ms`;
  const s = ms / 1_000;
  return `${Number.isInteger(s) ? String(s) : s.toFixed(1)} s`;
}

/** Formats a UTC calendar day cell state for the 30-day job strip. */
export type DayCellState = 'ok' | 'mixed' | 'fail' | 'empty';

export interface StripDay {
  date: string;
  ok: number;
  fail: number;
  state: DayCellState;
}

export function buildJobStripDays(job: SystemJobItem, dateWindow: readonly string[]): StripDay[] {
  const byDate = new Map<string, { ok: number; fail: number }>();
  for (const entry of job.days) {
    byDate.set(entry.date, { ok: entry.ok, fail: entry.fail });
  }
  return dateWindow.map((date) => {
    const rec = byDate.get(date);
    if (!rec || (rec.ok === 0 && rec.fail === 0)) {
      return { date, ok: 0, fail: 0, state: 'empty' };
    }
    if (rec.fail === 0) return { date, ok: rec.ok, fail: 0, state: 'ok' };
    if (rec.ok === 0) return { date, ok: 0, fail: rec.fail, state: 'fail' };
    return { date, ok: rec.ok, fail: rec.fail, state: 'mixed' };
  });
}
