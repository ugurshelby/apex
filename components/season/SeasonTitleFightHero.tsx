import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { resolveTeamUiColor } from '@/config/team-colors';
import { getDriverLore } from '@/data/drivers';
import type { DriverStandingRow } from '@/lib/f1/mrdata';
import { YearScrubber } from '@/components/season/YearScrubber';
import { FilmGrain } from '@/components/layout/FilmGrain';
import { readableTextColor } from '@/lib/theme';

function scaledPoints(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}

function formatScaled(scaled: number): string {
  const value = scaled / 100;
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');
}

/**
 * Championship title-fight hero — compact split contender arena with scaled-integer
 * gap arithmetic, proportional battle bar, fixed top-left specular lighting, and
 * direct driver profile links.
 */
export function SeasonTitleFightHero({
  year,
  minSeason,
  currentSeason,
  leader,
  challenger,
}: {
  year: number;
  minSeason: number;
  currentSeason: number;
  leader: DriverStandingRow;
  challenger: DriverStandingRow | null;
}) {
  const t = useTranslations('ui.common');
  const ts = useTranslations('ui.season');
  const leaderColor = resolveTeamUiColor(leader.constructorId, leader.constructorName, year);
  const challengerColor = challenger
    ? resolveTeamUiColor(challenger.constructorId, challenger.constructorName, year)
    : leaderColor;

  const leaderScaled = scaledPoints(leader.points);
  const challengerScaled = challenger ? scaledPoints(challenger.points) : 0;
  const gapScaled = challenger ? Math.max(0, leaderScaled - challengerScaled) : leaderScaled;
  const totalScaled = Math.max(leaderScaled + challengerScaled, 1);
  const leaderSharePct = challenger
    ? Math.max(20, Math.min(80, Math.round((leaderScaled / totalScaled) * 100)))
    : 100;
  const challengerSharePct = 100 - leaderSharePct;

  const leaderNum =
    leader.permanentNumber ??
    (getDriverLore(leader.driverId)?.number != null ? String(getDriverLore(leader.driverId)?.number) : null);
  const challengerNum = challenger
    ? (challenger.permanentNumber ??
      (getDriverLore(challenger.driverId)?.number != null
        ? String(getDriverLore(challenger.driverId)?.number)
        : null))
    : null;

  return (
    <section
      data-capture="season-title-fight"
      style={
        {
          '--card-ambient': leaderColor,
          '--card-ambient-secondary': challengerColor,
        } as CSSProperties
      }
      className="apex-featured-card @container relative -mx-5 mb-7 rounded-[var(--radius-lg)] md:-mx-8 lg:-mx-16"
    >
      <FilmGrain className="absolute inset-0 h-full w-full" />

      {/* Dual team top specular split hairline */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[2px]"
        style={{
          background: challenger
            ? `linear-gradient(90deg, ${leaderColor} 0%, color-mix(in oklab, ${leaderColor} 55%, white) ${String(leaderSharePct)}%, ${challengerColor} 100%)`
            : `linear-gradient(90deg, ${leaderColor} 0%, transparent 100%)`,
        }}
      />

      {/* Top Ribbon: Eyebrow + Year Scrubber */}
      <div className="relative z-10 flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5 md:px-8 lg:px-10">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: leaderColor,
              boxShadow: `0 0 10px color-mix(in oklab, ${leaderColor} 70%, transparent)`,
            }}
          />
          <span className="label-caps text-white/85">{t('championship')}</span>
        </div>
        <YearScrubber year={year} minSeason={minSeason} currentSeason={currentSeason} />
      </div>

      {/* Compact Head-to-Head Contender Arena */}
      <div className="relative z-10 grid grid-cols-1 items-center gap-4 px-5 py-5 md:grid-cols-[minmax(0,1fr)_minmax(180px,240px)_minmax(0,1fr)] md:gap-6 md:px-8 md:py-6 lg:px-10">
        <ContenderWing
          side="left"
          driverId={leader.driverId}
          name={leader.driverName}
          familyName={leader.familyName}
          team={leader.constructorName}
          points={leader.points}
          position="P1"
          number={leaderNum}
          color={leaderColor}
          season={year}
          ptsLabel={t('pts')}
        />

        {/* Center Points Gap Pedestal + Proportional Split Telemetry Bar */}
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/[0.1] bg-[#0b0d12]/65 px-4 py-3.5 backdrop-blur-md shadow-[inset_1px_1px_0_rgba(255,255,255,0.1),0_10px_28px_-14px_rgba(0,0,0,0.85)]">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-text-low">
            {ts('pointsGap')}
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="hero-number text-[clamp(2rem,4vw,3.1rem)] leading-none text-white tabular-nums">
              {challenger ? `+${formatScaled(gapScaled)}` : leader.points}
            </span>
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-text-mid">
              {challenger ? ts('ptsGap') : ts('ptsLead')}
            </span>
          </div>

          {challenger ? (
            <div className="mt-1 flex w-full flex-col gap-1.5">
              <div className="relative flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06] shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)]">
                <div
                  className="h-full transition-[width] duration-500 motion-reduce:transition-none"
                  style={{
                    width: `${String(leaderSharePct)}%`,
                    background: `linear-gradient(90deg, color-mix(in oklab, ${leaderColor} 65%, transparent), ${leaderColor})`,
                  }}
                />
                <span aria-hidden className="w-0.5 shrink-0 bg-white/80 shadow-[0_0_8px_#ffffff]" />
                <div
                  className="h-full transition-[width] duration-500 motion-reduce:transition-none"
                  style={{
                    width: `${String(challengerSharePct)}%`,
                    background: `linear-gradient(90deg, ${challengerColor}, color-mix(in oklab, ${challengerColor} 65%, transparent))`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-text-low">
                <span style={{ color: readableTextColor(leaderColor) }}>{leaderSharePct}%</span>
                <span style={{ color: readableTextColor(challengerColor) }}>{challengerSharePct}%</span>
              </div>
            </div>
          ) : null}
        </div>

        {challenger ? (
          <ContenderWing
            side="right"
            driverId={challenger.driverId}
            name={challenger.driverName}
            familyName={challenger.familyName}
            team={challenger.constructorName}
            points={challenger.points}
            position="P2"
            number={challengerNum}
            color={challengerColor}
            season={year}
            ptsLabel={t('pts')}
          />
        ) : (
          <div className="hidden md:block" />
        )}
      </div>
    </section>
  );
}

function ContenderWing({
  side,
  driverId,
  name,
  familyName,
  team,
  points,
  position,
  number,
  color,
  season,
  ptsLabel,
}: {
  side: 'left' | 'right';
  driverId: string;
  name: string;
  familyName: string;
  team: string;
  points: string;
  position: string;
  number: string | null;
  color: string;
  season: number;
  ptsLabel: string;
}) {
  const isLeft = side === 'left';
  const align = isLeft ? 'items-start text-left' : 'items-end text-right';
  const accentText = readableTextColor(color);
  const surname = familyName && familyName !== '—' ? familyName : (name.split(' ').pop() ?? name);
  const given = name.toLowerCase().endsWith(surname.toLowerCase())
    ? name.slice(0, Math.max(0, name.length - surname.length)).trim()
    : '';

  return (
    <Link
      href={`/drivers/${driverId}?season=${String(season)}`}
      className={[
        'apex-tactile-press group/wing relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.09] px-4 py-4 transition-colors hover:border-white/[0.2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:px-5',
        align,
      ].join(' ')}
      style={{
        background: isLeft
          ? `linear-gradient(135deg, color-mix(in oklab, ${color} 18%, rgba(16,18,24,0.85)) 0%, rgba(11,13,18,0.8) 72%)`
          : `linear-gradient(225deg, color-mix(in oklab, ${color} 16%, rgba(16,18,24,0.85)) 0%, rgba(11,13,18,0.8) 72%)`,
        boxShadow: 'inset 1px 1px 0 rgba(255,255,255,0.09)',
      }}
    >
      {/* Side team vertical telemetry edge */}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-y-3 w-[3px] rounded-full ${isLeft ? 'left-0 rounded-l-none' : 'right-0 rounded-r-none'}`}
        style={{
          backgroundColor: color,
          boxShadow: `0 0 10px color-mix(in oklab, ${color} 65%, transparent)`,
        }}
      />

      {/* Sculptural car number watermark */}
      {number ? (
        <span
          aria-hidden
          className={`pointer-events-none absolute top-1 select-none font-condensed text-[4.5rem] font-700 italic leading-[0.82] tracking-[-0.04em] opacity-[0.11] transition-opacity duration-300 group-hover/wing:opacity-[0.18] sm:text-[5.5rem] ${
            isLeft ? 'right-3' : 'left-3'
          }`}
          style={{ fontFamily: 'var(--font-condensed)', color: accentText }}
        >
          #{number}
        </span>
      ) : null}

      <div className={`relative z-10 flex w-full flex-col gap-1 ${align}`}>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/[0.14] bg-[#0b0d12]/70 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-white/90">
            {position}
          </span>
          {given ? (
            <span lang="en" className="truncate font-mono text-[10.5px] uppercase tracking-[0.09em] text-text-mid">
              {given}
            </span>
          ) : null}
        </div>

        <span
          lang="en"
          className="mt-1 truncate font-condensed text-[clamp(1.5rem,2.6vw,2.2rem)] font-700 uppercase leading-[0.95] tracking-[-0.015em] text-white"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {surname}
        </span>

        <span className="font-mono text-xs font-medium" style={{ color: accentText }}>
          {team}
        </span>

        <div className="mt-2 flex items-baseline gap-1.5">
          <span className="hero-number text-[clamp(1.75rem,3vw,2.5rem)] leading-none text-white tabular-nums">
            {points}
          </span>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-white/55">
            {ptsLabel}
          </span>
        </div>
      </div>
    </Link>
  );
}
