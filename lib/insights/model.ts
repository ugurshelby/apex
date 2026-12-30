import { standardNormal } from './probability';

/** Bounds log(noiseVar / effectVar) so zero-variance boundary fits stay numerically stable. */
const MAX_LOG_PENALTY = 20;
const MAX_BFGS_ITERATIONS = 100;
const GRADIENT_TOLERANCE = 1e-4;
const CONVERGENCE_TOLERANCE = 1e-3;

export function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Missing model input');
  return value;
}

export interface Row {
  driver: string;
  car: string;
  y: number;
}

export interface VarianceShares {
  car: number;
  driver: number;
  noise: number;
}

export interface VarianceComponents {
  car: number;
  driver: number;
  noise: number;
  shares: VarianceShares;
}

export interface EffectEstimate {
  skill: number;
  se: number;
}

export interface FitResult {
  variance: VarianceComponents;
  drivers: Map<string, EffectEstimate>;
  cars: Map<string, EffectEstimate>;
  covariance: (a: string, b: string) => number;
}

export interface ShareInterval {
  est: number;
  lo: number;
  hi: number;
}

export interface BootstrapSharesResult {
  variance: VarianceComponents;
  shares: {
    driver: ShareInterval;
    car: ShareInterval;
    noise: ShareInterval;
  };
}

interface Evaluation {
  loss: number;
  carGradient: number;
  driverGradient: number;
  effects: Float64Array;
  noise: number;
  carPenalty: number;
  driverPenalty: number;
}

interface OptimizationResult {
  logCarPenalty: number;
  logDriverPenalty: number;
  state: Evaluation;
  variance: VarianceComponents;
}

/**
 * Returns the largest connected component of drivers in the bipartite driver-car graph.
 * Drivers in separate components share no teammate or car-change bridge and cannot be compared.
 */
export function largestComponent(rows: Row[]): Set<string> {
  const links = new Map<string, Set<string>>();

  function connect(a: string, b: string): void {
    const neighbors = links.get(a);
    if (neighbors) neighbors.add(b);
    else links.set(a, new Set([b]));
  }

  // Prefix car keys with ':' so driver and car namespaces cannot collide.
  for (const { driver, car } of rows) {
    const carNode = `:${car}`;
    connect(driver, carNode);
    connect(carNode, driver);
  }

  const seen = new Set<string>();
  let largest = new Set<string>();
  for (const start of [...links.keys()].sort()) {
    if (seen.has(start)) continue;
    const group = new Set<string>();
    const queue = new Set<string>([start]);
    for (const node of queue) {
      seen.add(node);
      if (!node.startsWith(':')) group.add(node);
      for (const next of required(links.get(node))) queue.add(next);
    }
    if (group.size > largest.size) largest = group;
  }
  return largest;
}

function clampPenalty(value: number): number {
  return Math.max(-MAX_LOG_PENALTY, Math.min(MAX_LOG_PENALTY, value));
}

/** Zeroes out gradient components that point outside the active penalty box boundary. */
function projectedGradient(coord: number, gradient: number): number {
  if (coord >= MAX_LOG_PENALTY && gradient <= 0) return 0;
  if (coord <= -MAX_LOG_PENALTY && gradient >= 0) return 0;
  return gradient;
}

/** Standard Type-7 linear-interpolated quantile on a sorted ascending array. */
function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) throw new Error('Empty bootstrap sample');
  const position = p * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  const lowerValue = required(sorted.at(low));
  const upperValue = required(sorted.at(high));
  return lowerValue + (upperValue - lowerValue) * (position - low);
}

/**
 * Builds the normal equations and symbolic LDL^T fill-in once for a fixed (driver, car) design.
 * Ordering cars first, then drivers in debut order, then intercept keeps fill local to overlapping
 * careers and lets parametric bootstrap refits reuse the symbolic structure and buffers.
 */
