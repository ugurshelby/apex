/**
 * Live timing coordinator engine (Faz 25.2, Contract S6).
 *
 * Coordinates tiered polling across serverless instances via a shared Redis
 * state (`apex:live:state:v2`) and non-deleting expiry lock (`apex:live:lock`),
 * enforces the 54/60 req/min OpenF1 budget, validates every upstream row with
 * Zod (dropping malformed rows without throwing), and emits a 1/min telemetry
 * log `[live] upstream calls=... degraded=...`.
 */

import { isOpenF1Restricted } from '@/lib/f1/sources/openf1Errors';
import {
  BUDGET_HARD_CAP,
  BUDGET_SOFT_CAP,
  effectiveIntervalMs,
  nextBackoffOn429,
  pruneCallLog,
} from './cadence';
import {
  classifySessionType,
  createEmptyLiveState,
  getBackoff,
  getFetchedAt,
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
  kind: 'ok' | 'restricted';
  response: LiveTimingV2Response;
}

export interface LiveEngine {
  getLiveState(nowMs?: number): Promise<LiveEngineResult>;
}

const LOG_INTERVAL_MS = 60_000;

function isRateLimitError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return /\b429\b/.test(err.message) || (err as { status?: number }).status === 429;
}

function isGroupDue(
  state: LiveInternalState,
  group: LiveGroup,
  nowMs: number,
  redisDegraded: boolean,
): boolean {
  const lastFetched = getFetchedAt(state, group);
  if (lastFetched === undefined) return true;
  const interval = effectiveIntervalMs(group, redisDegraded, getBackoff(state, group), nowMs);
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

  return {
    async getLiveState(overrideNowMs?: number): Promise<LiveEngineResult> {
      const nowMs = overrideNowMs ?? getNow();
      const readRes = await store.read(nowMs);
      let redisDegraded = readRes.redisDegraded;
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

      // Determine which groups are due for refresh.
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

      // Single-flight lock: if another instance is refreshing right now, serve current state.
      const lockRes = await store.acquireLock(nowMs);
      redisDegraded = redisDegraded || lockRes.redisDegraded;
      if (!lockRes.acquired) {
        const response = projectLiveResponse(state, nowMs, {
          live: liveNow(state),
          redisDegraded,
          budgetExhausted: budget.exhausted,
        });
        return { kind: 'ok', response };
      }

      const callLog = [...activeCalls];
      const recordCalls = (count: number) => {
        for (let i = 0; i < count; i++) {
          callLog.push(nowMs);
        }
      };

      const canCallGroup = (group: LiveGroup, estimatedCalls: number): boolean => {
        if (callLog.length + estimatedCalls > BUDGET_HARD_CAP) {
          budget.exhausted = true;
          return false;
        }
        if (callLog.length >= BUDGET_SOFT_CAP && group !== 'fast') {
          return false;
        }
        return true;
      };

      try {
        // 1. Session group first (establishes session_key and live window)
        if (dueGroups.includes('session') && canCallGroup('session', 1)) {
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
            if (isOpenF1Restricted(err)) {
              return {
                kind: 'restricted',
                response: projectLiveResponse(state, nowMs, {
                  live: true,
                  redisDegraded,
                  budgetExhausted: false,
                }),
              };
            }
            if (isRateLimitError(err)) {
              state = {
                ...state,
                backoff: {
                  ...state.backoff,
                  session: nextBackoffOn429('session', state.backoff.session, nowMs),
                },
              };
            }
          }
        }

        const sessionKey = state.sessionKey ?? undefined;
        const sessionIsLive = liveNow(state);
        const sessionType = classifySessionType(state.session);
        const includeIntervals = sessionUsesIntervals(sessionType);

        if (sessionIsLive && sessionKey !== undefined) {
          // 2. Fast group (position + intervals) — highest priority
          const fastCost = includeIntervals ? 2 : 1;
          if (isGroupDue(state, 'fast', nowMs, redisDegraded) && canCallGroup('fast', fastCost)) {
            try {
              const res = await source.fetchGroup('fast', {
                sessionKey,
                includeIntervals,
                nowMs,
              });
              recordCalls(res.upstreamCalls);
              const pos = parseValidRows(UpstreamPositionSchema, res.data.position, 'position', warn);
              const intv = parseValidRows(
                UpstreamIntervalSchema,
                res.data.intervals,
                'intervals',
                warn,
              );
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
            } catch (err) {
              if (isOpenF1Restricted(err)) {
                return {
                  kind: 'restricted',
                  response: projectLiveResponse(state, nowMs, {
                    live: true,
                    redisDegraded,
                    budgetExhausted: false,
                  }),
                };
              }
              if (isRateLimitError(err)) {
                state = {
                  ...state,
                  backoff: {
                    ...state.backoff,
                    fast: nextBackoffOn429('fast', state.backoff.fast, nowMs),
                  },
                };
              }
            }
          }

          // 3. Drivers (once per session, then 30m)
          if (isGroupDue(state, 'drivers', nowMs, redisDegraded) && canCallGroup('drivers', 1)) {
            try {
              const res = await source.fetchGroup('drivers', { sessionKey, nowMs });
              recordCalls(res.upstreamCalls);
              const valid = parseValidRows(UpstreamDriverSchema, res.data, 'drivers', warn).valid;
              state = mergeDrivers(
                state,
                valid.map((d) => ({ ...d, team_colour: d.team_colour ?? null })),
                nowMs,
              );
            } catch (err) {
              if (isOpenF1Restricted(err)) {
                return {
                  kind: 'restricted',
                  response: projectLiveResponse(state, nowMs, {
                    live: true,
                    redisDegraded,
                    budgetExhausted: false,
                  }),
                };
              }
              if (isRateLimitError(err)) {
                state = {
                  ...state,
                  backoff: {
                    ...state.backoff,
                    drivers: nextBackoffOn429('drivers', state.backoff.drivers, nowMs),
                  },
                };
              }
            }
          }

          // 4. Race control (incremental `date>`)
          if (isGroupDue(state, 'control', nowMs, redisDegraded) && canCallGroup('control', 1)) {
            try {
              const res = await source.fetchGroup('control', {
                sessionKey,
                since: state.lastControlDate ?? undefined,
                nowMs,
              });
              recordCalls(res.upstreamCalls);
              const valid = parseValidRows(
                UpstreamRaceControlSchema,
                res.data,
                'race_control',
                warn,
              ).valid;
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
            } catch (err) {
              if (isRateLimitError(err)) {
                state = {
                  ...state,
                  backoff: {
                    ...state.backoff,
                    control: nextBackoffOn429('control', state.backoff.control, nowMs),
                  },
                };
              }
            }
          }

          // 5. Laps (incremental `date_start>`)
          if (isGroupDue(state, 'laps', nowMs, redisDegraded) && canCallGroup('laps', 1)) {
            try {
              const res = await source.fetchGroup('laps', {
                sessionKey,
                since: state.lastLapDateStart ?? undefined,
                nowMs,
              });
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
            } catch (err) {
              if (isRateLimitError(err)) {
                state = {
                  ...state,
                  backoff: {
                    ...state.backoff,
                    laps: nextBackoffOn429('laps', state.backoff.laps, nowMs),
                  },
                };
              }
            }
          }

          // 6. Tyres (stints + pit)
          if (isGroupDue(state, 'tyres', nowMs, redisDegraded) && canCallGroup('tyres', 2)) {
            try {
              const res = await source.fetchGroup('tyres', { sessionKey, nowMs });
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
            } catch (err) {
              if (isRateLimitError(err)) {
                state = {
                  ...state,
                  backoff: {
                    ...state.backoff,
                    tyres: nextBackoffOn429('tyres', state.backoff.tyres, nowMs),
                  },
                };
              }
            }
          }

          // 7. Weather
          if (isGroupDue(state, 'weather', nowMs, redisDegraded) && canCallGroup('weather', 1)) {
            try {
              const res = await source.fetchGroup('weather', { sessionKey, nowMs });
              recordCalls(res.upstreamCalls);
              const valid = parseValidRows(UpstreamWeatherSchema, res.data, 'weather', warn).valid;
              state = mergeWeather(state, valid, nowMs);
            } catch (err) {
              if (isRateLimitError(err)) {
                state = {
                  ...state,
                  backoff: {
                    ...state.backoff,
                    weather: nextBackoffOn429('weather', state.backoff.weather, nowMs),
                  },
                };
              }
            }
          }
        }
      } finally {
        state = { ...state, callTimestamps: pruneCallLog(callLog, nowMs) };
        const writeRes = await store.write(state, nowMs);
        redisDegraded = redisDegraded || writeRes.redisDegraded;
      }

      const response = projectLiveResponse(state, nowMs, {
        live: liveNow(state),
        redisDegraded,
        budgetExhausted: isBudgetExhausted() || state.callTimestamps.length >= BUDGET_HARD_CAP,
      });
      maybeLogTelemetry(nowMs, state.callTimestamps.length, response.degraded);
      return { kind: 'ok', response };
    },
  };
}
