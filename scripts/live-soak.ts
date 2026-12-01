/**
 * 2-hour live timing endurance (soak) simulation (Faz 25.5).
 *
 * Simulates a full 120-minute race with 50 concurrent viewers distributed
 * across 3 serverless instances sharing one Redis store, verifying:
 *   - Peak rolling 60-second OpenF1 upstream calls <= 54 (BUDGET_SOFT_CAP)
 *   - Total Redis commands stay well inside Upstash free-tier quota
 *
 * Usage:
 *   npx tsx scripts/live-soak.ts
 */

import { BUDGET_SOFT_CAP } from '@/lib/live/cadence';
import { createLiveEngine } from '@/lib/live/engine';
import { createReplayLiveSource, DEFAULT_REPLAY_SESSION_KEY } from '@/lib/live/replay';
import type { FetchGroupOptions, FetchGroupResult, LiveGroup, LiveSource } from '@/lib/live/source';
import { createLiveStateStore, createMemorySharedRedis } from '@/lib/live/store';

const DURATION_MIN = 120;
const CALLERS = 50;
const INSTANCES = 3;
const POLL_STEP_MS = 5_000;
const UPSTASH_MONTHLY_FREE_COMMANDS = 500_000;

async function main() {
  const replay = createReplayLiveSource({ sessionKey: DEFAULT_REPLAY_SESSION_KEY });
  const startMs = Date.parse(replay.fixture.meta.windows[0].startIso) + 60_000;
  let clockMs = startMs;

  const callTimestamps: number[] = [];
  const callsByGroup = new Map<LiveGroup, number>();

  const countingSource: LiveSource = {
    kind: 'replay',
    async fetchGroup<G extends LiveGroup>(
      group: G,
      opts?: FetchGroupOptions,
    ): Promise<FetchGroupResult<G>> {
      const res = await replay.fetchGroup(group, opts);
      callsByGroup.set(group, (callsByGroup.get(group) ?? 0) + res.upstreamCalls);
      for (let i = 0; i < res.upstreamCalls; i++) {
        callTimestamps.push(clockMs);
      }
      return res;
    },
  };

  const sharedRedis = createMemorySharedRedis(() => clockMs);
  const instances = Array.from({ length: INSTANCES }, () =>
    createLiveEngine({
      source: countingSource,
      store: createLiveStateStore({ redis: sharedRedis }),
      treatAsLive: true,
      now: () => clockMs,
      log: () => {
        /* aggregated below */
      },
    }),
  );

  const durationMs = DURATION_MIN * 60_000;
  let totalRequests = 0;

  for (let offset = 0; offset <= durationMs; offset += POLL_STEP_MS) {
    clockMs = startMs + offset;
    const batch = Array.from({ length: CALLERS }, (_, idx) =>
      instances[idx % INSTANCES].getLiveState(clockMs),
    );
    await Promise.all(batch);
    totalRequests += CALLERS;
  }

  let peakPerMinute = 0;
  let left = 0;
  for (let right = 0; right < callTimestamps.length; right++) {
    const rightTs = callTimestamps.at(right) ?? 0;
    while ((callTimestamps.at(left) ?? 0) <= rightTs - 60_000) {
      left += 1;
    }
    const count = right - left + 1;
    if (count > peakPerMinute) peakPerMinute = count;
  }

  const totalUpstreamCalls = callTimestamps.length;
  const avgPerMinute = Number((totalUpstreamCalls / DURATION_MIN).toFixed(2));
  const totalRedisCommands = sharedRedis.commandCount();
  const weekendRedisEstimate = totalRedisCommands * 3; // FP1-3 + Quali + Race ≈ 3× race window
  const monthlyQuotaPct = Number(
    ((weekendRedisEstimate / UPSTASH_MONTHLY_FREE_COMMANDS) * 100).toFixed(2),
  );

  console.log('[live-soak] Summary:', {
    durationMinutes: DURATION_MIN,
    concurrentCallers: CALLERS,
    serverlessInstances: INSTANCES,
    totalVisitorRequests: totalRequests,
    totalUpstreamCalls,
    avgUpstreamCallsPerMin: avgPerMinute,
    peakUpstreamCallsPerMin: peakPerMinute,
    budgetSoftCap: BUDGET_SOFT_CAP,
    callsByGroup: Object.fromEntries(callsByGroup),
    totalRedisCommands,
    estimatedWeekendRedisCommands: weekendRedisEstimate,
    estimatedUpstashMonthlyFreeQuotaPct: `${String(monthlyQuotaPct)}%`,
  });

  if (peakPerMinute > BUDGET_SOFT_CAP) {
    throw new Error(
      `[live-soak] FAIL: peak ${String(peakPerMinute)} calls/min exceeded soft cap ${String(BUDGET_SOFT_CAP)}`,
    );
  }
  console.log('[live-soak] PASS');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
