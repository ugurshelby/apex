import { describe, expect, it, vi } from 'vitest';
import { createEmptyLiveState } from '@/lib/live/merge';
import {
  createLiveStateStore,
  createMemorySharedRedis,
  type LiveRedisClient,
} from '@/lib/live/store';
import { L1_FRESH_MS, REDIS_LOCK_TTL_MS } from '@/lib/live/cadence';

describe('live timing store — L1 memory + shared Redis L2 + lock (Faz 25.2)', () => {
  it('shares state across instances via Redis and serves L1 within 2s', async () => {
    let now = 10_000;
    const redis = createMemorySharedRedis(() => now);
    const storeA = createLiveStateStore({ redis });
    const storeB = createLiveStateStore({ redis });

    const initial = createEmptyLiveState(now);
    initial.sessionKey = 11404;
    await storeA.write(initial, now);

    // Instance B reads from Redis L2
    const fromB = await storeB.read(now + 100);
    expect(fromB.state?.sessionKey).toBe(11404);
    expect(fromB.fromL1).toBe(false);
    expect(fromB.redisDegraded).toBe(false);

    // Second read on B within L1_FRESH_MS hits L1 without Redis
    const callsBefore = redis.commandCount();
    const fromBL1 = await storeB.read(now + L1_FRESH_MS - 100);
    expect(fromBL1.fromL1).toBe(true);
    expect(redis.commandCount()).toBe(callsBefore);

    // After L1 expires, B reads L2 again
    now += L1_FRESH_MS + 500;
    const afterExpiry = await storeB.read(now);
    expect(afterExpiry.fromL1).toBe(false);
    expect(redis.commandCount()).toBeGreaterThan(callsBefore);
  });

  it('enforces single-flight lock via SET NX PX and releases on TTL expiry', async () => {
    let now = 50_000;
    const redis = createMemorySharedRedis(() => now);
    const storeA = createLiveStateStore({ redis });
    const storeB = createLiveStateStore({ redis });

    expect((await storeA.acquireLock(now)).acquired).toBe(true);
    expect((await storeB.acquireLock(now + 1_000)).acquired).toBe(false);

    now += REDIS_LOCK_TTL_MS + 10;
    expect((await storeB.acquireLock(now)).acquired).toBe(true);
  });

  it('degrades to instance memory when Redis throws and warns at most once per minute', async () => {
    const warnings: string[] = [];
    const brokenRedis: LiveRedisClient = {
      get: vi.fn(() => Promise.reject(new Error('ECONNREFUSED'))),
      set: vi.fn(() => Promise.reject(new Error('ECONNREFUSED'))),
    };
    const store = createLiveStateStore({
      redis: brokenRedis,
      warn: (m) => {
        warnings.push(m);
      },
    });

    const state = createEmptyLiveState(1_000);
    state.sessionKey = 99;

    const w1 = await store.write(state, 1_000);
    expect(w1.redisDegraded).toBe(true);
    await store.read(5_000);
    await store.acquireLock(10_000);
    expect(warnings).toHaveLength(1);

    // After 60s cooldown, a new warning is permitted
    await store.read(65_000);
    expect(warnings).toHaveLength(2);
  });
});
