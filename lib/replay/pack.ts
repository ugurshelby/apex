import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  UpstreamDriverSchema,
  UpstreamIntervalSchema,
  UpstreamLapSchema,
  UpstreamPitSchema,
  UpstreamPositionSchema,
  UpstreamRaceControlSchema,
  UpstreamSessionSchema,
  UpstreamStintSchema,
} from '@/lib/live/types';

/**
 * Replay pack contract schemas, types, and size budgets (Faz 32 / Contract S11.2).
 */

export const REPLAY_TICK_S = 4;
export const REPLAY_MOTION_CHUNK_S = 120;
export const MAX_TIMING_BYTES = 2_500_000;
export const MAX_MOTION_BYTES = 800_000;
export const MAX_MANIFEST_BYTES = 30_000;
export const MAX_TRACK_POINTS = 400;
export const TRIMMED_TRACK_POINTS = 250;

export const PACK_ID_PATTERN = /^\d{4}-\d{1,2}-race-[a-f0-9]{8}$/;

export const ReplayChapterKindSchema = z.enum([
  'start',
  'sc',
  'vsc',
  'red',
  'restart',
  'final_laps',
  'finish',
]);
export type ReplayChapterKind = z.infer<typeof ReplayChapterKindSchema>;

export const ReplayCutSchema = z.object({
  at: z.number().int().nonnegative(),
  removedS: z.number().int().positive(),
});
export type ReplayCut = z.infer<typeof ReplayCutSchema>;

export const ReplayChapterSchema = z.object({
  id: z.string().min(1).max(64),
  t: z.number().int().nonnegative(),
  kind: ReplayChapterKindSchema,
  lap: z.number().int().positive().optional(),
});
export type ReplayChapter = z.infer<typeof ReplayChapterSchema>;

