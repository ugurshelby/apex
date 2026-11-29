'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { BentoCard } from '@/components/bento/BentoCard';
import { ProvisionalBadge } from '@/components/season/ProvisionalBadge';
import { PitStopsTable } from '@/components/season/PitStopsTable';
import { resolveTeamUiColor } from '@/config/team-colors';
import type {
  PitStopRow,
  QualifyingRow,
  RaceResultRow,
} from '@/lib/f1/mrdata';
import { readableTextColor } from '@/lib/theme';

type SessionTabId = 'race' | 'sprint' | 'qualifying' | 'pitstops' | 'practice';

export interface RoundSessionHubProps {
  year: number;
  results: RaceResultRow[];
  sprint: RaceResultRow[];
  qualifying: QualifyingRow[];
  pitstops: PitStopRow[];
  provisional: {
    results?: boolean;
    sprint?: boolean;
    qualifying?: boolean;
  };
  activeSessionId?: string | null;
  hasCompanionBrief: boolean;
}

/** Parses an F1 lap time string ("1:20.575" or "58.412") into milliseconds, or null. */
export function parseLapTimeMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const colonParts = trimmed.split(':');
  if (colonParts.length > 2) return null;
  const minsPart = colonParts.length === 2 ? colonParts[0] : '0';
  const secsAndMs = colonParts.length === 2 ? colonParts[1] : colonParts[0];
  if (!secsAndMs) return null;
  const dotParts = secsAndMs.split('.');
  if (dotParts.length !== 2) return null;
  const mins = Number(minsPart);
  const secs = Number(dotParts[0]);
  const msRaw = dotParts[1] ?? '';
  if (msRaw.length === 0 || msRaw.length > 3) return null;
  const ms = Number(msRaw.padEnd(3, '0'));
  if (!Number.isInteger(mins) || !Number.isInteger(secs) || !Number.isInteger(ms)) return null;
  if (mins < 0 || secs < 0 || secs >= 60 || ms < 0) return null;
  return (mins * 60 + secs) * 1000 + ms;
}

export function formatShortDriverName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName.trim();
  const initial = parts[0]?.charAt(0) ?? '';
  const surname = parts[parts.length - 1] ?? fullName;
  return initial ? `${initial}. ${surname}` : surname;
}

function shortConstructor(name: string): string {
  return name
    .replace(/\s+F1\s+Team$/i, '')
    .replace(/\s+Racing$/i, '')
    .trim() || name;
}

function resolveStatusLabel(
  value: string,
  tTable: (key: string, values?: Record<string, string | number>) => string,
): string {
  const lapped = /^\+(\d+) Laps?$/.exec(value);
  if (lapped) return tTable('lapsDown', { count: Number(lapped[1]) });
  switch (value) {
    case 'Retired':
      return tTable('status.retired');
    case 'Disqualified':
      return tTable('status.disqualified');
    case 'Did not start':
      return tTable('status.didNotStart');
    case 'Withdrew':
      return tTable('status.withdrew');
    case 'Not classified':
      return tTable('status.notClassified');
    default:
      return value;
  }
}

function GridDeltaPill({ grid, finish }: { grid: string | null; finish: string }) {
  const g = grid ? parseInt(grid, 10) : NaN;
  const f = parseInt(finish, 10);
  if (Number.isNaN(g) || Number.isNaN(f) || g <= 0) {
    return <span className="w-8 text-center font-mono text-[10.5px] text-text-low/55">—</span>;
  }
  const delta = g - f;
  if (delta > 0) {
    return (
      <span
        title={`Grid P${String(g)} → P${String(f)} (+${String(delta)})`}
        className="inline-flex w-8 shrink-0 items-center justify-center rounded-md border border-[#00d26a]/30 bg-[#00d26a]/12 px-1 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-[#00d26a]"
      >
        +{delta}
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span
        title={`Grid P${String(g)} → P${String(f)} (${String(delta)})`}
        className="inline-flex w-8 shrink-0 items-center justify-center rounded-md border border-[#ff3b30]/30 bg-[#ff3b30]/12 px-1 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-[#ff3b30]"
      >
        {delta}
      </span>
    );
  }
  return (
    <span
      title={`Grid P${String(g)} → P${String(f)} (=)`}
      className="inline-flex w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.02] px-1 py-0.5 font-mono text-[10.5px] tabular-nums text-text-low"
    >
      0
    </span>
  );
}

