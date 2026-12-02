import { createElement, type ComponentType, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import trMessages from '@/messages/tr.json';
import enMessages from '@/messages/en.json';
import type { LiveTimingResponse } from '@/app/api/live-timing/route';
import { deriveLiveViewState } from '@/lib/live/view';
import { LiveBoard } from '@/components/live/LiveBoard';
import { LiveBoardCompact } from '@/components/live/LiveBoardCompact';

vi.mock('@/i18n/routing', () => ({
  Link: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) =>
    createElement('a', { href, className }, children),
}));

const NOW = Date.parse('2026-11-01T21:10:00.000Z');

function makeLivePayload(overrides: Partial<LiveTimingResponse> = {}): LiveTimingResponse {
  return {
    v: 2,
    live: true,
    sessionName: 'Race',
    circuitShortName: 'Mexico City',
    updatedAt: new Date(NOW - 4_000).toISOString(),
    session: { type: 'race', lap: 44, status: 'running' },
    track: { status: 'green', since: '2026-11-01T20:00:00.000Z' },
    rows: [
      {
        position: 1,
        driverNumber: 1,
        code: 'VER',
        fullName: 'Max Verstappen',
        teamName: 'Red Bull Racing',
        teamColour: '#3671C6',
        gapToLeader: null,
        interval: null,
        lastLap: '1:19.420',
        bestLap: '1:18.900',
        tyre: { compound: 'MEDIUM', ageLaps: 14, stops: 1 },
      },
      {
        position: 2,
        driverNumber: 44,
        code: 'HAM',
        fullName: 'Lewis Hamilton',
        teamName: 'Ferrari',
        teamColour: '#E8002D',
        gapToLeader: '+1.842',
        interval: '+1.842',
        lastLap: '1:19.610',
        bestLap: '1:19.010',
        tyre: { compound: 'HARD', ageLaps: 18, stops: 1 },
      },
    ],
    fastestLap: { code: 'VER', time: '1:18.900', lap: 41 },
    messages: [
      {
        at: '2026-11-01T21:08:00.000Z',
        lap: 44,
        kind: 'safety_car',
        text: 'SAFETY CAR DEPLOYED',
      },
    ],
    weather: { airC: 21, trackC: 39, rain: false },
    degraded: [],
    ...overrides,
  };
}

