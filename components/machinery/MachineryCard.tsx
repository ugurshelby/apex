'use client';

import type { CSSProperties } from 'react';
import { Link } from '@/i18n/routing';
import { useLocale, useTranslations } from 'next-intl';
import type { MachineryCar } from '@/data/machinery/cars';
import type { MediaResult } from '@/lib/media/read';
import { MachineryVisual } from './MachineryVisual';
import { formatPercent } from '@/lib/i18n/format';

interface MachineryCardProps {
  car: MachineryCar;
  /** Server lookup for `iconic:<id>`: the photo when one exists, else the livery silhouette. */
  media?: MediaResult | null;
  /** First card on the page: its image is the LCP candidate, so it loads eagerly with high priority. */
  priority?: boolean;
}

export function MachineryCard({ car, media, priority = false }: MachineryCardProps) {
  const locale = useLocale();
  const isTr = locale === 'tr';
  const tC = useTranslations('ui.machinery.card');
  const ambient = car.accentColor || '#ff1801';

  return (
    <article
      data-capture="machinery-card"
      style={{ '--card-ambient': ambient } as CSSProperties}
      className="apex-image-card group relative flex flex-col justify-between rounded-[var(--radius-lg)] transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_22px_52px_-20px_rgba(0,0,0,0.88)]"
    >
      {/* Top Livery Accent Hairline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5"
        style={{
          background: `linear-gradient(90deg, ${ambient}, color-mix(in oklab, ${ambient} 35%, transparent) 65%, transparent)`,
        }}
      />

      {/* Full-Bleed Upper Visual flowing smoothly into Progressive Blur + Livery Ambient Bleed */}
      <div className="relative flex flex-col">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-surface-raised">
          <MachineryVisual
            car={car}
            media={media}
            priority={priority}
            objectFit="cover"
            objectPosition="center 55%"
            aspectRatio="16/10"
            sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="h-full w-full rounded-none [filter:contrast(1.04)_saturate(0.96)]"
          />

          {/* Floating Era & Year Pills */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-3.5 sm:p-4">
            <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-text-hi/90 backdrop-blur-md">
              {isTr ? car.eraTr : car.era}
            </span>
            <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-accent-text backdrop-blur-md">
              {car.year}
            </span>
          </div>

          {/* Progressive mask blur + livery ambient color bleed seamlessly merging photo into card body */}
          <span aria-hidden="true" className="apex-progressive-blur z-10" />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              background: `linear-gradient(to top, color-mix(in oklab, var(--surface) 98%, ${ambient} 2%) 0%, color-mix(in oklab, var(--surface) 74%, ${ambient} 18%) 28%, color-mix(in oklab, ${ambient} 14%, transparent) 55%, rgba(10,10,10,0.22) 100%)`,
            }}
          />
        </div>

        {/* Title & Innovation — overlaps smoothly out of the blurred bleed */}
        <div
          className="relative z-20 -mt-9 flex flex-col gap-2 px-4 pt-1 sm:px-5"
          style={{
            background: `linear-gradient(to bottom, transparent 0%, color-mix(in oklab, var(--surface) 95%, ${ambient} 5%) 24px, var(--surface) 100%)`,
          }}
        >
          <div>
            <span lang="en" className="label-caps block text-[11px] text-text-mid">
              {car.constructorName}
            </span>
            <h2
              lang="en"
              className="font-condensed text-[clamp(1.4rem,1.4vw+0.85rem,1.875rem)] font-700 uppercase leading-[1.02] tracking-tight text-text-hi transition-colors group-hover:text-white [overflow-wrap:anywhere]"
              style={{ fontFamily: 'var(--font-condensed)' }}
            >
              {car.fullName}
            </h2>
          </div>

          <p className="text-[13px] leading-relaxed text-text-mid sm:text-sm">
            {isTr ? car.keyInnovationTr : car.keyInnovationEn}
          </p>
        </div>
      </div>

      {/* Footer Stats & Restrained Glass CTA */}
      <div className="relative z-20 mt-4 flex flex-col gap-3.5 px-4 pb-4 pt-3 sm:px-5 sm:pb-5">
        <div className="grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-3.5 text-center font-mono text-xs">
          <div className="rounded-[var(--radius)] border border-white/[0.08] bg-white/[0.025] p-2">
            <span className="block text-[10px] uppercase tracking-wider text-text-low">{tC('races')}</span>
            <span className="font-bold tabular-nums text-text-hi">{car.achievements.races}</span>
          </div>
          <div className="rounded-[var(--radius)] border border-white/[0.08] bg-white/[0.025] p-2">
            <span className="block text-[10px] uppercase tracking-wider text-text-low">{tC('wins')}</span>
            <span className="font-bold tabular-nums text-accent-text">{car.achievements.wins}</span>
          </div>
          <div className="rounded-[var(--radius)] border border-white/[0.08] bg-white/[0.025] p-2">
            <span className="block text-[10px] uppercase tracking-wider text-text-low">{tC('win')}</span>
            <span className="font-bold tabular-nums text-emerald-400">{formatPercent(parseFloat(car.achievements.winRate), locale, 2)}</span>
          </div>
        </div>

        <Link
          href={`/machinery/${car.id}`}
          className="apex-cta-glass min-h-11 w-full justify-between rounded-[var(--radius)] px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-text-hi"
        >
          <span>{tC('inspectDossier')}</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}
