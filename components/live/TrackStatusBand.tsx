'use client';

import { useTranslations } from 'next-intl';
import type { LiveFastestLap, LiveWeather, TrackStatusCode } from '@/lib/live/types';

/**
 * Broadcast-grade track status strip (Faz 25.4).
 *
 * Accessibility:
 * - Only this band carries `aria-live="polite"` so flag changes announce once
 *   without spamming screen readers on every 5s timing update.
 * - Never relies on colour alone: every status renders its localized label.
 */

const STATUS_STYLE: Record<
  TrackStatusCode,
  { border: string; bg: string; dot: string; text: string; pulse: boolean }
> = {
  green: {
    border: 'border-emerald-400/35',
    bg: 'bg-emerald-500/12',
    dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]',
    text: 'text-emerald-200',
    pulse: false,
  },
  yellow: {
    border: 'border-amber-400/45',
    bg: 'bg-amber-500/15',
    dot: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]',
    text: 'text-amber-200',
    pulse: true,
  },
  sc: {
    border: 'border-amber-400/60',
    bg: 'bg-amber-500/20',
    dot: 'bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.85)]',
    text: 'text-amber-100',
    pulse: true,
  },
  vsc: {
    border: 'border-amber-400/50',
    bg: 'bg-amber-500/15',
    dot: 'bg-amber-300',
    text: 'text-amber-100',
    pulse: true,
  },
  red: {
    border: 'border-[#ff1801]/70',
    bg: 'bg-[#ff1801]/22',
    dot: 'bg-[#ff1801] shadow-[0_0_12px_rgba(255,24,1,0.9)]',
    text: 'text-white',
    pulse: true,
  },
  chequered: {
    border: 'border-white/30',
    bg: 'bg-white/[0.08]',
    dot: 'bg-white',
    text: 'text-white',
    pulse: false,
  },
};

export interface TrackStatusBandProps {
  status: TrackStatusCode;
  sinceLap?: number;
  lap?: number;
  totalLaps?: number;
  fastestLap?: LiveFastestLap;
  weather?: LiveWeather;
  compact?: boolean;
}

function statusStyleFor(status: TrackStatusCode) {
  switch (status) {
    case 'green':
      return STATUS_STYLE.green;
    case 'yellow':
      return STATUS_STYLE.yellow;
    case 'sc':
      return STATUS_STYLE.sc;
    case 'vsc':
      return STATUS_STYLE.vsc;
    case 'red':
      return STATUS_STYLE.red;
    case 'chequered':
      return STATUS_STYLE.chequered;
  }
}

export function TrackStatusBand({
  status,
  sinceLap,
  lap,
  totalLaps,
  fastestLap,
  weather,
  compact = false,
}: TrackStatusBandProps) {
  const t = useTranslations('ui.home.live');
  const style = statusStyleFor(status);
  const statusLabel = t(`trackStatus.${status}`);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${style.border} ${style.bg}`}
      aria-live="polite"
      aria-atomic="true"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${style.dot} ${style.pulse ? 'animate-pulse motion-reduce:animate-none' : ''}`}
          />
          <span
            className={`font-mono text-[11px] font-bold uppercase tracking-[0.12em] ${style.text}`}
          >
            {statusLabel}
          </span>
        </span>

        {sinceLap !== undefined && status !== 'green' ? (
          <span className="rounded-md border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-text-mid tabular-nums">
            {t('lapShort', { lap: sinceLap })}
          </span>
        ) : null}

        {lap !== undefined ? (
          <span className="rounded-md border border-white/12 bg-black/45 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-white tabular-nums">
            {totalLaps !== undefined
              ? t('lapOfTotal', { lap, total: totalLaps })
              : t('lapSingle', { lap })}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
        {fastestLap ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#b356fe]/45 bg-[#b356fe]/15 px-2 py-0.5 text-[#e2c2ff]">
            <span className="font-bold uppercase tracking-[0.08em] text-[#d19bff]">
              {t('fastestLapShort')}
            </span>
            <span className="font-bold text-white">{fastestLap.code}</span>
            <span>{fastestLap.time}</span>
          </span>
        ) : null}

        {!compact && weather ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-black/40 px-2 py-0.5 text-text-mid">
            <span>
              {t('airTemp', { value: Math.round(weather.airC) })}
            </span>
            <span aria-hidden className="text-white/25">·</span>
            <span>
              {t('trackTemp', { value: Math.round(weather.trackC) })}
            </span>
            {weather.rain ? (
              <>
                <span aria-hidden className="text-white/25">·</span>
                <span className="font-semibold text-sky-300">{t('rain')}</span>
              </>
            ) : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}
