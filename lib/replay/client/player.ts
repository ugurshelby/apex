import type { ReplayChapter } from '@/lib/replay/pack';

/**
 * React-free external replay playback clock (Faz 32 / Contract S11.4, STANDARDS P7).
 *
 * Advances smoothly via caller-supplied `dtSec` from `requestAnimationFrame`
 * without ever writing high-frequency playback time into React state.
 * Notifies discrete UI subscribers ONLY when the 4-second timing bucket,
 * play/pause/scrub state, or speed changes.
 */

export const REPLAY_SPEEDS = [1, 2, 4, 8] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export interface PlayerSnapshot {
  /** Current discrete timing bucket aligned to `tickS` (multiple of 4s). */
  bucketT: number;
  /** Whole-second display clock (updates at most once/s at 1x, or on bucket/scrub). */
  displayT: number;
  speed: ReplaySpeed;
  playing: boolean;
  scrubbing: boolean;
  finished: boolean;
}

export interface ReplayPlayerOptions {
  durationS: number;
  tickS: number;
  startT: number;
  chapters: readonly ReplayChapter[];
  initialSpeed?: ReplaySpeed;
  autoPlay?: boolean;
  loop?: boolean;
}

export class ReplayPlayer {
  readonly durationS: number;
  readonly tickS: number;
  readonly startT: number;
  readonly chapters: readonly ReplayChapter[];
  private readonly loop: boolean;

  private _t: number;
  private _speed: ReplaySpeed;
  private _playing: boolean;
  private _scrubbing = false;
  private _snapshot: PlayerSnapshot;

  private readonly uiListeners = new Set<() => void>();
  private readonly frameListeners = new Set<(t: number) => void>();

  constructor(opts: ReplayPlayerOptions) {
    this.durationS = Math.max(opts.tickS, opts.durationS);
    this.tickS = Math.max(1, opts.tickS);
    this.startT = Math.min(this.durationS, Math.max(0, opts.startT));
    this.chapters = [...opts.chapters].sort((a, b) => a.t - b.t);
    this.loop = opts.loop === true;
    this._t = this.startT;
    this._speed = opts.initialSpeed ?? 1;
    this._playing = opts.autoPlay === true;
    this._snapshot = this.buildSnapshot();
  }

  /** High-frequency floating-point playback clock (seconds). Read inside rAF only. */
  get t(): number {
    return this._t;
  }

  get speed(): ReplaySpeed {
    return this._speed;
  }

  get playing(): boolean {
    return this._playing;
  }

  get scrubbing(): boolean {
    return this._scrubbing;
  }

  get finished(): boolean {
    return this._t >= this.durationS;
  }

  get bucketT(): number {
    return this.alignToTick(this._t);
  }

  private alignToTick(sec: number): number {
    const clamped = Math.min(this.durationS, Math.max(0, sec));
    return Math.min(this.durationS, Math.floor(clamped / this.tickS) * this.tickS);
  }

  private buildSnapshot(): PlayerSnapshot {
    return {
      bucketT: this.alignToTick(this._t),
      displayT: Math.floor(this._t),
      speed: this._speed,
      playing: this._playing,
      scrubbing: this._scrubbing,
      finished: this._t >= this.durationS,
    };
  }

  private emitUiIfChanged(): void {
    const next = this.buildSnapshot();
    const prev = this._snapshot;
    if (
      prev.bucketT === next.bucketT &&
      prev.displayT === next.displayT &&
      prev.speed === next.speed &&
      prev.playing === next.playing &&
      prev.scrubbing === next.scrubbing &&
      prev.finished === next.finished
    ) {
      return;
    }
    this._snapshot = next;
    for (const cb of this.uiListeners) cb();
  }

  private emitFrame(): void {
    for (const cb of this.frameListeners) cb(this._t);
  }

  /** Subscribe for React `useSyncExternalStore` (low frequency: ≤ 1 Hz / bucket change). */
  subscribeUi = (listener: () => void): (() => void) => {
    this.uiListeners.add(listener);
    return () => {
      this.uiListeners.delete(listener);
    };
  };

  getUiSnapshot = (): PlayerSnapshot => this._snapshot;

  /** Subscribe for high-frequency rAF canvas draws (zero React updates). */
  subscribeFrame(listener: (t: number) => void): () => void {
    this.frameListeners.add(listener);
    return () => {
      this.frameListeners.delete(listener);
    };
  }

  play(): void {
    if (this._t >= this.durationS) {
      this._t = this.startT;
    }
    if (!this._playing) {
      this._playing = true;
      this.emitUiIfChanged();
      this.emitFrame();
    }
  }

  pause(): void {
    if (this._playing) {
      this._playing = false;
      this.emitUiIfChanged();
    }
  }

  toggle(): void {
    if (this._playing) this.pause();
    else this.play();
  }

  restart(): void {
    this._t = this.startT;
    this._playing = true;
    this.emitUiIfChanged();
    this.emitFrame();
  }

  setSpeed(speed: ReplaySpeed): void {
    if (this._speed === speed) return;
    this._speed = speed;
    this.emitUiIfChanged();
  }

  setScrubbing(scrubbing: boolean): void {
    if (this._scrubbing === scrubbing) return;
    this._scrubbing = scrubbing;
    this.emitUiIfChanged();
  }

  seek(targetS: number): void {
    const clamped = Math.min(this.durationS, Math.max(0, targetS));
    this._t = clamped;
    if (clamped >= this.durationS && !this.loop) {
      this._playing = false;
    }
    this.emitUiIfChanged();
    this.emitFrame();
  }

  seekRelative(deltaS: number): void {
    this.seek(this._t + deltaS);
  }

  jumpChapter(direction: 'prev' | 'next'): void {
    if (this.chapters.length === 0) return;
    if (direction === 'next') {
      const next = this.chapters.find((c) => c.t > this._t + 2);
      if (next) this.seek(next.t);
      return;
    }
    // Previous chapter: skip chapters within 3 seconds of current cursor so repeated presses walk backward.
    for (let i = this.chapters.length - 1; i >= 0; i--) {
      const ch = this.chapters.at(i);
      if (ch && ch.t < this._t - 3) {
        this.seek(ch.t);
        return;
      }
    }
    const first = this.chapters.at(0);
    if (first) this.seek(first.t);
  }

  /** Advances the clock by `dtSec` (clamped to 100ms to prevent tab-return jumps). */
  step(dtSec: number): void {
    if (!this._playing || this._scrubbing) return;
    if (!Number.isFinite(dtSec) || dtSec <= 0) return;
    const clampedDt = Math.min(0.1, dtSec);
    const nextT = this._t + clampedDt * this._speed;

    if (nextT >= this.durationS) {
      if (this.loop) {
        this._t = this.startT;
      } else {
        this._t = this.durationS;
        this._playing = false;
      }
    } else {
      this._t = nextT;
    }

    this.emitFrame();
    this.emitUiIfChanged();
  }
}