function prepareDesign(input: Row[]) {
  const rows = [...input].sort((a, b) =>
    a.car < b.car
      ? -1
      : a.car > b.car
        ? 1
        : a.driver < b.driver
          ? -1
          : a.driver > b.driver
            ? 1
            : a.y - b.y,
  );
  const cars = [...new Set(rows.map((r) => r.car))];
  const drivers = [...new Set(rows.map((r) => r.driver))];
  const carCount = cars.length;
  const driverCount = drivers.length;
  const carIndex = new Map(cars.map((id, i) => [id, i]));
  const driverIndex = new Map(drivers.map((id, i) => [id, i + carCount]));
  const intercept = carCount + driverCount;
  const size = intercept + 1;
  const df = rows.length - 1;
  if (df <= 0) throw new Error('Need at least two observations to fit mixed model');

  const normalMatrix = new Float64Array(size * size);
  const observedRhs = new Float64Array(size);
  const rowCarIndices: number[] = [];
  const rowDriverIndices: number[] = [];
  const graph = Array.from({ length: size }, () => new Set<number>());
  let observedYy = 0;

  for (const { driver, car, y } of rows) {
    const cIdx = required(carIndex.get(car));
    const dIdx = required(driverIndex.get(driver));
    rowCarIndices.push(cIdx);
    rowDriverIndices.push(dIdx);
    const ids = [cIdx, dIdx, intercept];
    observedYy += y * y;
    for (const i of ids) {
      observedRhs.set([required(observedRhs.at(i)) + y], i);
      for (const j of ids) {
        normalMatrix[i * size + j]++;
        if (j > i) required(graph.at(i)).add(j);
      }
    }
  }

  // Symbolic elimination: eliminating node i connects all pairs (j, k) in its upper adjacency set.
  for (const neighbors of graph) {
    for (const j of neighbors) {
      for (const k of neighbors) {
        if (k > j) required(graph.at(j)).add(k);
      }
    }
  }
  const pattern = graph.map((set) => [...set].sort((a, b) => a - b));
  const work = new Float64Array(normalMatrix.length);
  const inverse = new Float64Array(normalMatrix.length);

  /**
   * Evaluates profiled -2 log restricted likelihood and its exact gradient wrt log-penalties
   * (x = log(sigma_e^2 / sigma_c^2), y = log(sigma_e^2 / sigma_d^2)).
   */
  function evaluate(
    logCarPenalty: number,
    logDriverPenalty: number,
    rhs: Float64Array,
    yy: number,
  ): Evaluation {
    const carPenalty = Math.exp(logCarPenalty);
    const driverPenalty = Math.exp(logDriverPenalty);
    work.set(normalMatrix);
    const effects = rhs.slice();
    // Matrix determinant lemma: log|H| + log|X' H^-1 X| = log|C| - n_c * x - n_d * y.
    let logDeterminant = -carCount * logCarPenalty - driverCount * logDriverPenalty;
    let residualSumSq = yy;

    // Sparse LDL^T factorization of C = W'W + diag(lambda_c I, lambda_d I, 0).
    for (let i = 0; i < size; i++) {
      const offset = i * size;
      if (i < intercept) {
        work[offset + i] += i < carCount ? carPenalty : driverPenalty;
      }
      const pivot = work[offset + i];
      logDeterminant += Math.log(pivot);
      const response = required(effects.at(i));
      // Schur complement identity: y' P y = y'y - r' C^-1 r = y'y - sum((L^-1 r)_i^2 / D_ii).
      residualSumSq -= (response * response) / pivot;
      const indices = required(pattern.at(i));
      for (const j of indices) {
        const multiplier = work[offset + j] / pivot;
        effects.set([required(effects.at(j)) - multiplier * response], j);
        for (const k of indices) {
          if (k >= j) work[j * size + k] -= multiplier * work[offset + k];
        }
        // Overwrite upper triangle with U_ij = L_ji after row i is finished updating row j.
        work[offset + j] = multiplier;
      }
      effects.set([response / pivot], i);
    }

    const noise = residualSumSq / df;
    if (!(noise > 0)) throw new Error('Non-positive residual variance in REML evaluation');

    // Back-substitution for BLUPs plus Takahashi selected inverse for diagonal traces (C^-1)_ii.
    let carGradient = -carCount;
    let driverGradient = -driverCount;
    for (let i = intercept; i >= 0; i--) {
      const offset = i * size;
      const indices = required(pattern.at(i));
      let effect = required(effects.at(i));
      for (const k of indices) {
        effect -= work[offset + k] * required(effects.at(k));
      }
      effects.set([effect], i);

      // Chordality of `pattern` ensures every (j, k) with j, k in pattern[i] was computed at rows > i.
      for (const j of indices) {
        let offDiag = 0;
        for (const k of indices) {
          offDiag -= work[offset + k] * inverse[j * size + k];
        }
        inverse[offset + j] = inverse[j * size + i] = offDiag;
      }

      let diagonal = 1 / work[offset + i];
      for (const k of indices) {
        diagonal -= work[offset + k] * inverse[offset + k];
      }
      inverse[offset + i] = diagonal;

      // Exact derivative of profiled -2 log REML wrt log(lambda_g):
      // d/dx [log|C| - n_g*x + df*log(rss/df)] = -n_g + lambda_g * sum_i ((C^-1)_ii + u_i^2 / sigma_e^2).
      if (i < carCount) {
        carGradient += carPenalty * (diagonal + (effect * effect) / noise);
      } else if (i < intercept) {
        driverGradient += driverPenalty * (diagonal + (effect * effect) / noise);
      }
    }

    return {
      loss: logDeterminant + df * Math.log(noise),
      carGradient,
      driverGradient,
      effects,
      noise,
      carPenalty,
      driverPenalty,
    };
  }

  /**
   * Solves C * v = e_target via the factored LDL^T in `work` to obtain exact posterior covariances
   * for each requested driver without relying on fill-in adjacency between non-adjacent drivers.
   */
  function solveDriverContrasts(contrasts: string[]): Map<string, Float64Array> {
    const columns = new Map<string, Float64Array>();
    for (const id of new Set(contrasts)) {
      const target = driverIndex.get(id);
      if (target === undefined) continue;
      const col = new Float64Array(size);
      col.set([1], target);

      // Forward solve L w = e_target; entries below `target` remain zero.
      for (let m = target; m <= intercept; m++) {
        const value = required(col.at(m));
        if (value === 0) continue;
        const offset = m * size;
        for (const k of required(pattern.at(m))) {
          col.set([required(col.at(k)) - work[offset + k] * value], k);
        }
      }

      // Diagonal solve D z = w.
      for (let m = target; m <= intercept; m++) {
        col.set([required(col.at(m)) / work[m * size + m]], m);
      }

      // Back solve U v = z over the driver+intercept block (upper-triangular U decouples from cars).
      for (let m = intercept; m >= carCount; m--) {
        const offset = m * size;
        let value = required(col.at(m));
        for (const k of required(pattern.at(m))) {
          value -= work[offset + k] * required(col.at(k));
        }
        col.set([value], m);
      }

      columns.set(id, col);
    }
    return columns;
  }

  /** Minimizes profiled -2 log REML over box-constrained log-penalties via projected inverse BFGS. */
  function optimize(
    rhs: Float64Array,
    yy: number,
    startX = 0,
    startY = 1,
  ): OptimizationResult {
    let x = clampPenalty(startX);
    let y = clampPenalty(startY);
    let state = evaluate(x, y, rhs, yy);
    let h00 = 2 / Math.max(1, carCount);
    let h11 = 2 / Math.max(1, driverCount);
    let h01 = 0;

    for (let iter = 0; iter < MAX_BFGS_ITERATIONS; iter++) {
      const a = state.carGradient;
      const b = state.driverGradient;
      const pgA = projectedGradient(x, a);
      const pgB = projectedGradient(y, b);
      if (Math.max(Math.abs(pgA), Math.abs(pgB)) < GRADIENT_TOLERANCE) break;

      let dx = -h00 * pgA - h01 * pgB;
      let dy = -h01 * pgA - h11 * pgB;
      if ((x >= MAX_LOG_PENALTY && dx > 0) || (x <= -MAX_LOG_PENALTY && dx < 0)) dx = 0;
      if ((y >= MAX_LOG_PENALTY && dy > 0) || (y <= -MAX_LOG_PENALTY && dy < 0)) dy = 0;

      // Fall back to projected steepest descent if the BFGS direction is not a descent direction.
      if (pgA * dx + pgB * dy >= 0) {
        dx = -pgA;
        dy = -pgB;
        h00 = 2 / Math.max(1, carCount);
        h11 = 2 / Math.max(1, driverCount);
        h01 = 0;
      }

      const scale = Math.max(1, Math.abs(dx) / 3, Math.abs(dy) / 3);
      dx /= scale;
      dy /= scale;

      let stepX = clampPenalty(x + dx) - x;
      let stepY = clampPenalty(y + dy) - y;
      let slope = a * stepX + b * stepY;
      if (slope >= 0) break;

      let next = evaluate(x + stepX, y + stepY, rhs, yy);
      while (
        next.loss > state.loss + 0.0001 * slope &&
        Math.max(Math.abs(stepX), Math.abs(stepY)) > 1e-9
      ) {
        stepX /= 2;
        stepY /= 2;
        slope /= 2;
        next = evaluate(x + stepX, y + stepY, rhs, yy);
      }

      // If BFGS line search stalled before convergence, reset Hessian and try steepest descent next.
      if (next.loss > state.loss && Math.max(Math.abs(stepX), Math.abs(stepY)) <= 1e-9) {
        h00 = 2 / Math.max(1, carCount);
        h11 = 2 / Math.max(1, driverCount);
        h01 = 0;
        continue;
      }

      const u = next.carGradient - a;
      const v = next.driverGradient - b;
      const curvature = stepX * u + stepY * v;
      if (curvature > 1e-14) {
        const p = h00 * u + h01 * v;
        const q = h01 * u + h11 * v;
        const factor = (1 + (u * p + v * q) / curvature) / curvature;
        h00 += factor * stepX * stepX - (2 * p * stepX) / curvature;
        h11 += factor * stepY * stepY - (2 * q * stepY) / curvature;
        h01 += factor * stepX * stepY - (p * stepY + q * stepX) / curvature;
      }

      x += stepX;
      y += stepY;
      state = next;
    }

    const finalPgA = projectedGradient(x, state.carGradient);
    const finalPgB = projectedGradient(y, state.driverGradient);
    if (
      !(state.noise > 0) ||
      Math.max(Math.abs(finalPgA), Math.abs(finalPgB)) > CONVERGENCE_TOLERANCE
    ) {
      throw new Error(
        `REML failed to converge: ${String(state.carGradient)},${String(state.driverGradient)}`,
      );
    }

    const carAtBoundary = x >= MAX_LOG_PENALTY && state.carGradient <= 0;
    const driverAtBoundary = y >= MAX_LOG_PENALTY && state.driverGradient <= 0;
    const car = carAtBoundary ? 0 : state.noise / state.carPenalty;
    const driver = driverAtBoundary ? 0 : state.noise / state.driverPenalty;
    const total = car + driver + state.noise;

    return {
      logCarPenalty: x,
      logDriverPenalty: y,
      state,
      variance: {
        car,
        driver,
        noise: state.noise,
        shares: {
          car: car / total,
          driver: driver / total,
          noise: state.noise / total,
        },
      },
    };
  }

  return {
    cars,
    drivers,
    carCount,
    driverCount,
    carIndex,
    driverIndex,
    intercept,
    size,
    rowCarIndices,
    rowDriverIndices,
    observedRhs,
    observedYy,
    inverse,
    optimize,
    solveDriverContrasts,
  };
}

