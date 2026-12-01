import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  GP_POINTS_LADDER,
  SCORING_ERAS,
  SHORTENED_RACE_TIERS,
  SPRINT_POINTS_LADDER,
  getPointsRecordsFromHistory,
  seasonPointsCeiling,
  simulateConsistentSeason,
} from '@/data/glossary/points';

let mockLocale = 'tr';
vi.mock('next-intl', () => ({
  useLocale: () => mockLocale,
}));

import { PointsSystemPanel } from '@/components/glossary/PointsSystemPanel';

describe('points system math & records', () => {
  it('defines exact current Grand Prix (P1–P10) and Sprint (P1–P8) ladders', () => {
    expect(GP_POINTS_LADDER.map((s) => s.points)).toEqual([25, 18, 15, 12, 10, 8, 6, 4, 2, 1]);
    expect(SPRINT_POINTS_LADDER.map((s) => s.points)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    expect(SHORTENED_RACE_TIERS).toHaveLength(4);
    expect(SCORING_ERAS).toHaveLength(6);
  });

  it('computes exact theoretical season ceilings for drivers and constructors', () => {
    const c24 = seasonPointsCeiling(24, 6);
    expect(c24.driverMax).toBe(648); // 24*25 + 6*8
    expect(c24.constructorMax).toBe(1122); // 24*43 + 6*15
    expect(c24.driverWeekendMax).toBe(33);
    expect(c24.constructorWeekendMax).toBe(58);

    const c23 = seasonPointsCeiling(23, 6);
    expect(c23.driverMax).toBe(623);
    expect(c23.constructorMax).toBe(1079);
  });

  it('simulates consistent finishing slots accurately for both drivers and constructors', () => {
    const p1Driver = simulateConsistentSeason(1, 'driver', 24, 6);
    expect(p1Driver.total).toBe(648);
    expect(p1Driver.sharePct).toBe(100);

    // P9 scores 2 pts in GP and 0 in Sprint (Sprint pays top 8 only)
    const p9Driver = simulateConsistentSeason(9, 'driver', 24, 6);
    expect(p9Driver.perGp).toBe(2);
    expect(p9Driver.perSprint).toBe(0);
    expect(p9Driver.total).toBe(48);

    // Constructor P1-P2 = 43 per GP + 15 per Sprint
    const p1Team = simulateConsistentSeason(1, 'constructor', 24, 6);
    expect(p1Team.total).toBe(1122);
    expect(p1Team.sharePct).toBe(100);
  });

  it('derives verified points records dynamically from the F1DB archive', () => {
    const rec = getPointsRecordsFromHistory();
    expect(rec.singleSeasonDriver).toMatchObject({ name: 'Max Verstappen', season: 2023, points: 575 });
    expect(rec.singleSeasonConstructor).toMatchObject({ name: 'Red Bull', season: 2023, points: 860 });
    expect(rec.careerDriver.points).toBeGreaterThan(4000);
    expect(rec.narrowestMargin).toMatchObject({ season: 1984, margin: 0.5 });
  });
});

describe('PointsSystemPanel SSR', () => {
  const records = getPointsRecordsFromHistory();

  it('renders cleanly in Turkish with ladder, season ceiling, records, and eras', () => {
    mockLocale = 'tr';
    const html = renderToStaticMarkup(
      createElement(PointsSystemPanel, { season: 2026, gpCount: 24, sprintCount: 6, records }),
    );
    expect(html).toContain('Şampiyonanın Para Birimi');
    expect(html).toContain('648');
    expect(html).toContain('575');
    expect(html).toContain('860');
    expect(html).toContain('0,5');
    expect(html).toContain('P1');
    expect(html).toContain('P10');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });

  it('renders cleanly in English with zero missing copy', () => {
    mockLocale = 'en';
    const html = renderToStaticMarkup(
      createElement(PointsSystemPanel, { season: 2026, gpCount: 24, sprintCount: 6, records }),
    );
    expect(html).toContain('The Championship Currency');
    expect(html).toContain('648');
    expect(html).toContain('Max Verstappen');
    expect(html).toContain('Niki Lauda');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });
});
