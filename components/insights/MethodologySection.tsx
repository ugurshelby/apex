import { REPO_URL } from '@/lib/legal-mail';
import type { DriverCar } from '@/lib/insights/schema';
import {
  formatInteger,
  formatLimitFallback,
  formatPercent,
  summarizeValidationOutcome,
  type BaselineKey,
  type ValidationMethodKey,
  type ValidationMetricKey,
} from './helpers';
import type { InsightsTranslator } from './types';

interface MethodologySectionProps {
  data: DriverCar;
  locale: string;
  t: InsightsTranslator;
}

const KNOWN_LIMIT_KEYS = new Set<string>([
  'noAgeCurve',
  'retirementsIgnored',
  'noDriverCarInteraction',
  'teamOrders',
  'wetNotSeparated',
  'constructorNamesAsGiven',
  'customerCarsByEntrant',
]);

const REPO_LINKS = [
  { key: 'script', path: 'scripts/build-driver-car-model.ts' },
  { key: 'model', path: 'lib/insights/model.ts' },
  { key: 'data', path: 'data/insights/driver-car.json' },
  { key: 'modelTests', path: 'tests/insights-model.test.ts' },
  { key: 'dataTests', path: 'tests/insights-data.test.ts' },
] as const;

function methodLabel(t: InsightsTranslator, key: ValidationMethodKey): string {
  switch (key) {
    case 'model':
      return t('method.validation.methods.model');
    case 'rawAverage':
      return t('method.validation.methods.rawAverage');
    case 'careerWins':
      return t('method.validation.methods.careerWins');
    case 'coin':
      return t('method.validation.methods.coin');
  }
}

function metricLabel(t: InsightsTranslator, key: ValidationMetricKey): string {
  switch (key) {
    case 'accuracy':
      return t('method.validation.metrics.accuracy');
    case 'brier':
      return t('method.validation.metrics.brier');
    case 'logLoss':
      return t('method.validation.metrics.logLoss');
  }
}

function formatMetricValue(
  metric: ValidationMetricKey,
  value: number,
  locale: string,
): string {
  if (metric === 'accuracy') return formatPercent(value, locale, 1);
  return value.toFixed(4);
}

function shortenHash(raw: string): string {
  if (raw.length <= 22) return raw;
  return `${raw.slice(0, 19)}…`;
}

function readOptionalInputSha(meta: DriverCar['meta']): string | null {
  const record = meta as Record<string, unknown>;
  const candidate = record.inputSha256;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
}

function resolveLimitCopy(
  key: string,
  t: InsightsTranslator,
): { title: string; detail: string } {
  if (KNOWN_LIMIT_KEYS.has(key)) {
    return {
      title: t(`method.limits.items.${key}.title`),
      detail: t(`method.limits.items.${key}.detail`),
    };
  }
  return {
    title: formatLimitFallback(key),
    detail: t('method.limits.unknownDetail'),
  };
}

function formatBaselineName(t: InsightsTranslator, key: BaselineKey): string {
  return methodLabel(t, key);
}

