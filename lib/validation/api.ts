import { CURRENT_SEASON, F1_SEASON_MIN } from '@/lib/f1Calendar';
import { z } from 'zod';
import { isMediaEntityType, MEDIA_KEY_PATTERN, MEDIA_MAX_KEYS_PER_REQUEST } from '@/lib/media/keys';
import type { MediaEntityType } from '@/lib/media/types';

/**
 * Zod schemas for the public API routes' input. Each one mirrors the rule the
 * route enforced by hand before (same allowed values, patterns and lengths), so
 * a route answers the same status and body for the same input.
 */

// ── GET /api/f1-season ──────────────────────────────────────────────────────

/**
 * Allowed `path` shapes (Jolpica F1 endpoints we actually use):
 *   {year}
 *   {year}/driverStandings
 *   {year}/constructorStandings
 *   {year}/{round}/results
 *   {year}/{round}/qualifying
 *   {year}/{round}/sprint
 *   {year}/{round}/pitstops
 * Trailing `.json` is optional. Anything else is rejected.
 */
export const F1_SEASON_PATH_WHITELIST =
  /^\d{4}(?:\/(?:driverStandings|constructorStandings)|\/\d{1,2}\/(?:results|qualifying|sprint|pitstops))?(?:\.json)?$/;

/**
 * Only `path` is allowed (strict: any other key is an `unrecognized_keys`
 * issue). The value is trimmed and loses leading slashes before the whitelist.
 */
export const f1SeasonQuery = z.strictObject({
  path: z
    .string()
    .transform((raw) => raw.trim().replace(/^\/+/, ''))
    .pipe(z.string().regex(F1_SEASON_PATH_WHITELIST))
    .refine(path => {
      const season = Number(path.slice(0, 4));
      return season >= F1_SEASON_MIN && season <= CURRENT_SEASON;
    }),
});

export type F1SeasonQuery = z.infer<typeof f1SeasonQuery>;

/** True when the failure includes a query key other than the allowed ones. */
export function hasUnknownKeys(error: z.ZodError): boolean {
  return error.issues.some((issue) => issue.code === 'unrecognized_keys');
}

/**
 * Query params as a plain object for a schema. A repeated key keeps its first
 * value, the same one `URLSearchParams.get` returns.
 */
export function searchParamsToObject(params: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of params) {
    if (!Object.hasOwn(out, key)) out[key] = value;
  }
  return out;
}

// ── GET /api/media ──────────────────────────────────────────────────────────

/**
 * Comma-separated keys: trimmed, lowercased, empties dropped, then every key
 * must match MEDIA_KEY_PATTERN (1..MEDIA_MAX_KEYS_PER_REQUEST of them) and the
 * list is de-duplicated. One bad key fails the whole list, never a partial result.
 */
const mediaKeyList = z
  .string()
  .transform((raw) =>
    raw
      .split(',')
      .map((key) => key.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().regex(MEDIA_KEY_PATTERN)).min(1).max(MEDIA_MAX_KEYS_PER_REQUEST))
  .transform((keys) => Array.from(new Set(keys)));

export const mediaQuery = z.object({
  type: z.custom<MediaEntityType>((value) => isMediaEntityType(value)),
  keys: mediaKeyList,
});

export type MediaQuery = z.infer<typeof mediaQuery>;

// ── GET /api/live-timing?pack=...&t=... / &chunk=... ────────────────────────

export const REPLAY_PACK_ID_RE = /^\d{4}-\d{1,2}-race-[a-f0-9]{8}$/;

export const liveTimingReplayQuery = z.strictObject({
  pack: z.string().regex(REPLAY_PACK_ID_RE),
  t: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,4})$/)
    .transform((v) => Number(v))
    .refine((n) => Number.isSafeInteger(n) && n >= 0 && n <= 86_400),
});

export type LiveTimingReplayQuery = z.infer<typeof liveTimingReplayQuery>;

export const liveTimingMotionQuery = z.strictObject({
  pack: z.string().regex(REPLAY_PACK_ID_RE),
  chunk: z
    .string()
    .regex(/^(?:0|[1-9]\d?)$/)
    .transform((v) => Number(v))
    .refine((n) => Number.isSafeInteger(n) && n >= 0 && n <= 99),
});

export type LiveTimingMotionQuery = z.infer<typeof liveTimingMotionQuery>;
