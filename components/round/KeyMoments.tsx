import { useTranslations } from 'next-intl';
import type { KeyMomentItem, KeyMomentKind } from '@/lib/pulse/view';

function dotClassFor(kind: KeyMomentKind): string {
  switch (kind) {
    case 'red_flag':
      return 'bg-accent shadow-[0_0_8px_rgba(255,24,1,0.75)]';
    case 'safety_car':
    case 'vsc':
      return 'bg-amber-400';
    case 'penalty':
      return 'bg-violet-400';
    case 'incident':
      return 'bg-orange-400';
    case 'lead_change':
      return 'bg-emerald-400';
    default:
      return 'bg-white/70';
  }
}

export function KeyMoments({ moments }: { moments: readonly KeyMomentItem[] }) {
  const t = useTranslations('ui.pages.round.story');
  if (moments.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="label-caps font-mono text-text-mid">{t('keyMoments')}</h3>
        <span className="font-mono text-[11px] tabular-nums text-text-low">
          {t('momentsCount', { count: moments.length })}
        </span>
      </div>

      <ol className="relative ml-2.5 flex flex-col gap-3 border-l border-white/[0.1] pl-5">
        {moments.map((m, idx) => (
          <li key={`${String(m.lap ?? 'x')}-${String(idx)}`} className="relative">
            <span
              aria-hidden
              className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-surface ${dotClassFor(m.kind)}`}
            />
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              {m.lap !== null ? (
                <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tabular-nums text-text-hi">
                  {t('lapBadge', { lap: m.lap })}
                </span>
              ) : null}
              <p className="text-sm leading-relaxed text-text">{m.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
