/**
 * Live timing coordinator engine (Faz 25.2, Contract S6).
 *
 * Coordinates tiered polling across serverless instances via a shared Redis
 * state (`apex:live:state:v2`) and non-deleting expiry lock (`apex:live:lock`),
 * enforces the 54/60 req/min OpenF1 budget, validates every upstream row with
 * Zod (dropping malformed rows without throwing), coalesces concurrent callers
 * in-process, runs secondary due groups in parallel, and emits a 1/min telemetry
 * log `[live] upstream calls=... degraded=...`.
 */

import { isOpenF1Restricted } from '@/lib/f1/sources/openf1Errors';
import {
  BACKOFF_RECOVERY_MS,
  BUDGET_HARD_CAP,
  BUDGET_SOFT_CAP,
  effectiveIntervalMs,
  nextBackoffOn429,
  pruneCallLog,
} from './cadence';
import {
  classifySessionType,
  computeLookbackIso,
  createEmptyLiveState,
  getBackoff,
  getFetchedAt,
  getLastErrorAt,
  isSessionInLiveWindow,
  mergeDrivers,
  mergeFast,
  mergeLaps,
  mergeRaceControl,
  mergeSession,
  mergeTyres,
  mergeWeather,
  projectLiveResponse,
  sessionUsesIntervals,
  type LiveInternalState,
} from './merge';
import type { LiveGroup, LiveSource } from './source';
import type { LiveStateStore } from './store';
import {
  parseValidRows,
  UpstreamDriverSchema,
  UpstreamIntervalSchema,
  UpstreamLapSchema,
  UpstreamPitSchema,
  UpstreamPositionSchema,
  UpstreamRaceControlSchema,
  UpstreamSessionSchema,
  UpstreamStintSchema,
  UpstreamWeatherSchema,
  type LiveTimingV2Response,
} from './types';

export interface LiveEngineOptions {
  source: LiveSource;
  store: LiveStateStore;
  /** Optional override for live-window check (used by replay mode where fixture timestamps are in the past). */
  treatAsLive?: boolean;
  /** Optional clock override for deterministic tests. */
  now?: () => number;
  log?: (msg: string) => void;
  warn?: (msg: string) => void;
}

export interface LiveEngineResult {
  kind: 'ok' | 'restricted' | 'unavailable';
  response: LiveTimingV2Response;
}

export interface LiveEngine {
  getLiveState(nowMs?: number): Promise<LiveEngineResult>;
}

const LOG_INTERVAL_MS = 60_000;
const ERROR_COOLDOWN_MS = 10_000;
const FAST_LOOKBACK_MS = 15_000;
const LAPS_LOOKBACK_MS = 180_000;

function isRateLimitError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (err as { status?: number }).status === 429;
}

function isGroupDue(
  state: LiveInternalState,
  group: LiveGroup,
  nowMs: number,
  redisDegraded: boolean,
): boolean {
  const backoff = getBackoff(state, group);
  const interval = effectiveIntervalMs(group, redisDegraded, backoff, nowMs);

  // Respect active 429 backoff even on cold start (`lastFetched === undefined`)
  if (backoff && nowMs - backoff.last429AtMs < BACKOFF_RECOVERY_MS) {
    if (nowMs - backoff.last429AtMs < interval) {
      return false;
    }
  }

  // Respect short cooldown after 5xx / network errors so failing endpoints don't burn budget every poll
  const lastErr = getLastErrorAt(state, group);
  if (lastErr !== undefined && nowMs - lastErr < ERROR_COOLDOWN_MS) {
    return false;
  }

  const lastFetched = getFetchedAt(state, group);
  if (lastFetched === undefined) return true;
  return nowMs - lastFetched >= interval;
}

