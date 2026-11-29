// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import tr from '@/messages/tr.json';
import en from '@/messages/en.json';
import {
  DriverPodiumStandings,
  formatShortTeamName,
} from '@/components/season/DriverPodiumStandings';
import {
  getPerConstructorRoundStats,
  getPerDriverRoundStats,
  type ConstructorStandingRow,
  type DriverStandingRow,
} from '@/lib/f1/mrdata';
import type { MrData } from '@/lib/data/f1';

vi.mock('@/i18n/routing', () => ({
  Link: ({ href, children, ...props }: { href: string; children?: React.ReactNode }) =>
    React.createElement('a', { href, ...props }, children),
}));

vi.mock('next/image', () => ({
  default: ({ alt, src, className }: { alt: string; src: string; className?: string }) =>
    React.createElement('img', { alt, src, className }),
}));

const Provider = NextIntlClientProvider as unknown as React.ComponentType<{
  locale: string;
  messages: unknown;
  timeZone: string;
  children?: React.ReactNode;
}>;

const sampleDrivers: DriverStandingRow[] = [
  {
    position: '1',
    points: '402',
    driverName: 'Andrea Kimi Antonelli',
    familyName: 'Antonelli',
    constructorName: 'Mercedes',
    constructorId: 'mercedes',
    driverCode: 'ant',
    driverId: 'antonelli',
    permanentNumber: '12',
  },
  {
    position: '2',
    points: '304',
    driverName: 'Max Verstappen',
    familyName: 'Verstappen',
    constructorName: 'Red Bull',
    constructorId: 'red_bull',
    driverCode: 'ver',
    driverId: 'max_verstappen',
    permanentNumber: '1',
  },
  {
    position: '3',
    points: '267',
    driverName: 'Lewis Hamilton',
    familyName: 'Hamilton',
    constructorName: 'Ferrari',
    constructorId: 'ferrari',
    driverCode: 'ham',
    driverId: 'hamilton',
    permanentNumber: '44',
  },
  {
    position: '4',
    points: '264',
    driverName: 'George Russell',
    familyName: 'Russell',
    constructorName: 'Mercedes',
    constructorId: 'mercedes',
    driverCode: 'rus',
    driverId: 'russell',
    permanentNumber: '63',
  },
  {
    position: '5',
    points: '89',
    driverName: 'Liam Lawson',
    familyName: 'Lawson',
    constructorName: 'RB F1 Team',
    constructorId: 'rb',
    driverCode: 'law',
    driverId: 'lawson',
    permanentNumber: '30',
  },
];

const sampleConstructors: ConstructorStandingRow[] = [
  { position: '1', points: '666', wins: '12', constructorName: 'Mercedes', constructorId: 'mercedes' },
  { position: '2', points: '517', wins: '5', constructorName: 'Ferrari', constructorId: 'ferrari' },
  { position: '3', points: '440', wins: '4', constructorName: 'Red Bull', constructorId: 'red_bull' },
];

describe('Per-driver & per-constructor round telemetry stats', () => {
  it('derives wins, podiums, poles (grid 1), and fastest laps accurately from round results', () => {
    const round1: MrData = {
      MRData: {
        RaceTable: {
          Races: [
            {
              Results: [
                {
                  position: '1',
                  grid: '1',
                  FastestLap: { rank: '1' },
                  Driver: { givenName: 'Andrea Kimi', familyName: 'Antonelli' },
                  Constructor: { name: 'Mercedes' },
                },
                {
                  position: '2',
                  grid: '3',
                  FastestLap: { rank: '2' },
                  Driver: { givenName: 'Max', familyName: 'Verstappen' },
                  Constructor: { name: 'Red Bull' },
                },
                {
                  position: '8',
                  grid: '9',
                  FastestLap: { rank: '1' },
                  Driver: { givenName: 'Liam', familyName: 'Lawson' },
                  Constructor: { name: 'RB F1 Team' },
                },
              ],
            },
          ],
        },
      },
    };

    const driverStats = getPerDriverRoundStats([round1]);
    expect(driverStats['Andrea Kimi Antonelli']).toEqual({
      wins: 1,
      podiums: 1,
      poles: 1,
      fastestLaps: 1,
    });
    expect(driverStats['Max Verstappen']).toEqual({
      wins: 0,
      podiums: 1,
    });
    expect(driverStats['Liam Lawson']).toEqual({
      wins: 0,
      podiums: 0,
      fastestLaps: 1,
    });

    const teamStats = getPerConstructorRoundStats([round1]);
    expect(teamStats['Mercedes']).toEqual({ wins: 1, podiums: 1, poles: 1, fastestLaps: 1 });
    expect(teamStats['RB F1 Team']).toEqual({ wins: 0, podiums: 0, fastestLaps: 1 });
  });
});

describe('DriverPodiumStandings asymmetric podium & timing tower', () => {
  it('shortens verbose constructor suffixes cleanly for compact timing tower labels', () => {
    expect(formatShortTeamName('RB F1 Team')).toBe('RB');
    expect(formatShortTeamName('Red Bull Racing')).toBe('Red Bull');
    expect(formatShortTeamName('Ferrari')).toBe('Ferrari');
  });

  it('renders asymmetric podium pedestals, timing tower gaps, watermarks, and mode switcher in TR', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(DriverPodiumStandings, {
          drivers: sampleDrivers,
          constructors: sampleConstructors,
          driverStats: {
            'Andrea Kimi Antonelli': { wins: 9, podiums: 14, poles: 7, fastestLaps: 5 },
          },
          season: 2026,
        }),
      ),
    );

    expect(html).toContain('@container');
    expect(html).toContain('@[420px]:order-2');
    expect(html).toContain('@[420px]:order-1');
    expect(html).toContain('@[420px]:order-3');
    expect(html).toContain('#12');
    expect(html).toContain('#1');
    expect(html).toContain('#44');
    expect(html).toContain('Sürücüler');
    expect(html).toContain('Takımlar');
    expect(html).toContain('-98');
    expect(html).toContain('-138');
    expect(html).toContain('Lawson');
    expect(html).not.toContain('max-h-56');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });

  it('renders cleanly in EN even when optional props are omitted', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(DriverPodiumStandings, {
          drivers: sampleDrivers,
          season: 2026,
        }),
      ),
    );

    expect(html).toContain('Drivers · Championship');
    expect(html).toContain('Leader');
    expect(html).toContain('Antonelli');
    expect(html).not.toContain('undefined');
  });
});
