import { readdirSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { SystemPageView } from '@/components/system/SystemPageView';
import { VERIFIED_FAILURE_ROWS } from '@/components/system/SystemFailureModes';
import type { SystemTranslator } from '@/components/system/SystemHeader';
import { SystemReportSchema, type SystemReport } from '@/lib/health/report';
import { REPO_URL } from '@/lib/legal-mail';
import en from '@/messages/en.json';
import tr from '@/messages/tr.json';

function makeTranslator(locale: 'en' | 'tr'): SystemTranslator {
  const messages = locale === 'tr' ? tr : en;
  const raw = createTranslator({
    locale,
    messages,
    namespace: 'system.page',
  });
  return (key, values) => raw(key as never, values as never);
}

function renderSystemPage(report: SystemReport, locale: 'en' | 'tr' = 'en'): string {
  return renderToStaticMarkup(
    React.createElement(SystemPageView, {
      report,
      locale,
      t: makeTranslator(locale),
    }),
  );
}

const FULL_REPORT: SystemReport = SystemReportSchema.parse({
  at: '2026-03-10T12:00:00.000Z',
  checks: {
    f1: 'ok',
    news: 'ok',
    media: 'ok',
    db: 'ok',
    story: 'ok',
    replay: 'ok',
  },
  jobs: [
    {
      id: 'sync-f1',
      everyS: 1_800,
      lastOkAt: '2026-03-10T11:45:00.000Z',
      lastDurationMs: 1_850,
      fails: 0,
      days: [
        { date: '2026-03-08', ok: 48, fail: 0 },
        { date: '2026-03-09', ok: 47, fail: 1 },
        { date: '2026-03-10', ok: 24, fail: 0 },
      ],
    },
    {
      id: 'sync-news',
      everyS: 10_800,
      lastOkAt: '2026-03-10T11:11:00.000Z',
      lastDurationMs: 4_200,
      fails: 0,
      days: [{ date: '2026-03-10', ok: 4, fail: 0 }],
    },
    {
      id: 'sync-media',
      everyS: 21_600,
      lastOkAt: '2026-03-10T06:41:00.000Z',
      lastDurationMs: 12_400,
      fails: 0,
      days: [{ date: '2026-03-10', ok: 2, fail: 0 }],
    },
    {
      id: 'notify-sessions',
      everyS: 1_800,
      lastOkAt: '2026-03-10T11:30:00.000Z',
      lastDurationMs: 410,
      fails: 0,
      days: [{ date: '2026-03-10', ok: 23, fail: 0 }],
    },
  ],
  sources: [
    {
      id: 'jolpica',
      lastAt: '2026-03-10T11:45:00.000Z',
      n: 8,
      p50: 145,
      p95: 380,
      max: 490,
      outcomes: { ok: 8, http_error: 0, timeout: 0, invalid: 0 },
    },
    {
      id: 'openf1',
      lastAt: '2026-03-10T11:45:00.000Z',
      n: 6,
      p50: 210,
      p95: 620,
      max: 740,
      outcomes: { ok: 5, http_error: 1, timeout: 0, invalid: 0 },
    },
    { id: 'f1db' },
    {
      id: 'open-meteo',
      lastAt: '2026-03-10T11:45:00.000Z',
      n: 1,
      p50: 95,
      p95: 95,
      max: 95,
      outcomes: { ok: 1, http_error: 0, timeout: 0, invalid: 0 },
    },
    {
      id: 'rss',
      lastAt: '2026-03-10T11:11:00.000Z',
      n: 5,
      p50: 320,
      p95: 980,
      max: 1_120,
      outcomes: { ok: 5, http_error: 0, timeout: 0, invalid: 0 },
    },
    {
      id: 'llm',
      lastAt: '2026-03-10T11:11:00.000Z',
      n: 2,
      p50: 1_450,
      p95: 2_300,
      max: 2_300,
      outcomes: { ok: 1, http_error: 0, timeout: 0, invalid: 1 },
    },
    {
      id: 'wikimedia',
      lastAt: '2026-03-10T06:41:00.000Z',
      n: 12,
      p50: 180,
      p95: 540,
      max: 610,
      outcomes: { ok: 12, http_error: 0, timeout: 0, invalid: 0 },
    },
  ],
  fallback: {
    last24h: { t2: 2, t3: 1 },
    last30d: { t2: 9, t3: 4 },
  },
  snapshots: [
    { type: 'calendar', fetchedAt: '2026-03-10T11:45:00.000Z', state: 'fresh' },
    { type: 'standings_drivers', fetchedAt: '2026-03-10T11:45:00.000Z', state: 'fresh' },
    { type: 'standings_constructors', fetchedAt: '2026-03-10T11:45:00.000Z', state: 'fresh' },
    { type: 'results', fetchedAt: '2026-03-09T18:00:00.000Z', state: 'fresh' },
    { type: 'qualifying', fetchedAt: '2026-03-08T12:00:00.000Z', state: 'fresh' },
    { type: 'sprint', state: 'missing' },
    { type: 'pitstops', fetchedAt: '2026-03-09T18:00:00.000Z', state: 'fresh' },
  ],
  live: {
    mode: 'replay',
    packs: 3,
    latestPackAt: '2026-03-08',
  },
});

const EMPTY_NO_REDIS_REPORT: SystemReport = SystemReportSchema.parse({
  at: '2026-03-10T12:00:00.000Z',
  checks: {
    f1: 'unknown',
    news: 'unknown',
    media: 'unknown',
    db: 'unknown',
    story: 'unknown',
    replay: 'unknown',
  },
  jobs: [
    { id: 'sync-f1', everyS: 1_800, days: [] },
    { id: 'sync-news', everyS: 10_800, days: [] },
    { id: 'sync-media', everyS: 21_600, days: [] },
    { id: 'notify-sessions', everyS: 1_800, days: [] },
  ],
  sources: [
    { id: 'jolpica' },
    { id: 'openf1' },
    { id: 'f1db' },
    { id: 'open-meteo' },
    { id: 'rss' },
    { id: 'llm' },
    { id: 'wikimedia' },
  ],
  snapshots: [],
  live: {
    mode: 'fallback',
    packs: 0,
  },
});

const FAILING_JOB_REPORT: SystemReport = SystemReportSchema.parse({
  ...FULL_REPORT,
  checks: {
    ...FULL_REPORT.checks,
    media: 'down',
    news: 'late',
  },
  jobs: FULL_REPORT.jobs.map((job) =>
    job.id === 'sync-media'
      ? {
          ...job,
          fails: 4,
          days: [{ date: '2026-03-10', ok: 0, fail: 4 }],
        }
      : job,
  ),
});

describe('SystemPageView', () => {
  it('renders a full report in English and Turkish with SVG, jobs, sources, fallbacks and 5 verified failure rows', () => {
    const htmlEn = renderSystemPage(FULL_REPORT, 'en');
    const htmlTr = renderSystemPage(FULL_REPORT, 'tr');

    // Overall passing header (never the cliche)
    expect(htmlEn).toContain('data-overall-state="ok"');
    expect(htmlEn).toContain('6 of 6 checks passing');
    expect(htmlEn).not.toMatch(/all systems operational/i);
    expect(htmlTr).toContain('data-overall-state="ok"');
    expect(htmlTr).toContain('6 denetimin tamamı geçiyor');

    // Accessible SVG pipeline with desktop + mobile views, title/desc, and reduced-motion guard
    expect(htmlEn).toContain('<title id="sys-svg-desktop-title">');
    expect(htmlEn).toContain('<desc id="sys-svg-desktop-desc">');
    expect(htmlEn).toContain('<title id="sys-svg-mobile-title">');
    expect(htmlEn).toContain('prefers-reduced-motion: reduce');

    // 30-day job strip distinguishes pass, mixed, and unmeasured days
    expect(htmlEn).toContain('data-day-date="2026-03-08" data-day-state="ok"');
    expect(htmlEn).toContain('data-day-date="2026-03-09" data-day-state="mixed"');
    expect(htmlEn).toContain('data-day-date="2026-03-01" data-day-state="empty"');

    // Shared latency scale (peak p95 = 2300ms -> 5 s axis) and unmeasured f1db stays unmeasured
    expect(htmlEn).toContain('5 s');
    expect(htmlEn).toContain('145 ms');
    expect(htmlEn).toContain('No measurement');

    // Fallback counters + snapshot ages
    expect(htmlEn).toContain('data-fallback-tier="t2"');
    expect(htmlEn).toContain('data-snapshot-row="calendar"');

    // Five failure rows linked to real existing test files via REPO_URL
    const existingTests = new Set(readdirSync('tests'));
    expect(VERIFIED_FAILURE_ROWS).toHaveLength(5);
    for (const row of VERIFIED_FAILURE_ROWS) {
      expect(existingTests.has(row.testPath.replace(/^tests\//, ''))).toBe(true);
      expect(htmlEn).toContain(`${REPO_URL}/blob/main/${row.testPath}`);
    }
  });

  it('renders an empty (no-Redis) report calmly with zero green pass badges and no fabricated fallback zeros', () => {
    const html = renderSystemPage(EMPTY_NO_REDIS_REPORT, 'en');

    const headerHtml = html.slice(0, html.indexOf('</header>'));
    expect(html).toContain('data-overall-state="unmeasured"');
    expect(html).toContain('No live measurements yet');
    expect(headerHtml).not.toContain('emerald');
    expect(html).not.toContain('fill-emerald-400');
    expect(html).not.toContain('stroke-emerald-400');
    expect(html).toContain('data-fallback-empty="true"');
    expect(html).toContain('data-snapshots-empty="true"');

    // Every job day cell across the 4 jobs × 30 days is visibly empty (unmeasured)
    const emptyCells = html.match(/data-day-state="empty"/g) ?? [];
    expect(emptyCells).toHaveLength(120);
    expect(html).not.toContain('data-day-state="ok"');
  });

  it('surfaces a failing job and down check clearly in the header, SVG, and jobs strip', () => {
    const html = renderSystemPage(FAILING_JOB_REPORT, 'en');

    expect(html).toContain('data-overall-state="down"');
    expect(html).toContain('Check failing');
    expect(html).toContain('data-check="media" data-status="down"');
    expect(html).toContain('4 fails');
    expect(html).toContain('data-day-date="2026-03-10" data-day-state="fail"');
  });

  it('keeps identical keys under system.page in en.json and tr.json', () => {
    const collectKeys = (obj: Record<string, unknown>, prefix = ''): string[] =>
      Object.entries(obj).flatMap(([k, val]) => {
        const path = prefix ? `${prefix}.${k}` : k;
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          return collectKeys(val as Record<string, unknown>, path);
        }
        return [path];
      });

    const enPageKeys = collectKeys(en.system.page).sort();
    const trPageKeys = collectKeys(tr.system.page).sort();

    expect(enPageKeys.length).toBeGreaterThan(40);
    expect(enPageKeys).toEqual(trPageKeys);
  });
});