export function MethodologySection({
  data,
  locale,
  t,
}: MethodologySectionProps) {
  const { meta, validation } = data;
  const totalResults = Math.max(1, meta.results);
  const totalExcluded =
    meta.excluded.notClassified +
    meta.excluded.indy500 +
    meta.excluded.sharedDrive;

  const funnelRows = [
    {
      id: 'results',
      label: t('method.funnel.total'),
      count: meta.results,
      pct: 1,
      tone: 'total' as const,
    },
    {
      id: 'notClassified',
      label: t('method.funnel.notClassified'),
      count: -meta.excluded.notClassified,
      pct: meta.excluded.notClassified / totalResults,
      tone: 'excluded' as const,
    },
    {
      id: 'indy500',
      label: t('method.funnel.indy500'),
      count: -meta.excluded.indy500,
      pct: meta.excluded.indy500 / totalResults,
      tone: 'excluded' as const,
    },
    {
      id: 'sharedDrive',
      label: t('method.funnel.sharedDrive'),
      count: -meta.excluded.sharedDrive,
      pct: meta.excluded.sharedDrive / totalResults,
      tone: 'excluded' as const,
    },
    {
      id: 'kept',
      label: t('method.funnel.kept'),
      count: meta.observations,
      pct: meta.observations / totalResults,
      tone: 'kept' as const,
    },
  ];

  const validationSummary = summarizeValidationOutcome(validation);
  const validationRows: readonly {
    key: ValidationMethodKey;
    scores: DriverCar['validation']['model'];
  }[] = [
    { key: 'model', scores: validation.model },
    { key: 'rawAverage', scores: validation.rawAverage },
    { key: 'careerWins', scores: validation.careerWins },
    { key: 'coin', scores: validation.coin },
  ];

  const activeBins = validation.calibration.filter((bin) => bin.n > 0);
  const maxBinN = Math.max(1, ...activeBins.map((bin) => bin.n));

  // Calibration SVG geometry (fits 375px natively without horizontal scroll)
  const cWidth = 360;
  const cHeight = 310;
  const cPad = { top: 20, right: 20, bottom: 44, left: 46 };
  const cInnerW = cWidth - cPad.left - cPad.right;
  const cInnerH = cHeight - cPad.top - cPad.bottom;
  const cxOf = (p: number) => cPad.left + p * cInnerW;
  const cyOf = (p: number) => cPad.top + (1 - p) * cInnerH;
  const calTicks = [0, 0.25, 0.5, 0.75, 1] as const;

  const calPolyline = activeBins
    .map((bin) => `${cxOf(bin.predicted).toFixed(1)},${cyOf(bin.observed).toFixed(1)}`)
    .join(' ');

  const inputSha = readOptionalInputSha(meta);
  const connectedDropped = Math.max(0, meta.drivers - meta.largestComponentDrivers);

  return (
    <section
      aria-labelledby="insights-doubt-heading"
      className="border-t border-hairline pt-12"
    >
      <div className="max-w-3xl">
        <p className="label-caps text-text-low">{t('method.eyebrow')}</p>
        <h2
          id="insights-doubt-heading"
          className="headline-lg mt-2 uppercase text-text-hi"
        >
          {t('method.title')}
        </h2>
        <p className="body-md mt-2 text-text-mid">{t('method.intro')}</p>
      </div>

      {/* 1. Formula in one line and in words */}
      <div className="mt-8 border-t border-hairline pt-6">
        <h3 className="label-caps text-text-mid">{t('method.formula.heading')}</h3>
        <div className="mt-3 overflow-x-auto border-y border-hairline py-4">
          <p className="font-mono text-sm text-text-hi sm:text-base">
            y<sub>i,r</sub> = μ + u<sub>driver(i)</sub> + u<sub>car(c,s)</sub> + ε<sub>i,r</sub>
          </p>
          <p className="mt-1.5 font-mono text-xs text-text-low">
            {t('method.formula.blomLine')}
          </p>
        </div>
        <p className="body-md mt-4 max-w-3xl text-text">
          {t('method.formula.words')}
        </p>
      </div>

      {/* 2. Exclusion funnel */}
      <div className="mt-10 border-t border-hairline pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="label-caps text-text-mid">{t('method.funnel.heading')}</h3>
          <p className="font-mono text-xs tabular-nums text-text-low">
            {t('method.funnel.summary', {
              excluded: formatInteger(totalExcluded, locale),
              total: formatInteger(meta.results, locale),
              kept: formatInteger(meta.observations, locale),
            })}
          </p>
        </div>

        <ol className="mt-4 space-y-3" data-exclusion-funnel="true">
          {funnelRows.map((row) => {
            const widthPct = `${Math.max(1, row.pct * 100).toFixed(1)}%`;
            const signedCount =
              row.count < 0
                ? `−${formatInteger(Math.abs(row.count), locale)}`
                : formatInteger(row.count, locale);
            return (
              <li
                key={row.id}
                className="grid grid-cols-1 gap-1.5 sm:grid-cols-[15rem_1fr_8.5rem] sm:items-center sm:gap-4"
              >
                <span
                  className={
                    row.tone === 'kept'
                      ? 'body-sm font-medium text-text-hi'
                      : 'body-sm text-text-mid'
                  }
                >
                  {row.label}
                </span>
                <div className="h-2 w-full bg-surface-raised">
                  <div
                    className={
                      row.tone === 'kept'
                        ? 'h-full bg-text-hi'
                        : row.tone === 'excluded'
                          ? 'h-full bg-accent'
                          : 'h-full bg-text-low'
                    }
                    style={{ width: widthPct }}
                  />
                </div>
                <span className="font-mono text-xs tabular-nums text-text sm:text-right">
                  {signedCount}{' '}
                  <span className="text-text-low">
                    ({formatPercent(row.pct, locale, 1)})
                  </span>
                </span>
              </li>
            );
          })}
        </ol>

        <p className="body-sm mt-4 max-w-3xl text-text-low">
          {t('method.funnel.componentNote', {
            connected: formatInteger(meta.largestComponentDrivers, locale),
            drivers: formatInteger(meta.drivers, locale),
            dropped: formatInteger(connectedDropped, locale),
            cars: formatInteger(meta.cars, locale),
          })}
        </p>
      </div>

      {/* 3. Validation table + Calibration plot */}
      <div className="mt-10 grid grid-cols-1 gap-10 border-t border-hairline pt-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)] lg:gap-12">
        {/* Validation table */}
        <div className="min-w-0">
          <h3 className="label-caps text-text-mid">
            {t('method.validation.heading')}
          </h3>
          <p className="body-sm mt-1.5 text-text-low">
            {t('method.validation.subtitle', {
              from: validation.seasons[0],
              to: validation.seasons[1],
              n: formatInteger(validation.n, locale),
            })}
          </p>

          <div className="mt-4 overflow-x-auto">
            <table
              className="w-full border-collapse text-left"
              data-validation-table="true"
            >
              <thead>
                <tr className="border-b border-hairline font-mono text-[11px] uppercase tracking-[0.06em] text-text-low">
                  <th scope="col" className="py-2.5 pr-3 font-semibold">
                    {t('method.validation.colMethod')}
                  </th>
                  <th scope="col" className="py-2.5 px-2 text-right font-semibold">
                    {t('method.validation.colAccuracy')}
                  </th>
                  <th scope="col" className="py-2.5 px-2 text-right font-semibold">
                    {t('method.validation.colBrier')}
                  </th>
                  <th scope="col" className="py-2.5 pl-2 text-right font-semibold">
                    {t('method.validation.colLogLoss')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {validationRows.map((row) => {
                  const isModel = row.key === 'model';
                  const accBest = validationSummary.bestByMetric.accuracy === row.key;
                  const brierBest = validationSummary.bestByMetric.brier === row.key;
                  const logBest = validationSummary.bestByMetric.logLoss === row.key;

                  return (
                    <tr
                      key={row.key}
                      data-validation-row={row.key}
                      className={isModel ? 'bg-surface/60' : undefined}
                    >
                      <th
                        scope="row"
                        className={`body-sm py-3 pr-3 font-medium ${
                          isModel ? 'text-text-hi' : 'text-text-mid'
                        }`}
                      >
                        {methodLabel(t, row.key)}
                      </th>
                      <td
                        className={`py-3 px-2 text-right font-mono text-xs tabular-nums ${
                          accBest ? 'font-bold text-text-hi' : 'text-text-mid'
                        }`}
                      >
                        <span>{formatPercent(row.scores.accuracy, locale, 1)}</span>
                        {accBest ? (
                          <span className="ml-1 text-[10px] uppercase text-accent-text">
                            {t('method.validation.bestTag')}
                          </span>
                        ) : null}
                      </td>
                      <td
                        className={`py-3 px-2 text-right font-mono text-xs tabular-nums ${
                          brierBest ? 'font-bold text-text-hi' : 'text-text-mid'
                        }`}
                      >
                        <span>{row.scores.brier.toFixed(4)}</span>
                        {brierBest ? (
                          <span className="ml-1 text-[10px] uppercase text-accent-text">
                            {t('method.validation.bestTag')}
                          </span>
                        ) : null}
                      </td>
                      <td
                        className={`py-3 pl-2 text-right font-mono text-xs tabular-nums ${
                          logBest ? 'font-bold text-text-hi' : 'text-text-mid'
                        }`}
                      >
                        <span>{row.scores.logLoss.toFixed(4)}</span>
                        {logBest ? (
                          <span className="ml-1 text-[10px] uppercase text-accent-text">
                            {t('method.validation.bestTag')}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="mt-2 font-mono text-[11px] text-text-low">
            {t('method.validation.directionNote')}
          </p>

          {/* Honest verdict highlighting where the model loses */}
          <div
            data-validation-outcome="true"
            className="mt-4 border-l-2 border-accent pl-3.5"
          >
            {validationSummary.losses.length > 0 ? (
              <div className="space-y-1.5">
                {validationSummary.losses.map((loss) => (
                  <p key={loss.metric} className="body-sm text-text">
                    {t('method.validation.lossLine', {
                      baseline: formatBaselineName(t, loss.winner),
                      metric: metricLabel(t, loss.metric),
                      baselineVal: formatMetricValue(
                        loss.metric,
                        loss.winnerValue,
                        locale,
                      ),
                      modelVal: formatMetricValue(
                        loss.metric,
                        loss.modelValue,
                        locale,
                      ),
                    })}
                  </p>
                ))}
                {validationSummary.wins.length > 0 ? (
                  <p className="body-sm text-text-mid">
                    {t('method.validation.winRemainder', {
                      metrics: validationSummary.wins
                        .map((m) => metricLabel(t, m))
                        .join(', '),
                    })}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="body-sm text-text">
                {t('method.validation.allWinsLine')}
              </p>
            )}
          </div>
        </div>

        {/* Calibration plot (server SVG + SR table) */}
        <div className="min-w-0">
          <h3 className="label-caps text-text-mid">
            {t('method.calibration.heading')}
          </h3>
          <p className="body-sm mt-1.5 text-text-low">
            {t('method.calibration.subtitle')}
          </p>

          <div className="mt-4 border-y border-hairline py-4">
            <svg
              viewBox={`0 0 ${String(cWidth)} ${String(cHeight)}`}
              className="h-auto w-full max-w-[380px] select-none"
              role="img"
              aria-labelledby="cal-svg-title cal-svg-desc"
            >
              <title id="cal-svg-title">{t('method.calibration.svgTitle')}</title>
              <desc id="cal-svg-desc">{t('method.calibration.svgDesc')}</desc>

              {/* Gridlines */}
              {calTicks.map((tick) => {
                const x = cxOf(tick);
                const y = cyOf(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={cPad.left}
                      y1={y}
                      x2={cPad.left + cInnerW}
                      y2={y}
                      stroke="var(--hairline)"
                      strokeWidth={tick === 0 || tick === 1 ? 1 : 0.75}
                    />
                    <line
                      x1={x}
                      y1={cPad.top}
                      x2={x}
                      y2={cPad.top + cInnerH}
                      stroke="var(--hairline)"
                      strokeWidth={tick === 0 || tick === 1 ? 1 : 0.75}
                    />
                    <text
                      x={cPad.left - 7}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--text-low)"
                      fontFamily="var(--font-mono)"
                      fontSize="10"
                    >
                      {formatPercent(tick, locale)}
                    </text>
                    <text
                      x={x}
                      y={cPad.top + cInnerH + 15}
                      textAnchor="middle"
                      fill="var(--text-low)"
                      fontFamily="var(--font-mono)"
                      fontSize="10"
                    >
                      {formatPercent(tick, locale)}
                    </text>
                  </g>
                );
              })}

              {/* Perfect calibration 45-degree line */}
              <line
                x1={cxOf(0)}
                y1={cyOf(0)}
                x2={cxOf(1)}
                y2={cyOf(1)}
                stroke="var(--text-low)"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
              <text
                x={cxOf(0.84)}
                y={cyOf(0.92)}
                textAnchor="end"
                fill="var(--text-low)"
                fontFamily="var(--font-mono)"
                fontSize="10"
              >
                {t('method.calibration.diagonalLabel')}
              </text>

              {/* Deviation segments from perfect diagonal */}
              {activeBins.map((bin) => (
                <line
                  key={`dev-${String(bin.pLow)}`}
                  x1={cxOf(bin.predicted)}
                  y1={cyOf(bin.predicted)}
                  x2={cxOf(bin.predicted)}
                  y2={cyOf(bin.observed)}
                  stroke="var(--accent)"
                  strokeWidth="1.5"
                />
              ))}

              {/* Calibration curve */}
              {activeBins.length > 1 ? (
                <polyline
                  points={calPolyline}
                  fill="none"
                  stroke="var(--text-hi)"
                  strokeWidth="1.75"
                />
              ) : null}

              {/* Bin points sized by sqrt(n) */}
              {activeBins.map((bin) => {
                const r = 3 + 5 * Math.sqrt(bin.n / maxBinN);
                return (
                  <circle
                    key={`pt-${String(bin.pLow)}`}
                    cx={cxOf(bin.predicted)}
                    cy={cyOf(bin.observed)}
                    r={Number(r.toFixed(2))}
                    fill="var(--text-hi)"
                    stroke="var(--bg)"
                    strokeWidth="1.5"
                  >
                    <title>
                      {`${formatPercent(bin.pLow, locale)}–${formatPercent(bin.pHigh, locale)}: n=${formatInteger(bin.n, locale)}, ${t('method.calibration.colPredicted')} ${formatPercent(bin.predicted, locale, 1)}, ${t('method.calibration.colObserved')} ${formatPercent(bin.observed, locale, 1)}`}
                    </title>
                  </circle>
                );
              })}

              {/* Axis captions */}
              <text
                x={cPad.left + cInnerW / 2}
                y={cHeight - 6}
                textAnchor="middle"
                fill="var(--text-mid)"
                fontFamily="var(--font-mono)"
                fontSize="10.5"
              >
                {t('method.calibration.xAxis')}
              </text>
              <text
                x={13}
                y={cPad.top + cInnerH / 2}
                textAnchor="middle"
                fill="var(--text-mid)"
                fontFamily="var(--font-mono)"
                fontSize="10.5"
                transform={`rotate(-90, 13, ${String(cPad.top + cInnerH / 2)})`}
              >
                {t('method.calibration.yAxis')}
              </text>
            </svg>
          </div>

          <p className="mt-2 font-mono text-[11px] text-text-low">
            {t('method.calibration.sizeNote')}
          </p>

          {/* A table ignores the 1px sr-only width, so a hidden box clips it. */}
          <div className="sr-only">
            <table data-calibration-table="true">
              <caption>{t('method.calibration.tableCaption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('method.calibration.colBin')}</th>
                  <th scope="col">{t('method.calibration.colCount')}</th>
                  <th scope="col">{t('method.calibration.colPredicted')}</th>
                  <th scope="col">{t('method.calibration.colObserved')}</th>
                </tr>
              </thead>
              <tbody>
                {activeBins.map((bin) => (
                  <tr key={bin.pLow}>
                    <th scope="row">
                      {`${formatPercent(bin.pLow, locale)}–${formatPercent(bin.pHigh, locale)}`}
                    </th>
                    <td>{formatInteger(bin.n, locale)}</td>
                    <td>{formatPercent(bin.predicted, locale, 1)}</td>
                    <td>{formatPercent(bin.observed, locale, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 4. Limits in plain words (handles unknown keys safely) */}
      <div className="mt-10 border-t border-hairline pt-6">
        <h3 className="label-caps text-text-mid">{t('method.limits.heading')}</h3>
        <dl
          className="mt-4 divide-y divide-hairline border-y border-hairline"
          data-model-limits="true"
        >
          {meta.limits.map((limitKey) => {
            const copy = resolveLimitCopy(limitKey, t);
            return (
              <div
                key={limitKey}
                data-limit-key={limitKey}
                className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-[15rem_1fr] sm:gap-6"
              >
                <dt className="body-sm font-medium text-text-hi">
                  {copy.title}
                </dt>
                <dd className="body-sm text-text-mid">{copy.detail}</dd>
              </div>
            );
          })}
        </dl>
      </div>

      {/* 5. Code links, data provenance, and disclaimer */}
      <div className="mt-10 border-t border-hairline pt-6">
        <h3 className="label-caps text-text-mid">{t('method.code.heading')}</h3>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {REPO_LINKS.map((item) => (
            <li key={item.path}>
              <a
                href={`${REPO_URL}/blob/main/${item.path}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center font-mono text-xs text-text-hi underline decoration-hairline underline-offset-4 transition-colors hover:decoration-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-hi"
              >
                {t(`method.code.links.${item.key}`)}
              </a>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs tabular-nums text-text-low">
          <span>
            {t('method.provenance.sourceLabel')}:{' '}
            <a
              href="https://github.com/f1db/f1db"
              target="_blank"
              rel="noopener noreferrer"
              className="text-text underline decoration-hairline underline-offset-4 hover:text-text-hi"
            >
              F1DB
            </a>{' '}
            ({meta.licence})
          </span>
          <span aria-hidden="true">·</span>
          <span title={meta.release}>
            {t('method.provenance.releaseLabel')}: {shortenHash(meta.release)}
          </span>
          {inputSha ? (
            <>
              <span aria-hidden="true">·</span>
              <span title={inputSha}>
                {t('method.provenance.inputLabel')}: {shortenHash(inputSha)}
              </span>
            </>
          ) : null}
          <span aria-hidden="true">·</span>
          <span>
            {t('method.provenance.modelLabel')}: {meta.modelVersion}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t('method.provenance.seedLabel')}: {meta.seed}
          </span>
        </div>

        <p
          data-insights-disclaimer="true"
          className="body-sm mt-5 max-w-3xl text-text-mid"
        >
          {t('method.disclaimer')}
        </p>
      </div>
    </section>
  );
}
