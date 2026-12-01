/**
 * Reusable OpenF1 historical data downloader (no credentials required).
 * Shared by Phase 25 live fixture recording (`scripts/record-live-fixture.ts`)
 * and Phase 32 replay pack builder (M1).
 *
 * Respects OpenF1 free-tier rate limits (3 req/s, 30 req/min) via a conservative
 * per-request floor and exponential backoff on 429/5xx.
 */

export const OPENF1_HISTORY_BASE = 'https://api.openf1.org/v1';

const DEFAULT_MIN_INTERVAL_MS = 450; // ~2.2 req/s, well under 3 req/s
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_RETRIES = 4;

let lastFetchAt = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface HistoryFetchOptions {
  /** Extra raw query string fragments such as `date>2026-11-01T20:05:00Z`. */
  rawQueries?: readonly string[];
  minIntervalMs?: number;
  timeoutMs?: number;
}

/**
 * Build an OpenF1 query URL preserving raw comparison operators like `date>` and `date<`
 * without percent-encoding `>` / `<` (OpenF1 expects literal comparison operators).
 */
export function buildOpenF1HistoryUrl(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  rawQueries: readonly string[] = [],
): string {
  const clean = endpoint.replace(/^\/+/, '');
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  for (const raw of rawQueries) {
    if (raw.length > 0) parts.push(raw);
  }
  return `${OPENF1_HISTORY_BASE}/${clean}${parts.length > 0 ? `?${parts.join('&')}` : ''}`;
}

/**
 * Fetch a historical OpenF1 endpoint as a JSON array.
 * Returns `[]` on 404 (no rows for that filter).
 */
export async function fetchOpenF1History<T>(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  options: HistoryFetchOptions = {},
): Promise<T[]> {
  const minInterval = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const url = buildOpenF1HistoryUrl(endpoint, params, options.rawQueries);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const now = Date.now();
    const wait = Math.max(0, minInterval - (now - lastFetchAt));
    if (wait > 0) await sleep(wait);
    lastFetchAt = Date.now();

    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      ctrl.abort();
    }, timeoutMs);
    let res: Response;
    try {
      res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'apex-f1-history/1.0',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (attempt === MAX_RETRIES) {
        throw new Error(`OpenF1 history network error (${endpoint}): ${String(err)}`);
      }
      await sleep(1_000 * 2 ** attempt);
      continue;
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 404) return [];

    if (res.status === 401) {
      throw new Error(
        `OpenF1 returned 401 for ${endpoint} — a live session may be in progress (±30m window). Retry outside a live session.`,
      );
    }

    if (res.status === 429 || res.status >= 500) {
      const backoff = 1_500 * 2 ** attempt;
      await sleep(backoff);
      continue;
    }

    if (!res.ok) {
      throw new Error(`OpenF1 history HTTP ${String(res.status)} for ${endpoint}`);
    }

    const body: unknown = await res.json();
    return Array.isArray(body) ? (body as T[]) : [];
  }

  throw new Error(`OpenF1 history exhausted retries for ${endpoint}`);
}

/**
 * Probe whether OpenF1's `date>` / `date_start>` comparison operators actually
 * filter rows server-side on a historical session.
 */
export async function probeIncrementalFilter(
  endpoint: 'race_control' | 'laps',
  sessionKey: number,
  field: 'date' | 'date_start',
  cutoffIso: string,
): Promise<{ supported: boolean; totalCount: number; filteredCount: number }> {
  const all = await fetchOpenF1History<Record<string, unknown>>(endpoint, {
    session_key: sessionKey,
  });
  const filtered = await fetchOpenF1History<Record<string, unknown>>(
    endpoint,
    { session_key: sessionKey },
    { rawQueries: [`${field}>${cutoffIso}`] },
  );
  const cutoffMs = Date.parse(cutoffIso);
  const allStrictlyAfter = filtered.every((row) => {
    const raw = field === 'date' ? row.date : row.date_start;
    return typeof raw === 'string' && Date.parse(raw) > cutoffMs;
  });
  return {
    supported: filtered.length > 0 && filtered.length < all.length && allStrictlyAfter,
    totalCount: all.length,
    filteredCount: filtered.length,
  };
}
