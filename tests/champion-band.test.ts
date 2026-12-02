// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import tr from '@/messages/tr.json';
import en from '@/messages/en.json';
import { ChampionBand, resolveSafeTeamColor } from '@/components/pulse/ChampionBand';
import type { TitleDecision } from '@/lib/data/pulse';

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

const renderBand = (decision: TitleDecision, teamColor?: string | null, locale: 'tr' | 'en' = 'tr') =>
  renderToStaticMarkup(
    React.createElement(
      Provider,
      { locale, messages: locale === 'tr' ? tr : en, timeZone: 'UTC' },
      React.createElement(ChampionBand, { decision, teamColor }),
    ),
  );

const baseDecision: TitleDecision = {
  season: 2027,
  driverId: 'leclerc',
  driverName: 'Charles Leclerc',
  familyName: 'Leclerc',
  permanentNumber: '16',
  constructorId: 'ferrari',
  constructorName: 'Ferrari',
  round: 22,
  totalRounds: 23,
  raceName: 'Las Vegas Grand Prix',
  date: '2027-11-20',
  points: 410,
  currentPoints: 435,
  wins: 9,
  rivalName: 'Lando Norris',
  rivalPoints: 372,
  racesLeft: 1,
  pointsLeft: 25,
  age: { years: 30, days: 35 },
  youngest: null,
  milestone: null,
};

describe('ChampionBand conditional rendering & fallbacks', () => {
  it('validates team colors and falls back safely to Apex Red', () => {
    expect(resolveSafeTeamColor('#00D2BE')).toBe('#00D2BE');
    expect(resolveSafeTeamColor('#fff')).toBe('#fff');
    expect(resolveSafeTeamColor(null)).toBe('#ff1801');
    expect(resolveSafeTeamColor('')).toBe('#ff1801');
    expect(resolveSafeTeamColor('javascript:alert(1)')).toBe('#ff1801');
  });

  it('renders a compact top-3 youngest panel on a youngest-record season', () => {
    const top = [
      { season: 2026, name: 'Andrea Kimi Antonelli', age: { years: 20, days: 68 }, current: true },
      { season: 2010, name: 'Sebastian Vettel', age: { years: 23, days: 134 }, current: false },
      { season: 2008, name: 'Lewis Hamilton', age: { years: 23, days: 300 }, current: false },
      { season: 2005, name: 'Fernando Alonso', age: { years: 24, days: 58 }, current: false },
      { season: 2021, name: 'Max Verstappen', age: { years: 24, days: 73 }, current: false },
    ];
    const html = renderBand(
      {
        ...baseDecision,
        season: 2026,
        driverId: 'antonelli',
        driverName: 'Andrea Kimi Antonelli',
        familyName: 'Antonelli',
        permanentNumber: '12',
        constructorId: 'mercedes',
        constructorName: 'Mercedes',
        round: 19,
        raceName: 'Mexico City Grand Prix',
        points: 380,
        currentPoints: 402,
        wins: 12,
        rivalName: 'Max Verstappen',
        rivalPoints: 261,
        racesLeft: 4,
        pointsLeft: 100,
        age: { years: 20, days: 68 },
        youngest: { rank: 1, previousYoungest: top[1], top },
        milestone: { kind: 'youngest', rank: 1, age: { years: 20, days: 68 }, previousYoungest: top[1], top },
      },
      '#00D2BE',
      'tr',
    );

    expect(html).toContain('Tarihin en genç şampiyonu');
    expect(html).toContain('En genç şampiyonlar');
    expect(html).toContain('Andrea Kimi Antonelli');
    expect(html).toContain('Sebastian Vettel');
    expect(html).toContain('Lewis Hamilton');
    // Compact top-3 keeps the band tight instead of stacking 5 rows.
    expect(html).not.toContain('Fernando Alonso');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });

  it('omits the youngest leaderboard on a standard championship season', () => {
    const html = renderBand(baseDecision, '#E80020', 'en');
    expect(html).toContain('2027 World Champion');
    expect(html).toContain('LECLERC');
    expect(html).toContain('Driver profile');
    expect(html).not.toContain('Youngest champions');
    expect(html).not.toContain('youngest champion');
  });

  it('renders cleanly with missing optional fields and invalid team color', () => {
    const minimal: TitleDecision = {
      ...baseDecision,
      permanentNumber: null,
      constructorId: null,
      wins: 0,
      rivalName: null,
      rivalPoints: 410,
      racesLeft: 0,
      pointsLeft: 0,
      age: null,
      youngest: null,
      milestone: null,
    };
    const html = renderBand(minimal, 'invalid-color', 'tr');
    expect(html).toContain('#ff1801');
    expect(html).toContain('LECLERC');
    expect(html).not.toContain('null');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('En genç şampiyonlar');
  });

  it('renders season-complete state and live margin after the final round', () => {
    const trHtml = renderBand(
      {
        ...baseDecision,
        season: 2026,
        round: 20,
        totalRounds: 23,
        standingsRound: 23,
        points: 380,
        rivalPoints: 290,
        currentPoints: 452,
        currentRivalPoints: 340,
        racesLeft: 3,
        liveRacesLeft: 0,
        seasonComplete: true,
      },
      '#00D2BE',
      'tr',
    );
    expect(trHtml).toContain('Sezon tamamlandı');
    expect(trHtml).toContain('+112');
    expect(trHtml).not.toContain('yarış kala');
    expect(trHtml).toContain('data-season-complete="true"');

    const enHtml = renderBand(
      {
        ...baseDecision,
        season: 2026,
        round: 20,
        totalRounds: 23,
        standingsRound: 23,
        currentPoints: 452,
        currentRivalPoints: 340,
        racesLeft: 3,
        liveRacesLeft: 0,
        seasonComplete: true,
      },
      '#00D2BE',
      'en',
    );
    expect(enHtml).toContain('Season complete');
    expect(enHtml).not.toContain('races left');
  });
});
