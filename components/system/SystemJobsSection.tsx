import type { CheckStatus } from '@/lib/health/checks';
import type { SystemReport } from '@/lib/health/report';
import {
  buildJobStripDays,
  buildUtcDateWindow,
  evaluatePublicJobState,
  formatDurationMs,
  formatIntervalS,
  formatRelativeAge,
  formatUtcStamp,
  type DayCellState,
} from './format';
import type { SystemTranslator } from './SystemHeader';

interface SystemJobsSectionProps {
  report: SystemReport;
  locale: string;
  t: SystemTranslator;
}

function statusPillClasses(status: CheckStatus): string {
  switch (status) {
    case 'ok':
      return 'border-emerald-400/35 bg-emerald-400/10 text-emerald-300';
    case 'late':
      return 'border-amber-400/35 bg-amber-400/10 text-amber-300';
    case 'down':
      return 'border-accent/45 bg-accent/15 text-accent-text';
    case 'unknown':
      return 'border-hairline bg-surface-raised text-text-low';
  }
}

function statusText(t: SystemTranslator, status: CheckStatus): string {
  switch (status) {
    case 'ok':
      return t('status.ok');
    case 'late':
      return t('status.late');
    case 'down':
      return t('status.down');
    case 'unknown':
      return t('status.unknown');
  }
}

function dayCellClasses(state: DayCellState): string {
  switch (state) {
    case 'ok':
      return 'bg-emerald-400/80 border border-emerald-400/90';
    case 'mixed':
      return 'bg-amber-400/85 border border-amber-400';
    case 'fail':
      return 'bg-accent border border-accent';
    case 'empty':
      return 'bg-transparent border border-dashed border-hairline';
  }
}

function jobDescription(t: SystemTranslator, jobId: SystemReport['jobs'][number]['id']): string {
  switch (jobId) {
    case 'sync-f1':
      return t('jobs.desc.sync-f1');
    case 'sync-news':
      return t('jobs.desc.sync-news');
    case 'sync-media':
      return t('jobs.desc.sync-media');
    case 'notify-sessions':
      return t('jobs.desc.notify-sessions');
  }
}

export function SystemJobsSection({ report, locale, t }: SystemJobsSectionProps) {
  const dateWindow = buildUtcDateWindow(report.at, 30);

  return (
    <section aria-labelledby="system-jobs-heading" className="mb-14">
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="label-caps text-text-low">{t('jobs.eyebrow')}</p>
          <h2 id="system-jobs-heading" className="headline-md mt-1 uppercase text-text-hi">
            {t('jobs.title')}
          </h2>
          <p className="body-sm mt-1.5 max-w-2xl text-text-mid">{t('jobs.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] text-text-mid">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-2 rounded-[2px] bg-emerald-400/80" aria-hidden="true" />
            {t('jobs.legendOk')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-2 rounded-[2px] bg-amber-400/85" aria-hidden="true" />
            {t('jobs.legendMixed')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-2 rounded-[2px] bg-accent" aria-hidden="true" />
            {t('jobs.legendFail')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-3 w-2 rounded-[2px] border border-dashed border-hairline bg-transparent"
              aria-hidden="true"
            />
            {t('jobs.legendEmpty')}
          </span>
        </div>
      </div>

      <div className="-mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
        <table className="w-full min-w-[680px] border-collapse text-left">
          <thead>
            <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-[0.08em] text-text-low">
              <th scope="col" className="py-3 pr-4 font-semibold">
                {t('jobs.colJob')}
              </th>
              <th scope="col" className="py-3 pr-4 font-semibold">
                {t('jobs.colInterval')}
              </th>
              <th scope="col" className="py-3 pr-4 font-semibold">
                {t('jobs.colLastOk')}
              </th>
              <th scope="col" className="py-3 pr-4 font-semibold">
                {t('jobs.colDuration')}
              </th>
              <th scope="col" className="py-3 pr-4 font-semibold">
                {t('jobs.colStatus')}
              </th>
              <th scope="col" className="py-3 font-semibold">
                {t('jobs.colStrip')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {report.jobs.map((job) => {
              const status = evaluatePublicJobState(job, report.at);
              const strip = buildJobStripDays(job, dateWindow);
              let okDays = 0;
              let failDays = 0;
              let emptyDays = 0;
              for (const day of strip) {
                if (day.state === 'ok') okDays += 1;
                else if (day.state === 'empty') emptyDays += 1;
                else failDays += 1;
              }

              return (
                <tr key={job.id} data-job-row={job.id} className="align-middle">
                  <th scope="row" className="py-4 pr-4 font-normal">
                    <div className="font-mono text-sm font-semibold text-text-hi">{job.id}</div>
                    <div className="body-sm mt-0.5 text-text-mid">{jobDescription(t, job.id)}</div>
                  </th>
                  <td className="data-tabular py-4 pr-4 whitespace-nowrap text-text">
                    {formatIntervalS(job.everyS, locale)}
                  </td>
                  <td className="py-4 pr-4 whitespace-nowrap">
                    {job.lastOkAt ? (
                      <div>
                        <div className="data-tabular text-text-hi">
                          {formatRelativeAge(job.lastOkAt, report.at, locale)}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-text-low">
                          {formatUtcStamp(job.lastOkAt)}
                        </div>
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-text-low">{t('jobs.noData')}</span>
                    )}
                  </td>
                  <td className="data-tabular py-4 pr-4 whitespace-nowrap text-text">
                    {job.lastDurationMs !== undefined
                      ? formatDurationMs(job.lastDurationMs, locale)
                      : '—'}
                  </td>
                  <td className="py-4 pr-4 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-flex items-center rounded-[var(--radius)] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] ${statusPillClasses(status)}`}
                      >
                        {statusText(t, status)}
                      </span>
                      {job.fails !== undefined && job.fails > 0 ? (
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-accent-text">
                          {t('jobs.failsBadge', { count: job.fails })}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="py-4">
                    <div
                      role="img"
                      aria-label={t('jobs.stripAria', {
                        job: job.id,
                        ok: okDays,
                        fail: failDays,
                        empty: emptyDays,
                      })}
                      className="flex items-center gap-[3px]"
                    >
                      {strip.map((day) => {
                        const title =
                          day.state === 'empty'
                            ? t('jobs.dayEmpty', { date: day.date })
                            : day.state === 'ok'
                              ? t('jobs.dayOk', { date: day.date, ok: day.ok })
                              : day.state === 'mixed'
                                ? t('jobs.dayMixed', {
                                    date: day.date,
                                    ok: day.ok,
                                    fail: day.fail,
                                  })
                                : t('jobs.dayFail', { date: day.date, fail: day.fail });

                        return (
                          <span
                            key={day.date}
                            title={title}
                            data-day-date={day.date}
                            data-day-state={day.state}
                            className={`h-5 w-[6px] shrink-0 rounded-[2px] ${dayCellClasses(day.state)}`}
                          />
                        );
                      })}
                    </div>
                    <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-text-low">
                      <span>{dateWindow.at(0)?.slice(5)}</span>
                      <span>{dateWindow.at(dateWindow.length - 1)?.slice(5)}</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
