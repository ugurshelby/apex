/**
 * Zod schemas and TypeScript types for Phase 25 live timing (v2).
 *
 * Every upstream OpenF1 row passes through `parseValidRows` — malformed rows
 * are dropped and counted rather than throwing, so a partial schema drift
 * upstream never breaks the live timing response.
 */

import { z } from 'zod';

const isoTimestamp = z.iso.datetime({ offset: true });

// ── Upstream OpenF1 row schemas ──────────────────────────────────────────────

export const UpstreamSessionSchema = z.object({
  session_key: z.number().int().positive(),
  meeting_key: z.number().int().optional(),
  session_name: z.string().min(1).max(120),
  session_type: z.string().min(1).max(60),
  date_start: isoTimestamp,
  date_end: isoTimestamp,
  year: z.number().int(),
  circuit_key: z.number().int().optional(),
  circuit_short_name: z.string().min(1).max(120),
  country_name: z.string().max(120).optional(),
  location: z.string().max(120).optional(),
});

export const UpstreamDriverSchema = z.object({
  driver_number: z.number().int().positive(),
  name_acronym: z.string().min(1).max(10),
  full_name: z.string().min(1).max(120),
  team_name: z.string().min(1).max(120),
  team_colour: z.string().max(16).nullable().optional(),
});

export const UpstreamPositionSchema = z.object({
  driver_number: z.number().int().positive(),
  position: z.number().int().positive(),
  date: isoTimestamp,
});

export const UpstreamIntervalSchema = z.object({
  driver_number: z.number().int().positive(),
  gap_to_leader: z.union([z.number(), z.string().max(32)]).nullable().optional(),
  interval: z.union([z.number(), z.string().max(32)]).nullable().optional(),
  date: isoTimestamp,
});

export const UpstreamRaceControlSchema = z.object({
  date: isoTimestamp,
  lap_number: z.number().int().nullable().optional(),
  category: z.string().min(1).max(64),
  flag: z.string().max(40).nullable().optional(),
  message: z.string().min(1).max(500),
  scope: z.string().max(64).nullable().optional(),
});

export const UpstreamLapSchema = z.object({
  driver_number: z.number().int().positive(),
  lap_number: z.number().int().positive(),
  lap_duration: z.number().positive().nullable().optional(),
  date_start: isoTimestamp.nullable().optional(),
  is_pit_out_lap: z.boolean().nullable().optional(),
});

export const UpstreamStintSchema = z.object({
  driver_number: z.number().int().positive(),
  stint_number: z.number().int().positive(),
  lap_start: z.number().int().positive(),
  lap_end: z.number().int().positive().nullable().optional(),
  compound: z.string().max(32).nullable().optional(),
  tyre_age_at_start: z.number().int().nonnegative().nullable().optional(),
});

export const UpstreamPitSchema = z.object({
  driver_number: z.number().int().positive(),
  lap_number: z.number().int().positive(),
  date: isoTimestamp,
  pit_duration: z.number().nullable().optional(),
});

export const UpstreamWeatherSchema = z.object({
  date: isoTimestamp,
  air_temperature: z.number(),
  track_temperature: z.number(),
  rainfall: z.number(),
});

export function parseValidRows<T>(
  schema: z.ZodType<T>,
  rows: readonly unknown[],
  label: string,
  warn: (msg: string) => void = (m) => {
    console.warn(m);
  },
): { valid: T[]; dropped: number } {
  const valid: T[] = [];
  let dropped = 0;
  for (const row of rows) {
    const parsed = schema.safeParse(row);
    if (parsed.success) {
      valid.push(parsed.data);
    } else {
      dropped += 1;
    }
  }
  if (dropped > 0) {
    warn(`[live] dropped ${String(dropped)} malformed ${label} rows`);
  }
  return { valid, dropped };
}

// ── Public API v2 response schemas & types ───────────────────────────────────

