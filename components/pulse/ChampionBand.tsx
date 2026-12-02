import type { CSSProperties } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { latinUpper } from '@/lib/i18n/caps';
import { raceName } from '@/lib/i18n/format';
import { readableTextColor } from '@/lib/theme';
import type { TitleDecision } from '@/lib/data/pulse';
import type { Age, RankedChampion } from '@/lib/pulse/championship';

/** Bars start at this age so the gap between the youngest champions stays visible. */
const BAR_BASE_DAYS = 18 * 365;
const FALLBACK_TEAM_COLOR = '#ff1801';
const SAFE_HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function ageDays(a: Age): number {
  return a.years * 365 + a.days;
}

/** Ensures missing or malformed team colors fall back safely to Apex Red. */
export function resolveSafeTeamColor(teamColor?: string | null): string {
  const trimmed = teamColor?.trim() ?? '';
  return SAFE_HEX_RE.test(trimmed) ? trimmed : FALLBACK_TEAM_COLOR;
}

/**
 * Selects a compact 3-row podium slice for the youngest comparison panel.
 * If the current champion sits at rank 4 or 5, keeps top 2 + current row so the
 * panel stays compact while always highlighting the active champion.
 */
function compactYoungestRows(top: readonly RankedChampion[]): Array<{ row: RankedChampion; rank: number }> {
  const indexed = top.map((row, idx) => ({ row, rank: idx + 1 }));
  if (indexed.length <= 3) return indexed;
  const firstThree = indexed.slice(0, 3);
  if (firstThree.some((x) => x.row.current)) return firstThree;
  const currentEntry = indexed.find((x) => x.row.current);
  return currentEntry ? [...indexed.slice(0, 2), currentEntry] : firstThree;
}

/**
 * Champion mode band: compact, cinematic banner shown once the
 * drivers' title is mathematically settled. Adapts its layout automatically:
 *   - Historical milestone (top-5 youngest, season wins record, early clinch >= 3 left)
 *     surfaces a focused right-hand telemetry panel.
 *   - Standard championship seasons stay single-focus with a compact stat strip and CTA,
 *     never showing irrelevant record lists or empty filler.
 */
