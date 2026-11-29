import type { CSSProperties } from 'react';
import { Link } from '@/i18n/routing';
import { useLocale, useTranslations } from 'next-intl';
import type { Story } from '@/lib/data/stories';
import { truncateToWord } from '@/lib/text/truncateToWord';
import { ApexImage } from '@/components/media/ApexImage';

function storyEraTone(year?: number | string | null): string {
  const numericYear = typeof year === 'number' ? year : year ? Number.parseInt(year, 10) : NaN;
  if (!Number.isFinite(numericYear)) return '#3a2a24';
  if (numericYear < 1975) return '#59422f';
  if (numericYear < 1995) return '#6b2520';
  if (numericYear < 2014) return '#273a52';
  return '#263840';
}

/** Anthology hub story card — crisp upper imagery melting into progressive blur + ambient era bleed. */
export function StoryCard({ story, wide = false, priority = false }: { story: Story; wide?: boolean; priority?: boolean }) {
  const locale = useLocale();
  const tCat = useTranslations('anthology.categories');
  const categoryKey = story.category.replace(/\s+(\w)/g, (_, c: string) => c.toUpperCase()).replace(/^\w/, (c) => c.toLowerCase());
  const category = tCat.has(categoryKey) ? tCat(categoryKey) : story.category;
  const isTr = locale === 'tr';
  const title = isTr && story.titleTr ? story.titleTr : story.title;
  const subtitle = isTr && story.subtitleTr ? story.subtitleTr : story.subtitle;

  return (
    <Link
      href={`/anthology/${story.slug}`}
      data-capture="anthology-story-card"
      style={{ '--card-ambient': storyEraTone(story.year) } as CSSProperties}
      className={[
        'apex-image-card group relative flex min-h-[290px] sm:min-h-[330px] flex-col justify-end rounded-[var(--radius-lg)] p-5 sm:p-6 transition-all duration-300 ease-out hover:-translate-y-0.5 active:scale-[0.99]',
        wide ? 'md:min-h-[380px] md:p-7' : '',
      ].join(' ')}
    >
      <ApexImage
        src={story.heroImage}
        alt=""
        fill
        kind="media"
        priority={priority}
        sizes={wide ? '(max-width: 768px) 100vw, 66vw' : '(max-width: 768px) 100vw, 45vw'}
        className="object-cover object-[50%_20%] opacity-95 transition-transform duration-700 ease-out group-hover:scale-[1.04]"
      />
      <span aria-hidden="true" className="apex-progressive-blur" />
      <span aria-hidden="true" className="apex-ambient-bleed" />
      <div className="relative z-10 flex flex-col gap-1.5">
        <span className="label-caps flex items-center gap-1.5 text-text-hi/85">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {category}
          {story.year ? ` · ${story.year}` : ''}
        </span>
        <h3
          className={[
            'font-condensed font-700 uppercase leading-[1.04] tracking-tight text-text-hi transition-colors duration-200 group-hover:text-white [overflow-wrap:anywhere]',
            wide
              ? 'text-[clamp(1.75rem,2.4vw+0.9rem,2.75rem)]'
              : 'text-[clamp(1.375rem,1.6vw+0.85rem,1.95rem)]',
          ].join(' ')}
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {title}
        </h3>
        {subtitle ? (
          <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-text/85 sm:text-[15px]">
            {truncateToWord(subtitle, wide ? 160 : 100)}
          </p>
        ) : null}
      </div>
    </Link>
  );
}
