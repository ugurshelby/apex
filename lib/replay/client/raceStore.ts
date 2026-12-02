import { decodeMotionChunk, type DecodedMotionChunk } from '@/lib/replay/motionCodec';
import type { ReplayManifest } from '@/lib/replay/pack';
import type { LiveStateV3 } from '@/lib/replay/stateAt';
import type { ReplaySpeed } from './player';

/**
 * External Replay Store (`useSyncExternalStore`, Faz 32 / Contract S11.4).
 *
 * Manages discrete 4-second timing frames, binary APXM motion chunks,
 * speed-aware prefetching (`ceil(speed * 2)` frames ahead), followed driver
 * selection, and automatic error -> fallback transitions.
 */

export interface RaceStoreSnapshot {
  frame: LiveStateV3;
  followedDriver: number | null;
  loadingFrame: boolean;
  failed: boolean;
  loadedChunksCount: number;
}

export interface RaceStoreDeps {
  fetchFrame?: (packId: string, t: number, signal?: AbortSignal) => Promise<LiveStateV3>;
  fetchMotionChunk?: (packId: string, chunkIndex: number, signal?: AbortSignal) => Promise<Uint8Array>;
}

const MAX_CONSECUTIVE_FRAME_ERRORS = 3;

async function defaultFetchFrame(packId: string, t: number, signal?: AbortSignal): Promise<LiveStateV3> {
  const res = await fetch(
    `/api/live-timing?pack=${encodeURIComponent(packId)}&t=${String(t)}`,
    { signal },
  );
  if (!res.ok) throw new Error(`Replay frame HTTP ${String(res.status)}`);
  return (await res.json()) as LiveStateV3;
}

async function defaultFetchMotionChunk(
  packId: string,
  chunkIndex: number,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const res = await fetch(
    `/api/live-timing?pack=${encodeURIComponent(packId)}&chunk=${String(chunkIndex)}`,
    { signal },
  );
  if (!res.ok) throw new Error(`Replay motion HTTP ${String(res.status)}`);
  return new Uint8Array(await res.arrayBuffer());
}

export class RaceStore {
  readonly manifest: ReplayManifest;
  private readonly fetchFrameFn: NonNullable<RaceStoreDeps['fetchFrame']>;
  private readonly fetchMotionFn: NonNullable<RaceStoreDeps['fetchMotionChunk']>;

  private readonly frames = new Map<number, LiveStateV3>();
  private readonly inflightFrames = new Set<number>();
  private readonly chunks = new Map<number, DecodedMotionChunk>();
  private readonly inflightChunks = new Set<number>();
  private readonly listeners = new Set<() => void>();
  private abortCtrl = new AbortController();

  private currentBucketT: number;
  private followedDriver: number | null = null;
  private consecutiveErrors = 0;
  private failed = false;
  private disposed = false;
  private snapshot: RaceStoreSnapshot;