export const LiveSessionTypeSchema = z.enum([
  'practice',
  'qualifying',
  'sprint_qualifying',
  'sprint',
  'race',
]);
export type LiveSessionType = z.infer<typeof LiveSessionTypeSchema>;

export const LiveSessionStatusSchema = z.enum([
  'pending',
  'running',
  'suspended',
  'finished',
]);
export type LiveSessionStatus = z.infer<typeof LiveSessionStatusSchema>;

export const TrackStatusCodeSchema = z.enum([
  'green',
  'yellow',
  'sc',
  'vsc',
  'red',
  'chequered',
]);
export type TrackStatusCode = z.infer<typeof TrackStatusCodeSchema>;

export const TyreCompoundSchema = z.enum([
  'SOFT',
  'MEDIUM',
  'HARD',
  'INTERMEDIATE',
  'WET',
]);
export type TyreCompound = z.infer<typeof TyreCompoundSchema>;

export const LiveMessageKindSchema = z.enum([
  'flag',
  'safety_car',
  'penalty',
  'incident',
  'drs',
  'other',
]);
export type LiveMessageKind = z.infer<typeof LiveMessageKindSchema>;

export const DegradedGroupSchema = z.enum([
  'position',
  'intervals',
  'race_control',
  'laps',
  'tyres',
  'weather',
  'budget',
  'redis',
]);
export type DegradedGroup = z.infer<typeof DegradedGroupSchema>;

export const LiveTyreSchema = z.object({
  compound: TyreCompoundSchema,
  ageLaps: z.number().int().nonnegative(),
  stops: z.number().int().nonnegative(),
});
export type LiveTyre = z.infer<typeof LiveTyreSchema>;

export const LiveTimingDriverRowV2Schema = z.object({
  position: z.number().int().positive(),
  driverNumber: z.number().int().positive(),
  code: z.string().min(1),
  fullName: z.string().min(1),
  teamName: z.string().min(1),
  teamColour: z.string().min(1),
  gapToLeader: z.string().nullable(),
  interval: z.string().nullable(),
  lastLap: z.string().optional(),
  bestLap: z.string().optional(),
  tyre: LiveTyreSchema.optional(),
  inPit: z.boolean().optional(),
  out: z.boolean().optional(),
});
export type LiveTimingDriverRowV2 = z.infer<typeof LiveTimingDriverRowV2Schema>;

export const LiveControlMessageSchema = z.object({
  at: z.string(),
  lap: z.number().int().optional(),
  kind: LiveMessageKindSchema,
  text: z.string(),
});
export type LiveControlMessage = z.infer<typeof LiveControlMessageSchema>;

export const LiveWeatherSchema = z.object({
  airC: z.number(),
  trackC: z.number(),
  rain: z.boolean(),
});
export type LiveWeather = z.infer<typeof LiveWeatherSchema>;

export const LiveFastestLapSchema = z.object({
  code: z.string(),
  time: z.string(),
  lap: z.number().int().positive(),
});
export type LiveFastestLap = z.infer<typeof LiveFastestLapSchema>;

export const LiveTimingV2ResponseSchema = z.object({
  v: z.literal(2),
  live: z.boolean(),
  restricted: z.boolean().optional(),
  sessionName: z.string().nullable(),
  circuitShortName: z.string().nullable(),
  updatedAt: z.string(),
  session: z.object({
    type: LiveSessionTypeSchema,
    lap: z.number().int().positive().optional(),
    totalLaps: z.number().int().positive().optional(),
    status: LiveSessionStatusSchema,
  }),
  track: z.object({
    status: TrackStatusCodeSchema,
    sinceLap: z.number().int().positive().optional(),
    since: z.string(),
  }),
  rows: z.array(LiveTimingDriverRowV2Schema),
  fastestLap: LiveFastestLapSchema.optional(),
  messages: z.array(LiveControlMessageSchema),
  weather: LiveWeatherSchema.optional(),
  degraded: z.array(DegradedGroupSchema),
});

export type LiveTimingV2Response = z.infer<typeof LiveTimingV2ResponseSchema>;