describe('live board view-state derivation — all 7 states (Faz 25.4)', () => {
    it('derives connecting with null trackStatus (never fake green) until 3 failures', () => {
      const c0 = deriveLiveViewState({ data: null, failures: 0, nowMs: NOW });
      expect(c0.phase).toBe('connecting');
      expect(c0.trackStatus).toBeNull();

      const c2 = deriveLiveViewState({ data: null, failures: 2, nowMs: NOW });
      expect(c2.phase).toBe('connecting');
      expect(c2.trackStatus).toBeNull();

      const d3 = deriveLiveViewState({ data: null, failures: 3, nowMs: NOW });
      expect(d3.phase).toBe('disconnected');
      expect(d3.trackStatus).toBeNull();
    });

    it('derives live when updatedAt is within 20s and failures is 0', () => {
      const view = deriveLiveViewState({ data: makeLivePayload(), failures: 0, nowMs: NOW });
      expect(view.phase).toBe('live');
      expect(view.connectionIssue).toBeNull();
      expect(view.columns.showGap).toBe(true);
      expect(view.columns.showTyre).toBe(true);
    });

    it('derives delayed when data age is between 20s and 120s', () => {
      const data = makeLivePayload({ updatedAt: new Date(NOW - 45_000).toISOString() });
      const view = deriveLiveViewState({ data, failures: 0, nowMs: NOW });
      expect(view.phase).toBe('delayed');
      expect(view.connectionIssue).toBe('delayed');
      expect(view.lastUpdatedTime).toBe('21:09:15 UTC');
    });

    it('derives disconnected when age > 120s or consecutive failures >= 3', () => {
      const stale = makeLivePayload({ updatedAt: new Date(NOW - 135_000).toISOString() });
      expect(deriveLiveViewState({ data: stale, failures: 0, nowMs: NOW }).phase).toBe('disconnected');
      expect(deriveLiveViewState({ data: makeLivePayload(), failures: 3, nowMs: NOW }).phase).toBe(
        'disconnected',
      );
    });

    it('derives restricted when upstream signals openf1 lock', () => {
      const restricted: LiveTimingResponse = {
        live: true,
        restricted: true,
        sessionName: null,
        circuitShortName: null,
        rows: [],
      };
      expect(deriveLiveViewState({ data: restricted, failures: 0, nowMs: NOW }).phase).toBe(
        'restricted',
      );
    });

      it('derives suspended on red flag while preserving orthogonal connectionIssue on outage', () => {
        const red = makeLivePayload({
          updatedAt: new Date(NOW - 150_000).toISOString(),
          session: { type: 'race', lap: 45, status: 'suspended' },
          track: { status: 'red', sinceLap: 45, since: '2026-11-01T21:09:00.000Z' },
        });
        const view = deriveLiveViewState({ data: red, failures: 0, nowMs: NOW });
        expect(view.phase).toBe('suspended');
        expect(view.trackStatus).toBe('red');
        expect(view.connectionIssue).toBe('disconnected');
      });

      it('derives finished when chequered flag falls or live=false', () => {
        const chequered = makeLivePayload({
          session: { type: 'race', lap: 71, status: 'finished' },
          track: { status: 'chequered', sinceLap: 71, since: '2026-11-01T21:55:00.000Z' },
        });
        expect(deriveLiveViewState({ data: chequered, failures: 0, nowMs: NOW }).phase).toBe(
          'finished',
        );
        expect(
          deriveLiveViewState({ data: makeLivePayload({ live: false }), failures: 0, nowMs: NOW })
            .phase,
        ).toBe('finished');
      });

      it('hides gap/interval columns in qualifying and shows bestLap instead', () => {
        const quali = makeLivePayload({
          session: { type: 'qualifying', status: 'running' },
          rows: [
            {
              position: 1,
              driverNumber: 44,
              code: 'HAM',
              fullName: 'Lewis Hamilton',
              teamName: 'Ferrari',
              teamColour: '#E8002D',
              gapToLeader: null,
              interval: null,
              bestLap: '1:15.981',
            },
          ],
        });
        const view = deriveLiveViewState({ data: quali, failures: 0, nowMs: NOW });
        expect(view.columns.showGap).toBe(false);
        expect(view.columns.showInterval).toBe(false);
        expect(view.columns.showBestLap).toBe(true);
      });

        it('renders LiveBoard and LiveBoardCompact cleanly via SSR in TR and EN with proper ARIA and non-purple slower lastLap', () => {
          const data = makeLivePayload();
          const view = deriveLiveViewState({ data, failures: 0, nowMs: NOW });

          const IntlProvider = NextIntlClientProvider as ComponentType<{
            locale: string;
            messages: Record<string, unknown>;
            timeZone?: string;
            children?: ReactNode;
          }>;

          const trHtml = renderToStaticMarkup(
            createElement(
              IntlProvider,
              { locale: 'tr', messages: trMessages, timeZone: 'UTC' },
              createElement(LiveBoard, { data, view }),
            ),
          );
          expect(trHtml).toContain('VER');
          expect(trHtml).toContain('SAFETY CAR DEPLOYED');
          expect(trHtml).toContain('Yarış Kontrolü');
          expect(trHtml).toContain('Orta lastik, 14 tur, 1 pit');
          expect(trHtml).toContain('aria-live="polite"');
          // VER's lastLap (1:19.420) is slower than fastestLap (1:18.900), so lastLap cell must NOT get purple highlight
          expect(trHtml).not.toContain('text-[#d19bff]">1:19.420');

          const enHtml = renderToStaticMarkup(
            createElement(
              IntlProvider,
              { locale: 'en', messages: enMessages, timeZone: 'UTC' },
              createElement(LiveBoardCompact, { data, view, resultsHref: '/season/2026/round/19' }),
            ),
          );
          expect(enHtml).toContain('VER');
          expect(enHtml).toContain('Green Flag');
          expect(enHtml).toContain('Medium tyre, 14 laps, 1 stop');
          expect(enHtml).toContain('View all');
        });
      });
