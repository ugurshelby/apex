import { useTranslations } from 'next-intl';
import type { MoversResult, MoverItem } from '@/lib/pulse/view';

function MoverList({
  title,
  items,
  positive,
}: {
  title: string;
  items: readonly MoverItem[];
  positive: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-low">
        {title}
      </h4>
      <ul className="flex flex-col gap-1.5">
        {items.map((m) => (
          <li
            key={m.driverCode + m.driverName}
            className="flex items-center justify-between gap-2 rounded-[var(--radius-chip)] border border-white/[0.07] bg-white/[0.02] px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden
                className="h-6 w-1 shrink-0 rounded-full"
                style={{ backgroundColor: m.color }}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-hi">{m.driverName}</p>
                <p className="font-mono text-[11px] tabular-nums text-text-low">
                  P{m.grid} → P{m.finish}
                </p>
              </div>
            </div>
            <span
              className={[
                'shrink-0 rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums',
                positive
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300',
              ].join(' ')}
            >
              {m.delta > 0 ? `+${String(m.delta)}` : String(m.delta)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Movers({ movers }: { movers: MoversResult }) {
  const t = useTranslations('ui.pages.round.story');
  if (movers.gainers.length === 0 && movers.losers.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <h3 className="label-caps font-mono text-text-mid">{t('movers')}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoverList title={t('gainers')} items={movers.gainers} positive />
        <MoverList title={t('losers')} items={movers.losers} positive={false} />
      </div>
    </div>
  );
}
