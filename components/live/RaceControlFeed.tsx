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

  function kindStyleFor(kind: LiveMessageKind): string {
    switch (kind) {
      case 'safety_car':
        return KIND_STYLES.safety_car;
      case 'flag':
        return KIND_STYLES.flag;
      case 'penalty':
        return KIND_STYLES.penalty;
      case 'incident':
        return KIND_STYLES.incident;
      case 'drs':
        return KIND_STYLES.drs;
      case 'other':
        return KIND_STYLES.other;
    }
  }

  function formatUtcHm(iso: string): string | null {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return null;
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
        <section
          aria-label={t('raceControlTitle')}
          className="rounded-xl border border-white/[0.08] bg-surface/80 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          <div className="mb-2.5 flex items-center justify-between">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-low">
                {t('raceControlTitle')}
            </h3>
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-text-low">
              FIA
            </span>
          </div>

          <ul className="flex flex-col divide-y divide-white/[0.06]">
                    {messages.map((msg) => {
                      const stamp = formatUtcHm(msg.at);
                      return (
            <li
              key={`${msg.at}-${msg.kind}-${msg.text}`}
              className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:gap-2.5"
            >
              <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] tabular-nums">
                <span
                  className={`rounded border px-1.5 py-0.5 font-semibold uppercase tracking-[0.08em] ${kindStyleFor(msg.kind)}`}
                >
                  {t(`messageKind.${msg.kind}`)}
                </span>
                {msg.lap !== undefined ? (
                  <span className="text-text-low">{t('lapShort', { lap: msg.lap })}</span>
                ) : null}
                {stamp ? <span className="text-text-low">{stamp}</span> : null}
              </div>
              <p
                lang="en"
                className="min-w-0 flex-1 font-mono text-xs leading-snug text-text-mid"
              >
            {msg.text}
          </p>
        </li>
        );
        })}
      </ul>
    </section >
  );
  }
