'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import type { LiveTimingResponse } from '@/app/api/live-timing/route';
import { nextPollDelay } from '@/lib/home/livePoll';
import { deriveLiveViewState } from '@/lib/live/view';
import { LiveBoard } from '@/components/live/LiveBoard';
import { LiveBoardCompact } from '@/components/live/LiveBoardCompact';

/** Light i comes on at i × LIGHT_STEP_S; all five go out together at LIGHTS_OUT_S. */
const LIGHT_STEP_S = 0.45;
const LIGHTS_OUT_S = 2.6;
const CLIENT_FETCH_TIMEOUT_MS = 7_000;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function isFinishedPayload(json: LiveTimingResponse): boolean {
  return (
    !json.live ||
    json.session?.status === 'finished' ||
    json.track?.status === 'chequered'
  );
}

/**
 * Live session tracker for both the Home Hero (`variant="compact"`, Top 10)
 * and the Round Page (`variant="full"`, full timing tower + race control).
 *
 * Lifecycle guarantees:
 * - Polls `/api/live-timing` every 5s while visible, with a 7s AbortController
 *   timeout so half-open mobile links never wedge `inflight`.
 * - Pauses both polling and staleness ticks while `document.visibilityState === 'hidden'`,
 *   and immediately polls on tab return without flashing a false offline banner.
 * - Stops polling completely once the session finishes (`finished` / chequered flag).
 * - Preserves `LightsOutPanel` for the restricted free-tier state (§2.3).
 */