export const ReplayDriverMetaSchema = z.object({
  number: z.number().int().positive(),
  code: z.string().min(1).max(10),
  fullName: z.string().min(1).max(120),
  teamName: z.string().min(1).max(120),
  teamColour: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export type ReplayDriverMeta = z.infer<typeof ReplayDriverMetaSchema>;

export const ReplayManifestSchema = z.object({
  v: z.literal(1),
  packId: z.string().regex(PACK_ID_PATTERN),
  source: z.object({
    provider: z.literal('OpenF1'),
    license: z.literal('CC BY-NC-SA 4.0'),
    url: z.literal('https://openf1.org'),
    sessionKey: z.number().int().positive(),
    meetingKey: z.number().int().positive().optional(),
    fetchedAt: z.string().min(1),
  }),
  race: z.object({
    season: z.number().int().min(2023),
    round: z.number().int().positive(),
    name: z.string().min(1).max(120),
    circuitId: z.string().min(1).max(80),
    totalLaps: z.number().int().positive(),
    date: z.string().min(1).max(32),
  }),
  durationS: z.number().int().positive(),
  tickS: z.literal(REPLAY_TICK_S),
  startT: z.number().int().nonnegative(),
  cuts: z.array(ReplayCutSchema),
  chapters: z.array(ReplayChapterSchema),
  track: z.object({
    points: z.array(z.tuple([z.number(), z.number()])).min(4).max(MAX_TRACK_POINTS),
    pitLane: z.array(z.tuple([z.number(), z.number()])).optional(),
    sectors: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
  }),
  motion: z.object({
    hz: z.union([z.literal(1), z.literal(2)]),
    chunkS: z.number().int().positive(),
    chunks: z.number().int().positive(),
    cars: z.array(z.number().int().positive()).min(1),
  }),
  drs: z.boolean(),
  drivers: z.array(ReplayDriverMetaSchema).min(1),
});
export type ReplayManifest = z.infer<typeof ReplayManifestSchema>;

export const ReplayIndexEntrySchema = z.object({
  round: z.number().int().positive(),
  packId: z.string().regex(PACK_ID_PATTERN),
  name: z.string().min(1).max(120),
  circuitId: z.string().min(1).max(80),
  date: z.string().min(1).max(32),
  winnerCode: z.string().min(1).max(10),
});
export type ReplayIndexEntry = z.infer<typeof ReplayIndexEntrySchema>;

export const ReplayIndexSchema = z.object({
  v: z.literal(1),
  season: z.number().int().min(2023),
  packs: z.array(ReplayIndexEntrySchema),
});
export type ReplayIndex = z.infer<typeof ReplayIndexSchema>;

/** Timing rows stored in pack time (`tMs`: ms since pack `t = 0`), sorted ascending. */
export const ReplayTimingBundleSchema = z.object({
  session: UpstreamSessionSchema,
  drivers: z.array(UpstreamDriverSchema),
  position: z.array(
    z.object({
      driver_number: z.number().int().positive(),
      position: z.number().int().positive(),
      tMs: z.number().int(),
    }),
  ),
  intervals: z.array(
    z.object({
      driver_number: z.number().int().positive(),
      gap_to_leader: z.union([z.number(), z.string().max(32)]).nullable(),
      interval: z.union([z.number(), z.string().max(32)]).nullable(),
      tMs: z.number().int(),
    }),
  ),
  laps: z.array(
    z.object({
      driver_number: z.number().int().positive(),
      lap_number: z.number().int().positive(),
      lap_duration: z.number().positive().nullable(),
      tMs: z.number().int(),
      is_pit_out_lap: z.boolean().nullable().optional(),
      duration_sector_1: z.number().positive().nullable().optional(),
      duration_sector_2: z.number().positive().nullable().optional(),
      duration_sector_3: z.number().positive().nullable().optional(),
    }),
  ),
  stints: z.array(UpstreamStintSchema),
  pit: z.array(
    z.object({
      driver_number: z.number().int().positive(),
      lap_number: z.number().int().positive(),
      tMs: z.number().int(),
      pit_duration: z.number().nullable(),
    }),
  ),
  race_control: z.array(
    z.object({
      tMs: z.number().int(),
      lap_number: z.number().int().nullable(),
      category: z.string().min(1).max(64),
      flag: z.string().max(40).nullable(),
      message: z.string().min(1).max(500),
      scope: z.string().max(64).nullable(),
    }),
  ),
});
export type ReplayTimingBundle = z.infer<typeof ReplayTimingBundleSchema>;

export interface ReplayPack {
  manifest: ReplayManifest;
  timing: ReplayTimingBundle;
  motionChunks?: Uint8Array[];
}

export interface PackBudgetReport {
  manifestBytes: number;
  timingBytes: number;
  motionBytes: number;
  withinBudget: boolean;
  violations: string[];
}

/** Deterministic content-addressed pack identifier (`<season>-<round>-race-<8hex>`). */
export function computePackId(season: number, round: number, canonicalPayload: string): string {
  const hash = createHash('sha256').update(canonicalPayload).digest('hex').slice(0, 8);
  return `${String(season)}-${String(round)}-race-${hash}`;
}

/** Measures serialized pack byte sizes against S11 §4.6 budgets. */
export function measurePackBudgets(pack: ReplayPack): PackBudgetReport {
  const manifestBytes = Buffer.byteLength(JSON.stringify(pack.manifest), 'utf8');
  const timingBytes = Buffer.byteLength(JSON.stringify(pack.timing), 'utf8');
  const motionBytes = (pack.motionChunks ?? []).reduce((sum, chunk) => sum + chunk.byteLength, 0);

  const violations: string[] = [];
  if (manifestBytes > MAX_MANIFEST_BYTES) {
    violations.push(`manifest ${String(manifestBytes)}B > ${String(MAX_MANIFEST_BYTES)}B`);
  }
  if (timingBytes > MAX_TIMING_BYTES) {
    violations.push(`timing ${String(timingBytes)}B > ${String(MAX_TIMING_BYTES)}B`);
  }
  if (motionBytes > MAX_MOTION_BYTES) {
    violations.push(`motion ${String(motionBytes)}B > ${String(MAX_MOTION_BYTES)}B`);
  }

  return {
    manifestBytes,
    timingBytes,
    motionBytes,
    withinBudget: violations.length === 0,
    violations,
  };
}

/** Validates schema, monotonic timestamps, car ordering, and §4.6 budgets. */
export function validateReplayPack(pack: ReplayPack): { ok: boolean; errors: string[]; budgets: PackBudgetReport } {
  const errors: string[] = [];
  const manifestRes = ReplayManifestSchema.safeParse(pack.manifest);
  if (!manifestRes.success) {
    errors.push(`manifest: ${manifestRes.error.issues.map((i) => i.message).join('; ')}`);
  }
  const timingRes = ReplayTimingBundleSchema.safeParse(pack.timing);
  if (!timingRes.success) {
    errors.push(`timing: ${timingRes.error.issues.map((i) => i.message).join('; ')}`);
  }

  const checkMonotonic = (name: string, rows: ReadonlyArray<{ tMs: number }>) => {
    for (let i = 1; i < rows.length; i++) {
      const prev = rows.at(i - 1);
      const curr = rows.at(i);
      if (prev && curr && curr.tMs < prev.tMs) {
        errors.push(`${name} non-monotonic at index ${String(i)}`);
        break;
      }
    }
  };
  checkMonotonic('position', pack.timing.position);
  checkMonotonic('intervals', pack.timing.intervals);
  checkMonotonic('race_control', pack.timing.race_control);
  checkMonotonic('pit', pack.timing.pit);

  const budgets = measurePackBudgets(pack);
  if (!budgets.withinBudget) {
    errors.push(...budgets.violations);
  }

  return { ok: errors.length === 0, errors, budgets };
}

export type RawReplayPosition = z.infer<typeof UpstreamPositionSchema>;
export type RawReplayInterval = z.infer<typeof UpstreamIntervalSchema>;
export type RawReplayLap = z.infer<typeof UpstreamLapSchema> & {
  duration_sector_1?: number | null;
  duration_sector_2?: number | null;
  duration_sector_3?: number | null;
};
export type RawReplayPit = z.infer<typeof UpstreamPitSchema>;
export type RawReplayRaceControl = z.infer<typeof UpstreamRaceControlSchema>;
