import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { resolveTeamUiColor } from '@/config/team-colors';
import { readableTextColor } from '@/lib/theme';
import { latinUpper } from '@/lib/i18n/caps';
import { CURRENT_SEASON } from '@/lib/f1Calendar';
import type { DriverStandingRow, ConstructorStandingRow } from '@/lib/f1/mrdata';

/**
 * Extracts the canonical F1 broadcast surname (e.g. "ANTONELLI", "VERSTAPPEN")
 * from a standing row without ever slicing a multi-word given name mid-string.
 */
export function driverBroadcastSurname(row: Pick<DriverStandingRow, 'driverName' | 'familyName'>): string {
  const family = row.familyName.trim();
  if (family) return latinUpper(family);
  const parts = row.driverName.trim().split(/\s+/).filter(Boolean);
  return latinUpper(parts[parts.length - 1] ?? row.driverName);
}

/**
 * Championship Pulse card: container-aware driver naming (full name on wide
 * desktop cards >= 360px inner width; crisp F1 broadcast surname on tablet and
 * mobile), vivid team-tinted P1 spotlight with specular rim, and slim luminous
 * telemetry lines for chasing drivers and top constructors.
 */
export function ChampionshipPulse({
  drivers,
  constructors,
  season,
  standingsRound,
}: {
  drivers: DriverStandingRow[];
  constructors: ConstructorStandingRow[];
  season: number;
  /** Round number the standings snapshot reflects (when upstream provides it). */
  standingsRound?: number | null;
}) {
  const t = useTranslations('ui.home.pulse');
  const [leader, ...rest] = drivers;
  const leaderPts = Number(leader?.points) || 0;
  const chasing = rest.slice(0, 4);
  const topConstructors = constructors.slice(0, 3);
  const constructorLead = Number(topConstructors[0]?.points) || 1;

  const leaderTeamColor = leader
    ? resolveTeamUiColor(leader.constructorId, leader.constructorName, season)
    : '#ff1801';
  const leaderTextAccent = readableTextColor(leaderTeamColor);

  return (
    <div className="@container flex h-full flex-col justify-between gap-4">
      {/* Header row — locked single-line across desktop, tablet, and mobile */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full animate-pulse"
            style={{
              backgroundColor: leaderTeamColor,
              boxShadow: `0 0 8px color-mix(in oklab, ${leaderTeamColor} 65%, transparent)`,
            }}
            aria-hidden="true"
          />
          <h2 className="whitespace-nowrap font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-text-mid @[340px]:text-xs @[340px]:tracking-[0.1em]">
            {t('heading')}
          </h2>
          {standingsRound != null ? (
            <span className="shrink-0 rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-text-mid tabular-nums">
              {t('afterRound', { round: standingsRound })}
            </span>
          ) : null}
        </div>
        <Link
          href={season === CURRENT_SEASON ? '/season' : `/season/${season}`}
          className="group/link inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-mid transition-colors duration-150 hover:text-white active:scale-95 @[340px]:text-xs @[340px]:tracking-wider"
        >
          <span>{t('standings')}</span>
          <span
            aria-hidden="true"
            className="inline-block transition-transform duration-150 ease-out group-hover/link:translate-x-0.5"
          >
            →
          </span>
        </Link>
      </div>

      {/* P1 Leader Spotlight — vivid team gradient, specular edge, controlled glass depth */}
      {leader ? (
        <Link
          href={`/drivers/${leader.driverId}?season=${String(season)}`}
          className="group relative flex min-h-[108px] items-center justify-between gap-3 overflow-hidden rounded-[var(--radius-lg)] border border-white/[0.15] px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_14px_34px_-14px_rgba(0,0,0,0.82)] backdrop-blur-md transition-all duration-200 ease-out hover:border-white/[0.26] active:scale-[0.985]"
          style={{
            background: `linear-gradient(135deg, color-mix(in oklab, ${leaderTeamColor} 30%, #15171b) 0%, color-mix(in oklab, ${leaderTeamColor} 12%, #111215) 54%, rgba(12,12,15,0.94) 100%)`,
          }}
        >
          {/* Specular top highlight rim */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px"
            style={{
              background: `linear-gradient(90deg, ${leaderTeamColor}, rgba(255,255,255,0.32) 45%, transparent 88%)`,
            }}
          />
          {/* Precision left team accent bar */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-3 left-0 w-1 rounded-r-full"
            style={{
              backgroundColor: leaderTeamColor,
              boxShadow: `0 0 12px color-mix(in oklab, ${leaderTeamColor} 70%, transparent)`,
            }}
          />
          {/* Soft upper-right ambient team glow */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-36 w-36 rounded-full opacity-30 blur-2xl transition-opacity duration-300 group-hover:opacity-45"
            style={{ backgroundColor: leaderTeamColor }}
          />

          {/* Leader Identity */}
          <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center gap-1 pl-1">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white backdrop-blur-sm">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: leaderTeamColor }}
                />
                {t('leader')}
              </span>
            </div>

            <h3
              lang="en"
              className="font-condensed text-[clamp(1.25rem,2cqi+0.85rem,1.5rem)] font-700 uppercase leading-[1.02] tracking-tight text-white transition-colors"
              style={{ fontFamily: 'var(--font-condensed)' }}
            >
              <span className="hidden @[335px]:inline">{latinUpper(leader.driverName)}</span>
              <span className="@[335px]:hidden">{driverBroadcastSurname(leader)}</span>
            </h3>

            <span
              lang="en"
              className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: leaderTextAccent }}
            >
              {leader.constructorName}
            </span>
          </div>

          {/* High-contrast Points Lockup */}
          <div className="relative z-10 flex shrink-0 flex-col items-end justify-center">
            <div className="flex items-baseline gap-1">
              <span
                className="font-condensed text-[clamp(1.9rem,3cqi+1.1rem,2.5rem)] font-700 tabular-nums leading-none tracking-tight text-white transition-all duration-300"
                style={{ fontFamily: 'var(--font-condensed)' }}
              >
                {leader.points}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-text-mid">
                {t('pts')}
              </span>
            </div>
          </div>
        </Link>
      ) : (
        <p className="body-md text-text-mid">{t('unavailable')}</p>
      )}

      {/* Chasing Drivers (P2-P5) — slim luminous telemetry lines & adaptive surname/full-name */}
      <div className="flex flex-col gap-1.5">
        {chasing.map((row) => {
          const pts = Number(row.points) || 0;
          const delta = Math.max(0, leaderPts - pts);
          const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);
          const width = leaderPts > 0 ? Math.min(100, Math.max(8, (pts / leaderPts) * 100)) : 8;

          return (
            <Link
              key={row.driverId}
              href={`/drivers/${row.driverId}?season=${String(season)}`}
              className="group/row flex flex-col gap-1.5 rounded-[var(--radius-chip)] px-2 py-1.5 transition-colors duration-150 ease-out hover:bg-white/[0.045] active:scale-[0.99]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-5 shrink-0 font-mono text-[11px] font-bold tabular-nums text-text-low transition-colors group-hover/row:text-text-hi">
                    P{row.position}
                  </span>
                  <span
                    lang="en"
                    className="whitespace-nowrap font-condensed text-[15px] font-700 uppercase tracking-tight text-text-hi transition-colors group-hover/row:text-white"
                    style={{ fontFamily: 'var(--font-condensed)' }}
                  >
                    <span className="hidden @[335px]:inline">{latinUpper(row.driverName)}</span>
                    <span className="@[335px]:hidden">{driverBroadcastSurname(row)}</span>
                  </span>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full border border-white/[0.09] bg-white/[0.035] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-text/90 backdrop-blur-sm transition-colors duration-150 group-hover/row:border-white/[0.18] group-hover/row:text-white">
                  −{delta} {t('pts')}
                </span>
              </div>

              {/* Refined slim telemetry track with luminous tip */}
              <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                <span
                  className="relative flex h-full items-center justify-end rounded-full transition-[width] duration-500 ease-out"
                  style={{
                    width: `${String(width)}%`,
                    background: `linear-gradient(90deg, color-mix(in oklab, ${color} 42%, transparent) 0%, ${color} 84%, color-mix(in oklab, ${color} 65%, white) 100%)`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="h-full w-1.5 rounded-full bg-white/85"
                    style={{ boxShadow: `0 0 8px ${color}` }}
                  />
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Constructors Section */}
      {topConstructors.length > 0 ? (
        <div className="mt-0.5 flex flex-col gap-2 border-t border-white/[0.08] pt-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-text-low">
              {t('constructors')}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-text-low">
              {t('points')}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {topConstructors.map((row) => {
              const pts = Number(row.points) || 0;
              const width = Math.min(100, Math.max(8, (pts / constructorLead) * 100));
              const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);

              return (
                <Link
                  key={row.constructorId}
                  href={`/teams/${row.constructorId}?season=${String(season)}`}
                  className="group/team flex flex-col gap-1.5 rounded-[var(--radius-chip)] px-2 py-1 transition-colors duration-150 ease-out hover:bg-white/[0.045] active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: color,
                          boxShadow: `0 0 6px color-mix(in oklab, ${color} 60%, transparent)`,
                        }}
                        aria-hidden="true"
                      />
                      <span
                        lang="en"
                        className="truncate font-mono text-xs font-medium uppercase tracking-wide text-text-hi/90 transition-colors group-hover/team:text-white"
                      >
                        {row.constructorName}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-text-hi/90 transition-colors group-hover/team:text-white">
                      {row.points}
                    </span>
                  </div>

                  <div className="relative h-[2.5px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <span
                      className="relative flex h-full items-center justify-end rounded-full transition-[width] duration-500 ease-out"
                      style={{
                        width: `${String(width)}%`,
                        background: `linear-gradient(90deg, color-mix(in oklab, ${color} 40%, transparent) 0%, ${color} 86%, color-mix(in oklab, ${color} 65%, white) 100%)`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-full w-1 rounded-full bg-white/80"
                        style={{ boxShadow: `0 0 6px ${color}` }}
                      />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
