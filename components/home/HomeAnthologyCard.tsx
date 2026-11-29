'use client';

import type { CSSProperties } from 'react';
import { Link } from '@/i18n/routing';
import { useLocale, useTranslations } from 'next-intl';
import type { Story } from '@/lib/data/stories';
import { truncateToWord } from '@/lib/text/truncateToWord';
import { ApexImage } from '@/components/media/ApexImage';

export function HomeAnthologyCard({ story }: { story: Story }) {
  const locale = useLocale();
  const isTr = locale === 'tr';
  const tH = useTranslations('ui.home.anthologyCard');
  const title = isTr && story.titleTr ? story.titleTr : story.title;
  const subtitle = isTr && story.subtitleTr ? story.subtitleTr : story.subtitle;
  const parsedYear = story.year ? Number.parseInt(story.year, 10) : NaN;
  const eraAmbient = Number.isFinite(parsedYear) && parsedYear < 2000 ? '#5c2a22' : '#2a3846';

  return (
    <Link
      href={`/anthology/${story.slug}`}
      data-capture="home-anthology-card"
      style={{ '--card-ambient': eraAmbient } as CSSProperties}
      className="apex-image-card group relative flex h-full min-h-[248px] flex-col justify-between rounded-[var(--radius-lg)] transition-all duration-300 ease-out active:scale-[0.985]"
    >
      {/* Crisp upper imagery flowing into progressive blur + ambient bleed */}
      <ApexImage
        src={story.heroImage}
        alt=""
        fill
        kind="media"
        sizes="(max-width: 1024px) 85vw, 33vw"
        className="object-cover object-[50%_18%] opacity-95 transition-transform duration-700 ease-out group-hover:scale-[1.04]"
      />

      <span aria-hidden="true" className="apex-progressive-blur" />
      <span aria-hidden="true" className="apex-ambient-bleed" />

      {/* Top Floating Glass Badge */}
      <div className="relative z-10 flex items-center justify-between gap-2 p-4 sm:p-5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white shadow-sm backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {tH('anthology')}{story.year ? ` · ${story.year}` : ''}
        </span>
        <span className="rounded-full border border-white/15 bg-black/40 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-text-hi/85 backdrop-blur-md">
          {tH('longRead')}
        </span>
      </div>

      {/* Bottom Content Area */}
      <div className="relative z-10 flex flex-col gap-1.5 p-4 pt-6 sm:p-5 sm:pt-8">
        <h2
          className="font-condensed text-[clamp(1.375rem,1.4vw+0.85rem,1.875rem)] font-700 uppercase italic leading-[1.04] tracking-tight text-white transition-colors duration-200 group-hover:text-accent-text [overflow-wrap:anywhere]"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {title}
        </h2>

        {subtitle ? (
          <p className="line-clamp-2 text-[13px] leading-relaxed text-text/85 sm:text-sm">
            {truncateToWord(subtitle, 140)}
          </p>
        ) : null}

        <div className="mt-1 flex items-center gap-1 font-mono text-xs font-semibold uppercase tracking-wider text-accent-text transition-colors duration-150 group-hover:text-white">
          <span>{tH('readStory')}</span>
          <span
            aria-hidden="true"
            className="inline-block transition-transform duration-200 ease-out group-hover:translate-x-1"
          >
            →
          </span>
        </div>
      </div>
    </Link>
  );
}
