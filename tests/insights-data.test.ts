import { expect, it } from 'vitest';
import data from '../data/insights/driver-car.json';
import { driverCarSchema } from '../lib/insights/schema';

it('reconciles the published archive, entrants, intervals and validation', () => {
  const { meta, variance, eras, drivers, current, cars, validation, teammates } =
    driverCarSchema.parse(data);

  expect(meta.release).toMatch(/^v\d+\.\d+\.\d+/);
  expect(meta.release).not.toMatch(/^sha256:/);
  expect(meta.inputSha256).toMatch(/^[0-9a-f]{64}$/);
  expect(meta.bootstrap).toBeGreaterThanOrEqual(200);
  expect(meta.limits).toContain('customerCarsByEntrant');
  expect(meta.limits).not.toContain('constructorNamesAsGiven');

  expect(meta.results).toBe(
    meta.observations + Object.values(meta.excluded).reduce((a, b) => a + b, 0),
  );
  expect(meta.entrantResolved + meta.entrantAmbiguous + meta.entrantMissing).toBe(
    meta.observations,
  );
  expect(meta.entrantResolved).toBeGreaterThan(0);
  expect(meta.observations).toBe(eras.reduce((s, e) => s + e.observations, 0));
  expect(drivers.length).toBe(meta.largestComponentDrivers);
  expect(drivers.reduce((s, d) => s + d.starts, 0)).toBeLessThanOrEqual(meta.observations);
  expect(new Set(drivers.map((d) => d.id)).size).toBe(drivers.length);
  expect(drivers.filter((d) => d.current).map((d) => d.id)).toEqual(current.map((d) => d.id));
  expect(current.reduce((s, d) => s + d.pBest, 0)).toBeCloseTo(1, 3);
  expect(cars).toHaveLength(40);
  for (const car of cars) {
    if (car.entrantId !== null) {
      expect(car.entrantId.length).toBeGreaterThan(0);
      expect(car.entrantName).toBeTruthy();
    }
  }
  expect(Object.values(variance.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3);
  expect(eras.filter((e) => e.partial).map((e) => e.decade)).toEqual([2020]);

  const boundaryNotes = meta.boundaryNotes ?? [];
  for (const era of eras) {
    expect(era.constructorSeasons).toBeGreaterThan(0);
    expect(era.multiEntrantConstructors).toBeLessThanOrEqual(era.constructorSeasons);
    const shareEntries = [
      ['driver', era.shares.driver],
      ['car', era.shares.car],
      ['noise', era.shares.noise],
    ] as const;
    expect(shareEntries.reduce((s, [, d]) => s + d.est, 0)).toBeCloseTo(1, 3);
    for (const [shareName, part] of shareEntries) {
      expect(part.lo).toBeLessThanOrEqual(part.hi);
      const containsEstimate = part.lo <= part.est && part.est <= part.hi;
      if (!containsEstimate) {
        // An estimate outside a percentile interval is only acceptable at the 0 boundary with a note.
        expect(part.est === 0 || part.lo === 0).toBe(true);
        const explained = boundaryNotes.some(
          (note) =>
            note.decade === era.decade &&
            note.share === shareName &&
            note.reason.trim().length > 0,
        );
        expect(explained).toBe(true);
      }
    }
  }

  expect(validation.calibration.reduce((s, b) => s + b.n, 0)).toBe(validation.n);
  expect(validation.n).toBeGreaterThan(0);
  expect(validation.seasons).toEqual([2000, meta.seasons[1]]);
  expect(teammates.every(([i, j, , , n]) => i < j && j < drivers.length && n > 0)).toBe(true);
  expect(new Set(teammates.map(([i, j]) => `${String(i)}:${String(j)}`)).size).toBe(
    teammates.length,
  );

  let rank = 0;
  for (const d of drivers) {
    expect(d.rank).toBe(d.starts >= 40 ? ++rank : null);
    expect(d.wins).toBeLessThanOrEqual(d.starts);
  }
});

it('shows official career wins, shared drives included', () => {
  const wins = new Map(driverCarSchema.parse(data).drivers.map((d) => [d.id, d.wins]));
  expect(wins.get('juan-manuel-fangio')).toBe(24);
  expect(wins.get('stirling-moss')).toBe(16);
});
