import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { BentoCard } from '@/components/bento/BentoCard';
import { resolveTeamUiColor } from '@/config/team-colors';
import type { ConstructorStandingRow } from '@/lib/f1/mrdata';

/**
 * Constructors standings as telemetry-style horizontal progress bars.
 */
export function TeamTelemetryBars({ teams, season }: { teams: ConstructorStandingRow[]; season?: number }) {
  const t = useTranslations('ui.season');
  const maxPoints = Math.max(...teams.map((t) => Number(t.points) || 0), 1);
  const leader = teams[0];

  const leaderColor = resolveTeamUiColor(leader?.constructorId, leader?.constructorName, season);

  return (
    <BentoCard
      span={5}
      ambientColor={leaderColor}
      captureId="team-telemetry-bars"
      className="relative flex flex-col gap-4 overflow-hidden"
    >
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-0.5"
        style={{ backgroundColor: leaderColor }}
      />
      <span className="label-caps text-text-mid">{t('constructorsTelemetry')}</span>
      <div className="flex flex-col gap-3">
        {teams.map((row) => {
          const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);
          const pct = Math.round((Number(row.points) / maxPoints) * 100);
          return (
            <Link
              key={row.constructorId}
              href={season !== undefined ? `/teams/${row.constructorId}?season=${season}` : `/teams/${row.constructorId}`}
              className="group flex flex-col gap-1.5 rounded-[var(--radius-chip)] p-2 transition-colors hover:bg-surface-raised/50"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="data-tabular w-5 text-right text-text-low">{row.position}</span>
                  <span lang="en" className="font-condensed truncate text-sm font-600 uppercase text-text-hi" style={{ fontFamily: 'var(--font-condensed)' }}>
                    {row.constructorName}
                  </span>
                </div>
                <span className="data-tabular shrink-0 text-text-hi">{row.points}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{
                    width: `${pct}%`,
                    background: `linear-gradient(90deg, ${color}, color-mix(in srgb, ${color} 60%, transparent))`,
                    boxShadow: `0 0 10px color-mix(in srgb, ${color} 40%, transparent)`,
                  }}
                />
              </div>
            </Link>
          );
        })}
      </div>
    </BentoCard>
  );
}
