/** Abramowitz & Stegun 7.1.26 approximation of the standard normal CDF (error < 7.5e-8). */
export function normalCdf(x: number): number {
  if (x === 0) return 0.5;
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail =
    (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - tail : tail;
}

export interface DriverEstimate {
  skill: number;
  se: number;
}

/**
 * Probability that driver `a` finishes ahead of driver `b` in one race in equal cars.
 * Browser data stores only marginal SEs, so `covariance` defaults to 0 as an approximation.
 */
export function duelProbability(
  a: DriverEstimate,
  b: DriverEstimate,
  noiseVar: number,
  covariance = 0,
): number {
  if (a.skill === b.skill) return 0.5;
  // Two independent race-day noise terms plus the posterior variance of the skill difference.
  const totalVar = 2 * noiseVar + a.se ** 2 + b.se ** 2 - 2 * covariance;
  return normalCdf((a.skill - b.skill) / Math.sqrt(totalVar));
}

/** Seeded Mulberry32 PRNG returning uniform draws in [0, 1). */
export function randomStream(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal draw via Box-Muller; `1 - u` stays strictly positive on [0, 1). */
export function standardNormal(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}
