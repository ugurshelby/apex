// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import tr from '@/messages/tr.json';
import en from '@/messages/en.json';
import {
  getActiveWeekendSession,
  getWeekendSessionsWithState,
  type WeekendSessionChip,
} from '@/lib/f1Calendar';
import {
  formatShortDriverName,
  parseLapTimeMs,
  RoundSessionHub,
} from '@/components/round/RoundSessionHub';
import { WeekendSessionStrip } from '@/components/round/WeekendSessionStrip';
import { RoundLiveControl } from '@/components/round/RoundLiveControl';
import { LightsOutPanel } from '@/components/home/LiveRaceTracker';
import type { QualifyingRow, RaceResultRow } from '@/lib/f1/mrdata';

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

const sampleSessions: WeekendSessionChip[] = [
  { id: 'fp1', label: 'FP1', when: 'Friday 13:30', startMs: Date.parse('2026-11-27T13:30:00Z') },
  { id: 'fp2', label: 'FP2', when: 'Friday 17:00', startMs: Date.parse('2026-11-27T17:00:00Z') },
  { id: 'fp3', label: 'FP3', when: 'Saturday 14:30', startMs: Date.parse('2026-11-28T14:30:00Z') },
  { id: 'qualifying', label: 'Qualifying', when: 'Saturday 18:00', startMs: Date.parse('2026-11-28T18:00:00Z') },
  { id: 'race', label: 'Race', when: 'Sunday 16:00', startMs: Date.parse('2026-11-29T16:00:00Z') },
];

const untimedGrid: QualifyingRow[] = [
  {
    position: '1',
    driverName: 'George Russell',
    driverCode: 'rus',
    driverId: 'russell',
    constructorName: 'Mercedes',
    constructorId: 'mercedes',
    q1: null,
    q2: null,
    q3: null,
  },
  {
    position: '2',
    driverName: 'Andrea Kimi Antonelli',
    driverCode: 'ant',
    driverId: 'antonelli',
    constructorName: 'Mercedes',
    constructorId: 'mercedes',
    q1: null,
    q2: null,
    q3: null,
  },
  {
    position: '3',
    driverName: 'Lando Norris',
    driverCode: 'nor',
    driverId: 'norris',
    constructorName: 'McLaren',
    constructorId: 'mclaren',
    q1: null,
    q2: null,
    q3: null,
  },
];

const timedQuali: QualifyingRow[] = [
  { ...untimedGrid[0], q1: '1:21.200', q2: '1:20.800', q3: '1:20.500' },
  { ...untimedGrid[1], q1: '1:21.300', q2: '1:20.900', q3: '1:20.642' },
  { ...untimedGrid[2], q1: null, q2: null, q3: null },
];

const sampleRace: RaceResultRow[] = [
  {
    position: '1',
    driverName: 'George Russell',
    driverCode: 'rus',
    driverId: 'russell',
    constructorName: 'Mercedes',
    constructorId: 'mercedes',
    grid: '1',
    laps: '57',
    status: 'Finished',
    points: '25',
    timeOrStatus: '1:31:05.123',
    fastestLap: true,
  },
];

describe('Generic weekend session lifecycle (FP1–FP3, Sprint, Qualifying, Race)', () => {
  it('activates live mode during Practice (FP1), Qualifying, AND Race', () => {
    const fp1Live = getActiveWeekendSession(sampleSessions, Date.parse('2026-11-27T14:00:00Z'));
    expect(fp1Live?.id).toBe('fp1');

    const qualiLive = getActiveWeekendSession(sampleSessions, Date.parse('2026-11-28T18:30:00Z'));
    expect(qualiLive?.id).toBe('qualifying');

    const raceLive = getActiveWeekendSession(sampleSessions, Date.parse('2026-11-29T16:45:00Z'));
    expect(raceLive?.id).toBe('race');
  });

  it('classifies done, live, next, and upcoming slots accurately and marks historical rounds done', () => {
    const midFriday = getWeekendSessionsWithState(sampleSessions, Date.parse('2026-11-27T14:00:00Z'));
    expect(midFriday.map((s) => s.state)).toEqual(['live', 'next', 'upcoming', 'upcoming', 'upcoming']);

    const historical = getWeekendSessionsWithState(sampleSessions, Date.parse('2026-11-29T16:45:00Z'), {
      isHistorical: true,
    });
    expect(historical.every((s) => s.state === 'done')).toBe(true);
    expect(getActiveWeekendSession(sampleSessions, Date.parse('2026-11-29T16:45:00Z'), { isHistorical: true })).toBeNull();
  });
});

