import { getSupabaseAdmin } from '@/lib/supabase';
import { getBuiltinMexicoReplayPack } from './builtinFixture';
import { REPLAY_BUCKET, replayObjectPublicUrl } from './index';
import {
  PACK_ID_PATTERN,
  ReplayManifestSchema,
  ReplayTimingBundleSchema,
  type ReplayIndex,
  type ReplayManifest,
  type ReplayPack,
} from './pack';
import { replayStateAt, type LiveStateV3 } from './stateAt';

/**
 * Replay pack Storage uploader, CDN loader, and bounded in-memory LRU cache
 * (Faz 32 / Contract S11.2 & S11.3).
 *
 * - Writes use server-side `service_role` with retry (3 attempts, skip 4xx).
 * - Pack files get `cacheControl: '31536000'` (content-addressed immutable);
 *   `index.json` gets `cacheControl: '60'`.
 * - Warm instances keep at most 3 packs and 64 computed frames per pack.
 */

const MAX_CACHED_PACKS = 3;
const MAX_CACHED_FRAMES_PER_PACK = 64;
const PACK_FETCH_TIMEOUT_MS = 5_000;

interface UploadBucketLike {
  upload(
    path: string,
    body: Uint8Array | Buffer,
    options: { contentType: string; cacheControl: string; upsert: boolean },
  ): Promise<{ error: { message?: string; status?: number; statusCode?: string | number } | null }>;
}

