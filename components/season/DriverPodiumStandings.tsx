'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { BentoCard } from '@/components/bento/BentoCard';
import { ApexImage } from '@/components/media/ApexImage';
import { resolveTeamUiColor } from '@/config/team-colors';
import { getDriverLore } from '@/data/drivers';
import type {
  ConstructorStandingRow,
  DriverRoundStats,
  DriverStandingRow,
} from '@/lib/f1/mrdata';
import type { MediaResult } from '@/lib/media/read';
import { readableTextColor } from '@/lib/theme';

type StandingsMode = 'drivers' | 'constructors';

interface StandingEntry {
  id: string;
  position: string;
  rankIndex: number;
  primaryLabel: string;
  fullName: string;
  secondaryLabel: string;
  points: number;
  pointsText: string;
  gapToLeader: number;
  pctOfLeader: number;
  color: string;
  badgeNumber: string | null;
  href: string;
  media: MediaResult | null;
  stats: {
    wins: number;
    podiums: number;
    poles: number;
    fastestLaps: number;
  };
}

export interface DriverPodiumStandingsProps {
  drivers: DriverStandingRow[];
  season: number;
  constructors?: ConstructorStandingRow[];
  driverStats?: Record<string, DriverRoundStats>;
  constructorStats?: Record<string, DriverRoundStats>;
  podiumMedia?: Record<string, MediaResult>;
}

const DEFAULT_TOWER_ROWS = 7; // P4 through P10 (F1 points-scoring zone)

export function formatShortTeamName(name: string): string {
  return name
    .replace(/\s+F1\s+Team$/i, '')
    .replace(/\s+Racing$/i, '')
    .trim() || name;
}

