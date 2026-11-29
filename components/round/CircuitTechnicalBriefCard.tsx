import type { CSSProperties } from 'react';
import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { BentoCard } from '@/components/bento/BentoCard';
import { MediaAssetView } from '@/components/media/MediaAssetView';
import { ApexFallback } from '@/components/media/ApexFallback';
import { GlossaryLinkedText } from '@/components/glossary/GlossaryLinkedText';
import type { CircuitFacts } from '@/data/circuits/facts';
import type { MediaResult } from '@/lib/media/read';
import { seasonHasDrs } from '@/lib/f1Calendar';

export interface CircuitTechnicalBriefCardProps {
  circuitId: string;
  circuitName: string;
  locality?: string | null;
  countryLabel?: string | null;
  year: number;
  facts: CircuitFacts;
  media?: MediaResult | null;
  svgSrc?: string | null;
  locale: string;
}

/**
 * Companion right-column Circuit Technical Brief & Track Telemetry card on the
 * Round page — balances the Session Standings hub on desktop & tablet with
 * venue photography (progressive blur + ambient bleed), track geometry, and specs.
 */
export async function CircuitTechnicalBriefCard({
  circuitId,
  circuitName,
  locality,
  countryLabel,
  year,
  facts,
  media,
  svgSrc,
  locale,
}: CircuitTechnicalBriefCardProps) {
  const tHub = await getTranslations({ locale, namespace: 'ui.pages.round.hub' });
  const tc = await getTranslations({ locale, namespace: 'ui.circuit' });

  const ambient =
    media?.status === 'image' && media.image.dominantColor
      ? media.image.dominantColor
      : '#2b3442';

  const characterTraits = facts.character
    ? facts.character
        .split('·')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const lapRecordTime = facts.lapRecord ? facts.lapRecord.split('—')[0]?.trim() : null;
  const lapRecordHolder = facts.lapRecord ? facts.lapRecord.split('—')[1]?.trim() : null;
  const showDrs = seasonHasDrs(year) && facts.drsZones != null;

  return (
    <BentoCard
      span={4}
      ambientColor={ambient}
      captureId="circuit-technical-brief"
      className="flex flex-col gap-4 self-start lg:sticky lg:top-24"
    >
      {/* Visual Venue Banner with Progressive Blur + Ambient Bleed + Track Vector */}
      <div
        style={{ '--card-ambient': ambient } as CSSProperties}
        className="apex-image-card relative flex min-h-[168px] flex-col justify-end overflow-hidden rounded-xl border-white/[0.12]"
      >
        <div className="absolute inset-0 overflow-hidden bg-surface-raised">
          {media?.status === 'image' ? (
            <MediaAssetView
              type="circuit"
              entityKey={circuitId}
              initialResult={media}
              alt={circuitName}
              name={circuitName}
              objectFit="cover"
              sizes="(max-width: 1024px) 100vw, 33vw"
              className="h-full w-full object-cover [filter:contrast(1.06)_saturate(0.95)]"
              showAttribution={false}
            />
          ) : (
            <ApexFallback kind="circuit" label={circuitName} />
          )}
        </div>

        <span aria-hidden className="apex-progressive-blur z-10" />
        <span aria-hidden className="apex-ambient-bleed-deep z-10" />

        {svgSrc ? (
          <div className="pointer-events-none absolute right-3 top-3 z-20 h-14 w-14 opacity-70 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            <Image
              src={svgSrc}
              alt=""
              fill
              sizes="56px"
              className="object-contain brightness-0 invert"
            />
          </div>
        ) : null}

        <div className="relative z-20 flex flex-col gap-0.5 p-3.5 pt-10">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.11em] text-accent-text drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
            {tHub('briefTitle')}
          </span>
          <h2
            lang="en"
            className="font-condensed text-xl font-700 uppercase leading-[1.04] tracking-tight text-white [text-wrap:balance] drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {circuitName}
          </h2>
          {locality || countryLabel ? (
            <span className="font-mono text-[11px] text-white/75">
              {[locality, countryLabel].filter(Boolean).join(' · ')}
            </span>
          ) : null}
        </div>
      </div>

      {/* 2x2 Track Telemetry Spec Grid */}
      <div className="grid grid-cols-2 gap-2">
        {facts.lengthKm != null ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-text-low">
              {tHub('lengthLabel')}
            </span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-white">
              {facts.lengthKm} <span className="text-xs font-normal text-text-mid">km</span>
            </span>
          </div>
        ) : null}

        {facts.corners != null ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-text-low">
              {tHub('cornersLabel')}
            </span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-white">
              {facts.corners} <span className="text-xs font-normal text-text-mid">{tc('cornersShort')}</span>
            </span>
          </div>
        ) : null}

        {showDrs ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-text-low">
              {tHub('drsLabel')}
            </span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-white">
              {facts.drsZones}
            </span>
          </div>
        ) : facts.firstGp != null ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-text-low">
              {tHub('firstGpLabel')}
            </span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-white">
              {facts.firstGp}
            </span>
          </div>
        ) : null}

        {lapRecordTime ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-text-low">
              {tHub('lapRecordLabel')}
            </span>
            <span className="mt-1 block font-mono text-sm font-bold tabular-nums text-[#d39bff]">
              {lapRecordTime}
            </span>
            {lapRecordHolder ? (
              <span className="block truncate font-mono text-[10px] text-text-low">
                {lapRecordHolder}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Signature Corner Callout */}
      {facts.signatureCorner ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2 font-mono text-xs">
          <span className="text-[10px] uppercase tracking-[0.09em] text-text-low">
            {tHub('signatureCornerLabel')}
          </span>
          <span className="truncate font-medium text-white/90">{facts.signatureCorner}</span>
        </div>
      ) : null}

      {/* Character Trait Chips */}
      {characterTraits.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {characterTraits.map((trait) => (
            <span
              key={trait}
              className="rounded-full border border-white/[0.1] bg-white/[0.035] px-2.5 py-1 font-mono text-[10.5px] text-text-mid"
            >
              {trait}
            </span>
          ))}
        </div>
      ) : null}

      {/* Editorial Technical Brief */}
      {facts.note ? (
        <p className="body-sm text-text-mid leading-relaxed border-t border-white/[0.08] pt-3">
          <GlossaryLinkedText text={facts.note} locale={locale} />
        </p>
      ) : null}

      {/* Circuit Profile Deep Link */}
      <div className="pt-1">
        <Link
          href={`/circuits/${circuitId}`}
          className="inline-flex items-center font-mono text-xs font-medium uppercase tracking-[0.08em] text-white/85 transition-colors hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {tHub('openCircuit')}
        </Link>
      </div>
    </BentoCard>
  );
}
