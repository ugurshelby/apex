import { useTranslations } from 'next-intl';
import type { PenaltyFact } from '@/lib/pulse/facts';

export function Penalties({ penalties }: { penalties: readonly PenaltyFact[] }) {
  const t = useTranslations('ui.pages.round.story');
  if (penalties.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="label-caps font-mono text-text-mid">{t('penalties')}</h3>
        <span className="font-mono text-[11px] tabular-nums text-text-low">
          {penalties.length}
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {penalties.map((p, idx) => {
          const sanction =
            p.kind === 'drive_through'
              ? t('driveThrough')
              : p.kind === 'stop_go' && p.seconds !== null
                ? t('stopGoSeconds', { seconds: p.seconds })
                : p.seconds !== null
                  ? t('timeSeconds', { seconds: p.seconds })
                  : t('timePenalty');
          return (
            <li
              key={`${p.driver.code}-${String(p.issuedLap ?? 'post')}-${String(idx)}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-chip)] border border-white/[0.07] bg-white/[0.02] px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-hi">
                  {p.driver.name}
                  <span className="ml-2 font-mono text-xs font-bold text-violet-300">{sanction}</span>
                </p>
                {p.reason ? (
                  <p className="mt-0.5 text-xs text-text-mid">{p.reason}</p>
                ) : null}
              </div>
              <span className="shrink-0 rounded-full border border-white/10 bg-black/40 px-2 py-0.5 font-mono text-[10px] uppercase tabular-nums text-text-low">
                {p.postRace
                  ? t('postRace')
                  : p.issuedLap !== null
                    ? t('lapBadge', { lap: p.issuedLap })
                    : t('racePenalty')}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