/**
 * Unified "Who Is Where?" Session Standings & Order Hub.
 * Switches cleanly between Race, Sprint, Qualifying/Starting Grid, Pit Stops,
 * and active Practice notice — eliminating narrow-column wrapping and dash walls.
 */
export function RoundSessionHub({
  year,
  results,
  sprint,
  qualifying,
  pitstops,
  provisional,
  activeSessionId,
  hasCompanionBrief,
}: RoundSessionHubProps) {
  const tRound = useTranslations('ui.pages.round');
  const tHub = useTranslations('ui.pages.round.hub');
  const tTable = useTranslations('ui.table');
  const tCommon = useTranslations('ui.common');

  const isPracticeLive =
    activeSessionId === 'fp1' || activeSessionId === 'fp2' || activeSessionId === 'fp3';

  const tabs = useMemo<Array<{ id: SessionTabId; label: string; count?: number }>>(() => {
    const out: Array<{ id: SessionTabId; label: string; count?: number }> = [];
    if (results.length > 0) out.push({ id: 'race', label: tHub('tabRace'), count: results.length });
    if (sprint.length > 0) out.push({ id: 'sprint', label: tHub('tabSprint'), count: sprint.length });
    if (qualifying.length > 0) out.push({ id: 'qualifying', label: tHub('tabQualifying'), count: qualifying.length });
    if (pitstops.length > 0) out.push({ id: 'pitstops', label: tHub('tabPitStops'), count: pitstops.length });
    if (isPracticeLive && out.length === 0) {
      out.push({ id: 'practice', label: tHub('tabPractice') });
    }
    return out;
  }, [isPracticeLive, pitstops.length, qualifying.length, results.length, sprint.length, tHub]);

  const defaultTab: SessionTabId = tabs[0]?.id ?? 'qualifying';
  const [selectedTab, setSelectedTab] = useState<SessionTabId>(defaultTab);
  const activeTab: SessionTabId = tabs.some((tab) => tab.id === selectedTab) ? selectedTab : defaultTab;

  // Cross-session lookup: race finish by driverName when inspecting Qualifying
  const raceFinishByDriver = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of results) {
      if (r.driverName) map.set(r.driverName.toLowerCase(), r.position);
    }
    return map;
  }, [results]);

  const leaderColor = useMemo(() => {
    if (results[0]) return resolveTeamUiColor(results[0].constructorId, results[0].constructorName, year);
    if (qualifying[0]) return resolveTeamUiColor(qualifying[0].constructorId, qualifying[0].constructorName, year);
    if (sprint[0]) return resolveTeamUiColor(sprint[0].constructorId, sprint[0].constructorName, year);
    return '#ff1801';
  }, [qualifying, results, sprint, year]);

  if (tabs.length === 0) {
    return (
      <BentoCard
        span={hasCompanionBrief ? 8 : 12}
        ambientColor={leaderColor}
        captureId="round-session-hub"
        className="flex flex-col justify-center gap-2"
      >
        <span className="label-caps text-text-mid">{tRound('classification')}</span>
        <p className="body-sm text-text-low">{tRound('notAvailable')}</p>
      </BentoCard>
    );
  }

  return (
    <BentoCard
      span={hasCompanionBrief ? 8 : 12}
      ambientColor={leaderColor}
      captureId="round-session-hub"
      className="@container relative flex flex-col gap-4 overflow-hidden"
    >
      {/* Top team-tinted accent hairline */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: `linear-gradient(90deg, ${leaderColor} 0%, color-mix(in oklab, ${leaderColor} 55%, white) 40%, transparent 100%)`,
        }}
      />

      {/* Header: Active Session Heading + Interactive Session Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="label-caps text-white/90">
            {activeTab === 'race'
              ? tRound('classification')
              : activeTab === 'sprint'
                ? tRound('sprint')
                : activeTab === 'qualifying'
                  ? tRound('qualifying')
                  : activeTab === 'pitstops'
                    ? tRound('pitStops')
                    : tHub('tabPractice')}
          </span>
          {(activeTab === 'race' && provisional.results) ||
          (activeTab === 'sprint' && provisional.sprint) ||
          (activeTab === 'qualifying' && provisional.qualifying) ? (
            <ProvisionalBadge />
          ) : null}
        </div>

        {tabs.length > 1 ? (
          <div
            role="tablist"
            aria-label={tHub('sessionTabsAria')}
            className="inline-flex flex-wrap items-center gap-1 rounded-full border border-white/[0.1] bg-[#0b0d12]/70 p-0.5 backdrop-blur-md"
          >
            {tabs.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setSelectedTab(tab.id);
                  }}
                  className={[
                    'rounded-full px-2.5 py-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                    selected
                      ? 'border border-white/[0.16] bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
                      : 'border border-transparent text-text-mid hover:text-white',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Tab Body */}
      {activeTab === 'qualifying' ? (
        <QualifyingOrderList
          rows={qualifying}
          year={year}
          raceFinishByDriver={raceFinishByDriver}
        />
      ) : activeTab === 'race' || activeTab === 'sprint' ? (
        <RaceOrderList
          rows={activeTab === 'race' ? results : sprint}
          year={year}
          tTable={tTable}
          tCommon={tCommon}
        />
      ) : activeTab === 'pitstops' ? (
        <PitStopsTable rows={pitstops} results={results} />
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-4">
          <p className="body-sm text-text-mid leading-relaxed">{tHub('practiceNote')}</p>
        </div>
      )}
    </BentoCard>
  );
}

