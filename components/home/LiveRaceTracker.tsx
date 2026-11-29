'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import type { LiveTimingResponse } from '@/app/api/live-timing/route';
import { nextPollDelay } from '@/lib/home/livePoll';

const MAX_ROWS = 8;
/** Light i comes on at i × LIGHT_STEP_S; all five go out together at LIGHTS_OUT_S. */
const LIGHT_STEP_S = 0.45;
const LIGHTS_OUT_S = 2.6;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Home hero during the race window. With live timing (OpenF1 paid access) it
 * shows the running order; on the free tier OpenF1 locks the session, so it
 * shows the race-day panel instead: start lights going out, a race clock
 * counting from the green light, and where results will appear. After the
 * flag it says results are on the way and links to the round page.
 * Polling slows down while the source is locked or failing (plan 1.7).
 */
export function LiveRaceTracker({
  startMs,
  initialNowMs,
  resultsHref,
  sessionLabel,
  isRaceSession = true,
}: {
  startMs?: number | null;
  initialNowMs?: number | null;
  resultsHref?: string;
  sessionLabel?: string | null;
  isRaceSession?: boolean;
}) {
  const t = useTranslations('ui.home.live');
  const [data, setData] = useState<LiveTimingResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    async function poll() {
      let restricted = false;
      try {
        const res = await fetch('/api/live-timing', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as LiveTimingResponse;
        restricted = json.restricted === true;
        failures = 0;
        if (!cancelled) {
          setData(json);
          setFailed(false);
        }
      } catch {
        failures += 1;
        if (!cancelled) setFailed(true);
      }
      if (!cancelled) timer = setTimeout(poll, nextPollDelay({ failures, restricted }));
    }

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Running order available (paid live access).
  if (data?.live && !data.restricted && data.rows.length > 0) {
    const rows = data.rows.slice(0, MAX_ROWS);
    return (
      <div className="flex flex-col gap-2.5">
        <span className="label-caps flex items-center gap-2 text-accent">
          <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
          {t('live')} · {data.sessionName ?? sessionLabel ?? t('session')}
        </span>
        <ol className="flex max-w-md flex-col gap-1 font-mono text-[13px]">
          {rows.map((row) => (
            <li key={row.driverNumber} className="flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1 text-text-mid">
              <span className="w-4 text-right font-semibold tabular-nums text-text-hi">{row.position}</span>
              <span aria-hidden className="h-3.5 w-[3px] rounded-full" style={{ backgroundColor: row.teamColour }} />
              <span className="font-semibold text-text-hi">{row.code}</span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-text-mid">{row.fullName}</span>
              {row.interval ? <span className="tabular-nums text-text-low">{row.interval}</span> : null}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  // The session is over (OpenF1 unlocked, not live any more): results are on the way.
  if (data && !data.live) {
    return (
      <div className="flex max-w-md flex-col gap-2">
        <span className="flex items-center gap-3">
          <ChequeredFlag />
          <span className="font-condensed text-3xl font-bold uppercase italic leading-none text-text-hi" style={{ fontFamily: 'var(--font-condensed)' }}>
            {t('finishedTitle')}
          </span>
        </span>
        <span className="text-sm leading-snug text-text-mid">{t('finishedBody')}</span>
        {resultsHref ? (
          <Link href={resultsHref} className="label-caps w-fit text-accent transition-colors hover:text-text-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            {t('resultsLink')}
          </Link>
        ) : null}
      </div>
    );
  }

  // Session running without a live timing feed (free tier lock, or proxy connecting).
  return (
    <LightsOutPanel
      startMs={startMs ?? null}
      initialNowMs={initialNowMs ?? null}
      connecting={!data && !failed}
      resultsHref={resultsHref}
      sessionLabel={sessionLabel}
      isRaceSession={isRaceSession}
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
    const tick = () => setNow(Date.now());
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
          (r + c) % 2 === 0 ? <rect key={`${r}-${c}`} x={c * 5} y={r * 5} width="5" height="5" fill="var(--bg)" /> : null,
        ),
      )}
    </svg>
  );
}