describe('RoundSessionHub, WeekendSessionStrip, and RoundLiveControl', () => {
  it('parses lap times and builds non-wrapping short driver names cleanly', () => {
    expect(parseLapTimeMs('1:20.500')).toBe(80500);
    expect(parseLapTimeMs('58.412')).toBe(58412);
    expect(parseLapTimeMs(null)).toBeNull();
    expect(formatShortDriverName('Andrea Kimi Antonelli')).toBe('A. Antonelli');
    expect(formatShortDriverName('George Russell')).toBe('G. Russell');
  });

  it('replaces empty dashes on untimed starting grids with contextual POLE and ROW badges', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(RoundSessionHub, {
          year: 2026,
          results: [],
          sprint: [],
          qualifying: untimedGrid,
          pitstops: [],
          provisional: { qualifying: true },
          activeSessionId: 'race',
          hasCompanionBrief: true,
        }),
      ),
    );

    expect(html).toContain('POLE');
    expect(html).toContain('ROW 1');
    expect(html).toContain('ROW 2');
    expect(html).toContain('George Russell');
    expect(html).toContain('G. Russell');
    expect(html).toContain('Andrea Kimi Antonelli');
    expect(html).toContain('A. Antonelli');
    expect(html).toContain('Awaiting official lap times');
  });

  it('computes pole gap and renders NO TIME badge when a timed qualifying session has an untimed driver', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(RoundSessionHub, {
          year: 2026,
          results: [],
          sprint: [],
          qualifying: timedQuali,
          pitstops: [],
          provisional: {},
          activeSessionId: 'qualifying',
          hasCompanionBrief: true,
        }),
      ),
    );

    expect(html).toContain('1:20.500');
    expect(html).toContain('+0.142s');
    expect(html).toContain('NO TIME');
  });

  it('renders interactive tabs when both Race and Qualifying exist, and renders Live Control for Race and FP1', () => {
    const hubHtml = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(RoundSessionHub, {
          year: 2026,
          results: sampleRace,
          sprint: [],
          qualifying: timedQuali,
          pitstops: [],
          provisional: {},
          activeSessionId: null,
          hasCompanionBrief: true,
        }),
      ),
    );
    expect(hubHtml).toContain('role="tablist"');
    expect(hubHtml).toContain('Yarış');
    expect(hubHtml).toContain('Sıralama / Grid');

    const fp1Session = getActiveWeekendSession(sampleSessions, Date.parse('2026-11-27T14:00:00Z'));
    if (!fp1Session) throw new Error('Expected FP1 to be active');
    const fp1Html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(RoundLiveControl, {
          activeSession: fp1Session,
          initialNowMs: Date.parse('2026-11-27T14:00:00Z'),
          season: 2026,
          cornersShortLabel: 'viraj',
          temperatureC: 25,
          weatherSummaryText: 'Bulutlu',
          lengthKm: 5.419,
          corners: 16,
        }),
      ),
    );
    expect(fp1Html).toContain('Pist Aktif');
    expect(fp1Html).toContain('Yarış Kontrolü');
    expect(fp1Html).toContain('Canlı zamanlama bağlanıyor');

    const lockedFp1Html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(LightsOutPanel, {
          startMs: fp1Session.startMs,
          initialNowMs: Date.parse('2026-11-27T14:00:00Z'),
          connecting: false,
          sessionLabel: fp1Session.label,
          isRaceSession: false,
        }),
      ),
    );
    expect(lockedFp1Html).toContain('FP1 · CANLI');
    expect(lockedFp1Html).toContain('Seans saati');

    const stripHtml = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(WeekendSessionStrip, {
          sessions: sampleSessions,
          initialNowMs: Date.parse('2026-11-29T16:45:00Z'),
          isHistorical: false,
        }),
      ),
    );
    expect(stripHtml).toContain('LIVE');
    expect(stripHtml).toContain('Race');
  });
});
