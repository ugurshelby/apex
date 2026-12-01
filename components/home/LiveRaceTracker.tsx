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

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Live session tracker for both the Home Hero (`variant="compact"`, Top 10)
 * and the Round Page (`variant="full"`, full timing tower + race control).
 *
 * Polls `/api/live-timing` every 5s while the browser tab is visible, pauses
 * completely when the tab is hidden (`visibilitychange`), and immediately
 * refreshes on tab return. Renders all 7 Phase 25 states (`connecting`, `live`,
 * `delayed`, `disconnected`, `restricted`, `suspended`, `finished`) while
 * keeping `LightsOutPanel` intact for the restricted free-tier state (§2.3).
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
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let consecutiveFailures = 0;
    let isRestricted = false;
    let inflight = false;

    const clearTimer = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (cancelled) return;
      const hidden =
        typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const delay = nextPollDelay({
        failures: consecutiveFailures,
        restricted: isRestricted,
        hidden,
      });
      if (delay !== null) {
        timer = setTimeout(() => {
          void poll();
        }, delay);
      }
    };

    const isCancelled = () => cancelled;

    async function poll() {
      if (isCancelled() || inflight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      inflight = true;
      try {
        const res = await fetch('/api/live-timing', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as LiveTimingResponse;
        isRestricted = json.restricted === true;
        consecutiveFailures = 0;
        if (!isCancelled()) {
          setData(json);
          setFailures(0);
          setNowMs(Date.now());
        }
      } catch {
        consecutiveFailures += 1;
        if (!isCancelled()) {
          setFailures(consecutiveFailures);
          setNowMs(Date.now());
        }
      } finally {
        inflight = false;
        scheduleNext();
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearTimer();
      } else {
        clearTimer();
        void poll();
      }
    };

    const clockId = setInterval(() => {
      if (!cancelled) setNowMs(Date.now());
    }, 5_000);

    document.addEventListener('visibilitychange', onVisibilityChange);
    void poll();

    return () => {
      cancelled = true;
      clearTimer();
      clearInterval(clockId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const view = deriveLiveViewState({ data, failures, nowMs });

  // Restricted (OpenF1 live-session lock without credentials): keep LightsOutPanel (§2.3).
  if (view.phase === 'restricted') {
    return (
      <LightsOutPanel
        startMs={startMs ?? null}
        initialNowMs={initialNowMs ?? null}
        connecting={false}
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
            className="label-caps w-fit text-accent transition-colors hover:text-text-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
  connecting,
  resultsHref,
  sessionLabel,
  isRaceSession = true,
}: {
  startMs: number | null;
  initialNowMs?: number | null;
  connecting: boolean;
  resultsHref?: string;
  sessionLabel?: string | null;
  isRaceSession?: boolean;
}) {
  const t = useTranslations('ui.home.live');
  const tHub = useTranslations('ui.pages.round.hub');
  const [now, setNow] = useState<number | null>(initialNowMs);
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const elapsed = now !== null && startMs !== null ? Math.max(0, now - startMs) : null;
  const clock =
    elapsed === null
      ? '--:--:--'
      : `${pad(Math.floor(elapsed / 3_600_000))}:${pad(Math.floor((elapsed % 3_600_000) / 60_000))}:${pad(Math.floor((elapsed % 60_000) / 1000))}`;

  return (
    <div className="flex max-w-lg flex-col gap-3" aria-busy={connecting}>
      <div className="flex flex-wrap items-center gap-3.5">
        {isRaceSession ? (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
            role="img"
            lang="en"
            aria-label={t('lightsOut')}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                aria-hidden
                className="h-3 w-3 rounded-full bg-surface-raised ring-1 ring-white/10"
                style={{
                  animation: `apexStartLight ${String(LIGHTS_OUT_S - i * LIGHT_STEP_S)}s linear ${String(i * LIGHT_STEP_S)}s both`,
                }}
              />
            ))}
          </span>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-300">
            <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 motion-reduce:animate-none" />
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
        <span className="label-caps text-accent">
          {isRaceSession ? t('raceClock') : tHub('sessionClock')}
        </span>
        <span className="font-mono text-[clamp(1.5rem,3.5vw,2.35rem)] font-semibold leading-none tabular-nums text-white" role="timer" aria-live="off">
          {clock}
        </span>
      </div>
      <span className="text-sm leading-relaxed text-text-mid">{t('lockedBody')}</span>
      {resultsHref ? (
        <Link
          href={resultsHref}
          className="label-caps w-fit text-accent transition-colors hover:text-text-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {t('resultsLink')}
        </Link>
      ) : null}
    </div>
  );
}

function ChequeredFlag() {
  return (
    <svg viewBox="0 0 20 20" className="h-7 w-7 shrink-0" aria-hidden>
      <rect width="20" height="20" rx="3" fill="var(--text-hi)" />
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2, 3].map((c) =>
          (r + c) % 2 === 0 ? <rect key={`${String(r)}-${String(c)}`} x={c * 5} y={r * 5} width="5" height="5" fill="var(--bg)" /> : null,
        ),
      )}
    </svg>
  );
}
