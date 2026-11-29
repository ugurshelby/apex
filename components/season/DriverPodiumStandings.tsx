import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { BentoCard } from '@/components/bento/BentoCard';
import { resolveTeamUiColor } from '@/config/team-colors';
import { getDriverLore } from '@/data/drivers';
import type { DriverStandingRow } from '@/lib/f1/mrdata';
import { readableTextColor } from '@/lib/theme';

/**
 * Drivers standings — podium trio blocks + compact scrollable table for P4+.
 */
export function DriverPodiumStandings({
  drivers,
  season,
}: {
  drivers: DriverStandingRow[];
  season: number;
}) {
  const t = useTranslations('ui.season');
  const podium = drivers.slice(0, 3);
  const rest = drivers.slice(3);

  const leaderColor = resolveTeamUiColor(podium[0]?.constructorId, podium[0]?.constructorName, season);

  return (
    <BentoCard
      span={7}
      ambientColor={leaderColor}
      captureId="driver-podium-standings"
      className="relative flex flex-col gap-4 overflow-hidden"
    >
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-0.5"
        style={{ backgroundColor: leaderColor }}
      />
      <span className="label-caps text-text-mid">{t('driversChampionship')}</span>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {podium.map((row) => (
          <PodiumBlock key={row.driverId} row={row} season={season} />
        ))}
      </div>

      {rest.length > 0 ? (
        <div className="pit-wall-scroll max-h-56 overflow-y-auto border-t border-hairline pt-2">
          <table className="w-full border-collapse">
            <tbody>
              {rest.map((row) => {
                const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);
                return (
                  <tr key={row.driverId} className="border-b border-hairline/60 last:border-b-0">
                    <td className="data-tabular w-8 py-1.5 pr-2 text-right text-text-low">{row.position}</td>
                    <td className="py-1.5 pr-2">
                      <Link lang="en" href={`/drivers/${row.driverId}?season=${season}`} className="font-condensed text-sm font-600 uppercase text-text-hi hover:text-accent" style={{ fontFamily: 'var(--font-condensed)' }}>
                        {row.familyName}
                      </Link>
                    </td>
                    <td className="hidden py-1.5 pr-2 sm:table-cell">
                      <span className="data-tabular truncate text-xs text-text-mid">{row.constructorName}</span>
                    </td>
                    <td className="py-1.5 pl-2 text-right">
                      <span className="data-tabular text-text-hi">{row.points}</span>
                      <span aria-hidden className="ml-2 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </BentoCard>
  );
}

function PodiumBlock({ row, season }: { row: DriverStandingRow; season: number }) {
  const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);
  const number = getDriverLore(row.driverId)?.number;

  return (
    <Link
      href={`/drivers/${row.driverId}?season=${season}`}
      className="group relative flex flex-col gap-2 overflow-hidden rounded-[var(--radius)] border border-white/[0.1] p-4 transition-all duration-200 hover:border-white/[0.2]"
      style={{
        borderTopWidth: 2,
        borderTopColor: color,
        background: `linear-gradient(180deg, color-mix(in oklab, ${color} 14%, var(--surface-raised)) 0%, color-mix(in oklab, var(--surface) 92%, transparent) 100%)`,
      }}
    >
      <span className="data-tabular text-text-low">P{row.position}</span>
      <span
        lang="en"
        className="font-condensed text-[clamp(1.125rem,1.2vw+0.7rem,1.35rem)] font-700 uppercase leading-none text-text-hi [overflow-wrap:anywhere]"
        style={{ fontFamily: 'var(--font-condensed)' }}
      >
        {row.familyName}
      </span>
      <span className="data-tabular truncate text-xs" style={{ color: readableTextColor(color) }}>{row.constructorName}</span>
      <div className="flex items-end justify-between">
        <span className="hero-number text-3xl text-text-hi">{row.points}</span>
        {number != null ? <span className="data-tabular text-text-low">#{number}</span> : null}
      </div>
    </Link>
  );
}
