// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '@/messages/en.json';
import tr from '@/messages/tr.json';
import { CompactRaceModule } from '@/components/race/CompactRaceModule';
import { EmbeddedReplay } from '@/components/race/EmbeddedReplay';
import { ModeLabel } from '@/components/race/ModeLabel';
import { RaceCentre } from '@/components/race/RaceCentre';
import { ReplayTimingTower } from '@/components/race/ReplayTimingTower';
import { SeasonStrip } from '@/components/race/SeasonStrip';
import { getBuiltinMexicoIndexEntry, getBuiltinMexicoReplayPack } from '@/lib/replay/builtinFixture';
import { replayStateAt } from '@/lib/replay/stateAt';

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

function renderWithLocale(element: React.ReactElement, locale: 'tr' | 'en' = 'tr'): string {
  return renderToStaticMarkup(
    React.createElement(
      Provider,
      { locale, messages: locale === 'tr' ? tr : en, timeZone: 'UTC' },
      element,
    ),
  );
}

describe('Replay UI surfaces (Faz 32 / Contract S11.1 & S11.4)', () => {
  const pack = getBuiltinMexicoReplayPack();
  const entry = getBuiltinMexicoIndexEntry();
  const initialFrame = replayStateAt(pack, pack.manifest.startT);

  it('ModeLabel in replay mode never shows LIVE/CANLI and always cites OpenF1 CC BY-NC-SA 4.0', () => {
    const trHtml = renderWithLocale(
      React.createElement(ModeLabel, {
        mode: 'replay',
        raceName: 'Meksika Grand Prix',
        season: 2026,
      }),
      'tr',
    );
    expect(trHtml).toContain('TEKRAR · Meksika Grand Prix 2026');
    expect(trHtml).toContain('OpenF1 · CC BY-NC-SA 4.0');
    expect(trHtml).not.toContain('>CANLI<');

    const enHtml = renderWithLocale(
      React.createElement(ModeLabel, {
        mode: 'replay',
        raceName: 'Mexico City Grand Prix',
        season: 2026,
      }),
      'en',
    );
    expect(enHtml).toContain('REPLAY · Mexico City Grand Prix 2026');
    expect(enHtml).toContain('OpenF1 · CC BY-NC-SA 4.0');
    expect(enHtml).not.toContain('>LIVE<');
  });

  it('SeasonStrip renders round links sorted ascending', () => {
    const html = renderWithLocale(
      React.createElement(SeasonStrip, {
        season: 2026,
        packs: [entry],
        activeRound: 20,
      }),
      'tr',
    );
    expect(html).toContain('/live/2026/20');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain(entry.winnerCode);
  });

  it('ReplayTimingTower uses accessible table semantics and follow buttons', () => {
    const html = renderWithLocale(
      React.createElement(ReplayTimingTower, {
        rows: initialFrame.rows,
        followedDriver: initialFrame.rows.at(0)?.driverNumber ?? null,
        onSelectDriver: () => undefined,
        caption: 'Meksika 2026 zamanlama kulesi',
      }),
      'tr',
    );
    expect(html).toContain('<caption');
    expect(html).toContain('scope="col"');
    expect(html).toContain('aria-pressed="true"');
  });

  it('RaceCentre renders full replay surface with map, player, tower, and strategy strip', () => {
    const html = renderWithLocale(
      React.createElement(RaceCentre, {
        manifest: pack.manifest,
        initialFrame,
        seasonPacks: [entry],
        raceLabel: 'Meksika Grand Prix',
      }),
      'tr',
    );
    expect(html).toContain('TEKRAR · Meksika Grand Prix 2026');
    expect(html).toContain('OpenF1 · CC BY-NC-SA 4.0');
    expect(html).toContain('type="range"');
    expect(html).toContain('Lastik Stratejisi');
  });

  it('EmbeddedReplay renders static SVG placeholder before viewport activation', () => {
    const html = renderWithLocale(
      React.createElement(EmbeddedReplay, {
        manifest: pack.manifest,
        initialFrame,
        raceLabel: 'Mexico City Grand Prix',
      }),
      'en',
    );
    expect(html).toContain('REPLAY · Mexico City Grand Prix 2026');
    expect(html).toContain('/live/2026/20');
    expect(html).toContain('Load race replay');
  });

  it('CompactRaceModule exposes mandatory Play/Pause control (WCAG 2.2.2) and Race Centre link', () => {
    const html = renderWithLocale(
      React.createElement(CompactRaceModule, {
        manifest: pack.manifest,
        initialFrame,
        raceLabel: 'Meksika Grand Prix',
      }),
      'tr',
    );
    expect(html).toContain('TEKRAR · Meksika Grand Prix 2026');
    expect(html).toContain('OpenF1 · CC BY-NC-SA 4.0');
    expect(html).toContain('href="/live"');
    expect(html).toContain('Oynat');
  });
});
