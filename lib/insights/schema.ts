import { z } from 'zod';

const count = z.number().int().nonnegative();
const probability = z.number().min(0).max(1);
const interval = z.object({ est: probability, lo: probability, hi: probability });
const identity = {
  id: z.string(),
  name: z.string(),
  skill: z.number(),
  se: z.number().nonnegative(),
};
const scores = z.object({
  accuracy: probability,
  brier: probability,
  logLoss: z.number().nonnegative(),
});
const seasons = z.tuple([count, count]);
const boundaryNote = z.object({
  decade: count,
  share: z.enum(['driver', 'car', 'noise']),
  reason: z.string(),
});

export const driverCarSchema = z.object({
  meta: z.object({
    source: z.string(),
    licence: z.string(),
    release: z.string(),
    inputSha256: z.string().regex(/^[0-9a-f]{64}$/),
    modelVersion: z.string(),
    seed: count,
    seasons,
    races: count,
    observations: count,
    results: count,
    excluded: z.object({ notClassified: count, sharedDrive: count, indy500: count }),
    entrantResolved: count,
    entrantAmbiguous: count,
    entrantMissing: count,
    drivers: count,
    cars: count,
    largestComponentDrivers: count,
    limits: z.array(z.string()),
    bootstrap: count,
    draws: count,
    boundaryNotes: z.array(boundaryNote).optional(),
  }),
  variance: z.object({
    driver: z.number().nonnegative(),
    car: z.number().nonnegative(),
    noise: z.number().positive(),
    shares: z.object({ driver: probability, car: probability, noise: probability }),
  }),
  eras: z.array(
    z.object({
      decade: count,
      partial: z.boolean(),
      observations: count,
      constructorSeasons: count,
      multiEntrantConstructors: count,
      shares: z.object({ driver: interval, car: interval, noise: interval }),
    }),
  ),
  drivers: z.array(
    z.object({
      ...identity,
      countryId: z.string().optional(),
      from: count,
      to: count,
      starts: count,
      wins: count,
      lo: z.number(),
      hi: z.number(),
      rank: count.nullable(),
      current: z.boolean(),
    }),
  ),
  current: z.array(z.object({ ...identity, pBest: probability })),
  cars: z.array(
    z.object({
      constructorId: z.string(),
      name: z.string(),
      entrantId: z.string().nullable(),
      entrantName: z.string().nullable(),
      season: count,
      effect: z.number(),
      se: z.number().nonnegative(),
    }),
  ),
  validation: z.object({
    seasons,
    n: count,
    model: scores,
    rawAverage: scores,
    careerWins: scores,
    coin: scores,
    calibration: z.array(
      z.object({
        pLow: probability,
        pHigh: probability,
        n: count,
        predicted: probability,
        observed: probability,
      }),
    ),
  }),
  teammates: z.array(z.tuple([count, count, count, z.string(), count])),
});

export type DriverCar = z.infer<typeof driverCarSchema>;
export type Edge = DriverCar['teammates'][number];
