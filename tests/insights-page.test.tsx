import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { DriverDuelExplorer } from '@/components/insights/DriverDuelExplorer';
import { DriverSkillPlot } from '@/components/insights/DriverSkillPlot';
import {
  buildInsightsClientLabels,
  InsightsPageView,
} from '@/components/insights/InsightsPageView';
import {
  findLargestOverlapCluster,
  findTeammateChain,
  formatPercent,
  formatPercentRange,
  pickOpeningEras,
  resolveDuelState,
  summarizeValidationOutcome,
  trimInsightsForClient,
} from '@/components/insights/helpers';
import type {
  InsightsTranslator,
  SkillPlotDriver,
} from '@/components/insights/types';
import { driverCar, teammatePath } from '@/lib/insights/load';
import type { DriverCar } from '@/lib/insights/schema';
import { REPO_URL } from '@/lib/legal-mail';
import en from '@/messages/en.json';
import tr from '@/messages/tr.json';

function makeTranslator(locale: 'en' | 'tr'): InsightsTranslator {
  const messages = locale === 'tr' ? tr : en;
  const raw = createTranslator({
    locale,
    messages,
    namespace: 'insights',
  });
  return (key, values) => raw(key as never, values as never);
}

function renderInsights(
  data: DriverCar,
  locale: 'en' | 'tr' = 'en',
  initialDuelPair?: [string, string],
): string {
  return renderToStaticMarkup(
    React.createElement(InsightsPageView, {
      data,
      locale,
      t: makeTranslator(locale),
      initialDuelPair,
    }),
  );
}

function makeSyntheticDriver(
  id: string,
  name: string,
  skill: number,
  lo: number,
  hi: number,
  rank: number,
): SkillPlotDriver {
  return {
    id,
    name,
    from: 2015,
    to: 2025,
    starts: 100,
    wins: 5,
    skill,
    se: (hi - lo) / (2 * 1.645),
    lo,
    hi,
    rank,
    pBest: rank === 1 ? 0.9 : 0.01,
  };
}

