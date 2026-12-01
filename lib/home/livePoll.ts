/**
 * Poll pacing for the live timing tracker (Faz 25.4).
 *
 * - Healthy active session: 5 s (matches /api/live-timing s-maxage=4 CDN cache).
 * - Hidden browser tab: `null` (pauses polling completely; visibilitychange fires
 *   an immediate poll on return).
 * - OpenF1 401 live-session lock: 60 s.
 * - Consecutive failures: exponential backoff 10s → 20s → 40s → 80s → 120s.
 */

export const POLL_INTERVAL_MS = 5_000;
/** OpenF1 locks unauthenticated access for the whole session; re-check once a minute. */
export const RESTRICTED_POLL_MS = 60_000;
/** Failed polls back off exponentially, capped at 2 minutes. */
export const MAX_BACKOFF_MS = 120_000;

export function nextPollDelay(state: {
  failures: number;
  restricted: boolean;
  hidden?: boolean;
}): number | null {
  if (state.hidden) return null;
  if (state.restricted) return RESTRICTED_POLL_MS;
  if (state.failures === 0) return POLL_INTERVAL_MS;
  return Math.min(MAX_BACKOFF_MS, POLL_INTERVAL_MS * 2 ** state.failures);
}
