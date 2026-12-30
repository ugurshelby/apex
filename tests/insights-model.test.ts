import { describe, expect, it } from 'vitest';
import {
  countMultiEntrantConstructors,
  pairs,
  prepare,
  type Archive,
} from '../lib/insights/archive';
import { duelProbability, teammatePath } from '../lib/insights/load';
import {
  bootstrapShares,
  fit,
  largestComponent,
  required,
  type Row,
} from '../lib/insights/model';
import { randomStream, standardNormal } from '../lib/insights/probability';
import type { Edge } from '../lib/insights/schema';
import { splitSeason } from '../lib/insights/validation';

/** Plain dense Gauss-Jordan inverse used as an independent oracle for sparse LDL^T + contrasts. */
function denseInvert(matrix: Float64Array[]): Float64Array[] {
  const n = matrix.length;
  const aug = matrix.map((row, i) => {
    const line = new Float64Array(2 * n);
    line.set(row, 0);
    line.set([1], n + i);
    return line;
  });

  for (let i = 0; i < n; i++) {
    let pivotRow = i;
    let maxVal = Math.abs(required(required(aug.at(i)).at(i)));
    for (let r = i + 1; r < n; r++) {
      const candidate = Math.abs(required(required(aug.at(r)).at(i)));
      if (candidate > maxVal) {
        maxVal = candidate;
        pivotRow = r;
      }
    }
    if (pivotRow !== i) {
      const tmp = required(aug.at(i));
      aug.splice(i, 1, required(aug.at(pivotRow)));
      aug.splice(pivotRow, 1, tmp);
    }
    const pivLine = required(aug.at(i));
    const diag = required(pivLine.at(i));
    for (let c = 0; c < 2 * n; c++) {
      pivLine.set([required(pivLine.at(c)) / diag], c);
    }
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const target = required(aug.at(r));
      const factor = required(target.at(i));
      if (factor === 0) continue;
      for (let c = 0; c < 2 * n; c++) {
        target.set([required(target.at(c)) - factor * required(pivLine.at(c))], c);
      }
    }
  }

  return aug.map((line) => line.slice(n));
}

/** Evaluates dense profiled -2 log REML at given log-penalties for finite-difference verification. */
function denseRemlLoss(rows: Row[], logCarPenalty: number, logDriverPenalty: number): number {
  const cars = [...new Set(rows.map((r) => r.car))];
  const drivers = [...new Set(rows.map((r) => r.driver))];
  const carIdx = new Map(cars.map((id, i) => [id, i]));
  const drvIdx = new Map(drivers.map((id, i) => [id, cars.length + i]));
  const intercept = cars.length + drivers.length;
  const n = intercept + 1;
  const C = Array.from({ length: n }, () => new Float64Array(n));
  const rhs = new Float64Array(n);
  let yy = 0;
  for (const r of rows) {
    yy += r.y * r.y;
    const ids = [required(carIdx.get(r.car)), required(drvIdx.get(r.driver)), intercept];
    for (const i of ids) {
      rhs.set([required(rhs.at(i)) + r.y], i);
      const line = required(C.at(i));
      for (const j of ids) {
        line.set([required(line.at(j)) + 1], j);
      }
    }
  }
  const lamC = Math.exp(logCarPenalty);
  const lamD = Math.exp(logDriverPenalty);
  for (let i = 0; i < cars.length; i++) {
    const line = required(C.at(i));
    line.set([required(line.at(i)) + lamC], i);
  }
  for (let i = cars.length; i < intercept; i++) {
    const line = required(C.at(i));
    line.set([required(line.at(i)) + lamD], i);
  }

  // Dense Cholesky log-determinant + solve via Gauss-Jordan inverse.
  const inv = denseInvert(C);
  let rCinvR = 0;
  for (let i = 0; i < n; i++) {
    const row = required(inv.at(i));
    const ri = required(rhs.at(i));
    for (let j = 0; j < n; j++) {
      rCinvR += ri * required(row.at(j)) * required(rhs.at(j));
    }
  }
  // Dense Gaussian elimination without row swaps (C is SPD) for log|C|.
  const work = C.map((row) => row.slice());
  let logDet = -cars.length * logCarPenalty - drivers.length * logDriverPenalty;
  for (let i = 0; i < n; i++) {
    const rowI = required(work.at(i));
    const piv = required(rowI.at(i));
    logDet += Math.log(piv);
    for (let r = i + 1; r < n; r++) {
      const rowR = required(work.at(r));
      const f = required(rowR.at(i)) / piv;
      for (let c = i; c < n; c++) {
        rowR.set([required(rowR.at(c)) - f * required(rowI.at(c))], c);
      }
    }
  }
  const df = rows.length - 1;
  return logDet + df * Math.log((yy - rCinvR) / df);
}

