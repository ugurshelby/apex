import { describe, expect, it } from 'vitest';
import {
  BUDGET_HARD_CAP,
  BUDGET_SOFT_CAP,
  effectiveIntervalMs,
  MAX_BACKOFF_MS,
  nextBackoffOn429,
  steadyStateCallsPerMinute,
} from '@/lib/live/cadence';
import { createLiveEngine } from '@/lib/live/engine';
import { createReplayLiveSource, DEFAULT_REPLAY_SESSION_KEY } from '@/lib/live/replay';
import { createLiveStateStore, createMemorySharedRedis } from '@/lib/live/store';
import type { FetchGroupOptions, FetchGroupResult, LiveGroup, LiveSource } from '@/lib/live/source';

describe('live timing polling budget & backoff (Faz 25.2)', () => {
  it('keeps steady-state cadence <= 40 req/min for race and <= 28 req/min for qualifying', () => {
    expect(steadyStateCallsPerMinute(true)).toBeLessThanOrEqual(40);
    expect(steadyStateCallsPerMinute(false)).toBeLessThanOrEqual(28);
  });

  it('keeps rolling 60s upstream calls <= 54 across 15 min, 50 concurrent callers, 3 instances', async () => {
    const replay = createReplayLiveSource({ sessionKey: DEFAULT_REPLAY_SESSION_KEY });
    const startMs = Date.parse(replay.fixture.meta.windows[0].startIso) + 60_000;
    let clockMs = startMs;

    const recordedCalls: number[] = [];
    const countingSource: LiveSource = {
      kind: 'replay',
      async fetchGroup<G extends LiveGroup>(
        group: G,
        opts?: FetchGroupOptions,
      ): Promise<FetchGroupResult<G>> {
        const res = await replay.fetchGroup(group, opts);
        for (let i = 0; i < res.upstreamCalls; i++) {
          recordedCalls.push(clockMs);
        }
        return res;
      },
    };

    const sharedRedis = createMemorySharedRedis(() => clockMs);
    const instances = [0, 1, 2].map(() =>
      createLiveEngine({
        source: countingSource,
        store: createLiveStateStore({ redis: sharedRedis }),
        treatAsLive: true,
        now: () => clockMs,
        log: () => {
          /* silent in test */
        },
      }),
    );

    // 15 minutes at 1-second resolution; 50 callers distributed across 3 instances every 5s
    const durationMs = 15 * 60_000;
    for (let offset = 0; offset <= durationMs; offset += 1_000) {
      clockMs = startMs + offset;
      if (offset % 5_000 === 0) {
        const requests = Array.from({ length: 50 }, (_, idx) =>
          instances[idx % 3].getLiveState(clockMs),
        );
        await Promise.all(requests);
      }
    }

    // Slide a 60-second window over every recorded call timestamp
    let maxPerMinute = 0;
    let left = 0;
    for (let right = 0; right < recordedCalls.length; right++) {
      const rightTs = recordedCalls.at(right) ?? 0;
      while ((recordedCalls.at(left) ?? 0) <= rightTs - 60_000) {
        left += 1;
      }
      const count = right - left + 1;
      if (count > maxPerMinute) maxPerMinute = count;
    }

    expect(recordedCalls.length).toBeGreaterThan(200);
    expect(maxPerMinute).toBeLessThanOrEqual(BUDGET_SOFT_CAP);
  });

  it('doubles group interval on 429 up to 60s and recovers after 2 clean minutes', () => {
    const b1 = nextBackoffOn429('fast', undefined, 10_000);
    expect(b1.intervalMs).toBe(10_000);
    const b2 = nextBackoffOn429('fast', b1, 20_000);
    expect(b2.intervalMs).toBe(20_000);
    const b3 = nextBackoffOn429('fast', b2, 30_000);
    expect(b3.intervalMs).toBe(40_000);
    const b4 = nextBackoffOn429('fast', b3, 40_000);
    expect(b4.intervalMs).toBe(MAX_BACKOFF_MS);

    expect(effectiveIntervalMs('fast', false, b4, 50_000)).toBe(MAX_BACKOFF_MS);
    // After 120s clean, recovers to base 5s
    expect(effectiveIntervalMs('fast', false, b4, 40_000 + 125_000)).toBe(5_000);
  });

  it('enforces hard cap 60 with degraded=budget and zero additional upstream calls', async () => {
    const replay = createReplayLiveSource({ sessionKey: DEFAULT_REPLAY_SESSION_KEY });
    const nowMs = Date.parse(replay.fixture.meta.windows[0].startIso) + 120_000;
    const sharedRedis = createMemorySharedRedis(() => nowMs);

    // Pre-seed Redis state with 60 calls in the last 30s
    const store = createLiveStateStore({ redis: sharedRedis });
    let upstreamHit = 0;
    const spySource: LiveSource = {
      kind: 'replay',
      async fetchGroup<G extends LiveGroup>(group: G, opts?: FetchGroupOptions) {
        upstreamHit += 1;
        return replay.fetchGroup(group, opts);
      },
    };

    const engine = createLiveEngine({
      source: spySource,
      store,
      treatAsLive: true,
      now: () => nowMs,
      log: () => {
        /* silent */
      },
    });

    // Seed once, then flood callTimestamps to BUDGET_HARD_CAP in Redis
    await engine.getLiveState(nowMs);
    const seed = await store.read(nowMs);
    if (!seed.state) throw new Error('expected seeded state');
    seed.state.callTimestamps = Array.from({ length: BUDGET_HARD_CAP }, () => nowMs - 1_000);
    await store.write(seed.state, nowMs);
    store.resetL1();

    const hitsBefore = upstreamHit;
    const res = await engine.getLiveState(nowMs + 10_000);
    expect(upstreamHit).toBe(hitsBefore);
    expect(res.response.degraded).toContain('budget');
  });
});
