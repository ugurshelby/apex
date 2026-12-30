import type { SystemReport } from '@/lib/health/report';
import type { UpstreamSource } from '@/lib/observe/upstream';
import {
  computeLatencyScaleMax,
  evaluateSourceState,
  formatAxisMs,
  formatDurationMs,
  formatRelativeAge,
} from './format';
import type { SystemTranslator } from './SystemHeader';

interface SystemSourcesSectionProps {
  report: SystemReport;
  locale: string;
  t: SystemTranslator;
}

function sourceDisplayName(id: UpstreamSource): string {
  switch (id) {
    case 'jolpica':
      return 'Jolpica';
    case 'openf1':
      return 'OpenF1';
    case 'f1db':
      return 'F1DB';
    case 'open-meteo':
      return 'Open-Meteo';
    case 'rss':
      return 'RSS';
    case 'llm':
      return 'LLM';
    case 'wikimedia':
      return 'Wikimedia';
  }
}

function sourceRole(t: SystemTranslator, id: UpstreamSource): string {
  switch (id) {
    case 'jolpica':
      return t('sources.role.jolpica');
    case 'openf1':
      return t('sources.role.openf1');
    case 'f1db':
      return t('sources.role.f1db');
    case 'open-meteo':
      return t('sources.role.open-meteo');
    case 'rss':
      return t('sources.role.rss');
    case 'llm':
      return t('sources.role.llm');
    case 'wikimedia':
      return t('sources.role.wikimedia');
  }
}

const PLOT_W = 220;
const PLOT_H = 22;
const PLOT_PAD = 6;
const PLOT_SPAN = PLOT_W - PLOT_PAD * 2;

