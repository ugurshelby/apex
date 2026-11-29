'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Telemetry-style race countdown — days · hrs · min · sec in mono with
 * directional mechanical drum transitions (GPU-composited, reduced-motion safe).
 */
export function Countdown({ targetMs }: { targetMs: number }) {
  const t = useTranslations('ui.home.countdown');
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
    };
    const initial = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
    };
  }, []);

  if (now === null) {
    return (
      <div className="inline-flex items-center gap-2 font-mono text-sm tabular-nums text-text-low">
        <span>--</span>
        <span aria-hidden className="text-white/25">·</span>
        <span>--</span>
        <span aria-hidden className="text-white/25">·</span>
        <span>--</span>
        <span aria-hidden className="text-white/25">·</span>
        <span>--</span>
      </div>
    );
  }

  const diff = targetMs - now;
  if (diff <= 0) {
    return <span className="label-caps text-accent">{t('lightsOut')}</span>;
  }

  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff % 86_400_000) / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);

  const units = [
    { key: 'd', v: pad(d), l: t('d') },
    { key: 'h', v: pad(h), l: t('h') },
    { key: 'm', v: pad(m), l: t('m') },
    { key: 's', v: pad(s), l: t('s') },
  ];

  return (
    <div
      data-capture="timer"
      className="inline-flex flex-wrap items-center gap-2 font-mono text-text-hi md:gap-2.5"
      role="timer"
      aria-live="polite"
      aria-atomic="true"
      aria-label={t('aria', { d, h, m, s })}
    >
      {units.map((u) => (
        <span
          key={u.key}
          className="inline-flex items-baseline gap-1 rounded-xl border border-white/[0.09] bg-[#0b0d12]/65 px-2.5 py-1.5 shadow-[inset_1px_1px_0_rgba(255,255,255,0.08),inset_0_-2px_6px_rgba(0,0,0,0.45)] backdrop-blur-md"
        >
          <span className="overflow-hidden leading-none">
            <span
              key={`${u.key}-${u.v}`}
              className="apex-drum-down text-[clamp(1.3rem,3vw,2.1rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums text-white"
            >
              {u.v}
            </span>
          </span>
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-text-low">
            {u.l}
          </span>
        </span>
      ))}
    </div>
  );
}
