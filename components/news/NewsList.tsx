import type { CSSProperties } from 'react';
import { Link } from '@/i18n/routing';
import { useLocale } from 'next-intl';
import type { NewsItem } from '@/lib/data/types';
import { localizedNewsTitle, localizedNewsSummary, newsDateLabel } from '@/lib/news/i18n';
import { detectTeamTag, estimateReadMinutes, hasNewsCover } from '@/lib/news/categories';
import { resolveTeamUiColor } from '@/config/team-colors';
import { NewsCover } from '@/components/news/NewsCover';

/**
 * A single wire item — cover image when available, else a clean editorial row without placeholder noise.
 * Links to our own /news/[id] detail page rather than the external source.
 */
export function WireItem({ item }: { item: NewsItem }) {
  const locale = useLocale();
  const hasImage = hasNewsCover(item);
  const title = localizedNewsTitle(item, locale);

  return (
    <Link
      href={`/news/${item.id}`}
      className="group flex flex-col gap-2 border-b border-hairline py-3.5 last:border-b-0 md:flex-row md:items-center md:gap-4 transition-colors hover:bg-white/[0.02] px-2 rounded-[var(--radius-chip)]"
    >
      {hasImage ? (
        <div className="relative h-40 w-full shrink-0 overflow-hidden rounded-[var(--radius-chip)] md:h-16 md:w-24 bg-surface">
          <NewsCover
            item={item}
            sizes="(max-width: 768px) 400px, 96px"
            className="object-cover transition-transform duration-200 group-hover:scale-105"
            showLabel={false}
            showCredit={false}
          />
        </div>
      ) : (
        <div className="hidden md:flex h-16 w-1.5 shrink-0 rounded-full bg-hairline group-hover:bg-accent transition-colors" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="data-tabular text-xs uppercase tracking-wider text-text-mid font-mono">
            {newsDateLabel(item, locale)} · {item.sourceName}
          </span>
          {item.sources.length > 1 ? (
            <span className="label-caps rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-mono text-text-mid">
              {item.sources.length} {locale === 'tr' ? 'kaynak' : 'sources'}
            </span>
          ) : null}
        </div>
        <span
          className="line-clamp-2 font-condensed text-lg font-700 leading-tight text-text transition-colors group-hover:text-text-hi break-words"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {title}
        </span>
      </div>
    </Link>
  );
}

/** "THE WIRE" list. Prefer real covers; keep imageless rows cleanly styled without fake graphics. */
export function NewsList({ items, heading }: { items: NewsItem[]; heading?: string }) {
  const locale = useLocale();
  const defaultHeading = locale === 'tr' ? 'TELGRAF AKIŞI' : 'THE WIRE';
  const label = heading ?? defaultHeading;

  return (
    <div className="flex flex-col gap-2">
      <span className="label-caps text-text-mid font-mono">{label}</span>
      {items.length === 0 ? (
        <p className="body-md py-4 text-text-mid">
          {locale === 'tr' ? 'Şu anda gösterilecek haber bulunmuyor.' : 'No headlines available right now.'}
        </p>
      ) : (
        <div className="flex flex-col">
          {items.map((item) => (
            <WireItem key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Grid card for the /news listing — desktop 3-col grid item, mobile full-width stack. */
export function NewsCard({ item }: { item: NewsItem }) {
  const locale = useLocale();
  const hasImage = hasNewsCover(item);
  const title = localizedNewsTitle(item, locale);
  const summary = localizedNewsSummary(item, locale);
  const readMins = estimateReadMinutes(summary, title);
  const detectedTeam = detectTeamTag(item.title, item.summary);
  const ambient = detectedTeam
    ? resolveTeamUiColor(undefined, detectedTeam)
    : item.fallbackMedia?.result.status === 'image' && item.fallbackMedia.result.image.dominantColor
      ? item.fallbackMedia.result.image.dominantColor
      : '#2b2f3a';

  if (hasImage) {
    return (
      <Link
        href={`/news/${item.id}`}
        data-capture="news-card"
        style={{ '--card-ambient': ambient } as CSSProperties}
        className="apex-image-card group relative flex min-h-[275px] flex-col justify-end rounded-[var(--radius-lg)] p-4 sm:p-5 transition-all duration-300 ease-out hover:-translate-y-0.5 active:scale-[0.99]"
      >
        <NewsCover
          item={item}
          sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
          className="object-cover object-[50%_22%] opacity-95 transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        />
        <span aria-hidden className="apex-progressive-blur" />
        <span aria-hidden className="apex-ambient-bleed" />
        <div className="relative z-10 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="data-tabular text-xs uppercase tracking-wider text-text-mid font-mono">
              {newsDateLabel(item, locale)} · {item.sourceName}
            </span>
            {item.sources.length > 1 ? (
              <span className="label-caps rounded-full border border-white/15 bg-black/45 px-2 py-0.5 text-[10px] font-mono text-text-hi/85 backdrop-blur-sm">
                {item.sources.length} {locale === 'tr' ? 'kaynak' : 'sources'}
              </span>
            ) : null}
          </div>
          <span
            className="line-clamp-3 font-condensed text-[clamp(1.2rem,1.2vw+0.8rem,1.45rem)] font-700 uppercase leading-[1.08] text-text-hi transition-colors group-hover:text-white [overflow-wrap:anywhere]"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {title}
          </span>
        </div>
      </Link>
    );
  }

  // Pure editorial card when no cover image exists — atmospheric tinted surface, never flat black.
  return (
    <Link
      href={`/news/${item.id}`}
      data-capture="news-card"
      style={{ '--card-ambient': ambient } as CSSProperties}
      className="apex-data-card group relative flex min-h-[275px] flex-col justify-between rounded-[var(--radius-lg)] border-l-2 border-l-accent/80 p-4 sm:p-5 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:border-white/20 hover:border-l-accent active:scale-[0.99]"
    >
      <div className="relative z-10 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="data-tabular text-xs uppercase tracking-wider text-text-mid font-mono">
            {newsDateLabel(item, locale)} · {item.sourceName}
          </span>
          {item.sources.length > 1 ? (
            <span className="label-caps rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-mono text-text-mid">
              {item.sources.length} {locale === 'tr' ? 'kaynak' : 'sources'}
            </span>
          ) : null}
        </div>
        <span
          className="line-clamp-3 font-condensed text-[clamp(1.2rem,1.2vw+0.8rem,1.45rem)] font-700 uppercase leading-[1.08] text-text-hi group-hover:text-white [overflow-wrap:anywhere]"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {title}
        </span>
        {summary ? (
          <p className="line-clamp-3 text-xs leading-relaxed text-text-mid font-normal sm:text-[13px]">
            {summary}
          </p>
        ) : null}
      </div>

      <div className="relative z-10 mt-4 flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-[11px] text-text-low font-mono">
        <span>{readMins} {locale === 'tr' ? 'DK OKUMA' : 'MIN READ'}</span>
        <span className="text-text-mid transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-white">
          ↗
        </span>
      </div>
    </Link>
  );
}