export function LiveRaceTracker({
  startMs,
  initialNowMs,
  resultsHref,
  sessionLabel,
  isRaceSession = true,
  variant = 'compact',
}: {
  startMs?: number | null;
  initialNowMs?: number | null;
  resultsHref?: string;
  sessionLabel?: string | null;
  isRaceSession?: boolean;
  variant?: 'compact' | 'full';
}) {
  const t = useTranslations('ui.home.live');
  const [data, setData] = useState<LiveTimingResponse | null>(null);
  const [failures, setFailures] = useState(0);
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? 0);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let clockTimer: ReturnType<typeof setInterval> | undefined;
    let activeAbort: AbortController | null = null;
    let consecutiveFailures = 0;
    let isRestricted = false;
    let isFinished = false;
    let inflight = false;

    const isCancelled = () => cancelled;

    const clearPollTimer = () => {
      if (pollTimer !== undefined) {
        clearTimeout(pollTimer);
        pollTimer = undefined;
      }
    };

    const stopClock = () => {
      if (clockTimer !== undefined) {
        clearInterval(clockTimer);
        clockTimer = undefined;
      }
    };

    const startClockIfActive = () => {
      if (clockTimer !== undefined || cancelled || isFinished || isRestricted) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      // 10s staleness check avoids redundant double re-renders on every healthy 5s poll.
      clockTimer = setInterval(() => {
        if (!isCancelled() && document.visibilityState !== 'hidden') {
          setNowMs(Date.now());
        }
      }, 10_000);
    };

    const scheduleNext = () => {
      clearPollTimer();
      if (isCancelled()) return;
      const hidden =
        typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const delay = nextPollDelay({
        failures: consecutiveFailures,
        restricted: isRestricted,
        hidden,
        finished: isFinished,
      });
      if (delay !== null) {
        pollTimer = setTimeout(() => {
          void poll();
        }, delay);
      }
    };

    async function poll() {
      if (isCancelled() || inflight || isFinished) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      inflight = true;
      const ctrl = new AbortController();
      activeAbort = ctrl;
      const abortTimer = setTimeout(() => {
        ctrl.abort();
      }, CLIENT_FETCH_TIMEOUT_MS);

      try {
        const res = await fetch('/api/live-timing', {
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as LiveTimingResponse;
        isRestricted = json.restricted === true;
        isFinished = !isRestricted && isFinishedPayload(json);
        consecutiveFailures = 0;
        if (!isCancelled()) {
          setData(json);
          setFailures(0);
          setNowMs(Date.now());
        }
        if (isFinished || isRestricted) {
          stopClock();
        } else {
          startClockIfActive();
        }
      } catch {
        if (!ctrl.signal.aborted || !isCancelled()) {
          consecutiveFailures += 1;
          if (!isCancelled()) {
            setFailures(consecutiveFailures);
            setNowMs(Date.now());
          }
        }
      } finally {
        clearTimeout(abortTimer);
        if (activeAbort === ctrl) activeAbort = null;
        inflight = false;
        scheduleNext();
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearPollTimer();
        stopClock();
      } else if (!isFinished) {
        clearPollTimer();
        void poll();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    void poll();

    return () => {
      cancelled = true;
      clearPollTimer();
      stopClock();
      activeAbort?.abort();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const view = deriveLiveViewState({
    data,
    failures,
    nowMs: nowMs > 0 ? nowMs : (initialNowMs ?? 0),
  });

  // Restricted (OpenF1 live-session lock without credentials): keep LightsOutPanel (§2.3).
  if (view.phase === 'restricted') {
    return (
      <LightsOutPanel
        startMs={startMs ?? null}
        initialNowMs={nowMs > 0 ? nowMs : (initialNowMs ?? null)}
        resultsHref={resultsHref}
        sessionLabel={sessionLabel}
        isRaceSession={isRaceSession}
      />
    );
  }

  // Session finished (chequered flag or post-session): results are on the way.
  if (view.phase === 'finished') {
    return (
      <div className="flex max-w-md flex-col gap-2">
        <span className="flex items-center gap-3">
          <ChequeredFlag />
          <span
            className="font-condensed text-3xl font-bold uppercase italic leading-none text-text-hi"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {t('finishedTitle')}
          </span>
        </span>
        <span className="text-sm leading-snug text-text-mid">{t('finishedBody')}</span>
        {resultsHref ? (
          <Link
            href={resultsHref}
            className="label-caps inline-flex min-h-11 w-fit items-center text-[#ff5b49] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            {t('resultsLink')}
          </Link>
        ) : null}
      </div>
    );
  }

  if (variant === 'full') {
    return <LiveBoard data={data} view={view} sessionLabel={sessionLabel} />;
  }

  return (
    <LiveBoardCompact
      data={data}
      view={view}
      resultsHref={resultsHref}
      sessionLabel={sessionLabel}
    />
  );
}

export function LightsOutPanel({
  startMs,
  initialNowMs = null,
  resultsHref,
  sessionLabel,
  isRaceSession = true,
}: {
  startMs: number | null;
  initialNowMs?: number | null;
  resultsHref?: string;
  sessionLabel?: string | null;
  isRaceSession?: boolean;
}) {
  const t = useTranslations('ui.home.live');
  const tHub = useTranslations('ui.pages.round.hub');
  const [now, setNow] = useState<number | null>(initialNowMs);

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      setNow(Date.now());
    };
    const start = () => {
      if (id !== undefined) return;
      tick();
      id = setInterval(tick, 1_000);
    };
    const stop = () => {
      if (id !== undefined) {
        clearInterval(id);
        id = undefined;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop();
      else start();
    };

    const first = setTimeout(() => {
      if (document.visibilityState !== 'hidden') start();
    }, 0);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(first);
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const elapsed = now !== null && startMs !== null ? Math.max(0, now - startMs) : null;
  const clock =
    elapsed === null
      ? '--:--:--'
      : `${pad(Math.floor(elapsed / 3_600_000))}:${pad(Math.floor((elapsed % 3_600_000) / 60_000))}:${pad(Math.floor((elapsed % 60_000) / 1000))}`;

  return (
    <div className="flex max-w-lg flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3.5">
        {isRaceSession ? (
          <span
            aria-hidden="true"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="apex-start-light h-3 w-3 rounded-full bg-surface-raised ring-1 ring-white/10"
                style={{
                  animation: `apexStartLight ${String(LIGHTS_OUT_S - i * LIGHT_STEP_S)}s linear ${String(i * LIGHT_STEP_S)}s both`,
                }}
              />
            ))}
          </span>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-emerald-200">
            <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 motion-reduce:animate-none" />
            {tHub('trackActive')}
          </span>
        )}
        {/* F1's own phrase ("Lights out") in race mode; active session title during FP/Qualifying/Sprint. */}
        <span
          lang={isRaceSession ? 'en' : undefined}
          className="font-condensed text-3xl font-bold uppercase italic leading-none text-white sm:text-4xl"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {isRaceSession ? t('lightsOut') : `${sessionLabel ?? t('session')} · ${tHub('liveBadge')}`}
        </span>
      </div>
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="label-caps text-[#ff5b49]">
          {isRaceSession ? t('raceClock') : tHub('sessionClock')}
        </span>
        <span
          className="font-mono text-[clamp(1.5rem,3.5vw,2.35rem)] font-semibold leading-none tabular-nums text-white"
          role="timer"
          aria-live="off"
        >
          {clock}
        </span>
      </div>
      <span className="text-sm leading-relaxed text-text-mid">{t('lockedBody')}</span>
      {resultsHref ? (
        <Link
          href={resultsHref}
          className="label-caps inline-flex min-h-11 w-fit items-center text-[#ff5b49] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          {t('resultsLink')}
        </Link>
      ) : null}
    </div>
  );
}

function ChequeredFlag() {
  return (
    <svg viewBox="0 0 20 20" className="h-7 w-7 shrink-0" aria-hidden="true">
      <rect width="20" height="20" rx="3" fill="var(--text-hi)" />
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3].map((c) =>
          (r + c) % 2 === 0 ? (
            <rect key={`${String(r)}-${String(c)}`} x={c * 5} y={r * 5} width="5" height="5" fill="var(--bg)" />
          ) : null,
        ),
      )}
    </svg>
  );
}
