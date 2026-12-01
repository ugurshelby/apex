import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import type { NewsItem } from '@/lib/data/types';
import { localizedNewsTitle } from '@/lib/news/i18n';
import { formatWireStamp } from '@/lib/news/categories';

export function PaddockReaction({ items }: { items: readonly NewsItem[] }) {
  const t = useTranslations('ui.pages.round.story');
  const locale = useLocale();
  if (items.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      <h3 className="label-caps font-mono text-text-mid">{t('paddockReaction')}</h3>
      <ul className="grid gap-2.5 md:grid-cols-3">
        {items.map((item) => {
          const sourceCount = Math.max(1, item.sources.length, item.sourceLinks?.length ?? 0);
          return (
            <li key={item.id}>
              <Link
                href={`/news/${item.id}`}
                className="group flex h-full flex-col justify-between gap-2 rounded-[var(--radius-chip)] border border-white/[0.08] bg-white/[0.025] p-3.5 transition-colors hover:border-white/20 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="line-clamp-3 text-sm font-medium leading-snug text-text-hi group-hover:text-white">
                  {localizedNewsTitle(item, locale)}
                </span>
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-text-low">
                  <span className="tabular-nums">{formatWireStamp(item.publishedTs)}</span>
                  <span className="rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-text-mid tabular-nums">
                    {t('sourcesCount', { count: sourceCount })}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