  constructor(
    manifest: ReplayManifest,
    initialFrame: LiveStateV3,
    deps: RaceStoreDeps = {},
  ) {
    this.manifest = manifest;
    this.fetchFrameFn = deps.fetchFrame ?? defaultFetchFrame;
    this.fetchMotionFn = deps.fetchMotionChunk ?? defaultFetchMotionChunk;

    const initialT = initialFrame.replay?.t ?? manifest.startT;
    this.currentBucketT = initialT;
    this.frames.set(initialT, initialFrame);
    this.snapshot = {
      frame: initialFrame,
      followedDriver: null,
      loadingFrame: false,
      failed: false,
      loadedChunksCount: 0,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): RaceStoreSnapshot => this.snapshot;

  /** Direct zero-React read of decoded motion chunks for `TrackCanvas` rAF loop. */
  getMotionChunks(): ReadonlyMap<number, DecodedMotionChunk> {
    return this.chunks;
  }

  private emit(): void {
    if (this.disposed) return;
    const exact = this.frames.get(this.currentBucketT);
    const frame = exact ?? this.snapshot.frame;
    this.snapshot = {
      frame,
      followedDriver: this.followedDriver,
      loadingFrame: !exact && this.inflightFrames.has(this.currentBucketT),
      failed: this.failed,
      loadedChunksCount: this.chunks.size,
    };
    for (const cb of this.listeners) cb();
  }

  setFollowedDriver(driverNumber: number | null): void {
    const next = this.followedDriver === driverNumber ? null : driverNumber;
    this.followedDriver = next;
    this.emit();
  }

  /** Syncs store to a playback bucket and prefetches upcoming frames + motion chunks. */
  syncTo(bucketT: number, speed: ReplaySpeed, scrubbing = false): void {
    if (this.disposed || this.failed) return;
    const aligned = Math.min(
      this.manifest.durationS,
      Math.max(0, Math.floor(bucketT / this.manifest.tickS) * this.manifest.tickS),
    );
    const changed = aligned !== this.currentBucketT;
    this.currentBucketT = aligned;

    // Prefetch policy (S11.4): target + next on scrub, `ceil(speed * 2)` ahead during playback.
    const aheadCount = scrubbing ? 1 : Math.ceil(speed * 2);
    for (let i = 0; i <= aheadCount; i++) {
      const t = aligned + i * this.manifest.tickS;
      if (t <= this.manifest.durationS) {
        this.ensureFrame(t);
      }
    }

    // Load current and next 120s binary motion chunk.
    const chunkIdx = Math.floor(aligned / this.manifest.motion.chunkS);
    this.ensureChunk(chunkIdx);
    if (chunkIdx + 1 < this.manifest.motion.chunks) {
      this.ensureChunk(chunkIdx + 1);
    }

    if (changed) this.emit();
  }

  private ensureFrame(t: number): void {
    if (this.frames.has(t) || this.inflightFrames.has(t) || this.disposed) return;
    this.inflightFrames.add(t);
    void this.fetchFrameFn(this.manifest.packId, t, this.abortCtrl.signal)
      .then((frame) => {
        if (this.disposed) return;
        this.consecutiveErrors = 0;
        this.frames.set(t, frame);
        // Keep bounded memory (~96 cached frames per viewer session).
        if (this.frames.size > 96) {
          for (const key of this.frames.keys()) {
            if (Math.abs(key - this.currentBucketT) > this.manifest.tickS * 32) {
              this.frames.delete(key);
              if (this.frames.size <= 72) break;
            }
          }
        }
        if (t === this.currentBucketT) this.emit();
      })
      .catch(() => {
        if (this.disposed || this.abortCtrl.signal.aborted) return;
        this.consecutiveErrors += 1;
        if (this.consecutiveErrors >= MAX_CONSECUTIVE_FRAME_ERRORS) {
          this.failed = true;
          this.emit();
        }
      })
      .finally(() => {
        this.inflightFrames.delete(t);
      });
  }

  private ensureChunk(chunkIndex: number): void {
    if (
      chunkIndex < 0 ||
      chunkIndex >= this.manifest.motion.chunks ||
      this.chunks.has(chunkIndex) ||
      this.inflightChunks.has(chunkIndex) ||
      this.disposed
    ) {
      return;
    }
    this.inflightChunks.add(chunkIndex);
    void this.fetchMotionFn(this.manifest.packId, chunkIndex, this.abortCtrl.signal)
      .then((bytes) => {
        if (this.disposed) return;
        const decoded = decodeMotionChunk(bytes);
        this.chunks.set(chunkIndex, decoded);
        this.emit();
      })
      .catch(() => {
        // Motion chunk miss degrades gracefully without breaking timing tower.
      })
      .finally(() => {
        this.inflightChunks.delete(chunkIndex);
      });
  }

  /**
   * React 19 Strict Mode–safe lifecycle hook (`useEffect(() => store.mount(), [store])`).
   * Re-arms the AbortController on re-mount without wiping `useSyncExternalStore` listeners.
   */
  mount(): () => void {
    this.disposed = false;
    if (this.abortCtrl.signal.aborted) {
      this.abortCtrl = new AbortController();
    }
    return () => {
      this.disposed = true;
      this.abortCtrl.abort();
    };
  }

  dispose(): void {
    this.disposed = true;
    this.abortCtrl.abort();
    this.listeners.clear();
  }
}
