import type { CSSProperties } from 'react';
import { Link } from '@/i18n/routing';
import { useLocale } from 'next-intl';
import type { NewsItem } from '@/lib/data/types';
import { localizedNewsTitle, localizedNewsSummary, newsDateLabel } from '@/lib/news/i18n';
import { detectTeamTag, estimateReadMinutes, hasNewsCover } from '@/lib/news/categories';
import { resolveTeamUiColor } from '@/config/team-colors';
import { NewsCover } from '@/components/news/NewsCover';

function storyAmbientColor(item: NewsItem): string {
  const team = detectTeamTag(item.title, item.summary);
  if (team) return resolveTeamUiColor(undefined, team);
  if (item.fallbackMedia?.result.status === 'image' && item.fallbackMedia.result.image.dominantColor) {
    return item.fallbackMedia.result.image.dominantColor;
  }
  return '#2b2f3a';
}

function SecondaryStory({ item }: { item: NewsItem }) {
  const locale = useLocale();
  const hasImage = hasNewsCover(item);
  const title = localizedNewsTitle(item, locale);
  const summary = localizedNewsSummary(item, locale);
  const ambient = storyAmbientColor(item);

  return (
    <Link
      href={`/news/${item.id}`}
      style={{ '--card-ambient': ambient } as CSSProperties}
      className={`group relative flex min-h-[210px] flex-1 flex-col justify-end overflow-hidden rounded-[var(--radius-lg)] p-4 sm:p-5 md:min-h-[205px] transition-all duration-300 ease-out active:scale-[0.99] ${hasImage
        ? 'apex-image-card'
        : 'apex-data-card border-l-2 border-l-accent/80 hover:border-l-accent'
        }`}
    >
      {hasImage ? (
        <>
          <NewsCover
            item={item}
            sizes="(max-width: 1024px) 92vw, 33vw"
            className="object-cover object-[50%_22%] opacity-95 transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
          <span aria-hidden className="apex-progressive-blur" />
          <span aria-hidden className="apex-ambient-bleed" />
        </>
      ) : null}
      <div className="relative z-10 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="data-tabular text-xs uppercase tracking-wider text-text-mid font-mono">
            {newsDateLabel(item, locale)} · {item.sourceName}
          </span>
          {item.sources.length > 1 ? (
            <span className="label-caps rounded-full border border-white/15 bg-black/45 px-2 py-0.5 text-[10px] font-mono text-text-hi/90 backdrop-blur-sm">
              {item.sources.length} {locale === 'tr' ? 'kaynak' : 'sources'}
            </span>
          ) : null}
        </div>
        <span
          className="line-clamp-3 font-condensed text-[clamp(1.125rem,1.4vw+0.7rem,1.375rem)] font-700 uppercase leading-[1.08] text-text-hi transition-colors group-hover:text-white [overflow-wrap:anywhere]"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {title}
        </span>
        {!hasImage && summary ? (
          <p className="line-clamp-2 text-xs text-text-mid font-normal leading-relaxed mt-0.5">
            {summary}
          </p>
        ) : null}
      </div>
    </Link>
  );
}

/**
 * Asymmetric 1+2 lead block — cinematic featured story (2/3) + stacked
 * secondary focus cards (1/3). Magazine masthead for /news.
 * Completely eliminates placeholder image artifacts when stories are imageless.
 */
export function NewsLeadBlock({
  lead,
  secondary,
}: {
  lead: NewsItem;
  secondary: NewsItem[];
}) {
  const locale = useLocale();
  const leadTitle = localizedNewsTitle(lead, locale);
  const rawSummary = localizedNewsSummary(lead, locale);
  // Prevent language bleed: if Turkish title is rendered but Turkish summary is missing, omit raw English excerpt.
  const leadSummary = locale === 'tr' && lead.titleTr && !lead.summaryTr ? '' : rawSummary;
  const readMins = estimateReadMinutes(rawSummary, leadTitle);
  const leadHasImage = hasNewsCover(lead);
  const side = secondary.slice(0, 2);
  const leadSourcesCount = lead.sources.length || lead.sourceLinks?.length || 1;
  const leadAmbient = storyAmbientColor(lead);

  return (
    <section
      data-capture="news-lead-block"
      className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5 lg:min-h-[440px]"
    >
      <Link
        href={`/news/${lead.id}`}
        style={{ '--card-ambient': leadAmbient } as CSSProperties}
        className={`group relative flex min-h-[310px] flex-col justify-end overflow-hidden rounded-[var(--radius-lg)] p-5 sm:min-h-[360px] md:p-8 lg:col-span-8 lg:min-h-[440px] transition-all duration-300 ease-out active:scale-[0.99] ${leadHasImage
          ? 'apex-image-card border-white/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_20px_52px_-20px_rgba(0,0,0,0.88)]'
          : 'apex-featured-card border-l-4 border-l-accent'
          }`}
      >
        {/* Top specular refraction reserved for Featured Story */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
        {leadHasImage ? (
          <>
            <NewsCover
              item={lead}
              sizes="(max-width: 1024px) 100vw, 66vw"
              className="object-cover object-[50%_22%] opacity-95 transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              priority
            />
            <span aria-hidden className="apex-progressive-blur" />
            <span aria-hidden className="apex-ambient-bleed" />
          </>
        ) : null}
        <div className="relative z-10 flex max-w-2xl flex-col gap-2 md:gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/45 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />
              {locale === 'tr' ? 'Öne Çıkan Hikâye' : 'Featured Story'}
            </span>
            {leadSourcesCount > 1 ? (
              <span className="label-caps rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-mono text-text-hi/85 backdrop-blur-md">
                {leadSourcesCount} {locale === 'tr' ? 'Kaynak' : 'Sources'}
              </span>
            ) : null}
          </div>
          <h2
            className="line-clamp-3 font-condensed text-[clamp(1.625rem,2.4vw+1rem,2.75rem)] font-700 uppercase leading-[1.03] tracking-tight text-text-hi transition-colors group-hover:text-white [overflow-wrap:anywhere]"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {leadTitle}
          </h2>
          {leadSummary ? (
            <p className="line-clamp-2 max-w-xl text-sm leading-relaxed text-text/90 sm:text-base">{leadSummary}</p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <span className="data-tabular text-xs text-text-mid font-mono">
              {readMins} {locale === 'tr' ? 'DK OKUMA' : 'MIN READ'}
            </span>
            <span className="text-text-low">·</span>
            <span className="data-tabular text-xs text-text-mid font-mono">
              {newsDateLabel(lead, locale)} · {lead.sourceName}
            </span>
          </div>
        </div>
      </Link>

      <div className="flex flex-col gap-4 lg:col-span-4 lg:gap-5">
        {side.map((item) => (
          <SecondaryStory key={item.id} item={item} />
        ))}
        {side.length === 0 ? (
          <div className="apex-data-card flex flex-1 items-center justify-center rounded-[var(--radius-lg)] p-6 text-center body-md text-text-low font-mono">
            {locale === 'tr' ? 'Yeni telgraf akışı bekleniyor…' : 'More dispatches loading…'}
          </div>
        ) : null}
      </div>
    </section>
  );
}
