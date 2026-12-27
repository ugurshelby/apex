import { expirePageSoon } from '@/lib/cache/pageCache';
import { getBuiltinMexicoIndexEntry } from './builtinFixture';
import { ReplayIndexSchema, type ReplayIndex, type ReplayIndexEntry } from './pack';

/**
 * Public Replay Index reader (Faz 32 / Contract S11.2 §4.1).
 *
 * Reads `replay/index.json` from Supabase Storage CDN with short ISR cache,
 * validates against `ReplayIndexSchema`, and merges the built-in verified
 * Mexico City 2026 pack when season matches and Storage has no entry yet.
 * Never throws: degrades cleanly to an empty index on outage.
 */

export const REPLAY_BUCKET = 'replay';
const INDEX_FETCH_TIMEOUT_MS = 3_500;
const INDEX_MAX_AGE_S = 86_400;

function replayPublicOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const SAFE_OBJECT_PATH_RE = /^[a-zA-Z0-9._/-]+$/;

export function replayObjectPublicUrl(objectPath: string): string | null {
  const origin = replayPublicOrigin();
  if (!origin) return null;
  const clean = objectPath.replace(/^\/+/, '');
  if (
    clean.length === 0 ||
    !SAFE_OBJECT_PATH_RE.test(clean) ||
    clean.includes('..') ||
    clean.includes('//')
  ) {
    return null;
  }
  const prefix = `/storage/v1/object/public/${REPLAY_BUCKET}/`;
  try {
    const resolved = new URL(`${prefix}${clean}`, origin);
    if (resolved.origin !== origin || !resolved.pathname.startsWith(prefix)) {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

/**
 * Published packs of a season. `maxAge` (seconds) also caps the lifetime of the page that calls this, so only
 * the live surface asks for a short one.
 */
export async function getReplayIndex(season: number, maxAge: number = INDEX_MAX_AGE_S): Promise<ReplayIndex> {
  const fallbackPacks: ReplayIndexEntry[] = [];
  const builtin = getBuiltinMexicoIndexEntry();
  if (season === 2026) {
    fallbackPacks.push(builtin);
  }

  const indexUrl = replayObjectPublicUrl('index.json');
  if (!indexUrl) {
    return { v: 1, season, packs: fallbackPacks };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort();
  }, INDEX_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(indexUrl, {
      signal: ctrl.signal,
      next: { revalidate: maxAge },
      redirect: 'error',
    });
    if (!res.ok) {
      // 4xx means no index has been published, which is a normal state.
      if (res.status >= 500) await expirePageSoon();
      return { v: 1, season, packs: fallbackPacks };
    }
    const raw: unknown = await res.json();
    const parsed = ReplayIndexSchema.safeParse(raw);
    if (!parsed.success || parsed.data.season !== season) {
      return { v: 1, season, packs: fallbackPacks };
    }

    // Merge built-in pack if not already represented by round.
    const byRound = new Map<number, ReplayIndexEntry>();
    for (const p of parsed.data.packs) {
      byRound.set(p.round, p);
    }
    for (const fb of fallbackPacks) {
      if (!byRound.has(fb.round)) byRound.set(fb.round, fb);
    }
    const merged = [...byRound.values()].sort((a, b) => a.round - b.round);
    return { v: 1, season, packs: merged };
  } catch {
    // Fail soft on Storage/network outage: callers render fallback or built-in pack cleanly.
    await expirePageSoon();
    return { v: 1, season, packs: fallbackPacks };
  } finally {
    clearTimeout(timer);
  }
}

export async function getReplayEntryByRound(
  season: number,
  round: number,
): Promise<ReplayIndexEntry | null> {
  const index = await getReplayIndex(season);
  return index.packs.find((p) => p.round === round) ?? null;
}

export async function getReplayEntryByCircuit(
  season: number,
  circuitId: string,
): Promise<ReplayIndexEntry | null> {
  const index = await getReplayIndex(season);
  const needle = circuitId.trim().toLowerCase();
  return index.packs.find((p) => p.circuitId.toLowerCase() === needle) ?? null;
}
