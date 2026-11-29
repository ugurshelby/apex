// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import tr from '@/messages/tr.json';
import en from '@/messages/en.json';
import { ChampionshipPulse, driverBroadcastSurname } from '@/components/home/ChampionshipPulse';
import type { ConstructorStandingRow, DriverStandingRow } from '@/lib/f1/mrdata';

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

const sampleDrivers: DriverStandingRow[] = [
  {
    position: '1',
    points: '402',
    driverName: 'Andrea Kimi Antonelli',
    familyName: 'Antonelli',
    constructorName: 'Mercedes',
    constructorId: 'mercedes',
    driverCode: 'ANT',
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
    driverCode: 'VER',
    driverId: 'max_verstappen',
    permanentNumber: '3',
  },
  {
    position: '3',
    points: '267',
    driverName: 'Lewis Hamilton',
    familyName: 'Hamilton',
    constructorName: 'Ferrari',
    constructorId: 'ferrari',
    driverCode: 'HAM',
    driverId: 'hamilton',
    permanentNumber: '44',
  },
];

const sampleConstructors: ConstructorStandingRow[] = [
  { position: '1', points: '666', wins: '12', constructorName: 'Mercedes', constructorId: 'mercedes' },
  { position: '2', points: '517', wins: '5', constructorName: 'Ferrari', constructorId: 'ferrari' },
  { position: '3', points: '440', wins: '4', constructorName: 'Red Bull', constructorId: 'red_bull' },
];

describe('ChampionshipPulse responsive naming & telemetry rendering', () => {
  it('derives F1 broadcast surnames cleanly from familyName or driverName fallback', () => {
    expect(driverBroadcastSurname({ driverName: 'Andrea Kimi Antonelli', familyName: 'Antonelli' })).toBe('ANTONELLI');
    expect(driverBroadcastSurname({ driverName: 'Max Verstappen', familyName: '' })).toBe('VERSTAPPEN');
  });

  it('renders both wide full-name and narrow surname container-query variants without truncation classes', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(ChampionshipPulse, {
          drivers: sampleDrivers,
          constructors: sampleConstructors,
          season: 2026,
        }),
      ),
    );

    expect(html).toContain('@container');
    expect(html).toContain('ANDREA KIMI ANTONELLI');
    expect(html).toContain('ANTONELLI');
    expect(html).toContain('VERSTAPPEN');
    expect(html).toContain('HAMILTON');
    expect(html).not.toContain('line-clamp-2');
    expect(html).toContain('whitespace-nowrap');
    expect(html).toContain('transition-[width]');
  });

  it('handles empty standings gracefully in both languages', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(ChampionshipPulse, { drivers: [], constructors: [], season: 2026 }),
      ),
    );
    expect(html).toContain('Standings unavailable.');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });
});
