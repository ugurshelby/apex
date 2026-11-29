import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { resolveTeamUiColor } from '@/config/team-colors';
import { CURRENT_SEASON } from '@/lib/f1Calendar';
import type { DriverStandingRow, ConstructorStandingRow } from '@/lib/f1/mrdata';

export function ChampionshipPulse({
  drivers,
  constructors,
  season,
}: {
  drivers: DriverStandingRow[];
  constructors: ConstructorStandingRow[];
  season: number;
}) {
  const t = useTranslations('ui.home.pulse');
  const [leader, ...rest] = drivers;
  const leaderPts = Number(leader?.points) || 0;
  const chasing = rest.slice(0, 4);
  const topConstructors = constructors.slice(0, 3);
  const constructorLead = Number(topConstructors[0]?.points) || 1;

  const leaderTeamColor = leader ? resolveTeamUiColor(undefined, leader.constructorName, season) : '#ff1801';

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      {/* Card Header with Apple-grade typography & arrow link */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full animate-pulse"
            style={{ backgroundColor: leaderTeamColor }}
            aria-hidden="true"
          />
          <h2 className="label-caps tracking-wider text-text-mid">
            {t('heading')}
          </h2>
        </div>
        <Link
          href={season === CURRENT_SEASON ? '/season' : `/season/${season}`}
          className="group/link inline-flex items-center gap-1 font-mono text-xs font-semibold uppercase tracking-wider text-text-mid transition-colors duration-150 hover:text-white active:scale-95"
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

      {/* Leader Spotlight: Subtle team-tinted atmospheric card with 1px translucent rim */}
      {leader ? (
        <Link
          href={`/drivers/${leader.driverId}`}
          className="group relative flex min-h-[104px] items-center justify-between overflow-hidden rounded-[var(--radius-lg)] border border-white/[0.11] bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_28px_-12px_rgba(0,0,0,0.7)] transition-all duration-200 ease-out hover:border-white/22 active:scale-[0.985]"
          style={{
            background: `linear-gradient(135deg, color-mix(in oklab, ${leaderTeamColor} 16%, rgba(255,255,255,0.03)) 0%, rgba(20,20,20,0.72) 68%, rgba(12,12,12,0.88) 100%)`,
          }}
        >
          {/* Ambient team color glow */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 rounded-full opacity-25 blur-2xl transition-opacity duration-300 group-hover:opacity-40"
            style={{ backgroundColor: leaderTeamColor }}
          />

          {/* Leader Details */}
          <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center gap-1 pr-3">
            <div className="flex items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-black/35 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-text-hi/90"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: leaderTeamColor }}
                />
                {t('leader')}
              </span>
            </div>

            <h3 lang="en"
              className="line-clamp-2 font-condensed text-[clamp(1.2rem,1.3vw+0.8rem,1.55rem)] font-700 uppercase leading-[1.04] tracking-tight text-white [overflow-wrap:anywhere]"
              style={{ fontFamily: 'var(--font-condensed)' }}
            >
              {leader.driverName}
            </h3>

            <span className="font-mono text-xs text-text-mid/90">
              {leader.constructorName}
            </span>
          </div>

          {/* Points & Cutout Area */}
          <div className="relative z-10 flex shrink-0 flex-col items-end justify-center pl-2">
            <div className="flex items-baseline gap-1">
              <span className="font-condensed text-[clamp(1.75rem,1.8vw+1rem,2.35rem)] font-700 tabular-nums leading-none tracking-tight text-white">
                {leader.points}
              </span>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-white/75">
                {t('pts')}
              </span>
            </div>
          </div>
        </Link>
      ) : (
        <p className="body-md text-text-mid">{t('unavailable')}</p>
      )}

      {/* Chasing Drivers (P2-P5) */}
      <div className="flex flex-col gap-1">
        {chasing.map((row) => {
          const pts = Number(row.points) || 0;
          const delta = leaderPts - pts;
          const color = resolveTeamUiColor(undefined, row.constructorName, season);
          const width = leaderPts > 0 ? Math.max(8, (pts / leaderPts) * 100) : 8;

          return (
            <Link
              key={row.driverId}
              href={`/drivers/${row.driverId}?season=${season}`}
              className="group/row flex flex-col gap-1.5 rounded-[var(--radius-chip)] px-2.5 py-1.5 transition-all duration-150 ease-out hover:bg-white/[0.04] active:scale-[0.99]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-5 shrink-0 font-mono text-xs font-bold text-text-mid">
                    P{row.position}
                  </span>
                  <span lang="en"
                    className="truncate font-condensed text-sm font-700 uppercase tracking-tight text-text-hi transition-colors group-hover/row:text-white"
                    style={{ fontFamily: 'var(--font-condensed)' }}
                  >
                    {row.driverName}
                  </span>
                </div>
                <span className="shrink-0 rounded-full border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-text-mid">
                  −{delta} {t('pts')}
                </span>
              </div>

              {/* Progress track with soft gradient & luminous head */}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.05] p-[0.5px]">
                <span
                  className="block h-full rounded-full transition-all duration-300 ease-out"
                  style={{
                    width: `${width}%`,
                    background: `linear-gradient(90deg, color-mix(in srgb, ${color} 60%, transparent), ${color})`,
                    boxShadow: `0 0 6px color-mix(in srgb, ${color} 30%, transparent)`,
                  }}
                />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Constructors Section */}
      {topConstructors.length > 0 ? (
        <div className="mt-1 flex flex-col gap-2 border-t border-hairline/60 pt-3">
          <div className="flex items-center justify-between">
            <span className="label-caps text-xs text-text-low">{t('constructors')}</span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-text-low">{t('points')}</span>
          </div>

          <div className="flex flex-col gap-1">
            {topConstructors.map((row) => {
              const pts = Number(row.points) || 0;
              const width = Math.max(8, (pts / constructorLead) * 100);
              const color = resolveTeamUiColor(undefined, row.constructorName, season);

              return (
                <Link
                  key={row.constructorId}
                  href={`/teams/${row.constructorId}?season=${season}`}
                  className="group/team flex flex-col gap-1 rounded-[var(--radius-chip)] px-2.5 py-1 transition-all duration-150 ease-out hover:bg-white/[0.04] active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span lang="en" className="truncate font-mono text-xs uppercase text-text-hi/90 transition-colors group-hover/team:text-white">
                        {row.constructorName}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-text-mid">
                      {row.points}
                    </span>
                  </div>

                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.05]">
                    <span
                      className="block h-full rounded-full transition-all duration-300 ease-out"
                      style={{
                        width: `${width}%`,
                        background: `linear-gradient(90deg, color-mix(in srgb, ${color} 60%, transparent), ${color})`,
                      }}
                    />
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
