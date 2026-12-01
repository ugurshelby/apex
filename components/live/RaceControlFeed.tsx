'use client';

import { useTranslations } from 'next-intl';
import type { LiveControlMessage, LiveMessageKind } from '@/lib/live/types';

/**
 * FIA Race Control feed for the live timing tower (last 6 messages).
 * Kind badges are localized; official FIA message text stays verbatim English.
 */

const KIND_STYLES: Record<LiveMessageKind, string> = {
  safety_car: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
  flag: 'border-[#ff1801]/45 bg-[#ff1801]/15 text-red-200',
  penalty: 'border-rose-400/45 bg-rose-500/15 text-rose-200',
  incident: 'border-orange-400/40 bg-orange-500/12 text-orange-200',
  drs: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200',
  other: 'border-white/15 bg-white/[0.05] text-text-mid',
};

function formatUtcHm(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}

export interface RaceControlFeedProps {
  messages: readonly LiveControlMessage[];
}

export function RaceControlFeed({ messages }: RaceControlFeedProps) {
  const t = useTranslations('ui.home.live');

  if (messages.length === 0) return null;

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0b0c10]/75 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-text-low">
          {t('raceControlTitle')}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-low">
          FIA
        </span>
      </div>

      <ul className="flex flex-col divide-y divide-white/[0.06]">
        {messages.map((msg, idx) => (
          <li
            key={`${msg.at}-${String(idx)}`}
            className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-2.5"
          >
            <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums">
              <span
                className={`rounded border px-1.5 py-0.5 font-semibold uppercase tracking-[0.08em] ${KIND_STYLES[msg.kind]}`}
              >
                {t(`messageKind.${msg.kind}`)}
              </span>
              {msg.lap !== undefined ? (
                <span className="text-text-low">{t('lapShort', { lap: msg.lap })}</span>
              ) : null}
              <span className="text-text-low">{formatUtcHm(msg.at)}</span>
            </div>
            <p
              lang="en"
              className="min-w-0 flex-1 font-mono text-[11.5px] leading-snug text-text-mid"
            >
              {msg.text}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
