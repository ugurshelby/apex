import type { CSSProperties } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { countryName, formatDate } from '@/lib/i18n/format';
import Image from 'next/image';
import { ApexFallback } from '@/components/media/ApexFallback';
import { MediaAssetView } from '@/components/media/MediaAssetView';
import type { CircuitCard } from '@/lib/data/circuits';
import type { CircuitFacts } from '@/data/circuits/facts';
import type { MediaResult } from '@/lib/media/read';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { StatusChip } from '@/components/bento/StatusChip';

function formatRaceDate(date: string, locale: string): string {
  if (!date || date === '—') return '';
  const t = Date.parse(`${date}T12:00:00Z`);
  if (!Number.isFinite(t)) return date;
  return formatDate(t, locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export interface CircuitCardViewProps {
  card: CircuitCard;
  status: 'done' | 'next' | 'upcoming';
  media?: MediaResult | null;
  facts?: CircuitFacts | null;
  compact?: boolean;
}

/**
 * Apple WWDC & F1 Telemetry Circuit Card:
 * Features verified venue photography (or CAD fallback), multi-layer atmospheric
 * gradient scrim, luminescent floating track geometry watermark, and high-density
 * telemetry specs. Built with tactile spring feedback (active:scale-[0.985]) and
 * hairline specular top highlights.
 */
export function CircuitCardView({
  card,
  status,
  media,
  facts,
  compact = false,
}: CircuitCardViewProps) {
  const locale = useLocale();
  const t = useTranslations('ui.circuit');

  if (compact) {
    return (
      <Link
        href={`/circuits/${card.circuitId}`}
        className="group relative flex min-h-14 items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-surface/50 px-4 py-3 backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:bg-surface/80 active:scale-[0.99]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs text-text-low shrink-0 w-8">R{card.round}</span>
          <CountryFlag country={card.country} className="h-3 w-4 shrink-0 rounded-[2px]" />
          <span
            lang="en"
            className="truncate font-condensed text-base font-700 uppercase tracking-tight text-text-hi group-hover:text-white transition-colors"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {card.circuitName}
          </span>
          <span className="hidden sm:inline-block text-xs font-mono text-text-low truncate">
            {countryName(card.country, locale)}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {card.date && card.date !== '—' ? (
            <span className="hidden md:inline-block text-xs font-mono text-text-low tabular-nums">
              {formatRaceDate(card.date, locale)}
            </span>
          ) : null}
          <StatusChip status={status === 'next' ? 'next' : status} />
        </div>
      </Link>
    );
  }

  const ambient =
    media?.status === 'image' && media.image.dominantColor
      ? media.image.dominantColor
      : status === 'next'
        ? '#ff1801'
        : '#2b3442';

  const secondaryNote = facts?.signatureCorner
    ? facts.signatureCorner
    : facts?.lapRecord
      ? facts.lapRecord.split('—')[0]?.trim()
      : undefined;

  const hasMetrics = Boolean(facts?.lengthKm || facts?.corners);

  return (
    <Link
      href={`/circuits/${card.circuitId}`}
      data-capture="circuit-card"
      style={{ '--card-ambient': ambient } as CSSProperties}
      className="apex-image-card @container group relative flex min-h-[272px] sm:min-h-[296px] flex-col justify-between rounded-2xl border-white/[0.12] transition-[transform,border-color,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:border-white/[0.24] hover:shadow-[0_22px_48px_-16px_rgba(0,0,0,0.84)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[0.988] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100"
    >
      {/* Top hairline specular edge highlight */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-30 h-px bg-gradient-to-r from-transparent via-white/28 to-transparent opacity-75 transition-opacity duration-300 group-hover:opacity-100"
      />

      {/* Atmospheric Real Photography Background with Fallback */}
      <div className="absolute inset-0 overflow-hidden bg-surface-raised">
        {media?.status === 'image' ? (
          <MediaAssetView
            type="circuit"
            entityKey={card.circuitId}
            initialResult={media}
            alt={card.circuitName}
            name={card.circuitName}
            objectFit="cover"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="h-full w-full object-cover [filter:contrast(1.06)_saturate(0.96)] transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            showAttribution={false}
          />
        ) : (
          <ApexFallback kind="circuit" label={card.circuitName} />
        )}
      </div>

      {/* Progressive mask blur + calibrated dominant-tone atmospheric color bleed */}
      <span aria-hidden className="apex-progressive-blur z-10" />
      <span aria-hidden className="apex-ambient-bleed-deep z-10" />

      {/* Subtle hover ambient rim glow seeded from photo dominant color */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100 motion-reduce:transition-none"
        style={{
          boxShadow:
            'inset 0 0 0 1px color-mix(in oklab, var(--card-ambient, #ffffff) 26%, rgba(255,255,255,0.12))',
        }}
      />

      {/* Floating Track Outline Vector (kept clear of the top-right status pill) */}
      {card.svgSrc ? (
        <div className="pointer-events-none absolute right-4 top-14 z-20 h-12 w-12 @[380px]:h-14 @[380px]:w-14 opacity-35 transition-all duration-300 group-hover:opacity-70 group-hover:scale-105 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] motion-reduce:transition-none motion-reduce:group-hover:scale-100">
          <Image
            src={card.svgSrc}
            alt=""
            fill
            sizes="56px"
            className="object-contain brightness-0 invert drop-shadow-[0_0_8px_rgba(255,255,255,0.22)]"
          />
        </div>
      ) : null}

      {/* Card Header: Matching Level-2 Dark Glass Badges */}
      <div className="relative z-20 flex items-center justify-between gap-2 p-3.5 @[360px]:p-4 @[420px]:p-5">
        <span className="apex-glass-pill inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 font-mono text-[10.5px] font-semibold uppercase leading-none tracking-[0.11em] text-white/95 tabular-nums">
          <CountryFlag country={card.country} className="h-2.5 w-3.5 rounded-[2px] ring-1 ring-white/15" />
          <span>R{card.round}</span>
        </span>
        <StatusChip status={status} variant="glass" />
      </div>

      {/* Card Footer: Metadata, Balanced Title & Aligned Telemetry Micro-Bar */}
      <div className="relative z-20 flex flex-col gap-1.5 px-3.5 pb-3.5 pt-8 @[360px]:px-4 @[360px]:pb-4 @[420px]:px-5 @[420px]:pb-5 @[420px]:pt-10">
        <div className="flex items-center gap-1.5 font-mono text-[11px] @[360px]:text-xs font-medium uppercase tracking-[0.09em] text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]">
          <span className="truncate">{countryName(card.country, locale)}</span>
          {card.date && card.date !== '—' ? (
            <>
              <span aria-hidden className="text-white/45 shrink-0">·</span>
              <span className="tabular-nums shrink-0">{formatRaceDate(card.date, locale)}</span>
            </>
          ) : null}
        </div>

        <h3
          lang="en"
          className="font-condensed text-[1.28rem] @[360px]:text-[1.45rem] @[420px]:text-[1.58rem] font-700 leading-[1.06] @[360px]:leading-[1.02] tracking-[-0.01em] uppercase text-white [text-wrap:balance] drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)] line-clamp-2 [overflow-wrap:anywhere]"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {card.circuitName}
        </h3>

        {/* Telemetry Micro-Bar (Length · Corners | Signature Corner / Lap Record) */}
        {facts && (hasMetrics || secondaryNote) ? (
          <div className="mt-1.5 flex items-center justify-between gap-3 @[360px]:gap-4 border-t border-white/[0.12] pt-2.5 font-mono text-[10.5px] @[360px]:text-[11px] leading-none text-white/60">
            {hasMetrics ? (
              <div className="flex shrink-0 items-center gap-1.5 @[360px]:gap-2 whitespace-nowrap">
                {facts.lengthKm ? (
                  <span className="inline-flex items-baseline gap-1">
                    <span className="font-semibold tabular-nums text-white/95">
                      {facts.lengthKm}
                    </span>
                    <span className="text-white/55">km</span>
                  </span>
                ) : null}
                {facts.lengthKm && facts.corners ? (
                  <span aria-hidden className="text-white/30">·</span>
                ) : null}
                {facts.corners ? (
                  <span className="inline-flex items-baseline gap-1">
                    <span className="font-semibold tabular-nums text-white/95">
                      {facts.corners}
                    </span>
                    <span className="text-white/55">{t('cornersShort')}</span>
                  </span>
                ) : null}
              </div>
            ) : null}
            {secondaryNote ? (
              <span
                title={secondaryNote}
                className="min-w-0 flex-1 truncate text-right font-normal text-white/75 tabular-nums"
              >
                {secondaryNote}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
