import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { BentoCard } from '@/components/bento/BentoCard';
import { resolveTeamUiColor } from '@/config/team-colors';
import type { ConstructorStandingRow } from '@/lib/f1/mrdata';

function shortTeamLabel(name: string): string {
  return name
    .replace(/\s+F1\s+Team$/i, '')
    .replace(/\s+Racing$/i, '')
    .trim() || name;
}

/**
 * Constructors standings as refined F1 Timing Tower telemetry bars — slim
 * luminous team-color lines, leader gap pills, win tags, and tactile press sink.
 */
export function TeamTelemetryBars({
  teams,
  season,
}: {
  teams: ConstructorStandingRow[];
  season?: number;
}) {
  const t = useTranslations('ui.season');
  const tc = useTranslations('ui.common');
  const maxPoints = Math.max(...teams.map((row) => Number(row.points) || 0), 1);
  const leader = teams.at(0);
  const leaderColor = resolveTeamUiColor(leader?.constructorId, leader?.constructorName, season);

  return (
    <BentoCard
      span={5}
      ambientColor={leaderColor}
      captureId="team-telemetry-bars"
      className="relative flex flex-col gap-3.5 overflow-hidden"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, ${leaderColor} 0%, color-mix(in oklab, ${leaderColor} 60%, white) 45%, transparent 100%)`,
        }}
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: leaderColor,
              boxShadow: `0 0 10px color-mix(in oklab, ${leaderColor} 70%, transparent)`,
            }}
          />
          <span className="label-caps text-white/85">{t('constructorsTelemetry')}</span>
        </div>
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low">
          {tc('pts')}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        {teams.map((row, idx) => {
          const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);
          const pts = Number(row.points) || 0;
          const wins = Number(row.wins) || 0;
          const gap = idx === 0 ? 0 : Math.round((pts - maxPoints) * 100) / 100;
          const pct = Math.max(3, Math.min(100, Math.round((pts / maxPoints) * 100)));
          const isLeader = idx === 0;

          return (
            <Link
              key={row.constructorId}
              href={
                season !== undefined
                  ? `/teams/${row.constructorId}?season=${String(season)}`
                  : `/teams/${row.constructorId}`
              }
              className={[
                'apex-tactile-press group/team flex flex-col gap-1.5 rounded-xl border px-3 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                isLeader
                  ? 'border-white/[0.14] bg-white/[0.045] shadow-[inset_1px_1px_0_rgba(255,255,255,0.1)]'
                  : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.14] hover:bg-white/[0.045]',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={[
                      'w-5 shrink-0 text-right font-mono text-xs font-semibold tabular-nums',
                      isLeader ? 'text-white' : 'text-text-low',
                    ].join(' ')}
                  >
                    {row.position}
                  </span>
                  <span
                    aria-hidden
                    className="h-3.5 w-[3px] shrink-0 rounded-full"
                    style={{
                      backgroundColor: color,
                      boxShadow: isLeader ? `0 0 8px ${color}` : undefined,
                    }}
                  />
                  <span
                    lang="en"
                    className="truncate font-condensed text-[15px] font-700 uppercase leading-none text-text-hi transition-colors group-hover/team:text-white"
                    style={{ fontFamily: 'var(--font-condensed)' }}
                  >
                    {shortTeamLabel(row.constructorName)}
                  </span>
                  {wins > 0 ? (
                    <span className="shrink-0 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9.5px] font-medium tabular-nums text-text-mid">
                      {wins}
                      {tc('winsShort')}
                    </span>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {gap < 0 ? (
                    <span className="font-mono text-[10.5px] tabular-nums text-text-low">
                      {gap}
                    </span>
                  ) : null}
                  <span className="w-9 text-right font-mono text-[13px] font-bold tabular-nums text-white">
                    {row.points}
                  </span>
                </div>
              </div>

              <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
                  style={{
                    width: `${String(pct)}%`,
                    background: `linear-gradient(90deg, color-mix(in oklab, ${color} 45%, transparent) 0%, ${color} 80%, color-mix(in oklab, ${color} 72%, white) 100%)`,
                    boxShadow: `0 0 8px color-mix(in oklab, ${color} 45%, transparent)`,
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
