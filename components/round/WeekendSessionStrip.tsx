'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  getWeekendSessionsWithState,
  type WeekendSessionChip,
} from '@/lib/f1Calendar';
import { intlTag } from '@/lib/i18n/format';

export interface WeekendSessionStripProps {
  sessions: WeekendSessionChip[];
  initialNowMs: number;
  isHistorical: boolean;
  circuitTimeZone?: string | null;
}

function formatCompactSessionTime(
  startMs: number,
  locale: string,
  mounted: boolean,
  fallback: string,
): { day: string; clock: string } {
  if (!mounted) {
    const parts = fallback.split(' ');
    const clock = parts[parts.length - 1] ?? fallback;
    const day = parts.slice(0, -1).join(' ');
    return { day: day.slice(0, 3), clock };
  }
  const d = new Date(startMs);
  const tag = intlTag(locale);
  const day = d.toLocaleDateString(tag, { weekday: 'short' });
  const clock = d.toLocaleTimeString(tag, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return { day, clock };
}

/**
 * Pit Wall Weekend Session Strip — elevates the static timetable into a live
 * session bar showing DONE, LIVE (Level-3 glass + pulse), NEXT (Level-2 glass),
 * and UPCOMING slots across FP1–FP3, Sprint, Qualifying, and Race.
 */
export function WeekendSessionStrip({
  sessions,
  initialNowMs,
  isHistorical,
  circuitTimeZone,
}: WeekendSessionStripProps) {
  const locale = useLocale();
  const t = useTranslations('ui.pages.round.hub');
  const [nowMs, setNowMs] = useState<number>(initialNowMs);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const first = setTimeout(() => {
      setMounted(true);
      setNowMs(Date.now());
    }, 0);
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  if (sessions.length === 0) return null;

  const withState = getWeekendSessionsWithState(sessions, nowMs, { isHistorical });
  const gridCols =
    withState.length >= 6
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';

  return (
    <div
      data-capture="weekend-session-strip"
      className={`mt-3 grid gap-2 ${gridCols}`}
      aria-label={t('sessionTabsAria')}
    >
      {withState.map((s, idx) => {
        const { day, clock } = formatCompactSessionTime(s.startMs, locale, mounted, s.when);
        const isLive = s.state === 'live';
        const isNext = s.state === 'next';
        const isDone = s.state === 'done';
        const spanMobileFull = withState.length % 2 === 1 && idx === withState.length - 1;

        const circuitClock =
          mounted && circuitTimeZone
            ? new Date(s.startMs).toLocaleTimeString(intlTag(locale), {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
                timeZone: circuitTimeZone,
              })
            : null;
        const showTrackClock = circuitClock && circuitClock !== clock;

        return (
          <div
            key={s.id}
            className={[
              'relative flex flex-col justify-between gap-1.5 overflow-hidden rounded-xl border px-3 py-2.5 transition-colors duration-200',
              spanMobileFull ? 'col-span-2 sm:col-span-1' : '',
              isLive
                ? 'border-accent/55 bg-[linear-gradient(155deg,color-mix(in_oklab,var(--accent)_18%,#12141a)_0%,#0d0f14_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_10px_28px_-14px_rgba(255,24,1,0.45)] backdrop-blur-md'
                : isNext
                  ? 'border-white/[0.18] bg-white/[0.045] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md'
                  : isDone
                    ? 'border-white/[0.07] bg-white/[0.02]'
                    : 'border-white/[0.08] bg-white/[0.025]',
            ].join(' ')}
          >
            {isLive ? (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                style={{
                  background:
                    'linear-gradient(90deg, var(--accent) 0%, color-mix(in oklab, var(--accent) 55%, white) 55%, transparent 100%)',
                }}
              />
            ) : null}

            <div className="flex items-center justify-between gap-1.5">
              <span
                className={[
                  'font-mono text-[11px] font-bold uppercase tracking-[0.08em]',
                  isLive ? 'text-white' : isNext ? 'text-white/95' : isDone ? 'text-text-mid' : 'text-text-hi/85',
                ].join(' ')}
              >
                {s.label}
              </span>

              {isLive ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-accent/45 bg-accent/20 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase leading-none tracking-[0.08em] text-white">
                  <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
                  {t('liveBadge')}
                </span>
              ) : isNext ? (
                <span className="rounded-full border border-white/[0.15] bg-white/[0.08] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase leading-none tracking-[0.08em] text-white/85">
                  {t('nextBadge')}
                </span>
              ) : isDone ? (
                <span className="inline-flex items-center gap-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-text-low">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span className="sr-only">{t('doneBadge')}</span>
                </span>
              ) : null}
            </div>

            <div className="flex items-baseline justify-between gap-2 font-mono text-xs tabular-nums">
              <span className={isLive ? 'font-semibold text-white/95' : isDone ? 'text-text-low' : 'text-text-mid'}>
                <span className="uppercase">{day}</span>{' '}
                <span className={isLive ? 'text-white' : isNext ? 'text-white/90' : ''}>{clock}</span>
              </span>
              {showTrackClock ? (
                <span className="text-[10px] text-text-low/80">
                  {circuitClock}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
