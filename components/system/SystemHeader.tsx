import type { CheckStatus } from '@/lib/health/checks';
import type { SystemReport } from '@/lib/health/report';
import {
  formatUtcStamp,
  summarizeOverallState,
  type OverallKind,
} from './format';

export interface SystemTranslator {
  (key: string, values?: Record<string, string | number>): string;
}

interface SystemHeaderProps {
  report: SystemReport;
  t: SystemTranslator;
}

function overallBadgeClasses(kind: OverallKind): string {
  switch (kind) {
    case 'ok':
      return 'border-emerald-400/35 bg-emerald-400/10 text-emerald-300';
    case 'late':
      return 'border-amber-400/35 bg-amber-400/10 text-amber-300';
    case 'down':
      return 'border-accent/45 bg-accent/15 text-accent-text';
    case 'partial':
    case 'unmeasured':
      return 'border-hairline bg-surface-raised text-text-mid';
  }
}

function overallDotClasses(kind: OverallKind): string {
  switch (kind) {
    case 'ok':
      return 'bg-emerald-400';
    case 'late':
      return 'bg-amber-400';
    case 'down':
      return 'bg-accent';
    case 'partial':
    case 'unmeasured':
      return 'border border-text-low bg-transparent';
  }
}

function checkDotClasses(status: CheckStatus): string {
  switch (status) {
    case 'ok':
      return 'bg-emerald-400';
    case 'late':
      return 'bg-amber-400';
    case 'down':
      return 'bg-accent';
    case 'unknown':
      return 'border border-text-low bg-transparent';
  }
}

function checkTextClasses(status: CheckStatus): string {
  switch (status) {
    case 'ok':
      return 'text-emerald-300';
    case 'late':
      return 'text-amber-300';
    case 'down':
      return 'text-accent-text';
    case 'unknown':
      return 'text-text-low';
  }
}

function statusLabel(t: SystemTranslator, status: CheckStatus): string {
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

export function SystemHeader({ report, t }: SystemHeaderProps) {
  const overall = summarizeOverallState(report);

  let overallHeading: string;
  let overallDetail: string;
  switch (overall.kind) {
    case 'unmeasured':
      overallHeading = t('overall.unmeasured');
      overallDetail = t('overall.unmeasuredDetail');
      break;
    case 'down':
      overallHeading = t('overall.down');
      overallDetail = t('overall.downDetail', { count: overall.downCount });
      break;
    case 'late':
      overallHeading = t('overall.late');
      overallDetail = t('overall.lateDetail', { count: overall.lateCount });
      break;
    case 'partial':
      overallHeading = t('overall.partial');
      overallDetail = t('overall.partialDetail', {
        measured: overall.measuredCount,
        total: overall.totalCount,
      });
      break;
    case 'ok':
      overallHeading = t('overall.ok', { total: overall.totalCount });
      overallDetail = t('overall.okDetail');
      break;
  }

  const checkItems: ReadonlyArray<{ id: string; label: string; status: CheckStatus }> = [
    { id: 'f1', label: t('checks.f1'), status: report.checks.f1 },
    { id: 'news', label: t('checks.news'), status: report.checks.news },
    { id: 'media', label: t('checks.media'), status: report.checks.media },
    { id: 'db', label: t('checks.db'), status: report.checks.db },
    { id: 'story', label: t('checks.story'), status: report.checks.story },
    { id: 'replay', label: t('checks.replay'), status: report.checks.replay },
  ];

  const liveModeText =
    report.live.mode === 'live'
      ? t('liveMode.live')
      : report.live.mode === 'replay'
        ? t('liveMode.replay')
        : t('liveMode.fallback');

  return (
    <header className="mb-10 border-b border-hairline pb-8">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="label-caps text-text-low">{t('eyebrow')}</p>
          <h1 className="headline-lg mt-2 uppercase text-text-hi">{t('title')}</h1>
          <p className="body-md mt-3 text-text-mid">{t('intro')}</p>
        </div>

        <div className="flex flex-col items-start gap-2.5 lg:items-end">
          <div
            data-overall-state={overall.kind}
            className={`inline-flex items-center gap-2.5 rounded-[var(--radius-pill)] border px-3.5 py-1.5 font-mono text-xs font-semibold uppercase tracking-[0.08em] ${overallBadgeClasses(overall.kind)}`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${overallDotClasses(overall.kind)}`}
              aria-hidden="true"
            />
            <span>{overallHeading}</span>
          </div>
          <p className="body-sm text-text-mid lg:text-right">{overallDetail}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-text-low">
            <span>
              {t('reportTime')}:{' '}
              <time dateTime={report.at} className="text-text">
                {formatUtcStamp(report.at)}
              </time>
            </span>
            <span aria-hidden="true">·</span>
            <span>{t('refreshNote')}</span>
          </div>
        </div>
      </div>

      <div
        aria-label={t('checks.label')}
        className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-5"
      >
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          {checkItems.map((item) => (
            <li
              key={item.id}
              data-check={item.id}
              data-status={item.status}
              className="inline-flex items-center gap-2 font-mono text-xs tabular-nums"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${checkDotClasses(item.status)}`}
                aria-hidden="true"
              />
              <span className="text-text-mid">{item.label}</span>
              <span className={`font-semibold uppercase ${checkTextClasses(item.status)}`}>
                {statusLabel(t, item.status)}
              </span>
            </li>
          ))}
        </ul>

        <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs tabular-nums text-text-low">
          <span className="uppercase tracking-[0.06em] text-text-mid">{t('liveMode.label')}:</span>
          <span className="font-semibold text-text-hi">{liveModeText}</span>
          <span aria-hidden="true">·</span>
          <span>{report.live.packs === undefined ? '–' : t('liveMode.packs', { count: report.live.packs })}</span>
        </div>
      </div>
    </header>
  );
}
