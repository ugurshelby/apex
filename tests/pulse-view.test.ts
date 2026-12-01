// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import tr from '@/messages/tr.json';
import en from '@/messages/en.json';
import { getRaceResultRows } from '@/lib/f1/mrdata';
import { buildRaceFacts } from '@/lib/pulse/facts';
import {
  deriveKeyMoments,
  deriveMovers,
  derivePositionChart,
  selectPaddockReaction,
} from '@/lib/pulse/view';
import { RaceStory } from '@/components/round/RaceStory';
import { MEXICO_2026_RESULTS } from '@/tests/fixtures/mexico-2026';
import type { NewsItem } from '@/lib/data/types';
import type { LapPositionsSnapshot } from '@/lib/f1/raceEvents';
import type { RaceStoryRow } from '@/types/database';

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

const MEXICO_ROWS = getRaceResultRows(MEXICO_2026_RESULTS);

describe('deriveMovers', () => {
  it('ranks Lawson +15 as the top gainer in Mexico 2026 and identifies biggest drops', () => {
    const { gainers, losers } = deriveMovers(MEXICO_ROWS, 2026, 3);
    expect(gainers[0]).toMatchObject({ driverCode: 'LAW', grid: 22, finish: 7, delta: 15 });
    expect(gainers[1]).toMatchObject({ driverCode: 'HIR', grid: 18, finish: 10, delta: 8 });
    expect(gainers[2]?.delta).toBeGreaterThanOrEqual(5);
    expect(losers[0]?.delta).toBeLessThan(0);
  });
});

describe('deriveKeyMoments', () => {
  const facts = buildRaceFacts({
    rows: MEXICO_ROWS,
    raceControl: {
      season: 2026,
      round: 19,
      sessionKey: 9999,
      sessionEnd: '2026-11-01T22:00:00Z',
      messages: [
        {
          date: '2026-11-01T20:10:00Z',
          lap: 6,
          category: 'Other',
          flag: null,
          scope: null,
          sector: null,
          driverNumber: 16,
          message: 'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 16 (LEC) - CAUSING A COLLISION (20:05:00)',
        },
        {
          date: '2026-11-01T21:03:00Z',
          lap: 45,
          category: 'Flag',
          flag: 'RED',
          scope: 'Track',
          sector: null,
          driverNumber: null,
          message: 'RED FLAG',
        },
      ],
    },
    lapPositions: null,
  });

  it('builds localized moments from facts when narrative is null', () => {
    const momentsTr = deriveKeyMoments(facts, null, 'tr');
    expect(momentsTr.some((m) => m.kind === 'red_flag' && m.lap === 45)).toBe(true);
    expect(momentsTr.some((m) => m.kind === 'penalty' && m.lap === 6)).toBe(true);
  });

  it('uses published narrative moments and preserves event kind tags by lap', () => {
    const narrative = {
      tr: {
        title: 'Meksika',
        summary: 'Özet.',
        moments: [
          { lap: 6, text: 'Leclerc 5 saniye ceza aldı.' },
          { lap: 45, text: 'Kırmızı bayrak çıktı.' },
          { text: 'Verstappen kazandı.' },
          { text: 'Lawson 15 sıra yükseldi.' },
          { text: 'Antonelli şampiyon oldu.' },
        ],
      },
      en: {
        title: 'Mexico',
        summary: 'Summary.',
        moments: [
          { lap: 6, text: 'Leclerc received a 5s penalty.' },
          { lap: 45, text: 'Red flag halted the race.' },
          { text: 'Verstappen won.' },
          { text: 'Lawson gained 15 places.' },
          { text: 'Antonelli clinched the title.' },
        ],
      },
    };
    const momentsEn = deriveKeyMoments(facts, narrative, 'en');
    expect(momentsEn[0]).toMatchObject({ lap: 6, kind: 'penalty' });
    expect(momentsEn[1]).toMatchObject({ lap: 45, kind: 'red_flag' });
  });
});

describe('derivePositionChart', () => {
  it('computes valid SVG paths for top finishers from lap_positions', () => {
    const snapshot: LapPositionsSnapshot = {
      season: 2026,
      round: 19,
      sessionKey: 9999,
      laps: 5,
      drivers: [
        { driverNumber: 1, code: 'VER', grid: 5, positions: [4, 3, 2, 1, 1] },
        { driverNumber: 44, code: 'HAM', grid: 1, positions: [1, 1, 1, 2, 2] },
      ],
    };
    const chart = derivePositionChart(snapshot, MEXICO_ROWS, 2026, 10);
    expect(chart).not.toBeNull();
    expect(chart?.series[0]?.code).toBe('VER');
    expect(chart?.series[0]?.pathD).toMatch(/^M[\d.,]+ L/);
    expect(chart?.series[1]?.code).toBe('HAM');
  });

  it('returns null when snapshot is absent or has fewer than 2 laps', () => {
    expect(derivePositionChart(null, MEXICO_ROWS, 2026)).toBeNull();
  });
});

describe('selectPaddockReaction', () => {
  const startMs = Date.parse('2026-11-01T20:00:00Z');
  const mk = (id: string, offsetH: number, sources: number): NewsItem => ({
    id,
    title: `Story ${id}`,
    summary: '',
    url: `https://example.test/${id}`,
    sourceName: 'A',
    sources: Array.from({ length: sources }, (_, i) => `S${String(i)}`),
    image: '',
    publishedAt: new Date(startMs + offsetH * 3_600_000).toISOString(),
    publishedTs: startMs + offsetH * 3_600_000,
    dateLabel: '',
  });

  it('keeps only clusters within [raceStart, +48h] and ranks by source count', () => {
    const items = [
      mk('before', -2, 10),
      mk('small', 3, 2),
      mk('big', 4, 9),
      mk('med', 12, 5),
      mk('fourth', 15, 3),
      mk('late', 60, 12),
    ];
    const picked = selectPaddockReaction(items, startMs, 3);
    expect(picked.map((p) => p.id)).toEqual(['big', 'med', 'fourth']);
  });
});

describe('RaceStory SSR', () => {
  it('renders nothing (no empty card) when story is null', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(RaceStory, {
          story: null,
          results: MEXICO_ROWS,
          lapPositions: null,
          paddockNews: [],
          season: 2026,
        }),
      ),
    );
    expect(html).toBe('');
  });

  it('renders timeline, movers, and penalties when a race_stories row exists', () => {
    const facts = buildRaceFacts({ rows: MEXICO_ROWS, raceControl: null, lapPositions: null });
    const row: RaceStoryRow = {
      season: 2026,
      round: 19,
      session: 'race',
      facts: facts as unknown as RaceStoryRow['facts'],
      facts_hash: 'abc',
      milestones: [],
      narrative: null,
      status: 'facts_only',
      source_final: true,
      generated_at: '2026-11-02T00:00:00Z',
    };
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(RaceStory, {
          story: row,
          results: MEXICO_ROWS,
          lapPositions: null,
          paddockNews: [],
          season: 2026,
        }),
      ),
    );
    expect(html).toContain('Race Story');
    expect(html).toContain('Liam Lawson');
    expect(html).toContain('+15');
  });
});