/** Fits the crossed car + driver random-effects model via REML and returns BLUPs and SEs. */
export function fit(input: Row[], contrasts: string[] = []): FitResult {
  const design = prepareDesign(input);
  const solved = design.optimize(design.observedRhs, design.observedYy);
  const { effects, noise } = solved.state;
  const contrastColumns =
    contrasts.length > 0 ? design.solveDriverContrasts(contrasts) : new Map<string, Float64Array>();

  function estimate(index: number): EffectEstimate {
    return {
      skill: required(effects.at(index)),
      se: Math.sqrt(Math.max(0, noise * design.inverse[index * design.size + index])),
    };
  }

  return {
    variance: solved.variance,
    drivers: new Map(
      design.drivers.map((id) => [id, estimate(required(design.driverIndex.get(id)))]),
    ),
    cars: new Map(design.cars.map((id) => [id, estimate(required(design.carIndex.get(id)))])),
    covariance: (a: string, b: string): number => {
      const colB = contrastColumns.get(b);
      if (!colB || !contrastColumns.has(a)) {
        throw new Error('Enable driver contrasts when fitting');
      }
      const rowA = required(design.driverIndex.get(a));
      return noise * required(colB.at(rowA));
    },
  };
}

/**
 * Parametric bootstrap for variance shares on a fixed (driver, car) design.
 * Keeps the exact observed design, simulates car effects, driver effects, and residual noise from
 * the REML-fitted variances, refits REML on each replicate, and takes 5th/95th percentiles.
 */
