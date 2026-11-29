// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import tr from '@/messages/tr.json';
import en from '@/messages/en.json';
import { CircuitCardView } from '@/components/circuit/CircuitCardView';
import type { CircuitCard } from '@/lib/data/circuits';
import type { CircuitFacts } from '@/data/circuits/facts';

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

const sampleCard: CircuitCard = {
  circuitId: 'albert_park',
  circuitName: 'Albert Park Grand Prix Circuit',
  country: 'Australia',
  round: '1',
  date: '2026-03-08',
  svgSrc: null,
  done: true,
};

const sampleFacts: CircuitFacts = {
  lengthKm: 5.278,
  corners: 14,
  signatureCorner: '9-10. viraj kavisi',
  lapRecord: '1:19.813 — Leclerc (2024)',
};

describe('CircuitCardView surface, glass badges, and responsive telemetry bar', () => {
  it('renders progressive blur, calibrated deep ambient bleed, Level-2 glass badges, and non-colliding footer', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(CircuitCardView, {
          card: sampleCard,
          status: 'done',
          facts: sampleFacts,
          media: null,
        }),
      ),
    );

    expect(html).toContain('@container');
    expect(html).toContain('apex-progressive-blur');
    expect(html).toContain('apex-ambient-bleed-deep');
    expect(html).toContain('apex-glass-pill');
    expect(html).toContain('[text-wrap:balance]');
    expect(html).toContain('R1');
    expect(html).toContain('BİTTİ');
    expect(html).toContain('Albert Park Grand Prix Circuit');
    expect(html).toContain('5.278');
    expect(html).toContain('14');
    expect(html).toContain('9-10. viraj kavisi');
    expect(html).toContain('min-w-0 flex-1 truncate text-right');
    expect(html).not.toContain('max-w-[140px]');
  });

  it('renders next status accent glass badge and English copy cleanly without facts', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'en', messages: en, timeZone: 'UTC' },
        React.createElement(CircuitCardView, {
          card: { ...sampleCard, round: '4', done: false },
          status: 'next',
          facts: null,
          media: null,
        }),
      ),
    );

    expect(html).toContain('R4');
    expect(html).toContain('NEXT');
    expect(html).toContain('border-accent/50');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });

  it('renders compact list variant without crashing', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Provider,
        { locale: 'tr', messages: tr, timeZone: 'UTC' },
        React.createElement(CircuitCardView, {
          card: sampleCard,
          status: 'upcoming',
          compact: true,
        }),
      ),
    );

    expect(html).toContain('R1');
    expect(html).toContain('YAKLAŞAN');
    expect(html).toContain('Albert Park Grand Prix Circuit');
  });
});