export function SystemSourcesSection({ report, locale, t }: SystemSourcesSectionProps) {
  const scaleMax = computeLatencyScaleMax(report.sources);
  const scaleMid = Math.round(scaleMax / 2);

  const toX = (ms: number): number => {
    const ratio = Math.max(0, Math.min(1, ms / scaleMax));
    return PLOT_PAD + ratio * PLOT_SPAN;
  };

  return (
    <section aria-labelledby="system-sources-heading" className="mb-14">
      <div className="mb-4">
        <p className="label-caps text-text-low">{t('sources.eyebrow')}</p>
        <h2 id="system-sources-heading" className="headline-md mt-1 uppercase text-text-hi">
          {t('sources.title')}
        </h2>
        <p className="body-sm mt-1.5 max-w-2xl text-text-mid">{t('sources.subtitle')}</p>
      </div>

      <div className="-mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
        <table className="w-full min-w-[680px] border-collapse text-left">
          <thead>
            <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-[0.08em] text-text-low">
              <th scope="col" className="py-3 pr-4 font-semibold">
                {t('sources.colSource')}
              </th>
              <th scope="col" className="w-[240px] py-3 pr-4 font-semibold">
                <div className="flex flex-col gap-1">
                  <span>{t('sources.colRange')}</span>
                  <div className="flex justify-between font-mono text-[10px] font-normal normal-case tracking-normal text-text-low">
                    <span>{formatAxisMs(0)}</span>
                    <span>{formatAxisMs(scaleMid)}</span>
                    <span>{formatAxisMs(scaleMax)}</span>
                  </div>
                </div>
              </th>
              <th scope="col" className="py-3 pr-4 font-semibold">
                {t('sources.colNumbers')}
              </th>
              <th scope="col" className="py-3 font-semibold">
                {t('sources.colOutcomes')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {report.sources.map((src) => {
              const measured =
                src.n !== undefined &&
                src.p50 !== undefined &&
                src.p95 !== undefined &&
                src.outcomes !== undefined;
              const state = evaluateSourceState(src);

              const x0 = toX(0);
              const xMid = toX(scaleMid);
              const xMax = toX(scaleMax);
              const xP50 = measured ? toX(src.p50 ?? 0) : x0;
              const xP95 = measured ? toX(src.p95 ?? 0) : x0;

              const dotColor =
                state === 'ok'
                  ? 'fill-emerald-400'
                  : state === 'warn'
                    ? 'fill-amber-400'
                    : state === 'down'
                      ? 'fill-accent'
                      : 'fill-text-low';
              const whiskerColor =
                state === 'down'
                  ? 'stroke-accent'
                  : state === 'warn'
                    ? 'stroke-amber-400'
                    : 'stroke-emerald-400/80';

              return (
                <tr key={src.id} data-source-row={src.id} className="align-middle">
                  <th scope="row" className="py-4 pr-4 font-normal">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-text-hi">
                        {sourceDisplayName(src.id)}
                      </span>
                      {measured && src.n !== undefined ? (
                        <span className="font-mono text-[11px] tabular-nums text-text-low">
                          {t('sources.samples', { n: src.n })}
                        </span>
                      ) : null}
                    </div>
                    <div className="body-sm mt-0.5 text-text-mid">{sourceRole(t, src.id)}</div>
                    {src.lastAt ? (
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-text-low">
                        {formatRelativeAge(src.lastAt, report.at, locale)}
                      </div>
                    ) : null}
                  </th>

                  <td className="py-4 pr-4">
                    {measured ? (
                      <svg
                        role="img"
                        viewBox={`0 0 ${String(PLOT_W)} ${String(PLOT_H)}`}
                        className="h-[22px] w-[220px] max-w-full"
                        aria-label={t('sources.rangeAria', {
                          source: sourceDisplayName(src.id),
                          p50: formatDurationMs(src.p50 ?? 0, locale),
                          p95: formatDurationMs(src.p95 ?? 0, locale),
                          max: formatAxisMs(scaleMax),
                        })}
                      >
                        <line
                          x1={x0}
                          y1={PLOT_H / 2}
                          x2={xMax}
                          y2={PLOT_H / 2}
                          className="stroke-hairline"
                          strokeWidth={1.5}
                        />
                        <line
                          x1={xMid}
                          y1={5}
                          x2={xMid}
                          y2={PLOT_H - 5}
                          className="stroke-hairline"
                          strokeWidth={1}
                          strokeDasharray="2 2"
                        />
                        {/* 0 to p50 baseline */}
                        <line
                          x1={x0}
                          y1={PLOT_H / 2}
                          x2={xP50}
                          y2={PLOT_H / 2}
                          className="stroke-text-low/70"
                          strokeWidth={2}
                        />
                        {/* p50 to p95 range whisker */}
                        <line
                          x1={xP50}
                          y1={PLOT_H / 2}
                          x2={Math.max(xP50, xP95)}
                          y2={PLOT_H / 2}
                          className={whiskerColor}
                          strokeWidth={3}
                          strokeLinecap="round"
                        />
                        {/* p95 vertical cap */}
                        <line
                          x1={xP95}
                          y1={5}
                          x2={xP95}
                          y2={PLOT_H - 5}
                          className={whiskerColor}
                          strokeWidth={2}
                        />
                        {/* p50 median point */}
                        <circle cx={xP50} cy={PLOT_H / 2} r={4} className={dotColor} />
                      </svg>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-0 w-24 border-t border-dashed border-hairline"
                          aria-hidden="true"
                        />
                        <span className="font-mono text-xs text-text-low">{t('sources.noData')}</span>
                      </div>
                    )}
                  </td>

                  <td className="data-tabular py-4 pr-4 whitespace-nowrap text-text">
                    {measured ? (
                      <>
                        <span className="text-text-hi">{formatDurationMs(src.p50 ?? 0, locale)}</span>
                        <span className="mx-1.5 text-text-low">/</span>
                        <span className="text-text-mid">{formatDurationMs(src.p95 ?? 0, locale)}</span>
                      </>
                    ) : (
                      <span className="text-text-low">—</span>
                    )}
                  </td>

                  <td className="data-tabular py-4 whitespace-nowrap">
                    {measured && src.outcomes ? (
                      <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                        <span className="text-emerald-300">{src.outcomes.ok}</span>
                        <span className="text-text-low">/</span>
                        <span className={src.outcomes.http_error > 0 ? 'font-semibold text-amber-300' : 'text-text-low'}>
                          {src.outcomes.http_error}
                        </span>
                        <span className="text-text-low">/</span>
                        <span className={src.outcomes.timeout > 0 ? 'font-semibold text-amber-300' : 'text-text-low'}>
                          {src.outcomes.timeout}
                        </span>
                        <span className="text-text-low">/</span>
                        <span className={src.outcomes.invalid > 0 ? 'font-semibold text-accent-text' : 'text-text-low'}>
                          {src.outcomes.invalid}
                        </span>
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-text-low">—</span>
                    )}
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