function parsePoints(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function resolveDriverNumber(row: DriverStandingRow): string | null {
  if (row.permanentNumber && row.permanentNumber.trim().length > 0) {
    return row.permanentNumber.trim();
  }
  const loreNum = getDriverLore(row.driverId)?.number;
  return loreNum != null ? String(loreNum) : null;
}

/** Portrait focal point matching apex-component-rules.md §4.1 golden-ratio framing. */
function driverPortraitPosition(id: string): string {
  switch (id) {
    case 'driver:hamilton':
    case 'driver:sainz':
    case 'driver:piastri':
      return '50% 20%';
    case 'driver:max_verstappen':
    case 'driver:russell':
    case 'driver:norris':
    case 'driver:lawson':
      return '50% 28%';
    case 'driver:antonelli':
    case 'driver:leclerc':
    case 'driver:alonso':
      return '50% 25%';
    default:
      return '50% 24%';
  }
}

/**
 * Championship Command Center — asymmetric F1 Podium Architecture (P2 — P1 — P3
 * on tablet/desktop, P1 Hero + P2/P3 pair on mobile) paired with a Timing Tower
 * classification list (P4+) featuring team telemetry strips, leader gap pills,
 * proportional team-color performance bars, and expandable glass micro-telemetry.
 */
export function DriverPodiumStandings({
  drivers,
  season,
  constructors = [],
  driverStats,
  constructorStats,
  podiumMedia,
}: DriverPodiumStandingsProps) {
  const t = useTranslations('ui.season');
  const tCommon = useTranslations('ui.common');
  const [mode, setMode] = useState<StandingsMode>('drivers');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAllRows, setShowAllRows] = useState(false);

  const hasConstructors = constructors.length > 0;
  const activeMode: StandingsMode = mode === 'constructors' && hasConstructors ? 'constructors' : 'drivers';

  const entries = useMemo<StandingEntry[]>(() => {
    const driverStatsMap = new Map(Object.entries(driverStats ?? {}));
    const constructorStatsMap = new Map(Object.entries(constructorStats ?? {}));
    const mediaMap = new Map(Object.entries(podiumMedia ?? {}));

    if (activeMode === 'constructors') {
      const leaderPts = Math.max(parsePoints(constructors[0]?.points ?? '0'), 1);
      return constructors.map((row, index) => {
        const pts = parsePoints(row.points);
        const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);
        const roundStats = constructorStatsMap.get(row.constructorName);
        const rowWins = parsePoints(row.wins);
        return {
          id: `team:${row.constructorId}`,
          position: row.position,
          rankIndex: index,
          primaryLabel: formatShortTeamName(row.constructorName),
          fullName: row.constructorName,
          secondaryLabel: row.constructorName,
          points: pts,
          pointsText: row.points,
          gapToLeader: index === 0 ? 0 : pts - leaderPts,
          pctOfLeader: Math.max(4, Math.min(100, Math.round((pts / leaderPts) * 100))),
          color,
          badgeNumber: String(index + 1).padStart(2, '0'),
          href: `/teams/${row.constructorId}?season=${String(season)}`,
          media: null,
          stats: {
            wins: roundStats ? Math.max(roundStats.wins, rowWins) : rowWins,
            podiums: roundStats?.podiums ?? 0,
            poles: roundStats?.poles ?? 0,
            fastestLaps: roundStats?.fastestLaps ?? 0,
          },
        };
      });
    }

    const leaderPts = Math.max(parsePoints(drivers[0]?.points ?? '0'), 1);
    return drivers.map((row, index) => {
      const pts = parsePoints(row.points);
      const color = resolveTeamUiColor(row.constructorId, row.constructorName, season);
      const roundStats = driverStatsMap.get(row.driverName);
      const num = resolveDriverNumber(row);
      return {
        id: `driver:${row.driverId}`,
        position: row.position,
        rankIndex: index,
        primaryLabel: row.familyName,
        fullName: row.driverName,
        secondaryLabel: row.constructorName,
        points: pts,
        pointsText: row.points,
        gapToLeader: index === 0 ? 0 : pts - leaderPts,
        pctOfLeader: Math.max(4, Math.min(100, Math.round((pts / leaderPts) * 100))),
        color,
        badgeNumber: num ? `#${num}` : null,
        href: `/drivers/${row.driverId}?season=${String(season)}`,
        media: mediaMap.get(row.driverId) ?? null,
        stats: {
          wins: roundStats?.wins ?? 0,
          podiums: roundStats?.podiums ?? 0,
          poles: roundStats?.poles ?? 0,
          fastestLaps: roundStats?.fastestLaps ?? 0,
        },
      };
    });
  }, [activeMode, constructors, constructorStats, drivers, driverStats, podiumMedia, season]);

  const podium = entries.slice(0, 3);
  const rest = entries.slice(3);
  const visibleRest = showAllRows ? rest : rest.slice(0, DEFAULT_TOWER_ROWS);
  const hiddenCount = Math.max(0, rest.length - DEFAULT_TOWER_ROWS);

  const leaderColor = podium[0]?.color ?? '#ff1801';
  const expandedPodium = podium.find((entry) => entry.id === expandedId) ?? null;

  const handleModeSwitch = (nextMode: StandingsMode) => {
    setMode(nextMode);
    setExpandedId(null);
    setShowAllRows(false);
  };

  const toggleExpanded = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <BentoCard
      span={7}
      ambientColor={leaderColor}
      captureId="driver-podium-standings"
      className="@container relative flex flex-col gap-4 overflow-hidden"
    >
      {/* Top leader specular ribbon */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, ${leaderColor} 0%, color-mix(in oklab, ${leaderColor} 65%, white) 45%, transparent 100%)`,
        }}
      />

      {/* Header: Championship Title + Segmented Mode Switcher (single-line on mobile+) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 @[420px]:gap-2">
          <span
            aria-hidden
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              backgroundColor: leaderColor,
              boxShadow: `0 0 10px color-mix(in oklab, ${leaderColor} 75%, transparent)`,
            }}
          />
          <span className="truncate font-mono text-[11px] @[420px]:text-xs font-700 uppercase tracking-[0.07em] @[420px]:tracking-[0.1em] text-white/85">
            {activeMode === 'constructors'
              ? t('standings.constructorsChampionship')
              : t('driversChampionship')}
          </span>
          <span className="hidden @[420px]:inline-flex items-center rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-text-mid">
            {season}
          </span>
        </div>

        {hasConstructors ? (
          <div
            role="tablist"
            aria-label={t('standings.modeSwitchAria')}
            className="inline-flex shrink-0 items-center rounded-full border border-white/[0.1] bg-[#0b0d12]/70 p-0.5 backdrop-blur-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'drivers'}
              onClick={() => {
                handleModeSwitch('drivers');
              }}
              className={[
                'rounded-full px-2 @[420px]:px-2.5 py-1 font-mono text-[10px] @[420px]:text-[10.5px] font-medium uppercase tracking-[0.06em] @[420px]:tracking-[0.08em] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                activeMode === 'drivers'
                  ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                  : 'border border-transparent text-text-mid hover:text-white',
              ].join(' ')}
            >
              {t('standings.driversTab')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'constructors'}
              onClick={() => {
                handleModeSwitch('constructors');
              }}
              className={[
                'rounded-full px-2 @[420px]:px-2.5 py-1 font-mono text-[10px] @[420px]:text-[10.5px] font-medium uppercase tracking-[0.06em] @[420px]:tracking-[0.08em] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                activeMode === 'constructors'
                  ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                  : 'border border-transparent text-text-mid hover:text-white',
              ].join(' ')}
            >
              {t('standings.teamsTab')}
            </button>
          </div>
        ) : null}
      </div>

      {/* 1. Asymmetric Hierarchical Podium Architecture (Mobile: P1 Hero + P2/P3 pair | Tablet & Desktop: P2 — P1 — P3 Pedestal) */}
      {podium.length > 0 ? (
        <div className="grid grid-cols-2 gap-2.5 @[420px]:grid-cols-[0.94fr_1.12fr_0.94fr] @[420px]:items-end @[540px]:gap-3.5">
          {podium.map((entry, idx) => (
            <PodiumPedestalCard
              key={entry.id}
              entry={entry}
              slot={idx === 0 ? 1 : idx === 1 ? 2 : 3}
              isStatsOpen={expandedId === entry.id}
              onToggleStats={() => {
                toggleExpanded(entry.id);
              }}
              ptsLabel={tCommon('pts')}
              leaderLabel={t('standings.leaderBadge')}
              winsShort={tCommon('winsShort')}
              toggleStatsLabel={t('standings.toggleStats', { name: entry.fullName })}
            />
          ))}
        </div>
      ) : null}

      {/* Expandable Glass Telemetry Drawer for Podium Drivers/Teams */}
      {expandedPodium ? (
        <TelemetryMicroPanel
          entry={expandedPodium}
          isConstructor={activeMode === 'constructors'}
          labels={{
            wins: t('standings.wins'),
            podiums: t('standings.podiums'),
            poles: t('standings.poles'),
            fastestLaps: t('standings.fastestLaps'),
            profileCta:
              activeMode === 'constructors'
                ? t('standings.teamProfile')
                : t('standings.driverProfile'),
          }}
        />
      ) : null}

      {/* 2. F1 Timing Tower Classification (P4+) */}
      {visibleRest.length > 0 ? (
        <div className="flex flex-col gap-1.5 border-t border-white/[0.08] pt-3.5">
          {visibleRest.map((entry) => {
            const isExpanded = expandedId === entry.id;
            return (
              <TimingTowerRow
                key={entry.id}
                entry={entry}
                isConstructor={activeMode === 'constructors'}
                isExpanded={isExpanded}
                onToggle={() => {
                  toggleExpanded(entry.id);
                }}
                labels={{
                  wins: t('standings.wins'),
                  podiums: t('standings.podiums'),
                  poles: t('standings.poles'),
                  fastestLaps: t('standings.fastestLaps'),
                  profileCta:
                    activeMode === 'constructors'
                      ? t('standings.teamProfile')
                      : t('standings.driverProfile'),
                  toggleStats: t('standings.toggleStats', { name: entry.fullName }),
                }}
              />
            );
          })}

          {hiddenCount > 0 ? (
            <button
              type="button"
              onClick={() => {
                setShowAllRows((prev) => !prev);
              }}
              aria-expanded={showAllRows}
              className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-text-mid transition-colors duration-200 hover:border-white/[0.2] hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span>
                {showAllRows
                  ? t('standings.showTopTen')
                  : t('standings.showAll', { count: hiddenCount })}
              </span>
              <ChevronIcon rotated={showAllRows} />
            </button>
          ) : null}
        </div>
      ) : null}
    </BentoCard>
  );
}

function PodiumPedestalCard({
  entry,
  slot,
  isStatsOpen,
  onToggleStats,
  ptsLabel,
  leaderLabel,
  winsShort,
  toggleStatsLabel,
}: {
  entry: StandingEntry;
  slot: 1 | 2 | 3;
  isStatsOpen: boolean;
  onToggleStats: () => void;
  ptsLabel: string;
  leaderLabel: string;
  winsShort: string;
  toggleStatsLabel: string;
}) {
  const isLeader = slot === 1;
  const photo = entry.media?.status === 'image' ? entry.media : null;
  const accentText = readableTextColor(entry.color);

  // Pedestal placement: Mobile = P1 full-width hero, P2 & P3 side-by-side below; Tablet/Desktop = P2 (left), P1 (tallest center), P3 (right)
  const layoutClass =
    slot === 1
      ? 'col-span-2 min-h-[158px] @[420px]:col-span-1 @[420px]:order-2 @[420px]:min-h-[214px] @[560px]:min-h-[234px]'
      : slot === 2
        ? 'col-span-1 min-h-[146px] @[420px]:order-1 @[420px]:min-h-[184px] @[560px]:min-h-[202px]'
        : 'col-span-1 min-h-[146px] @[420px]:order-3 @[420px]:min-h-[170px] @[560px]:min-h-[186px]';

  // Level-3 spotlight glass for P1 vs Level-2 dark frosted glass for P2 & P3
  const surfaceStyle: CSSProperties = isLeader
    ? {
      '--card-ambient': entry.color,
      background: `
          radial-gradient(ellipse 92% 70% at 88% 8%, color-mix(in oklab, ${entry.color} 34%, transparent), transparent 68%),
          linear-gradient(168deg, color-mix(in oklab, ${entry.color} 22%, #11141a) 0%, color-mix(in oklab, #0c0e13 90%, ${entry.color} 10%) 56%, #0b0d12 100%)
        `,
      borderColor: `color-mix(in oklab, ${entry.color} 44%, rgba(255,255,255,0.18))`,
      boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 18px 40px -18px color-mix(in oklab, ${entry.color} 46%, rgba(0,0,0,0.9))`,
    } as CSSProperties
    : {
      '--card-ambient': entry.color,
      background: `
          radial-gradient(ellipse 80% 62% at 85% 10%, color-mix(in oklab, ${entry.color} 16%, transparent), transparent 70%),
          linear-gradient(180deg, color-mix(in oklab, ${entry.color} 10%, rgba(18,20,26,0.88)) 0%, rgba(12,14,19,0.94) 100%)
        `,
      borderColor: 'rgba(255,255,255,0.11)',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 10px 26px -16px rgba(0,0,0,0.85)',
    } as CSSProperties;

  return (
    <article
      style={surfaceStyle}
      className={[
        'group/pod relative flex flex-col justify-between overflow-hidden rounded-2xl border backdrop-blur-md transition-[transform,border-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-white/[0.24] motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        layoutClass,
      ].join(' ')}
    >
      {/* Top specular light refraction line */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px"
        style={{
          background: isLeader
            ? `linear-gradient(90deg, transparent 0%, color-mix(in oklab, ${entry.color} 60%, white) 50%, transparent 100%)`
            : 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.22) 50%, transparent 100%)',
        }}
      />

      {/* Giant low-opacity sculptural race number / rank watermark */}
      {entry.badgeNumber ? (
        <span
          aria-hidden
          className={[
            'pointer-events-none absolute left-2.5 top-8 z-[1] select-none font-condensed font-700 italic leading-[0.82] tracking-[-0.04em] tabular-nums',
            isLeader
              ? 'text-[4.6rem] @[420px]:text-[4rem] @[560px]:text-[5.2rem] opacity-[0.14]'
              : 'text-[3.4rem] @[420px]:text-[3rem] @[560px]:text-[4rem] opacity-[0.11]',
          ].join(' ')}
          style={{
            fontFamily: 'var(--font-condensed)',
            color: accentText,
          }}
        >
          {entry.badgeNumber}
        </span>
      ) : null}

      {/* Verified Driver Portrait with Horizontal Fade + Progressive Blur + Team Color Bleed */}
      {photo ? (
        <>
          <div
            aria-hidden
            className={[
              'pointer-events-none absolute inset-y-0 right-0 z-[2] [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.42)_34%,black_78%)]',
              isLeader ? 'w-[56%] @[420px]:w-[68%]' : 'w-[60%] @[420px]:w-[68%]',
            ].join(' ')}
          >
            <ApexImage
              src={photo.image.src}
              variants={photo.image.variants}
              alt=""
              fill
              kind="media"
              sizes="(max-width: 640px) 45vw, 18vw"
              style={{ objectPosition: driverPortraitPosition(entry.id) }}
              className="object-cover opacity-88 [filter:contrast(1.05)_saturate(0.96)] transition-transform duration-700 ease-out group-hover/pod:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover/pod:scale-100"
            />
          </div>
          <span aria-hidden className="apex-progressive-blur-compact z-[3]" />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 z-[4]"
            style={{
              background: `linear-gradient(to top, color-mix(in oklab, #0a0c11 94%, ${entry.color} 6%) 0%, color-mix(in oklab, #0a0c11 72%, ${entry.color} 18%) 36%, transparent 72%)`,
            }}
          />
        </>
      ) : null}

      {/* Stretched overlay link to full profile (no nested interactive tags) */}
      <Link
        href={entry.href}
        aria-label={`${entry.fullName} — P${entry.position}, ${entry.pointsText} ${ptsLabel}`}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      />

      {/* Top Row: Position / Leader Glass Pill + Stats Toggle Trigger */}
      <div className="relative z-20 flex items-center justify-between gap-1 p-2.5 @[540px]:p-3.5 pointer-events-none">
        {isLeader ? (
          <span className="apex-glass-pill inline-flex shrink-0 items-center gap-1 @[540px]:gap-1.5 rounded-full px-2 @[540px]:px-2.5 py-1 font-mono text-[9.5px] @[540px]:text-[10px] font-semibold uppercase leading-none tracking-[0.07em] @[540px]:tracking-[0.1em] text-white">
            <span
              aria-hidden
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: entry.color,
                boxShadow: `0 0 8px ${entry.color}`,
              }}
            />
            <span>P{entry.position}</span>
            <span aria-hidden className="text-white/35">·</span>
            <span className="text-white/85">{leaderLabel}</span>
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.12] bg-[#0b0d12]/65 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase leading-none tracking-[0.08em] text-white/85 backdrop-blur-md">
            P{entry.position}
          </span>
        )}

        <button
          type="button"
          onClick={onToggleStats}
          aria-expanded={isStatsOpen}
          aria-label={toggleStatsLabel}
          className={[
            'pointer-events-auto inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-1.5 @[540px]:px-2 font-mono text-[9.5px] @[540px]:text-[10px] font-medium tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            isStatsOpen
              ? 'border-white/30 bg-white/15 text-white'
              : 'border-white/[0.12] bg-[#0b0d12]/65 text-white/80 backdrop-blur-md hover:border-white/25 hover:text-white',
          ].join(' ')}
        >
          {entry.stats.wins > 0 ? (
            <span>
              {entry.stats.wins}
              {winsShort}
            </span>
          ) : entry.gapToLeader < 0 ? (
            <span>{entry.gapToLeader}</span>
          ) : null}
          <ChevronIcon rotated={isStatsOpen} />
        </button>
      </div>

      {/* Bottom Identity & Points Pedestal Block */}
      <div className="pointer-events-none relative z-20 flex flex-col gap-1 px-3 pb-3.5 pt-4 @[540px]:px-3.5 @[540px]:pb-4">
        <span
          lang="en"
          className={[
            'font-condensed font-700 uppercase leading-[0.98] tracking-[-0.01em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)] truncate',
            isLeader
              ? 'text-[1.45rem] @[420px]:text-[1.4rem] @[560px]:text-[1.72rem]'
              : 'text-[1.12rem] @[420px]:text-[1.15rem] @[560px]:text-[1.34rem]',
          ].join(' ')}
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {entry.primaryLabel}
        </span>

        <span
          className="truncate font-mono text-[11px] font-medium leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]"
          style={{ color: accentText }}
        >
          {formatShortTeamName(entry.secondaryLabel)}
        </span>

        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span
              className={[
                'hero-number text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]',
                isLeader
                  ? 'text-[2rem] @[420px]:text-[2.1rem] @[560px]:text-[2.45rem]'
                  : 'text-[1.55rem] @[420px]:text-[1.65rem] @[560px]:text-[1.95rem]',
              ].join(' ')}
            >
              {entry.pointsText}
            </span>
            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.08em] text-white/55">
              {ptsLabel}
            </span>
          </div>

          {!isLeader && entry.gapToLeader < 0 ? (
            <span className="rounded-md border border-white/[0.1] bg-black/45 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white/75 backdrop-blur-sm">
              {entry.gapToLeader}
            </span>
          ) : entry.badgeNumber ? (
            <span className="font-mono text-[10.5px] font-medium tabular-nums text-white/55">
              {entry.badgeNumber}
            </span>
          ) : null}
        </div>
      </div>

      {/* Physical Podium Plinth Step Bar (P1 thickest, P2 medium, P3 slim) */}
      <span
        aria-hidden
        className={[
          'pointer-events-none absolute inset-x-0 bottom-0 z-20',
          slot === 1 ? 'h-1' : slot === 2 ? 'h-[3px]' : 'h-0.5',
        ].join(' ')}
        style={{
          background: `linear-gradient(90deg, ${entry.color} 0%, color-mix(in oklab, ${entry.color} 55%, white) 60%, color-mix(in oklab, ${entry.color} 25%, transparent) 100%)`,
        }}
      />
    </article>
  );
}

