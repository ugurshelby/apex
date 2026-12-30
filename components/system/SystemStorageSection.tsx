import type { SnapshotFreshnessState, SystemReport, TrackedSnapshotType } from '@/lib/health/report';
import { formatRelativeAge, formatUtcStamp } from './format';
import type { SystemTranslator } from './SystemHeader';

interface SystemStorageSectionProps {
  report: SystemReport;
  locale: string;
  t: SystemTranslator;
}

function snapStateClasses(state: SnapshotFreshnessState): string {
  switch (state) {
    case 'fresh':
      return 'border-emerald-400/35 bg-emerald-400/10 text-emerald-300';
    case 'due':
      return 'border-amber-400/35 bg-amber-400/10 text-amber-300';
    case 'late':
      return 'border-accent/45 bg-accent/15 text-accent-text';
    case 'missing':
      return 'border-hairline bg-surface-raised text-text-low';
  }
}

function snapStateLabel(t: SystemTranslator, state: SnapshotFreshnessState): string {
  switch (state) {
    case 'fresh':
      return t('storage.snapState.fresh');
    case 'due':
      return t('storage.snapState.due');
    case 'late':
      return t('storage.snapState.late');
    case 'missing':
      return t('storage.snapState.missing');
  }
}

function snapTypeLabel(t: SystemTranslator, type: TrackedSnapshotType): string {
  switch (type) {
    case 'calendar':
      return t('storage.snapType.calendar');
    case 'standings_drivers':
      return t('storage.snapType.standings_drivers');
    case 'standings_constructors':
      return t('storage.snapType.standings_constructors');
    case 'results':
      return t('storage.snapType.results');
    case 'qualifying':
      return t('storage.snapType.qualifying');
    case 'sprint':
      return t('storage.snapType.sprint');
    case 'pitstops':
      return t('storage.snapType.pitstops');
  }
}

export function SystemStorageSection({ report, locale, t }: SystemStorageSectionProps) {
  const liveModeText =
    report.live.mode === 'live'
      ? t('liveMode.live')
      : report.live.mode === 'replay'
        ? t('liveMode.replay')
        : t('liveMode.fallback');

  return (
    <section aria-labelledby="system-storage-heading" className="mb-14">
      <div className="mb-6">
        <p className="label-caps text-text-low">{t('storage.eyebrow')}</p>
        <h2 id="system-storage-heading" className="headline-md mt-1 uppercase text-text-hi">
          {t('storage.title')}
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left column (5 cols): Fallback ledger + Race Centre state */}
        <div className="lg:col-span-5">
          <div className="rounded-[var(--radius-lg)] border border-hairline bg-surface p-5">
            <h3 className="label-caps text-text-hi">{t('storage.fallbackHeading')}</h3>
            <p className="body-sm mt-2 text-text-mid">{t('storage.fallbackNote')}</p>

            {report.fallback ? (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-[0.08em] text-text-low">
                      <th scope="col" className="py-2 pr-3 font-semibold">
                        {t('storage.colTier')}
                      </th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">
                        {t('storage.w24h')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        {t('storage.w30d')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono text-sm tabular-nums">
                    <tr>
                      <th scope="row" className="py-3 pr-3 font-medium text-text">
                        {t('storage.tier1Label')}
                      </th>
                      <td colSpan={2} className="py-3 text-right text-xs uppercase text-text-low">
                        {t('storage.tier1Value')}
                      </td>
                    </tr>
                    <tr data-fallback-tier="t2">
                      <th scope="row" className="py-3 pr-3 font-medium text-text">
                        {t('storage.tier2Label')}
                      </th>
                      <td
                        className={`py-3 pr-3 text-right font-semibold ${(report.fallback.last24h?.t2 ?? 0) > 0 ? 'text-amber-300' : 'text-text-hi'}`}
                      >
                        {report.fallback.last24h?.t2 ?? '–'}
                      </td>
                      <td className="py-3 text-right text-text-mid">
                        {report.fallback.last30d?.t2 ?? '–'}
                      </td>
                    </tr>
                    <tr data-fallback-tier="t3">
                      <th scope="row" className="py-3 pr-3 font-medium text-text">
                        {t('storage.tier3Label')}
                      </th>
                      <td
                        className={`py-3 pr-3 text-right font-semibold ${(report.fallback.last24h?.t3 ?? 0) > 0 ? 'text-amber-300' : 'text-text-hi'}`}
                      >
                        {report.fallback.last24h?.t3 ?? '–'}
                      </td>
                      <td className="py-3 text-right text-text-mid">
                        {report.fallback.last30d?.t3 ?? '–'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <p
                data-fallback-empty="true"
                className="mt-5 rounded-[var(--radius)] border border-dashed border-hairline bg-bg px-3.5 py-3 font-mono text-xs text-text-low"
              >
                {t('storage.fallbackUnmeasured')}
              </p>
            )}

            <div className="mt-5 border-t border-hairline pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="label-caps text-text-low">{t('liveMode.label')}</span>
                <span className="font-mono text-xs font-semibold uppercase text-text-hi">
                  {liveModeText}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-text-mid">
                <span>{report.live.packs === undefined ? '–' : t('liveMode.packs', { count: report.live.packs })}</span>
                {report.live.latestPackAt ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t('liveMode.latest', { date: report.live.latestPackAt })}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {/* Right column (7 cols): Postgres Snapshot Ages */}
        <div className="lg:col-span-7">
          <h3 className="label-caps mb-3 text-text-hi">{t('storage.snapshotsHeading')}</h3>

          {report.snapshots.length === 0 ? (
            <div
              data-snapshots-empty="true"
              className="rounded-[var(--radius-lg)] border border-dashed border-hairline bg-surface p-5 font-mono text-xs text-text-mid"
            >
              {report.checks.db === 'down'
                ? t('storage.snapshotsDown')
                : t('storage.snapshotsUnknown')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[320px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-[0.08em] text-text-low">
                    <th scope="col" className="py-2.5 pr-4 font-semibold">
                      {t('storage.colType')}
                    </th>
                    <th scope="col" className="py-2.5 pr-4 font-semibold">
                      {t('storage.colFetched')}
                    </th>
                    <th scope="col" className="py-2.5 text-right font-semibold">
                      {t('storage.colState')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {report.snapshots.map((snap) => (
                    <tr key={snap.type} data-snapshot-row={snap.type} className="align-middle">
                      <th scope="row" className="py-3 pr-4 font-normal">
                        <div className="text-sm font-medium text-text-hi">
                          {snapTypeLabel(t, snap.type)}
                        </div>
                        <div className="font-mono text-[11px] text-text-low">{snap.type}</div>
                      </th>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {snap.fetchedAt ? (
                          <div>
                            <div className="data-tabular text-text-hi">
                              {formatRelativeAge(snap.fetchedAt, report.at, locale)}
                            </div>
                            <div className="font-mono text-[11px] tabular-nums text-text-low">
                              {formatUtcStamp(snap.fetchedAt)}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-text-low">
                            {t('storage.noSnapshot')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-[var(--radius)] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] ${snapStateClasses(snap.state)}`}
                        >
                          {snapStateLabel(t, snap.state)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