export function bootstrapShares(
  input: Row[],
  options: { replicates: number; random: () => number },
): BootstrapSharesResult {
  const { replicates, random } = options;
  const design = prepareDesign(input);
  const observed = design.optimize(design.observedRhs, design.observedYy);
  const carSd = Math.sqrt(observed.variance.car);
  const driverSd = Math.sqrt(observed.variance.driver);
  const noiseSd = Math.sqrt(observed.variance.noise);

  // Clamp warm start inside the interior so boundary replicates never stall on a flat gradient.
  const warmX = Math.max(-4, Math.min(4, observed.logCarPenalty));
  const warmY = Math.max(-4, Math.min(4, observed.logDriverPenalty));

  const carSamples: number[] = [];
  const driverSamples: number[] = [];
  const noiseSamples: number[] = [];
  const simCars: number[] = [];
  const simDrivers: number[] = [];
  const simRhs = new Float64Array(design.size);

  for (let rep = 0; rep < replicates; rep++) {
    simCars.length = 0;
    for (let c = 0; c < design.carCount; c++) {
      simCars.push(carSd > 0 ? standardNormal(random) * carSd : 0);
    }
    simDrivers.length = 0;
    for (let d = 0; d < design.driverCount; d++) {
      simDrivers.push(driverSd > 0 ? standardNormal(random) * driverSd : 0);
    }

    simRhs.fill(0);
    let simYy = 0;
    for (let r = 0; r < design.rowCarIndices.length; r++) {
      const cIdx = required(design.rowCarIndices.at(r));
      const dIdx = required(design.rowDriverIndices.at(r));
      const y =
        required(simCars.at(cIdx)) +
        required(simDrivers.at(dIdx - design.carCount)) +
        standardNormal(random) * noiseSd;
      simYy += y * y;
      simRhs.set([required(simRhs.at(cIdx)) + y], cIdx);
      simRhs.set([required(simRhs.at(dIdx)) + y], dIdx);
      simRhs.set([required(simRhs.at(design.intercept)) + y], design.intercept);
    }

    const refit = design.optimize(simRhs, simYy, warmX, warmY);
    carSamples.push(refit.variance.shares.car);
    driverSamples.push(refit.variance.shares.driver);
    noiseSamples.push(refit.variance.shares.noise);
  }

  function interval(est: number, values: number[]): ShareInterval {
    values.sort((a, b) => a - b);
    return {
      est,
      lo: Math.max(0, quantile(values, 0.05)),
      hi: Math.min(1, quantile(values, 0.95)),
    };
  }

  return {
    variance: observed.variance,
    shares: {
      driver: interval(observed.variance.shares.driver, driverSamples),
      car: interval(observed.variance.shares.car, carSamples),
      noise: interval(observed.variance.shares.noise, noiseSamples),
    },
  };
}