export function createLiveEngine(options: LiveEngineOptions): LiveEngine {
  const { source, store } = options;
  const getNow = options.now ?? (() => Date.now());
  const log =
    options.log ??
    ((msg: string) => {
      console.log(msg);
    });
  const warn =
    options.warn ??
    ((msg: string) => {
      console.warn(msg);
    });

  let lastTelemetryLogMs = Number.NEGATIVE_INFINITY;
  let inflight: Promise<LiveEngineResult> | null = null;

  function maybeLogTelemetry(
    nowMs: number,
    callsLastMin: number,
    degraded: readonly string[],
  ) {
    if (nowMs - lastTelemetryLogMs >= LOG_INTERVAL_MS) {
      lastTelemetryLogMs = nowMs;
      const degStr = degraded.length > 0 ? degraded.join(',') : 'none';
      log(`[live] upstream calls=${String(callsLastMin)} degraded=${degStr}`);
    }
  }

  async function runGetLiveState(overrideNowMs?: number): Promise<LiveEngineResult> {
    const nowMs = overrideNowMs ?? getNow();
    const readRes = await store.read(nowMs);
    let redisDegraded = readRes.redisDegraded;
    const hadStoredState = readRes.state !== null;
    let state = readRes.state ?? createEmptyLiveState(nowMs);

    const liveNow = (s: LiveInternalState): boolean =>
      options.treatAsLive ?? isSessionInLiveWindow(s.session, nowMs);

    // Fast path: L1 memory hit (< 2s) — serve immediately without Redis lock or upstream calls.
    if (readRes.fromL1 && readRes.state !== null) {
      const calls = pruneCallLog(state.callTimestamps, nowMs);
      const response = projectLiveResponse(state, nowMs, {
        live: liveNow(state),
        redisDegraded,
        budgetExhausted: calls.length >= BUDGET_HARD_CAP,
      });
      return { kind: 'ok', response };
    }

    const activeCalls = pruneCallLog(state.callTimestamps, nowMs);
    const isLiveCurrently = state.session === null ? true : liveNow(state);

    const dueGroups: LiveGroup[] = [];
    if (isGroupDue(state, 'session', nowMs, redisDegraded)) {
      dueGroups.push('session');
    }
    if (isLiveCurrently) {
      const secondaryOrder: LiveGroup[] = [
        'fast',
        'drivers',
        'control',
        'laps',
        'tyres',
        'weather',
      ];
      for (const g of secondaryOrder) {
        if (isGroupDue(state, g, nowMs, redisDegraded)) {
          dueGroups.push(g);
        }
      }
    }

    const budget = { exhausted: activeCalls.length >= BUDGET_HARD_CAP };
    const isBudgetExhausted = () => budget.exhausted;

    if (dueGroups.length === 0 || budget.exhausted) {
      const response = projectLiveResponse(state, nowMs, {
        live: liveNow(state),
        redisDegraded,
        budgetExhausted: budget.exhausted,
      });
      maybeLogTelemetry(nowMs, activeCalls.length, response.degraded);
      return { kind: 'ok', response };
    }

    // Single-flight lock: if another instance is refreshing right now, serve current state
    // (or `unavailable` on cold start so CDN never caches a fake `{ live: false }`).
    const lockRes = await store.acquireLock(nowMs);
    redisDegraded = redisDegraded || lockRes.redisDegraded;
    if (!lockRes.acquired) {
      const response = projectLiveResponse(state, nowMs, {
        live: liveNow(state),
        redisDegraded,
        budgetExhausted: budget.exhausted,
      });
      if (!hadStoredState && state.session === null) {
        return { kind: 'unavailable', response };
      }
      return { kind: 'ok', response };
    }

    const callLog = [...activeCalls];
    const recordCalls = (count: number) => {
      for (let i = 0; i < count; i++) {
        callLog.push(nowMs);
      }
    };

    const reserveGroupBudget = (group: LiveGroup, estimatedCalls: number): boolean => {
      if (callLog.length + estimatedCalls > BUDGET_HARD_CAP) {
        budget.exhausted = true;
        return false;
      }
      if (callLog.length + estimatedCalls > BUDGET_SOFT_CAP && group !== 'fast') {
        return false;
      }
      return true;
    };

    const persist = { enabled: true };
    const shouldPersist = () => persist.enabled;

    const recordGroupError = (group: LiveGroup, err: unknown, failedCalls: number): boolean => {
      if (isOpenF1Restricted(err)) {
        persist.enabled = false;
        return true;
      }
      recordCalls(failedCalls);
      if (isRateLimitError(err)) {
        state = {
          ...state,
          backoff: {
            ...state.backoff,
            [group]: nextBackoffOn429(group, getBackoff(state, group), nowMs),
          },
        };
      } else {
        state = {
          ...state,
          lastErrorAt: {
            ...state.lastErrorAt,
            [group]: nowMs,
          },
        };
        warn(`[live] ${group} fetch failed: ${err instanceof Error ? err.message : 'unknown'}`);
      }
      return false;
    };

    const restrictedResult = (): LiveEngineResult => ({
      kind: 'restricted',
      response: projectLiveResponse(state, nowMs, {
        live: true,
        redisDegraded,
        budgetExhausted: false,
      }),
    });

    try {
      // 1. Session group runs first so we know session_key and live window.
      let sessionColdFailed = false;
      if (dueGroups.includes('session') && reserveGroupBudget('session', 1)) {
        try {
          const res = await source.fetchGroup('session', { nowMs });
          recordCalls(res.upstreamCalls);
          if (res.data === null) {
            state = mergeSession(state, null, nowMs);
          } else {
            const parsed = UpstreamSessionSchema.safeParse(res.data);
            if (parsed.success) {
              state = mergeSession(state, parsed.data, nowMs);
            } else {
              warn('[live] dropped malformed session payload');
            }
          }
        } catch (err) {
          if (recordGroupError('session', err, 1)) return restrictedResult();
          if (!hadStoredState && state.session === null) {
            sessionColdFailed = true;
          }
        }
      }

      if (sessionColdFailed) {
        persist.enabled = false;
        return {
          kind: 'unavailable',
          response: projectLiveResponse(state, nowMs, {
            live: false,
            redisDegraded,
            budgetExhausted: isBudgetExhausted(),
          }),
        };
      }

      const sessionKey = state.sessionKey ?? undefined;
      const sessionIsLive = liveNow(state);
      const sessionType = classifySessionType(state.session);
      const includeIntervals = sessionUsesIntervals(sessionType);

      // 2. Run due secondary groups concurrently so total refresh stays inside lock TTL.
      if (sessionIsLive && sessionKey !== undefined) {
        type TaskResult = {
          group: LiveGroup;
          estimatedCalls: number;
          apply?: () => void;
          error?: unknown;
        };

        const tasks: Array<Promise<TaskResult>> = [];
        let projectedCalls = callLog.length;

        const canSchedule = (group: LiveGroup, estimatedCalls: number): boolean => {
          if (projectedCalls + estimatedCalls > BUDGET_HARD_CAP) {
            budget.exhausted = true;
            return false;
          }
          if (projectedCalls + estimatedCalls > BUDGET_SOFT_CAP && group !== 'fast') {
            return false;
          }
          projectedCalls += estimatedCalls;
          return true;
        };

        const fastCost = includeIntervals ? 2 : 1;
        if (isGroupDue(state, 'fast', nowMs, redisDegraded) && canSchedule('fast', fastCost)) {
          const fastSince = computeLookbackIso(state.lastFastDate, FAST_LOOKBACK_MS);
          tasks.push(
            source
              .fetchGroup('fast', { sessionKey, includeIntervals, since: fastSince, nowMs })
              .then((res): TaskResult => ({
                group: 'fast',
                estimatedCalls: fastCost,
                apply: () => {
                  recordCalls(res.upstreamCalls);
                  const pos = parseValidRows(UpstreamPositionSchema, res.data.position, 'position', warn);
                  const intv = parseValidRows(UpstreamIntervalSchema, res.data.intervals, 'intervals', warn);
                  state = mergeFast(
                    state,
                    {
                      position: pos.valid,
                      intervals: intv.valid.map((i) => ({
                        driver_number: i.driver_number,
                        gap_to_leader: i.gap_to_leader ?? null,
                        interval: i.interval ?? null,
                        date: i.date,
                      })),
                    },
                    nowMs,
                  );
                },
              }))
              .catch((error: unknown): TaskResult => ({ group: 'fast', estimatedCalls: fastCost, error })),
          );
        }

        if (isGroupDue(state, 'drivers', nowMs, redisDegraded) && canSchedule('drivers', 1)) {
          tasks.push(
            source
              .fetchGroup('drivers', { sessionKey, nowMs })
              .then((res): TaskResult => ({
                group: 'drivers',
                estimatedCalls: 1,
                apply: () => {
                  recordCalls(res.upstreamCalls);
                  const valid = parseValidRows(UpstreamDriverSchema, res.data, 'drivers', warn).valid;
                  state = mergeDrivers(
                    state,
                    valid.map((d) => ({ ...d, team_colour: d.team_colour ?? null })),
                    nowMs,
                  );
                },
              }))
              .catch((error: unknown): TaskResult => ({ group: 'drivers', estimatedCalls: 1, error })),
          );
        }

        if (isGroupDue(state, 'control', nowMs, redisDegraded) && canSchedule('control', 1)) {
          const controlSince = state.lastControlDate ?? undefined;
          tasks.push(
            source
              .fetchGroup('control', { sessionKey, since: controlSince, nowMs })
              .then((res): TaskResult => ({
                group: 'control',
                estimatedCalls: 1,
                apply: () => {
                  recordCalls(res.upstreamCalls);
                  const valid = parseValidRows(UpstreamRaceControlSchema, res.data, 'race_control', warn).valid;
                  state = mergeRaceControl(
                    state,
                    valid.map((m) => ({
                      date: m.date,
                      lap_number: m.lap_number ?? null,
                      category: m.category,
                      flag: m.flag ?? null,
                      message: m.message,
                      scope: m.scope ?? null,
                    })),
                    nowMs,
                  );
                },
              }))
              .catch((error: unknown): TaskResult => ({ group: 'control', estimatedCalls: 1, error })),
          );
        }

        if (isGroupDue(state, 'laps', nowMs, redisDegraded) && canSchedule('laps', 1)) {
          // 3-minute lookback ensures laps whose `lap_duration` was null at start are refreshed once finished.
          const lapsSince = computeLookbackIso(state.lastLapDateStart, LAPS_LOOKBACK_MS);
          tasks.push(
            source
              .fetchGroup('laps', { sessionKey, since: lapsSince, nowMs })
              .then((res): TaskResult => ({
                group: 'laps',
                estimatedCalls: 1,
                apply: () => {
                  recordCalls(res.upstreamCalls);
                  const valid = parseValidRows(UpstreamLapSchema, res.data, 'laps', warn).valid;
                  state = mergeLaps(
                    state,
                    valid.map((l) => ({
                      driver_number: l.driver_number,
                      lap_number: l.lap_number,
                      lap_duration: l.lap_duration ?? null,
                      date_start: l.date_start ?? null,
                      is_pit_out_lap: l.is_pit_out_lap ?? null,
                    })),
                    nowMs,
                  );
                },
              }))
              .catch((error: unknown): TaskResult => ({ group: 'laps', estimatedCalls: 1, error })),
          );
        }

        if (isGroupDue(state, 'tyres', nowMs, redisDegraded) && canSchedule('tyres', 2)) {
          tasks.push(
            source
              .fetchGroup('tyres', { sessionKey, nowMs })
              .then((res): TaskResult => ({
                group: 'tyres',
                estimatedCalls: 2,
                apply: () => {
                  recordCalls(res.upstreamCalls);
                  const stints = parseValidRows(UpstreamStintSchema, res.data.stints, 'stints', warn).valid;
                  const pit = parseValidRows(UpstreamPitSchema, res.data.pit, 'pit', warn).valid;
                  state = mergeTyres(
                    state,
                    {
                      stints: stints.map((s) => ({
                        driver_number: s.driver_number,
                        stint_number: s.stint_number,
                        lap_start: s.lap_start,
                        lap_end: s.lap_end ?? null,
                        compound: s.compound ?? null,
                        tyre_age_at_start: s.tyre_age_at_start ?? null,
                      })),
                      pit: pit.map((p) => ({
                        driver_number: p.driver_number,
                        lap_number: p.lap_number,
                        date: p.date,
                        pit_duration: p.pit_duration ?? null,
                      })),
                    },
                    nowMs,
                  );
                },
              }))
              .catch((error: unknown): TaskResult => ({ group: 'tyres', estimatedCalls: 2, error })),
          );
        }

        if (isGroupDue(state, 'weather', nowMs, redisDegraded) && canSchedule('weather', 1)) {
          tasks.push(
            source
              .fetchGroup('weather', { sessionKey, nowMs })
              .then((res): TaskResult => ({
                group: 'weather',
                estimatedCalls: 1,
                apply: () => {
                  recordCalls(res.upstreamCalls);
                  const valid = parseValidRows(UpstreamWeatherSchema, res.data, 'weather', warn).valid;
                  state = mergeWeather(state, valid, nowMs);
                },
              }))
              .catch((error: unknown): TaskResult => ({ group: 'weather', estimatedCalls: 1, error })),
          );
        }

        const results = await Promise.all(tasks);
        for (const res of results) {
          if (res.error !== undefined) {
            if (recordGroupError(res.group, res.error, res.estimatedCalls)) {
              return restrictedResult();
            }
          } else if (res.apply) {
            res.apply();
          }
        }
      }
    } finally {
      if (shouldPersist()) {
        const writeNow = overrideNowMs ?? getNow();
        state = { ...state, callTimestamps: pruneCallLog(callLog, writeNow) };
        const writeRes = await store.write(state, writeNow);
        redisDegraded = redisDegraded || writeRes.redisDegraded;
      }
    }

    const response = projectLiveResponse(state, nowMs, {
      live: liveNow(state),
      redisDegraded,
      budgetExhausted: isBudgetExhausted() || state.callTimestamps.length >= BUDGET_HARD_CAP,
    });
    maybeLogTelemetry(nowMs, state.callTimestamps.length, response.degraded);
    return { kind: 'ok', response };
  }

  return {
    getLiveState(overrideNowMs?: number): Promise<LiveEngineResult> {
      if (inflight) return inflight;
      inflight = runGetLiveState(overrideNowMs).finally(() => {
        inflight = null;
      });
      return inflight;
    },
  };
}