describe('driver and car model', () => {
  it('recovers simulated effects with nominal 90% coverage and is permutation invariant', () => {
    const random = randomStream(81);
    const drivers = Array.from({ length: 100 }, () => standardNormal(random) * 0.5);
    const cars = Array.from({ length: 150 }, () => standardNormal(random) * 0.7);
    const rows: Row[] = [];
    for (let i = 0; i < drivers.length; i++) {
      for (let season = 0; season < 6; season++) {
        const car = 25 * season + Math.floor(random() * 25);
        for (let race = 0; race < 12; race++) {
          rows.push({
            driver: String(i),
            car: String(car),
            y:
              2 +
              required(drivers.at(i)) +
              required(cars.at(car)) +
              standardNormal(random) * 0.65,
          });
        }
      }
    }
    const result = fit(rows);

    function check(truth: number[], estimates: typeof result.drivers) {
      let covered = 0;
      let xy = 0;
      let xx = 0;
      let yy = 0;
      const ids = [...estimates.keys()];
      const mean = ids.reduce((s, id) => s + required(truth.at(Number(id))), 0) / ids.length;
      const predicted =
        ids.reduce((s, id) => s + required(estimates.get(id)).skill, 0) / ids.length;
      for (const id of ids) {
        const { skill, se } = required(estimates.get(id));
        const trueVal = required(truth.at(Number(id)));
        const x = trueVal - mean;
        const y = skill - predicted;
        xy += x * y;
        xx += x * x;
        yy += y * y;
        if (Math.abs(skill - trueVal) <= 1.645 * se) covered++;
      }
      expect(xy / Math.sqrt(xx * yy)).toBeGreaterThan(0.94);
      expect(covered / ids.length).toBeGreaterThan(0.8);
      expect(covered / ids.length).toBeLessThan(0.99);
    }

    check(drivers, result.drivers);
    check(cars, result.cars);

    const reversed = fit([...rows].reverse());
    expect(reversed.variance).toEqual(result.variance);
    expect(reversed.drivers).toEqual(result.drivers);
    expect(reversed.cars).toEqual(result.cars);
  });

  it('matches a plain dense inverse for posterior BLUPs, SEs, covariances, and REML stationarity', () => {
    function assertMatchesDense(rows: Row[], contrasts: string[]) {
      const fitted = fit(rows, contrasts);
      const cars = [...fitted.cars.keys()];
      const drivers = [...fitted.drivers.keys()];
      const carIdx = new Map(cars.map((id, i) => [id, i]));
      const drvIdx = new Map(drivers.map((id, i) => [id, cars.length + i]));
      const intercept = cars.length + drivers.length;
      const n = intercept + 1;
      const C = Array.from({ length: n }, () => new Float64Array(n));
      const rhs = new Float64Array(n);
      for (const r of rows) {
        const ids = [required(carIdx.get(r.car)), required(drvIdx.get(r.driver)), intercept];
        for (const i of ids) {
          rhs.set([required(rhs.at(i)) + r.y], i);
          const line = required(C.at(i));
          for (const j of ids) {
            line.set([required(line.at(j)) + 1], j);
          }
        }
      }
      const lamC = fitted.variance.noise / fitted.variance.car;
      const lamD = fitted.variance.noise / fitted.variance.driver;
      for (let i = 0; i < cars.length; i++) {
        const line = required(C.at(i));
        line.set([required(line.at(i)) + lamC], i);
      }
      for (let i = cars.length; i < intercept; i++) {
        const line = required(C.at(i));
        line.set([required(line.at(i)) + lamD], i);
      }

      const inv = denseInvert(C);
      const blup = inv.map((row) =>
        row.reduce((sum, val, j) => sum + val * required(rhs.at(j)), 0),
      );

      for (const id of cars) {
        const idx = required(carIdx.get(id));
        const est = required(fitted.cars.get(id));
        expect(est.skill).toBeCloseTo(required(blup.at(idx)), 10);
        expect(est.se).toBeCloseTo(
          Math.sqrt(fitted.variance.noise * required(required(inv.at(idx)).at(idx))),
          10,
        );
      }

      for (const id of drivers) {
        const idx = required(drvIdx.get(id));
        const est = required(fitted.drivers.get(id));
        expect(est.skill).toBeCloseTo(required(blup.at(idx)), 10);
        expect(est.se).toBeCloseTo(
          Math.sqrt(fitted.variance.noise * required(required(inv.at(idx)).at(idx))),
          10,
        );
      }

      for (const a of contrasts) {
        for (const b of contrasts) {
          const idxA = required(drvIdx.get(a));
          const idxB = required(drvIdx.get(b));
          const expectedCov = fitted.variance.noise * required(required(inv.at(idxA)).at(idxB));
          expect(fitted.covariance(a, b)).toBeCloseTo(expectedCov, 10);
        }
      }

      // Independent finite-difference check on profiled -2 log REML verifies gradient stationarity.
      const xHat = Math.log(lamC);
      const yHat = Math.log(lamD);
      const h = 1e-5;
      const fdX = (denseRemlLoss(rows, xHat + h, yHat) - denseRemlLoss(rows, xHat - h, yHat)) / (2 * h);
      const fdY = (denseRemlLoss(rows, xHat, yHat + h) - denseRemlLoss(rows, xHat, yHat - h)) / (2 * h);
      expect(Math.abs(fdX)).toBeLessThan(1e-3);
      expect(Math.abs(fdY)).toBeLessThan(1e-3);
    }

    // 1. Small random sparse design with a non-adjacent subset of drivers.
    const random = randomStream(404);
    const dTrue = Array.from({ length: 16 }, () => standardNormal(random) * 0.9);
    const cTrue = Array.from({ length: 12 }, () => standardNormal(random) * 1.1);
    const randomRows: Row[] = [];
    for (let c = 0; c < cTrue.length; c++) {
      const seatSet = new Set<number>([c % dTrue.length, (c + 3) % dTrue.length]);
      seatSet.add(Math.floor(random() * dTrue.length));
      for (const d of seatSet) {
        for (let rep = 0; rep < 5; rep++) {
          randomRows.push({
            car: `c${String(c).padStart(2, '0')}`,
            driver: `d${String(d).padStart(2, '0')}`,
            y: 0.5 + required(dTrue.at(d)) + required(cTrue.at(c)) + standardNormal(random) * 0.45,
          });
        }
      }
    }
    assertMatchesDense(randomRows, ['d00', 'd04', 'd09', 'd14']);

    // 2. Minimal sparse topology where d0 connects to d3 (> d1) while d1 connects only to d2:
    // specifically exercises the non-chordal contrast case that breaks partial Takahashi recursion.
    const branchRng = randomStream(7);
    const dMap = new Map<string, number>([
      ['d0', 1.5],
      ['d1', -1.2],
      ['d2', 0.4],
      ['d3', -0.7],
    ]);
    const cMap = new Map<string, number>([
      ['c0', 1.1],
      ['c1', -0.9],
      ['c2', 0.2],
      ['c3', -0.3],
    ]);
    const branchPairs: [string, string][] = [
      ['c0', 'd0'],
      ['c1', 'd1'],
      ['c1', 'd2'],
      ['c2', 'd0'],
      ['c2', 'd3'],
      ['c3', 'd2'],
      ['c3', 'd3'],
    ];
    const branchRows: Row[] = [];
    for (const [car, driver] of branchPairs) {
      for (let k = 0; k < 10; k++) {
        branchRows.push({
          car,
          driver,
          y:
            0.5 +
            required(dMap.get(driver)) +
            required(cMap.get(car)) +
            standardNormal(branchRng) * 0.4,
        });
      }
    }
    assertMatchesDense(branchRows, ['d0', 'd1']);
  });

  it('produces well-calibrated 90% parametric bootstrap intervals on synthetic data', () => {
    const random = randomStream(202604);
    const trueCarVar = 0.35;
    const trueDriverVar = 0.2;
    const trueNoiseVar = 0.45;
    const trueTotal = trueCarVar + trueDriverVar + trueNoiseVar;
    const trueShares = {
      car: trueCarVar / trueTotal,
      driver: trueDriverVar / trueTotal,
      noise: trueNoiseVar / trueTotal,
    };

    // Fixed connected design (40 cars across 4 seasons, 28 drivers rotating across seats).
    const skeleton: { car: string; driver: string }[] = [];
    for (let season = 0; season < 4; season++) {
      for (let team = 0; team < 10; team++) {
        const car = `s${String(season)}:t${String(team)}`;
        const dA = (team * 2 + season) % 28;
        const dB = (team * 2 + 1 + season * 3) % 28;
        for (let race = 0; race < 8; race++) {
          skeleton.push({ car, driver: `d${String(dA)}` });
          skeleton.push({ car, driver: `d${String(dB)}` });
        }
      }
    }
    const carIds = [...new Set(skeleton.map((s) => s.car))];
    const driverIds = [...new Set(skeleton.map((s) => s.driver))];

    const trials = 40;
    let carCovered = 0;
    let driverCovered = 0;
    let noiseCovered = 0;

    for (let trial = 0; trial < trials; trial++) {
      const carEff = new Map(carIds.map((id) => [id, standardNormal(random) * Math.sqrt(trueCarVar)]));
      const drvEff = new Map(
        driverIds.map((id) => [id, standardNormal(random) * Math.sqrt(trueDriverVar)]),
      );
      const rows: Row[] = skeleton.map(({ car, driver }) => ({
        car,
        driver,
        y:
          required(carEff.get(car)) +
          required(drvEff.get(driver)) +
          standardNormal(random) * Math.sqrt(trueNoiseVar),
      }));
      const result = bootstrapShares(rows, { replicates: 100, random });
      if (result.shares.car.lo <= trueShares.car && trueShares.car <= result.shares.car.hi) {
        carCovered++;
      }
      if (
        result.shares.driver.lo <= trueShares.driver &&
        trueShares.driver <= result.shares.driver.hi
      ) {
        driverCovered++;
      }
      if (
        result.shares.noise.lo <= trueShares.noise &&
        trueShares.noise <= result.shares.noise.hi
      ) {
        noiseCovered++;
      }
    }

    expect(carCovered / trials).toBeGreaterThanOrEqual(0.75);
    expect(driverCovered / trials).toBeGreaterThanOrEqual(0.75);
    expect(noiseCovered / trials).toBeGreaterThanOrEqual(0.75);
    const pooledCoverage = (carCovered + driverCovered + noiseCovered) / (3 * trials);
    expect(pooledCoverage).toBeGreaterThanOrEqual(0.8);
    expect(pooledCoverage).toBeLessThanOrEqual(0.98);
  });

  it('converges cleanly at the zero-variance boundary', () => {
    const random = randomStream(99);
    const driverEff = Array.from({ length: 12 }, () => standardNormal(random) * 0.7);
    const rows: Row[] = [];
    for (let c = 0; c < 12; c++) {
      for (const d of [c % 12, (c + 1) % 12]) {
        for (let r = 0; r < 8; r++) {
          rows.push({
            car: `c${String(c)}`,
            driver: `d${String(d)}`,
            y: required(driverEff.at(d)) + standardNormal(random) * 0.6,
          });
        }
      }
    }
    const boot = bootstrapShares(rows, { replicates: 40, random });
    expect(boot.variance.car).toBeLessThan(0.15);
    expect(boot.shares.car.lo).toBeLessThanOrEqual(boot.shares.car.hi);
    expect(boot.shares.driver.lo).toBeLessThanOrEqual(boot.shares.driver.hi);
    expect(boot.shares.noise.lo).toBeLessThanOrEqual(boot.shares.noise.hi);
  });

  it('separates islands', () => {
    expect([
      ...largestComponent([
        { driver: 'a', car: 'x', y: 1 },
        { driver: 'b', car: 'x', y: -1 },
        { driver: 'c', car: 'y', y: 0 },
      ]),
    ]).toEqual(['a', 'b']);
  });

  it('predicts symmetric duels', () => {
    const a = { skill: 0.4, se: 0.2 };
    const b = { skill: -0.3, se: 0.5 };
    expect(duelProbability(a, b, 0.6) + duelProbability(b, a, 0.6)).toBeCloseTo(1, 10);
    expect(duelProbability(a, a, 0.6)).toBe(0.5);
  });

  it('finds shortest paths, preferring frequent partners', () => {
    const edges = driverEdges();
    expect(teammatePath(edges, 0, 3)).toEqual([0, 2, 3]);
    expect(teammatePath(edges, 3, 4)).toBeNull();
    expect(teammatePath(edges, 1, 1)).toEqual([1]);
  });

  it('resolves customer entrants, counts fallbacks, and pairs teammates only within same entrant', () => {
    const archive: Archive = {
      constructors: [{ id: 'lotus', name: 'Lotus' }],
      entrants: [
        { id: 'team-lotus', name: 'Team Lotus' },
        { id: 'rob-walker', name: 'RRC Walker Racing Team' },
        { id: 'co-entrant', name: 'Co-Entrant' },
      ],
      drivers: [
        { id: 'clark', name: 'Jim Clark', nationalityCountryId: 'uk' },
        { id: 'spence', name: 'Mike Spence', nationalityCountryId: 'uk' },
        { id: 'siffert', name: 'Jo Siffert', nationalityCountryId: 'ch' },
        { id: 'sub', name: 'Reserve Sub', nationalityCountryId: 'uk' },
        { id: 'ambig', name: 'Ambiguous Driver', nationalityCountryId: 'uk' },
        { id: 'missing', name: 'Missing Entrant Driver', nationalityCountryId: 'uk' },
      ],
      seasons: [
        {
          year: 1965,
          entrants: [
            {
              entrantId: 'team-lotus',
              constructors: [
                {
                  constructorId: 'lotus',
                  drivers: [
                    { driverId: 'clark', rounds: [1], testDriver: false },
                    { driverId: 'spence', rounds: [1], testDriver: false },
                    { driverId: 'sub', rounds: [1], testDriver: true },
                    { driverId: 'ambig', rounds: [1], testDriver: false },
                  ],
                },
              ],
            },
            {
              entrantId: 'rob-walker',
              constructors: [
                {
                  constructorId: 'lotus',
                  drivers: [{ driverId: 'siffert', rounds: [1], testDriver: false }],
                },
              ],
            },
            {
              entrantId: 'co-entrant',
              constructors: [
                {
                  constructorId: 'lotus',
                  drivers: [{ driverId: 'ambig', rounds: [1], testDriver: false }],
                },
              ],
            },
          ],
        },
      ],
      races: [
        {
          year: 1965,
          round: 1,
          grandPrixId: 'british',
          raceResults: [
            { driverId: 'clark', constructorId: 'lotus', positionNumber: 1, sharedCar: false, driverNumber: '1' },
            { driverId: 'spence', constructorId: 'lotus', positionNumber: 2, sharedCar: false, driverNumber: '2' },
            { driverId: 'siffert', constructorId: 'lotus', positionNumber: 3, sharedCar: false, driverNumber: '3' },
            { driverId: 'sub', constructorId: 'lotus', positionNumber: 4, sharedCar: false, driverNumber: '4' },
            { driverId: 'ambig', constructorId: 'lotus', positionNumber: 5, sharedCar: false, driverNumber: '5' },
            { driverId: 'missing', constructorId: 'lotus', positionNumber: 6, sharedCar: false, driverNumber: '6' },
          ],
        },
      ],
    };

    const { races, entrants } = prepare(archive);
    expect(entrants).toEqual({
      entrantResolved: 4,
      entrantAmbiguous: 1,
      entrantMissing: 1,
    });
    const race = required(races.at(0));
    const byDriver = new Map(race.map((r) => [r.driver, r]));
    expect(byDriver.get('clark')?.car).toBe('1965:lotus:team-lotus');
    expect(byDriver.get('siffert')?.car).toBe('1965:lotus:rob-walker');
    expect(byDriver.get('sub')?.car).toBe('1965:lotus:team-lotus');
    expect(byDriver.get('ambig')?.car).toBe('1965:lotus');
    expect(byDriver.get('missing')?.car).toBe('1965:lotus');

    // Works teammates (clark, spence, sub) pair with each other, never with privateer siffert.
    const pairKeys = pairs(race)
      .map(([a, b]) => `${a.driver}:${b.driver}`)
      .sort();
    expect(pairKeys).toContain('clark:spence');
    expect(pairKeys).toContain('clark:sub');
    expect(pairKeys).toContain('spence:sub');
    expect(pairKeys.some((k) => k.includes('siffert'))).toBe(false);
    expect(pairKeys.some((k) => k.includes('clark') && k.includes('ambig'))).toBe(false);

    expect(countMultiEntrantConstructors(race)).toEqual({
      constructorSeasons: 1,
      multiEntrantConstructors: 1,
    });
  });

  it('filters both seats of a shared result, reranks survivors and freezes training at season start', () => {
    const results = ['a', 'b', 'c', 'd'].map((driverId, i) => ({
      driverId,
      constructorId: 'x',
      driverNumber: String(i === 2 ? 1 : i),
      sharedCar: i === 2,
      positionNumber: i + 1,
    }));
    const { races, excluded } = prepare({
      constructors: [],
      drivers: [],
      races: [1999, 2000, 2001].map((year) => ({
        year,
        round: 1,
        grandPrixId: 'test',
        raceResults: results,
      })),
    });
    expect(excluded.sharedDrive).toBe(6);
    const { train, test } = splitSeason(races, 2000);
    expect(train.map((r) => r.year)).toEqual([1999, 1999]);
    expect(test.flat().map((r) => r.year)).toEqual([2000, 2000]);
    expect(train[0].y).toBeCloseTo(0.58946, 4);
    expect(train[0].y).toBe(-train[1].y);
  });
});

function driverEdges(): Edge[] {
  return [
    [0, 1, 2001, 'x', 2],
    [1, 3, 2002, 'y', 2],
    [0, 2, 2000, 'z', 5],
    [2, 3, 2005, 'x', 3],
  ];
}
