import { describe, expect, it, vi } from 'vitest';
import { getBuiltinMexicoReplayPack } from '@/lib/replay/builtinFixture';
import { interpolateCarsAt, lerpWrappedProgress } from '@/lib/replay/client/interpolate';
import { ReplayPlayer } from '@/lib/replay/client/player';
import { RaceStore } from '@/lib/replay/client/raceStore';
import { decodeMotionChunk, encodeMotionChunk, encodeMotionValue, MOTION_MISSING } from '@/lib/replay/motionCodec';
import { replayStateAt } from '@/lib/replay/stateAt';
import { buildTrackLut } from '@/lib/replay/track';

describe('Replay client engine: player, interpolation & store (Faz 32 / S11.4)', () => {
  it('advances playback clock, handles speed, seeking, chapter jumps, and finish', () => {
    const player = new ReplayPlayer({
      durationS: 400,
      tickS: 4,
      startT: 108,
      chapters: [
        { id: 'start', t: 108, kind: 'start', lap: 1 },
        { id: 'sc-1', t: 220, kind: 'sc', lap: 44 },
        { id: 'finish', t: 380, kind: 'finish', lap: 71 },
      ],
    });

    expect(player.playing).toBe(false);
    expect(player.t).toBe(108);

    player.play();
    player.setSpeed(4);
    player.step(0.05); // 0.05s * 4x = 0.2s
    expect(player.t).toBeCloseTo(108.2, 3);

    // Next chapter jump
    player.jumpChapter('next');
    expect(player.t).toBe(220);

    // Previous chapter jump
    player.jumpChapter('prev');
    expect(player.t).toBe(108);

    // Reaching durationS pauses non-looping player
    player.seek(399.9);
    player.step(0.1);
    expect(player.t).toBe(400);
    expect(player.playing).toBe(false);
    expect(player.finished).toBe(true);
  });

  it('interpolates car motion across the start/finish wrap and holds missing 0xFFFF samples for 3s', () => {
    expect(lerpWrappedProgress(0.98, 0.02, 0.5)).toBeCloseTo(0, 3);

    const lut = buildTrackLut([
      [100, 100],
      [900, 100],
      [900, 900],
      [100, 900],
    ]);
    const values = new Uint16Array([
      encodeMotionValue({ progress: 0.98, drs: false, offLine: false }, false),
      encodeMotionValue({ progress: 0.5, drs: false, offLine: false }, false),
      encodeMotionValue({ progress: 0.02, drs: false, offLine: false }, false),
      MOTION_MISSING,
    ]);
    const chunk = decodeMotionChunk(
      encodeMotionChunk({ carCount: 2, sampleCount: 2, t0Ms: 0, dtMs: 500, values }),
    );
    const chunks = new Map([[0, chunk]]);

    // At playerT=0.75s, speed=1 -> renderT = 0.25s (halfway between sample 0 and sample 1)
    const cars = interpolateCarsAt({
      cars: [3, 12],
      chunks,
      chunkS: 120,
      lut,
      playerT: 0.75,
      speed: 1,
    });
    expect(cars).toHaveLength(2);
    expect(cars[0].driverNumber).toBe(3);
    expect(cars[0].stale).toBe(false);

    // At playerT=1.0s, speed=1 -> renderT = 0.5s (sample 1 where car #12 is 0xFFFF -> held stale)
    const carsAtMissing = interpolateCarsAt({
      cars: [3, 12],
      chunks,
      chunkS: 120,
      lut,
      playerT: 1.0,
      speed: 1,
    });
    const car12 = carsAtMissing.find((c) => c.driverNumber === 12);
    expect(car12?.stale).toBe(true);
  });

  it('prefetches frames by speed, tracks followed driver, and enters fallback on repeated errors', async () => {
    const pack = getBuiltinMexicoReplayPack();
    const initial = replayStateAt(pack, pack.manifest.startT);
    const fetchFrame = vi.fn((_id: string, t: number) => Promise.resolve(replayStateAt(pack, t)));
    const fetchMotionChunk = vi.fn((_id: string, idx: number) =>
      Promise.resolve(pack.motionChunks?.at(idx) ?? new Uint8Array()),
    );

    const store = new RaceStore(pack.manifest, initial, { fetchFrame, fetchMotionChunk });
    store.syncTo(pack.manifest.startT, 2, false); // speed 2 -> prefetches ceil(2*2) = 4 frames ahead
    expect(fetchFrame).toHaveBeenCalledTimes(4);
    expect(fetchMotionChunk).toHaveBeenCalledTimes(2);

    store.setFollowedDriver(3);
    expect(store.getSnapshot().followedDriver).toBe(3);
    store.setFollowedDriver(3); // toggle off
    expect(store.getSnapshot().followedDriver).toBeNull();

    // React 19 Strict Mode double-mount must preserve external store listeners and re-arm updates.
    let listenerHits = 0;
    const unsub = store.subscribe(() => {
      listenerHits += 1;
    });
    const unmount1 = store.mount();
    unmount1();
    const unmount2 = store.mount();
    store.setFollowedDriver(12);
    expect(store.getSnapshot().followedDriver).toBe(12);
    expect(listenerHits).toBe(1);
    unmount2();
    unsub();
    store.dispose();

    // Error -> fallback after 3 failures
    const failingStore = new RaceStore(pack.manifest, initial, {
      fetchFrame: () => Promise.reject(new Error('network down')),
      fetchMotionChunk: () => Promise.reject(new Error('network down')),
    });
    failingStore.syncTo(pack.manifest.startT + 4, 2, false);
    await new Promise((r) => setTimeout(r, 20));
    expect(failingStore.getSnapshot().failed).toBe(true);
    failingStore.dispose();
  });
});