export async function uploadReplayObjectWithRetry(
  bucket: UploadBucketLike,
  objectPath: string,
  body: Uint8Array,
  contentType: 'application/json' | 'application/octet-stream',
  cacheControl: string,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<void> {
  const attempts = 3;
  for (let i = 1; i <= attempts; i++) {
    const { error } = await bucket.upload(objectPath, body, {
      contentType,
      cacheControl,
      upsert: true,
    });
    if (!error) return;
    const status = Number(error.status ?? error.statusCode);
    const clientError = Number.isFinite(status) && status >= 400 && status < 500;
    if (clientError || i === attempts) {
      throw new Error(
        `replay upload ${objectPath}: ${error.message ?? 'unknown error'}${Number.isFinite(status) ? ` (HTTP ${String(status)})` : ''}`,
      );
    }
    await sleep(1_000 * i);
  }
}

export async function uploadReplayPack(pack: ReplayPack): Promise<void> {
  const db = getSupabaseAdmin();
  const bucket = db.storage.from(REPLAY_BUCKET) as unknown as UploadBucketLike;
  const prefix = pack.manifest.packId;

  const manifestBuf = Buffer.from(JSON.stringify(pack.manifest), 'utf8');
  await uploadReplayObjectWithRetry(
    bucket,
    `${prefix}/manifest.json`,
    manifestBuf,
    'application/json',
    '31536000',
  );

  const timingBuf = Buffer.from(JSON.stringify(pack.timing), 'utf8');
  await uploadReplayObjectWithRetry(
    bucket,
    `${prefix}/timing/bundle.json`,
    timingBuf,
    'application/json',
    '31536000',
  );

  const chunks = pack.motionChunks ?? [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks.at(i);
    if (!chunk) continue;
    const idx = String(i).padStart(2, '0');
    await uploadReplayObjectWithRetry(
      bucket,
      `${prefix}/motion-${idx}.bin`,
      chunk,
      'application/octet-stream',
      '31536000',
    );
  }
}

export async function uploadReplayIndex(index: ReplayIndex): Promise<void> {
  const db = getSupabaseAdmin();
  const bucket = db.storage.from(REPLAY_BUCKET) as unknown as UploadBucketLike;
  const buf = Buffer.from(JSON.stringify(index), 'utf8');
  await uploadReplayObjectWithRetry(bucket, 'index.json', buf, 'application/json', '60');
}

// ── Bounded in-memory LRU caches ─────────────────────────────────────────────

const packCache = new Map<string, ReplayPack>();
const frameCache = new Map<string, Map<number, LiveStateV3>>();

function touchPackLru(packId: string, pack: ReplayPack): void {
  if (packCache.has(packId)) packCache.delete(packId);
  packCache.set(packId, pack);
  if (packCache.size > MAX_CACHED_PACKS) {
    const oldest = packCache.keys().next().value;
    if (oldest !== undefined) {
      packCache.delete(oldest);
      frameCache.delete(oldest);
    }
  }
}

async function fetchJsonWithTimeout(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort();
  }, PACK_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'force-cache', redirect: 'error' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Loads a validated ReplayPack (built-in Mexico 2026 or Supabase Storage CDN). */
export async function loadReplayPack(packId: string): Promise<ReplayPack | null> {
  if (!PACK_ID_PATTERN.test(packId)) return null;

  const cached = packCache.get(packId);
  if (cached) {
    touchPackLru(packId, cached);
    return cached;
  }

  const builtin = getBuiltinMexicoReplayPack();
  if (builtin.manifest.packId === packId) {
    touchPackLru(packId, builtin);
    return builtin;
  }

  const manifestUrl = replayObjectPublicUrl(`${packId}/manifest.json`);
  const timingUrl = replayObjectPublicUrl(`${packId}/timing/bundle.json`);
  if (!manifestUrl || !timingUrl) return null;

  const [rawManifest, rawTiming] = await Promise.all([
    fetchJsonWithTimeout(manifestUrl),
    fetchJsonWithTimeout(timingUrl),
  ]);
  const parsedManifest = ReplayManifestSchema.safeParse(rawManifest);
  const parsedTiming = ReplayTimingBundleSchema.safeParse(rawTiming);
  if (!parsedManifest.success || !parsedTiming.success) return null;
  if (parsedManifest.data.packId !== packId) return null;

  const pack: ReplayPack = {
    manifest: parsedManifest.data,
    timing: parsedTiming.data,
  };
  touchPackLru(packId, pack);
  return pack;
}

/** Loads only the manifest (for SSR page shell and client bootstrap). */
export async function loadReplayManifest(packId: string): Promise<ReplayManifest | null> {
  if (!PACK_ID_PATTERN.test(packId)) return null;
  const cached = packCache.get(packId);
  if (cached) return cached.manifest;
  const builtin = getBuiltinMexicoReplayPack();
  if (builtin.manifest.packId === packId) return builtin.manifest;

  const manifestUrl = replayObjectPublicUrl(`${packId}/manifest.json`);
  if (!manifestUrl) return null;
  const raw = await fetchJsonWithTimeout(manifestUrl);
  const parsed = ReplayManifestSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Loads a single binary APXM motion chunk (`0..chunks-1`). */
export async function loadReplayMotionChunk(
  packId: string,
  chunkIndex: number,
): Promise<Uint8Array | null> {
  if (!PACK_ID_PATTERN.test(packId)) return null;
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 99) return null;

  const builtin = getBuiltinMexicoReplayPack();
  if (builtin.manifest.packId === packId) {
    return builtin.motionChunks?.at(chunkIndex) ?? null;
  }

  const idx = String(chunkIndex).padStart(2, '0');
  const url = replayObjectPublicUrl(`${packId}/motion-${idx}.bin`);
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort();
  }, PACK_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'force-cache', redirect: 'error' });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Cached deterministic `replayStateAt(pack, t)` with bounded 64-frame LRU per pack. */
export function getCachedReplayFrame(pack: ReplayPack, t: number): LiveStateV3 {
  const packId = pack.manifest.packId;
  let perPack = frameCache.get(packId);
  if (!perPack) {
    perPack = new Map<number, LiveStateV3>();
    frameCache.set(packId, perPack);
  }

  const existing = perPack.get(t);
  if (existing) {
    perPack.delete(t);
    perPack.set(t, existing);
    return existing;
  }

  const frame = replayStateAt(pack, t);
  perPack.set(t, frame);
  if (perPack.size > MAX_CACHED_FRAMES_PER_PACK) {
    const oldestKey = perPack.keys().next().value;
    if (oldestKey !== undefined) perPack.delete(oldestKey);
  }
  return frame;
}

export function clearReplayCachesForTests(): void {
  packCache.clear();
  frameCache.clear();
}