export function ChampionBand({
  decision,
  teamColor,
}: {
  decision: TitleDecision;
  teamColor?: string | null;
}) {
  const t = useTranslations('ui.pulse');
  const locale = useLocale();
  const safeColor = resolveSafeTeamColor(teamColor);
  const textAccent = readableTextColor(safeColor);

  const first = decision.driverName
    .slice(0, Math.max(0, decision.driverName.length - decision.familyName.length))
    .trim();
  const decidedRace = decision.raceName ? raceName(decision.raceName, locale) : null;
  const margin =
    decision.currentRivalPoints != null
      ? Math.max(0, decision.currentPoints - decision.currentRivalPoints)
      : Math.max(0, decision.points - decision.rivalPoints);
  const isSeasonComplete =
    decision.seasonComplete === true ||
    (decision.standingsRound != null && decision.totalRounds > 0 && decision.standingsRound >= decision.totalRounds);
  const remainingRaces = isSeasonComplete ? 0 : (decision.liveRacesLeft ?? decision.racesLeft);
  const rivalSurname = decision.rivalName?.trim().split(/\s+/).pop() ?? null;
  const milestone = decision.milestone;

  const milestoneBadge =
    milestone?.kind === 'youngest'
      ? milestone.rank === 1
        ? t('youngestEver')
        : t('youngestRank', { rank: milestone.rank })
      : milestone?.kind === 'season_wins'
        ? milestone.isNewRecord
          ? t('seasonWinsRecordBadge')
          : t('seasonWinsTiedBadge')
        : milestone?.kind === 'early_clinch'
          ? t('earlyClinchBadge', { races: milestone.racesLeft })
          : null;

  const hasMilestonePanel = milestone !== null;

  return (
    <section
      data-capture="champion-band"
      data-season-complete={isSeasonComplete ? 'true' : undefined}
      aria-label={t('championKicker', { season: decision.season })}
      style={{ '--card-ambient': safeColor } as CSSProperties}
      className="apex-featured-card group relative rounded-[var(--radius-lg)]"
    >
      {/* Top specular team-tinted refraction edge */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px"
        style={{
          background: `linear-gradient(90deg, ${safeColor}, rgba(255,255,255,0.28) 42%, transparent 84%)`,
        }}
      />
      {/* Ambient team aura — restrained, never neon */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 56% 125% at 10% 50%, color-mix(in oklab, ${safeColor} 28%, transparent), transparent 72%)`,
        }}
      />
      {/* Left precision team bar */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-1"
        style={{ backgroundColor: safeColor }}
      />
      {/* Quiet sculptural race-number watermark for visual character on wider screens */}
      {decision.permanentNumber ? (
        <span
          aria-hidden
          className="hero-number pointer-events-none absolute -bottom-5 left-[38%] hidden select-none text-[8.5rem] italic leading-none text-white/[0.035] lg:block"
        >
          {decision.permanentNumber}
        </span>
      ) : null}

      <div
        className={[
          'relative z-10 grid gap-4 p-4 sm:p-5 lg:px-6 lg:py-5',
          hasMilestonePanel
            ? 'md:grid-cols-[minmax(0,1.25fr)_minmax(290px,0.95fr)] md:items-center md:gap-6'
            : 'md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-6',
        ].join(' ')}
      >
        {/* Left Zone: Champion Identity & Scannable Spec Strip */}
        <div className="flex min-w-0 flex-col gap-2.5">
          {/* Row 1: Compact badges */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: safeColor }} />
              {t('championKicker', { season: decision.season })}
            </span>
            {decision.constructorName ? (
              <span
                lang="en"
                className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-text-mid"
              >
                {decision.constructorName}
              </span>
            ) : null}
            {milestoneBadge ? (
              <span
                className="rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
                style={{
                  borderColor: `color-mix(in oklab, ${safeColor} 45%, rgba(255,255,255,0.14))`,
                  backgroundColor: `color-mix(in oklab, ${safeColor} 14%, rgba(10,10,10,0.45))`,
                  color: textAccent,
                }}
              >
                {milestoneBadge}
              </span>
            ) : null}
          </div>

          {/* Row 2: Sculptural Driver Lockup */}
          <Link
            href={`/drivers/${decision.driverId}`}
            className="group/driver flex w-fit max-w-full items-end gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:gap-3"
          >
            {decision.permanentNumber ? (
              <span
                className="hero-number shrink-0 text-[clamp(2.4rem,3.6vw+0.8rem,3.65rem)] italic leading-[0.82]"
                style={{ color: textAccent }}
                aria-hidden
              >
                {decision.permanentNumber}
              </span>
            ) : null}
            <span className="min-w-0">
              {first ? (
                <span lang="en" className="block font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-mid">
                  {first}
                </span>
              ) : null}
              <span
                lang="en"
                className="inline-flex items-baseline gap-2 font-condensed text-[clamp(1.75rem,2.6vw+0.8rem,2.85rem)] font-bold uppercase italic leading-[0.94] tracking-tight text-white [overflow-wrap:anywhere] transition-colors group-hover/driver:text-text-hi"
                style={{ fontFamily: 'var(--font-condensed)' }}
              >
                <span>{latinUpper(decision.familyName)}</span>
                <span
                  aria-hidden
                  className="text-base not-italic text-text-low transition-transform duration-150 group-hover/driver:translate-x-0.5 group-hover/driver:text-white"
                >
                  →
                </span>
              </span>
            </span>
          </Link>

          {/* Row 3: Concise Telemetry Meta Strip (replaces multi-line prose wall) */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-text-mid">
            {decidedRace ? (
              <span className="inline-flex items-center gap-1.5 text-text">
                {decision.round > 0 ? (
                  <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-bold text-text-hi">
                    {t('roundTag', { round: decision.round })}
                  </span>
                ) : null}
                <span>{decidedRace}</span>
              </span>
            ) : null}
            {decidedRace ? <span aria-hidden className="text-white/20">·</span> : null}
            <span className="tabular-nums text-text-hi font-semibold">
              {decision.currentPoints} {t('pointsShort').toUpperCase()}
            </span>
            {margin > 0 ? (
              <>
                <span aria-hidden className="text-white/20">·</span>
                <span className="tabular-nums" style={{ color: textAccent }}>
                  +{margin}
                  {rivalSurname ? ` / ${rivalSurname}` : ''}
                </span>
              </>
            ) : null}
            {isSeasonComplete ? (
              <>
                <span aria-hidden className="text-white/20">·</span>
                <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-text-hi">
                  {t('seasonComplete')}
                </span>
              </>
            ) : remainingRaces > 0 ? (
              <>
                <span aria-hidden className="text-white/20">·</span>
                <span className="tabular-nums text-text-mid">
                  {t('racesRemaining', { races: remainingRaces })}
                </span>
              </>
            ) : null}
            {milestone?.kind === 'youngest' ? (
              <>
                <span aria-hidden className="text-white/20">·</span>
                <span className="tabular-nums font-semibold" style={{ color: textAccent }}>
                  {t('age', { years: milestone.age.years, days: milestone.age.days })}
                </span>
              </>
            ) : null}
          </div>
        </div>

        {/* Right Zone: Conditional Milestone Panel OR Compact Standard Telemetry Strip */}
        {milestone?.kind === 'youngest' ? (
          <YoungestPanel
            top={milestone.top}
            previousYoungest={milestone.rank === 1 ? milestone.previousYoungest : null}
            safeColor={safeColor}
            textAccent={textAccent}
          />
        ) : milestone?.kind === 'early_clinch' ? (
          <EarlyClinchPanel
            racesLeft={milestone.racesLeft}
            round={milestone.round}
            totalRounds={milestone.totalRounds}
            margin={margin}
            safeColor={safeColor}
            textAccent={textAccent}
          />
        ) : milestone?.kind === 'season_wins' ? (
          <SeasonWinsPanel
            wins={milestone.wins}
            previousRecord={milestone.previousRecord}
            safeColor={safeColor}
            textAccent={textAccent}
          />
        ) : (
          <StandardSummaryPanel
            driverId={decision.driverId}
            points={decision.currentPoints}
            wins={decision.wins}
            margin={margin}
            textAccent={textAccent}
          />
        )}
      </div>
    </section>
  );
}

function YoungestPanel({
  top,
  previousYoungest,
  safeColor,
  textAccent,
}: {
  top: readonly RankedChampion[];
  previousYoungest: RankedChampion | null;
  safeColor: string;
  textAccent: string;
}) {
  const t = useTranslations('ui.pulse');
  const rows = compactYoungestRows(top);
  const maxDays = Math.max(...rows.map((x) => ageDays(x.row.age)), BAR_BASE_DAYS + 1);

  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-3.5 py-3 backdrop-blur-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-text-mid">
          {t('youngestTitle')}
        </span>
        {previousYoungest ? (
          <span className="truncate font-mono text-[10px] text-text-low">
            {t('previousShort', {
              name: previousYoungest.name.split(' ').pop() ?? previousYoungest.name,
              season: previousYoungest.season,
            })}
          </span>
        ) : null}
      </div>

      <ol className="flex flex-col gap-2">
        {rows.map(({ row, rank }) => {
          const width = Math.max(
            10,
            Math.min(100, ((ageDays(row.age) - BAR_BASE_DAYS) / (maxDays - BAR_BASE_DAYS)) * 100),
          );
          return (
            <li key={`${String(row.season)}-${row.name}`} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className={`min-w-0 truncate ${row.current ? 'font-semibold text-white' : 'text-text-mid'}`}>
                  <span className="data-tabular mr-1 text-[11px] text-text-low">{rank}.</span>
                  <span lang="en">{row.name}</span>{' '}
                  <span className="data-tabular text-[11px] text-text-low">{row.season}</span>
                </span>
                <span
                  className="data-tabular shrink-0 text-[11px] font-medium"
                  style={row.current ? { color: textAccent } : undefined}
                >
                  {t('ageCompact', { years: row.age.years, days: row.age.days })}
                </span>
              </div>
              <span aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${String(width)}%`,
                    backgroundColor: row.current ? safeColor : 'rgba(255,255,255,0.24)',
                  }}
                />
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function EarlyClinchPanel({
  racesLeft,
  round,
  totalRounds,
  margin,
  safeColor,
  textAccent,
}: {
  racesLeft: number;
  round: number;
  totalRounds: number;
  margin: number;
  safeColor: string;
  textAccent: string;
}) {
  const t = useTranslations('ui.pulse');
  const pct = totalRounds > 0 ? Math.min(100, Math.max(8, Math.round((round / totalRounds) * 100))) : 100;

  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-black/30 px-4 py-3 backdrop-blur-sm">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-text-mid">
          {t('earlyClinchTitle')}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-text-low">
          {t('roundProgress', { round, total: totalRounds })}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <span className="font-condensed text-2xl font-bold uppercase italic leading-none text-white" style={{ fontFamily: 'var(--font-condensed)' }}>
          <span style={{ color: textAccent }}>{t('racesRemaining', { races: racesLeft })}</span>
        </span>
        {margin > 0 ? (
          <span className="font-mono text-xs font-semibold tabular-nums text-text-mid">
            +{margin} {t('pointsShort').toUpperCase()}
          </span>
        ) : null}
      </div>

      <span aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <span className="block h-full rounded-full" style={{ width: `${String(pct)}%`, backgroundColor: safeColor }} />
      </span>
    </div>
  );
}