function TimingTowerRow({
  entry,
  isConstructor,
  isExpanded,
  onToggle,
  labels,
}: {
  entry: StandingEntry;
  isConstructor: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  labels: {
    wins: string;
    podiums: string;
    poles: string;
    fastestLaps: string;
    profileCta: string;
    toggleStats: string;
  };
}) {
  return (
    <div
      className={[
        'overflow-hidden rounded-xl border transition-[background-color,border-color,box-shadow] duration-200',
        isExpanded
          ? 'border-white/[0.18] bg-white/[0.055] shadow-[0_12px_28px_-16px_rgba(0,0,0,0.85)]'
          : 'border-white/[0.07] bg-white/[0.022] hover:border-white/[0.14] hover:bg-white/[0.045]',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        aria-label={labels.toggleStats}
        className="group/row flex min-h-[48px] w-full items-center gap-2.5 px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent @[420px]:gap-3 @[420px]:px-3"
      >
        {/* Left Vertical Team Telemetry Strip */}
        <span
          aria-hidden
          className="h-7 w-[3px] shrink-0 rounded-full transition-shadow duration-200"
          style={{
            backgroundColor: entry.color,
            boxShadow: `0 0 8px color-mix(in oklab, ${entry.color} 55%, transparent)`,
          }}
        />

        {/* Uniform Tabular Position */}
        <span className="w-5 shrink-0 text-right font-mono text-xs font-semibold tabular-nums text-text-low">
          {entry.position}
        </span>

        {/* Identity + Proportional Team-Color Performance Bar */}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex min-w-0 items-baseline gap-2">
            <span
              lang="en"
              className="shrink-0 font-condensed text-[15px] font-700 uppercase leading-none tracking-[0.01em] text-text-hi transition-colors group-hover/row:text-white"
              style={{ fontFamily: 'var(--font-condensed)' }}
            >
              {entry.primaryLabel}
            </span>
            {!isConstructor ? (
              <span className="min-w-0 truncate font-mono text-[11px] leading-none text-text-mid">
                {formatShortTeamName(entry.secondaryLabel)}
              </span>
            ) : null}
          </div>

          <div
            aria-hidden
            className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]"
          >
            <div
              className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
              style={{
                width: `${String(entry.pctOfLeader)}%`,
                background: `linear-gradient(90deg, color-mix(in oklab, ${entry.color} 45%, transparent) 0%, ${entry.color} 82%, color-mix(in oklab, ${entry.color} 72%, white) 100%)`,
                boxShadow: `0 0 8px color-mix(in oklab, ${entry.color} 42%, transparent)`,
              }}
            />
          </div>
        </div>

        {/* Leader Gap Pill + Tabular Points + Chevron */}
        <div className="flex shrink-0 items-center gap-2 @[420px]:gap-2.5">
          {entry.gapToLeader < 0 ? (
            <span className="rounded-md border border-white/[0.08] bg-white/[0.035] px-1.5 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-text-mid">
              {entry.gapToLeader}
            </span>
          ) : null}
          <span className="w-9 text-right font-mono text-[13.5px] font-bold tabular-nums text-white">
            {entry.pointsText}
          </span>
          <span className="text-text-low transition-colors group-hover/row:text-white/80">
            <ChevronIcon rotated={isExpanded} />
          </span>
        </div>
      </button>

      {isExpanded ? (
        <TelemetryMicroPanel
          entry={entry}
          isConstructor={isConstructor}
          attached
          labels={labels}
        />
      ) : null}
    </div>
  );
}

function TelemetryMicroPanel({
  entry,
  isConstructor,
  attached = false,
  labels,
}: {
  entry: StandingEntry;
  isConstructor: boolean;
  attached?: boolean;
  labels: {
    wins: string;
    podiums: string;
    poles: string;
    fastestLaps: string;
    profileCta: string;
  };
}) {
  const accentText = readableTextColor(entry.color);
  const kpis = [
    { key: 'wins', label: labels.wins, value: entry.stats.wins },
    { key: 'podiums', label: labels.podiums, value: entry.stats.podiums },
    { key: 'poles', label: labels.poles, value: entry.stats.poles },
    { key: 'fastestLaps', label: labels.fastestLaps, value: entry.stats.fastestLaps },
  ];

  return (
    <div
      className={[
        'backdrop-blur-md',
        attached
          ? 'border-t border-white/[0.08] bg-[#0b0d12]/78 px-3 py-3'
          : 'rounded-xl border border-white/[0.12] bg-[#0b0d12]/80 px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
      ].join(' ')}
    >
      <div className="grid grid-cols-2 gap-2 @[380px]:grid-cols-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.key}
            className="relative overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-2"
          >
            {kpi.value > 0 ? (
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-px"
                style={{ backgroundColor: entry.color }}
              />
            ) : null}
            <span className="block truncate font-mono text-[9.5px] uppercase tracking-[0.08em] text-text-low">
              {kpi.label}
            </span>
            <span
              className={[
                'mt-0.5 block font-mono text-base font-bold leading-tight tabular-nums',
                kpi.value > 0 ? 'text-white' : 'text-text-low/70',
              ].join(' ')}
            >
              {kpi.value}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="truncate font-mono text-[11px] text-text-mid">
          <span className="text-white/90">{entry.fullName}</span>
          {!isConstructor ? (
            <>
              <span aria-hidden className="mx-1.5 text-white/30">·</span>
              <span style={{ color: accentText }}>{entry.secondaryLabel}</span>
            </>
          ) : null}
        </span>

        <Link
          href={entry.href}
          className="inline-flex shrink-0 items-center font-mono text-[11px] font-medium uppercase tracking-[0.07em] text-white/85 transition-colors hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {labels.profileCta}
        </Link>
      </div>
    </div>
  );
}

function ChevronIcon({ rotated }: { rotated: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden
      className={[
        'shrink-0 transition-transform duration-200 motion-reduce:transition-none',
        rotated ? 'rotate-180' : '',
      ].join(' ')}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
    </svg>
  );
}