function QualifyingOrderList({
  rows,
  year,
  raceFinishByDriver,
}: {
  rows: QualifyingRow[];
  year: number;
  raceFinishByDriver: Map<string, string>;
}) {
  const tHub = useTranslations('ui.pages.round.hub');
  const tTable = useTranslations('ui.table');
  const tCommon = useTranslations('ui.common');

  const anyTimed = rows.some((r) => Boolean(r.q3 || r.q2 || r.q1));
  const poleBestMs = anyTimed
    ? parseLapTimeMs(rows[0]?.q3 || rows[0]?.q2 || rows[0]?.q1)
    : null;

  return (
    <div className="flex flex-col gap-1.5">
      {!anyTimed ? (
        <div className="mb-1 flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-text-mid">
          <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <span>{tHub('startingGridNote')}</span>
        </div>
      ) : null}

      {/* Column Headers */}
      <div className="flex items-center gap-2.5 px-2.5 pb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low @[440px]:gap-3">
        <span className="w-6 text-right">P</span>
        <span className="w-[3px] shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{tCommon('driver')}</span>
        <span className="shrink-0 text-right">{anyTimed ? tTable('best') : 'GRID'}</span>
      </div>

      {rows.map((r, idx) => {
        const posNum = Number(r.position);
        const color = resolveTeamUiColor(r.constructorId, r.constructorName, year);
        const accentText = readableTextColor(color);
        const best = r.q3 || r.q2 || r.q1;
        const segment = r.q3 ? 'Q3' : r.q2 ? 'Q2' : r.q1 ? 'Q1' : null;
        const bestMs = parseLapTimeMs(best);
        const gapSec =
          poleBestMs !== null && bestMs !== null && idx > 0
            ? `+${((bestMs - poleBestMs) / 1000).toFixed(3)}s`
            : null;
        const gridRow = Number.isFinite(posNum) && posNum > 0 ? Math.ceil(posNum / 2) : Math.ceil((idx + 1) / 2);
        const isPole = idx === 0;
        const isFrontRow = idx <= 1;
        const raceFinish = raceFinishByDriver.get(r.driverName.toLowerCase());
        const shortName = formatShortDriverName(r.driverName);
        const teamLabel = shortConstructor(r.constructorName);

        const showQ3Divider = idx === 10;
        const showQ2Divider = idx === 15;

        const nameElement = r.driverId ? (
          <Link
            href={`/drivers/${r.driverId}?season=${String(year)}`}
            lang="en"
            className="truncate font-condensed text-[15px] @[440px]:text-base font-700 uppercase leading-none tracking-[0.01em] text-white transition-colors hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            <span className="hidden @[400px]:inline">{r.driverName}</span>
            <span className="@[400px]:hidden">{shortName}</span>
          </Link>
        ) : (
          <span
            lang="en"
            className="truncate font-condensed text-[15px] @[440px]:text-base font-700 uppercase leading-none tracking-[0.01em] text-white"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            <span className="hidden @[400px]:inline">{r.driverName}</span>
            <span className="@[400px]:hidden">{shortName}</span>
          </span>
        );

        return (
          <div key={`${r.position}-${r.driverName}`}>
            {showQ3Divider || showQ2Divider ? (
              <div className="my-1.5 flex items-center gap-2 px-1">
                <span className="h-px flex-1 bg-white/[0.08]" />
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-text-low">
                  {showQ3Divider ? tHub('q3Cutoff') : tHub('q2Cutoff')}
                </span>
                <span className="h-px flex-1 bg-white/[0.08]" />
              </div>
            ) : null}

            <div
              className={[
                'flex min-h-[46px] items-center gap-2.5 rounded-xl border px-2.5 py-2 transition-colors duration-150 @[440px]:gap-3 @[440px]:px-3',
                isPole
                  ? 'border-white/[0.16] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--row-team)_14%,rgba(255,255,255,0.04))_0%,rgba(255,255,255,0.025)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.13] hover:bg-white/[0.045]',
              ].join(' ')}
              style={{ '--row-team': color } as React.CSSProperties}
            >
              {/* Position */}
              <span
                className={[
                  'w-6 shrink-0 text-right font-mono text-xs font-bold tabular-nums',
                  isPole ? 'text-white' : isFrontRow ? 'text-white/90' : 'text-text-low',
                ].join(' ')}
              >
                {r.position}
              </span>

              {/* Team Color Vertical Telemetry Strip */}
              <span
                aria-hidden
                className="h-6 w-[3px] shrink-0 rounded-full"
                style={{
                  backgroundColor: color,
                  boxShadow: isPole ? `0 0 10px color-mix(in oklab, ${color} 70%, transparent)` : undefined,
                }}
              />

              {/* Driver & Constructor (single-line, zero vertical letter wrapping) */}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 @[520px]:flex-row @[520px]:items-baseline @[520px]:gap-2.5">
                {nameElement}
                <span
                  className="truncate font-mono text-[10.5px] leading-none"
                  style={{ color: isPole ? accentText : 'var(--text-mid)' }}
                >
                  {teamLabel}
                </span>
              </div>

              {/* Cross-session race result badge when Race is also available */}
              {raceFinish ? (
                <span className="hidden @[480px]:inline-flex shrink-0 items-center rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-text-mid">
                  → P{raceFinish}
                </span>
              ) : null}

              {/* Right Time / Gap / Contextual Starting Grid Badge (NEVER ugly empty dashes) */}
              <div className="flex shrink-0 items-center gap-1.5">
                {anyTimed ? (
                  best ? (
                    <>
                      {segment ? (
                        <span className="hidden @[440px]:inline-flex rounded border border-white/[0.08] bg-white/[0.04] px-1 py-0.5 font-mono text-[9.5px] font-semibold text-text-low">
                          {segment}
                        </span>
                      ) : null}
                      <div className="flex flex-col items-end font-mono tabular-nums leading-tight">
                        <span className="text-xs font-semibold text-white">{best}</span>
                        {isPole ? (
                          <span className="text-[9.5px] font-bold uppercase tracking-[0.08em]" style={{ color: accentText }}>
                            {tHub('poleTag')}
                          </span>
                        ) : gapSec ? (
                          <span className="text-[10px] text-text-low">{gapSec}</span>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-text-low">
                      {tHub('noTime')}
                    </span>
                  )
                ) : isPole ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-white"
                    style={{
                      borderColor: `color-mix(in oklab, ${color} 55%, rgba(255,255,255,0.2))`,
                      backgroundColor: `color-mix(in oklab, ${color} 22%, #0b0d12)`,
                    }}
                  >
                    <span>{tHub('poleTag')}</span>
                    <span aria-hidden className="text-white/40">·</span>
                    <span className="tabular-nums">{tHub('gridRow', { row: gridRow })}</span>
                  </span>
                ) : (
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tabular-nums tracking-[0.06em] text-text-mid">
                    {tHub('gridRow', { row: gridRow })}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RaceOrderList({
  rows,
  year,
  tTable,
  tCommon,
}: {
  rows: RaceResultRow[];
  year: number;
  tTable: (key: string, values?: Record<string, string | number>) => string;
  tCommon: (key: string) => string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 px-2.5 pb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low @[440px]:gap-3">
        <span className="w-6 text-right">P</span>
        <span className="w-8 cursor-help text-center" title={tTable('gridDelta')}>
          +/-
        </span>
        <span className="w-[3px] shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{tCommon('driver')}</span>
        <span className="hidden @[480px]:block w-24 text-right">{tTable('timeStatus')}</span>
        <span className="w-9 text-right">{tCommon('pts')}</span>
      </div>

      {rows.map((r, idx) => {
        const color = resolveTeamUiColor(r.constructorId, r.constructorName, year);
        const isWinner = idx === 0;
        const shortName = formatShortDriverName(r.driverName);
        const teamLabel = shortConstructor(r.constructorName);

        const nameEl = r.driverId ? (
          <Link
            href={`/drivers/${r.driverId}?season=${String(year)}`}
            lang="en"
            className="truncate font-condensed text-[15px] @[440px]:text-base font-700 uppercase leading-none tracking-[0.01em] text-white transition-colors hover:text-accent-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            <span className="hidden @[400px]:inline">{r.driverName}</span>
            <span className="@[400px]:hidden">{shortName}</span>
          </Link>
        ) : (
          <span
            lang="en"
            className="truncate font-condensed text-[15px] @[440px]:text-base font-700 uppercase leading-none tracking-[0.01em] text-white"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            <span className="hidden @[400px]:inline">{r.driverName}</span>
            <span className="@[400px]:hidden">{shortName}</span>
          </span>
        );

        return (
          <div
            key={`${r.position}-${r.driverName}`}
            className={[
              'flex min-h-[46px] items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors duration-150 @[440px]:gap-3 @[440px]:px-3',
              isWinner
                ? 'border-white/[0.16] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--row-team)_15%,rgba(255,255,255,0.04))_0%,rgba(255,255,255,0.025)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.13] hover:bg-white/[0.045]',
            ].join(' ')}
            style={{ '--row-team': color } as React.CSSProperties}
          >
            <span className={['w-6 shrink-0 text-right font-mono text-xs font-bold tabular-nums', isWinner ? 'text-white' : 'text-text-mid'].join(' ')}>
              {r.position}
            </span>

            <GridDeltaPill grid={r.grid} finish={r.position} />

            <span
              aria-hidden
              className="h-6 w-[3px] shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />

            <div className="flex min-w-0 flex-1 flex-col gap-0.5 @[520px]:flex-row @[520px]:items-baseline @[520px]:gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                {nameEl}
                {r.fastestLap ? (
                  <span className="shrink-0 rounded border border-[#b356fe]/40 bg-[#b356fe]/15 px-1 py-0.5 font-mono text-[9.5px] font-bold uppercase leading-none text-[#d39bff]">
                    {tCommon('fastestLapShort')}
                  </span>
                ) : null}
              </div>
              <span className="truncate font-mono text-[10.5px] leading-none text-text-mid">
                {teamLabel}
              </span>
            </div>

            <span className="hidden @[480px]:block w-24 shrink-0 truncate text-right font-mono text-xs tabular-nums text-text-mid">
              {resolveStatusLabel(r.timeOrStatus, tTable)}
            </span>

            <span className="w-9 shrink-0 text-right font-mono text-[13px] font-bold tabular-nums text-white">
              {r.points}
            </span>
          </div>
        );
      })}

      <p className="pt-2 font-mono text-[10.5px] leading-snug text-text-low">
        +/- · {tTable('gridDelta')}
      </p>
    </div>
  );
}