function SeasonWinsPanel({
  wins,
  previousRecord,
  safeColor,
  textAccent,
}: {
  wins: number;
  previousRecord: { wins: number; season: number; name: string };
  safeColor: string;
  textAccent: string;
}) {
  const t = useTranslations('ui.pulse');

  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-4 py-3 backdrop-blur-sm">
      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-text-mid">
        {t('seasonWinsTitle')}
      </span>
      <div className="flex items-baseline justify-between gap-3">
        <span className="hero-number text-3xl leading-none" style={{ color: textAccent }}>
          {wins}
        </span>
        <span className="font-mono text-[11px] text-text-low">
          {t('previousShort', {
            name: previousRecord.name.split(' ').pop() ?? previousRecord.name,
            season: previousRecord.season,
          })}{' '}
          ({previousRecord.wins})
        </span>
      </div>
      <span aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
        <span className="block h-full w-full rounded-full" style={{ backgroundColor: safeColor }} />
      </span>
    </div>
  );
}

function StandardSummaryPanel({
  driverId,
  points,
  wins,
  margin,
  textAccent,
}: {
  driverId: string;
  points: number;
  wins: number;
  margin: number;
  textAccent: string;
}) {
  const t = useTranslations('ui.pulse');

  return (
    <div className="flex flex-wrap items-center gap-2.5 md:justify-end">
      <div className="flex items-center gap-2">
        <div className="rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2 text-center">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
            {t('pointsShort')}
          </span>
          <span className="hero-number text-xl leading-none text-white">{points}</span>
        </div>
        {wins > 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2 text-center">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
              {t('winsShort')}
            </span>
            <span className="hero-number text-xl leading-none" style={{ color: textAccent }}>
              {wins}
            </span>
          </div>
        ) : null}
        {margin > 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2 text-center">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
              {t('marginShort')}
            </span>
            <span className="hero-number text-xl leading-none text-text-hi">+{margin}</span>
          </div>
        ) : null}
      </div>
      <Link
        href={`/drivers/${driverId}`}
        className="apex-cta-glass label-caps min-h-10 px-4 py-2 text-[11px] text-text-hi"
      >
        {t('profile')}
        <span aria-hidden>→</span>
      </Link>
    </div>
  );
}