describe('InsightsPageView — Car or driver?', () => {
  it('builds the opening answer sentence directly from the data in both EN and TR', () => {
    const htmlEn = renderInsights(driverCar, 'en');
    const htmlTr = renderInsights(driverCar, 'tr');

    const { earliest, latest } = pickOpeningEras(driverCar.eras);
    expect(earliest).toBeDefined();
    expect(latest).toBeDefined();
    if (!earliest || !latest) return;

    expect(htmlEn).toContain('data-insights-answer="true"');
    expect(htmlEn).toContain(formatPercent(latest.shares.car.est, 'en'));
    expect(htmlEn).toContain(
      formatPercentRange(latest.shares.car.lo, latest.shares.car.hi, 'en'),
    );
    expect(htmlEn).toContain(formatPercent(earliest.shares.car.est, 'en'));

    expect(htmlTr).toContain('data-insights-answer="true"');
    expect(htmlTr).toContain(formatPercent(latest.shares.car.est, 'tr'));
    expect(htmlTr).toContain(
      formatPercentRange(latest.shares.car.lo, latest.shares.car.hi, 'tr'),
    );

    // Mutate era shares to prove no numbers are hardcoded in copy or JSX
    const mutated: DriverCar = {
      ...driverCar,
      eras: driverCar.eras.map((era) => {
        if (era.decade === earliest.decade) {
          return {
            ...era,
            shares: {
              ...era.shares,
              car: { est: 0.21, lo: 0.14, hi: 0.29 },
            },
          };
        }
        if (era.decade === latest.decade) {
          return {
            ...era,
            shares: {
              ...era.shares,
              car: { est: 0.68, lo: 0.61, hi: 0.74 },
            },
          };
        }
        return era;
      }),
    };

    const mutatedEn = renderInsights(mutated, 'en');
    const mutatedTr = renderInsights(mutated, 'tr');
    expect(mutatedEn).toContain('68%');
    expect(mutatedEn).toContain('61–74%');
    expect(mutatedEn).toContain('21%');
    expect(mutatedEn).toContain('14–29%');
    expect(mutatedTr).toContain('%68');
    expect(mutatedTr).toContain('%61–%74');
  });

  it('computes separable-rank text dynamically from 90% intervals', () => {
    // Ranks 1-4 separated; ranks 5-9 mutually overlap around 0.50; rank 10 separated.
    const rows: SkillPlotDriver[] = [
      makeSyntheticDriver('d1', 'Driver 1', 1.4, 1.32, 1.48, 1),
      makeSyntheticDriver('d2', 'Driver 2', 1.15, 1.07, 1.23, 2),
      makeSyntheticDriver('d3', 'Driver 3', 0.9, 0.82, 0.98, 3),
      makeSyntheticDriver('d4', 'Driver 4', 0.72, 0.66, 0.78, 4),
      makeSyntheticDriver('d5', 'Driver 5', 0.54, 0.44, 0.64, 5),
      makeSyntheticDriver('d6', 'Driver 6', 0.52, 0.43, 0.61, 6),
      makeSyntheticDriver('d7', 'Driver 7', 0.5, 0.41, 0.59, 7),
      makeSyntheticDriver('d8', 'Driver 8', 0.48, 0.39, 0.57, 8),
      makeSyntheticDriver('d9', 'Driver 9', 0.46, 0.37, 0.55, 9),
      makeSyntheticDriver('d10', 'Driver 10', 0.1, 0.02, 0.18, 10),
    ];

    expect(findLargestOverlapCluster(rows)).toEqual({
      start: 5,
      end: 9,
      count: 5,
    });

    const { skillLabels } = buildInsightsClientLabels(
      makeTranslator('en'),
      driverCar,
      'en',
    );
    const htmlOverlap = renderToStaticMarkup(
      React.createElement(DriverSkillPlot, {
        data: { current: rows, allTime: rows, lastSeason: 2026 },
        locale: 'en',
        labels: skillLabels,
      }),
    );
    expect(htmlOverlap).toContain('data-overlap-summary="true"');
    expect(htmlOverlap).toContain('ranks 5–9 cannot be separated');

    // Fully separated synthetic rows fall back to the separated message
    const separated: SkillPlotDriver[] = [
      makeSyntheticDriver('s1', 'Separated 1', 1.2, 1.1, 1.3, 1),
      makeSyntheticDriver('s2', 'Separated 2', 0.6, 0.5, 0.7, 2),
      makeSyntheticDriver('s3', 'Separated 3', 0.1, 0.0, 0.2, 3),
    ];
    expect(findLargestOverlapCluster(separated)).toBeNull();
    const htmlSeparated = renderToStaticMarkup(
      React.createElement(DriverSkillPlot, {
        data: { current: separated, allTime: separated, lastSeason: 2026 },
        locale: 'en',
        labels: skillLabels,
      }),
    );
    expect(htmlSeparated).toContain(
      'Every adjacent rank in this view is separated by its 90% interval.',
    );
  });

  it('handles all duel states: normal pair (matching load.teammatePath), same driver, no path, and unknown id', () => {
    const { duel } = trimInsightsForClient(driverCar);
    const { duelLabels } = buildInsightsClientLabels(
      makeTranslator('en'),
      driverCar,
      'en',
    );

    // 1. Default pair (Fangio -> Antonelli): BFS matches lib/insights/load.ts
    const defaultState = resolveDuelState(
      duel.drivers,
      duel.teammates,
      duel.noiseVar,
      duel.defaultPair[0],
      duel.defaultPair[1],
    );
    expect(defaultState.kind).toBe('pair');
    if (defaultState.kind === 'pair') {
      const refPath = teammatePath(
        driverCar.teammates,
        defaultState.a.index,
        defaultState.b.index,
      );
      expect(defaultState.chain.path).toEqual(refPath);
      expect(defaultState.chain.links.length).toBeGreaterThan(0);
    }

    const htmlPair = renderToStaticMarkup(
      React.createElement(DriverDuelExplorer, {
        data: duel,
        locale: 'en',
        labels: duelLabels,
      }),
    );
    expect(htmlPair).toContain('data-duel-state="pair"');
    expect(htmlPair).toContain('data-teammate-chain="true"');
    expect(htmlPair).toContain('Juan Manuel Fangio');
    expect(htmlPair).toContain('Kimi Antonelli');

    // 2. Same driver
    const htmlSame = renderToStaticMarkup(
      React.createElement(DriverDuelExplorer, {
        data: duel,
        locale: 'en',
        labels: duelLabels,
        initialPair: [duel.defaultPair[0], duel.defaultPair[0]],
      }),
    );
    expect(htmlSame).toContain('data-duel-state="same"');
    expect(htmlSame).toContain('50%');
    expect(htmlSame).toContain('Same driver selected');

    // 3. No teammate path
    const htmlNoPath = renderToStaticMarkup(
      React.createElement(DriverDuelExplorer, {
        data: { ...duel, teammates: [] },
        locale: 'en',
        labels: duelLabels,
        initialPair: duel.defaultPair,
      }),
    );
    expect(htmlNoPath).toContain('data-duel-state="no-path"');
    expect(htmlNoPath).toContain('No teammate chain');

    // 4. Unknown driver id
    const htmlUnknown = renderToStaticMarkup(
      React.createElement(DriverDuelExplorer, {
        data: duel,
        locale: 'en',
        labels: duelLabels,
        initialPair: ['not-a-driver', duel.defaultPair[1]],
      }),
    );
    expect(htmlUnknown).toContain('data-duel-state="unknown"');
    expect(htmlUnknown).toContain('not-a-driver');
  });

  it('provides semantic table fallbacks for era shares, skill plot, validation, and calibration', () => {
    const html = renderInsights(driverCar, 'en');

    // Era screen-reader table
    expect(html).toContain('data-era-table="true"');
    expect(html).toContain('<caption');
    expect(html).toContain('<th scope="col">Decade</th>');
    expect(html).toContain('<th scope="row">1950s</th>');
    expect(html).toContain('Partial decade');

    // Skill plot screen-reader table
    expect(html).toContain('data-skill-table="true"');

    // Validation table + honest loss callout
    expect(html).toContain('data-validation-table="true"');
    expect(html).toContain('data-validation-outcome="true"');
    const summary = summarizeValidationOutcome(driverCar.validation);
    if (summary.losses.length > 0) {
      expect(html).toContain('Where it loses:');
    }

    // Calibration screen-reader table
    expect(html).toContain('data-calibration-table="true"');

    // GitHub code links point to real files in the repo
    expect(existsSync('scripts/build-driver-car-model.ts')).toBe(true);
    expect(existsSync('lib/insights/model.ts')).toBe(true);
    expect(existsSync('data/insights/driver-car.json')).toBe(true);
    expect(existsSync('tests/insights-model.test.ts')).toBe(true);
    expect(existsSync('tests/insights-data.test.ts')).toBe(true);
    for (const rel of [
      'scripts/build-driver-car-model.ts',
      'lib/insights/model.ts',
      'data/insights/driver-car.json',
      'tests/insights-model.test.ts',
      'tests/insights-data.test.ts',
    ]) {
      expect(html).toContain(`${REPO_URL}/blob/main/${rel}`);
    }

    // Disclaimer and F1DB attribution
    expect(html).toContain('data-insights-disclaimer="true"');
    expect(html).toContain('F1DB');
    expect(html).toContain(driverCar.meta.licence);
  });

  it('renders unknown limit keys safely and stays well below the 60 KB gzip client payload cap', () => {
    const withUnknownLimits: DriverCar = {
      ...driverCar,
      meta: {
        ...driverCar.meta,
        limits: [
          ...driverCar.meta.limits,
          'customerCarsByEntrant',
          'pitCrewTimeNotSeparated',
        ],
      },
    };

    const html = renderInsights(withUnknownLimits, 'en');
    expect(html).toContain('data-limit-key="customerCarsByEntrant"');
    expect(html).toContain('Customer cars split by entrant');
    expect(html).toContain('data-limit-key="pitCrewTimeNotSeparated"');
    expect(html).toContain('Pit crew time not separated');

    // Verify client payload stays strictly below 60 KB gzip
    const trimmed = trimInsightsForClient(driverCar);
    const gzBytes = gzipSync(JSON.stringify(trimmed)).length;
    expect(gzBytes).toBeLessThan(60 * 1024);

    // Ensure teammate chain helper handles self-path cleanly
    expect(findTeammateChain(driverCar.teammates, 0, 0)).toEqual({
      path: [0],
      links: [],
    });

    // Verify zero "AI" wording in EN or TR insights messages
    const enBlob = JSON.stringify(en.insights);
    const trBlob = JSON.stringify(tr.insights);
    expect(enBlob).not.toMatch(/\bAI\b/);
    expect(trBlob).not.toMatch(/\bAI\b|yapay zek/i);
  });
});
