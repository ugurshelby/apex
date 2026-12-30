import type { CheckStatus } from '@/lib/health/checks';
import type { SystemReport } from '@/lib/health/report';
import type { UpstreamSource } from '@/lib/observe/upstream';
import {
  evaluatePublicJobState,
  evaluateSourceState,
  type SourceNodeState,
} from './format';
import type { SystemTranslator } from './SystemHeader';

type NodeTone = 'ok' | 'warn' | 'down' | 'unknown';

interface SystemPipelineDiagramProps {
  report: SystemReport;
  t: SystemTranslator;
}

function checkToTone(status: CheckStatus): NodeTone {
  switch (status) {
    case 'ok':
      return 'ok';
    case 'late':
      return 'warn';
    case 'down':
      return 'down';
    case 'unknown':
      return 'unknown';
  }
}

function sourceToTone(state: SourceNodeState): NodeTone {
  return state;
}

function toneStrokeClass(tone: NodeTone): string {
  switch (tone) {
    case 'ok':
      return 'stroke-emerald-400/55';
    case 'warn':
      return 'stroke-amber-400/65';
    case 'down':
      return 'stroke-accent';
    case 'unknown':
      return 'stroke-hairline';
  }
}

function toneDotClass(tone: NodeTone): string {
  switch (tone) {
    case 'ok':
      return 'fill-emerald-400';
    case 'warn':
      return 'fill-amber-400';
    case 'down':
      return 'fill-accent';
    case 'unknown':
      return 'fill-transparent stroke-text-low';
  }
}

function toneTextClass(tone: NodeTone): string {
  switch (tone) {
    case 'ok':
      return 'fill-emerald-300';
    case 'warn':
      return 'fill-amber-300';
    case 'down':
      return 'fill-accent-text';
    case 'unknown':
      return 'fill-text-low';
  }
}

function statusWord(t: SystemTranslator, tone: NodeTone, check?: CheckStatus): string {
  if (check) {
    switch (check) {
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
  switch (tone) {
    case 'ok':
      return t('status.ok');
    case 'warn':
      return t('status.warn');
    case 'down':
      return t('status.down');
    case 'unknown':
      return t('status.unknown');
  }
}

interface NodeBoxProps {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  meta: string;
  tone: NodeTone;
  badge?: string;
}

/** Condenses a label only when it would leave its box (`advance` = mono glyph width in px). */
function fitLabel(text: string, advance: number, available: number) {
  return text.length * advance > available
    ? { textLength: available, lengthAdjust: 'spacingAndGlyphs' as const }
    : {};
}

function SvgNode({ x, y, w, h, title, meta, tone, badge }: NodeBoxProps) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={8}
        className={`fill-surface-raised ${toneStrokeClass(tone)}`}
        strokeWidth={tone === 'down' ? 1.5 : 1}
      />
      <circle
        cx={x + 12}
        cy={y + 15}
        r={3.5}
        className={toneDotClass(tone)}
        strokeWidth={tone === 'unknown' ? 1.2 : 0}
      />
      <text
        x={x + 22}
        y={y + 19}
        className="fill-text-hi font-mono text-[11px] font-semibold"
        {...fitLabel(title, 6.7, w - 28)}
      >
        {title}
      </text>
      <text
        x={x + 12}
        y={y + 34}
        className={`font-mono text-[10px] ${toneTextClass(tone)}`}
        {...fitLabel(meta, 6.1, w - 20)}
      >
        {meta}
      </text>
      {badge ? (
        <text
          x={x + 12}
          y={y + h - 8}
          className="fill-text-mid font-mono text-[9.5px]"
          {...fitLabel(badge, 5.8, w - 20)}
        >
          {badge}
        </text>
      ) : null}
    </g>
  );
}

const SOURCE_LABELS: ReadonlyArray<{ id: UpstreamSource; name: string }> = [
  { id: 'jolpica', name: 'Jolpica' },
  { id: 'openf1', name: 'OpenF1' },
  { id: 'f1db', name: 'F1DB' },
  { id: 'open-meteo', name: 'Open-Meteo' },
  { id: 'rss', name: 'RSS (5 feeds)' },
  { id: 'llm', name: 'LLM Chain' },
  { id: 'wikimedia', name: 'Wikimedia' },
];

export function SystemPipelineDiagram({ report, t }: SystemPipelineDiagramProps) {
  const sourceById = new Map(report.sources.map((s) => [s.id, s]));
  const jobById = new Map(report.jobs.map((j) => [j.id, j]));

  const sourceNodes = SOURCE_LABELS.map(({ id, name }) => {
    const src = sourceById.get(id);
    const state: SourceNodeState = src ? evaluateSourceState(src) : 'unknown';
    const tone = sourceToTone(state);
    let meta = statusWord(t, tone);
    if (src && src.n !== undefined && src.p50 !== undefined) {
      meta = `${statusWord(t, tone)} · p50 ${String(src.p50)}ms`;
    }
    return { id, name, tone, meta };
  });

  const notifyJob = jobById.get('notify-sessions');
  const notifyStatus: CheckStatus = notifyJob
    ? evaluatePublicJobState(notifyJob, report.at)
    : 'unknown';

  const f1Tone = checkToTone(report.checks.f1);
  const newsTone = checkToTone(report.checks.news);
  const mediaTone = checkToTone(report.checks.media);
  const notifyTone = checkToTone(notifyStatus);
  const dbTone = checkToTone(report.checks.db);
  const replayTone = checkToTone(report.checks.replay);

  const openf1Source = sourceById.get('openf1');
  const liveEngineTone: NodeTone =
    report.live.mode === 'live'
      ? openf1Source
        ? sourceToTone(evaluateSourceState(openf1Source))
        : 'unknown'
      : 'unknown';

  const f1dbSource = sourceById.get('f1db');
  const f1dbSeedTone: NodeTone = f1dbSource
    ? sourceToTone(evaluateSourceState(f1dbSource))
    : 'unknown';

  let totalInvalid = 0;
  let measuredSources = 0;
  for (const s of report.sources) {
    if (s.n !== undefined && s.outcomes) {
      measuredSources += 1;
      totalInvalid += s.outcomes.invalid;
    }
  }
  const boundaryTone: NodeTone =
    measuredSources === 0 ? 'unknown' : totalInvalid > 0 ? 'warn' : 'ok';
  const boundaryMeta =
    measuredSources === 0
      ? t('status.unknown')
      : totalInvalid > 0
        ? t('pipeline.invalidCount', { count: totalInvalid })
        : t('status.ok');

  const freshSnaps = report.snapshots.filter((s) => s.state === 'fresh').length;
  const dbMeta =
    report.checks.db === 'ok' && report.snapshots.length > 0
      ? `${t('status.ok')} · ${t('pipeline.freshCount', { fresh: freshSnaps, total: report.snapshots.length })}`
      : statusWord(t, dbTone, report.checks.db);

  const fallback24hTotal = report.fallback
    ? (report.fallback.last24h?.t2 ?? 0) + (report.fallback.last24h?.t3 ?? 0)
    : null;
  const isrTone: NodeTone =
    report.checks.db === 'unknown'
      ? 'unknown'
      : report.checks.db === 'down' || (fallback24hTotal !== null && fallback24hTotal > 0)
        ? 'warn'
        : 'ok';
  const isrMeta =
    report.checks.db === 'unknown'
      ? t('status.unknown')
      : fallback24hTotal !== null && fallback24hTotal > 0
        ? `T2/T3: ${String(fallback24hTotal)} (24h)`
        : `${t('status.ok')} · T1`;

  const raceCentreMeta =
    report.live.mode === 'live'
      ? t('liveMode.live')
      : report.live.mode === 'replay'
        ? `${t('liveMode.replay')} · ${(report.live.packs === undefined ? '–' : t('liveMode.packs', { count: report.live.packs }))}`
        : t('liveMode.fallback');
  const raceCentreTone: NodeTone =
    report.live.mode === 'replay' ? replayTone : report.live.mode === 'live' ? liveEngineTone : 'unknown';

  const redisObsTone: NodeTone = report.fallback !== undefined ? 'ok' : 'unknown';

  const svgStyle = `
    @keyframes sysEdgePulse {
      from { stroke-dashoffset: 32; }
      to { stroke-dashoffset: 0; }
    }
    .sys-pulse {
      stroke-dasharray: 4 12;
      animation: sysEdgePulse 7s linear infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .sys-pulse {
        animation: none;
        stroke-dasharray: none;
        opacity: 0.35;
      }
    }
  `;

  // Desktop coordinates (viewBox 0 0 1120 630)
  // 5 columns: Sources(20..186), Jobs(236..428), Boundary(478..654), Storage(704..884), Delivery(934..1100)
  const srcYs = [52, 114, 176, 238, 300, 362, 424];
  const srcCenterY = (idx: number) => (srcYs.at(idx) ?? 52) + 24;

  const jobY = {
    syncF1: 52,
    liveEngine: 126,
    seed: 196,
    syncNews: 266,
    syncMedia: 344,
    notify: 416,
  };

  const bndY = {
    mrdata: 78,
    zod: 158,
    news: 274,
    license: 364,
  };

  const storeY = {
    snapshots: 78,
    redis: 168,
    content: 274,
    media: 364,
  };

  const delivY = {
    isr: 138,
    raceCentre: 288,
  };

  const primaryEdges: ReadonlyArray<string> = [
    // Jolpica (0) -> sync-f1, sync-media, notify-sessions
    `M 186 ${String(srcCenterY(0))} C 210 ${String(srcCenterY(0))}, 212 ${String(jobY.syncF1 + 28)}, 236 ${String(jobY.syncF1 + 28)}`,
    `M 186 ${String(srcCenterY(0))} C 214 ${String(srcCenterY(0))}, 210 ${String(jobY.syncMedia + 24)}, 236 ${String(jobY.syncMedia + 24)}`,
    `M 186 ${String(srcCenterY(0))} C 212 ${String(srcCenterY(0))}, 208 ${String(jobY.notify + 24)}, 236 ${String(jobY.notify + 24)}`,
    // OpenF1 (1) -> sync-f1 (provisional) & live coordinator
    `M 186 ${String(srcCenterY(1))} C 212 ${String(srcCenterY(1))}, 212 ${String(jobY.syncF1 + 42)}, 236 ${String(jobY.syncF1 + 42)}`,
    `M 186 ${String(srcCenterY(1))} C 212 ${String(srcCenterY(1))}, 212 ${String(jobY.liveEngine + 28)}, 236 ${String(jobY.liveEngine + 28)}`,
    // F1DB (2) -> archive seed (offline, non-cron)
    `M 186 ${String(srcCenterY(2))} C 210 ${String(srcCenterY(2))}, 214 ${String(jobY.seed + 24)}, 236 ${String(jobY.seed + 24)}`,
    // Open-Meteo (3) -> sync-f1
    `M 186 ${String(srcCenterY(3))} C 216 ${String(srcCenterY(3))}, 208 ${String(jobY.syncF1 + 50)}, 236 ${String(jobY.syncF1 + 50)}`,
    // RSS (4) & LLM (5) -> sync-news
    `M 186 ${String(srcCenterY(4))} C 210 ${String(srcCenterY(4))}, 212 ${String(jobY.syncNews + 24)}, 236 ${String(jobY.syncNews + 24)}`,
    `M 186 ${String(srcCenterY(5))} C 212 ${String(srcCenterY(5))}, 214 ${String(jobY.syncNews + 44)}, 236 ${String(jobY.syncNews + 44)}`,
    // Wikimedia (6) -> sync-media
    `M 186 ${String(srcCenterY(6))} C 212 ${String(srcCenterY(6))}, 212 ${String(jobY.syncMedia + 38)}, 236 ${String(jobY.syncMedia + 38)}`,
    // Jobs -> Boundary checks
    `M 428 ${String(jobY.syncF1 + 30)} C 452 ${String(jobY.syncF1 + 30)}, 454 ${String(bndY.mrdata + 24)}, 478 ${String(bndY.mrdata + 24)}`,
    `M 428 ${String(jobY.seed + 24)} C 454 ${String(jobY.seed + 24)}, 454 ${String(bndY.mrdata + 38)}, 478 ${String(bndY.mrdata + 38)}`,
    `M 428 ${String(jobY.liveEngine + 28)} C 452 ${String(jobY.liveEngine + 28)}, 454 ${String(bndY.zod + 24)}, 478 ${String(bndY.zod + 24)}`,
    `M 428 ${String(jobY.syncNews + 32)} C 452 ${String(jobY.syncNews + 32)}, 454 ${String(bndY.news + 24)}, 478 ${String(bndY.news + 24)}`,
    `M 428 ${String(jobY.notify + 24)} C 456 ${String(jobY.notify + 24)}, 452 ${String(bndY.news + 38)}, 478 ${String(bndY.news + 38)}`,
    `M 428 ${String(jobY.syncMedia + 28)} C 452 ${String(jobY.syncMedia + 28)}, 454 ${String(bndY.license + 24)}, 478 ${String(bndY.license + 24)}`,
    // Boundary -> Postgres / Storage / Redis
    `M 654 ${String(bndY.mrdata + 24)} L 704 ${String(storeY.snapshots + 24)}`,
    `M 654 ${String(bndY.zod + 24)} L 704 ${String(storeY.redis + 24)}`,
    `M 654 ${String(bndY.news + 24)} L 704 ${String(storeY.content + 24)}`,
    `M 654 ${String(bndY.license + 24)} L 704 ${String(storeY.media + 24)}`,
    // Storage -> Delivery
    `M 884 ${String(storeY.snapshots + 26)} C 908 ${String(storeY.snapshots + 26)}, 910 ${String(delivY.isr + 20)}, 934 ${String(delivY.isr + 20)}`,
    `M 884 ${String(storeY.content + 26)} C 910 ${String(storeY.content + 26)}, 910 ${String(delivY.isr + 36)}, 934 ${String(delivY.isr + 36)}`,
    `M 884 ${String(storeY.media + 26)} C 912 ${String(storeY.media + 26)}, 910 ${String(delivY.isr + 48)}, 934 ${String(delivY.isr + 48)}`,
    `M 884 ${String(storeY.redis + 26)} C 910 ${String(storeY.redis + 26)}, 910 ${String(delivY.raceCentre + 20)}, 934 ${String(delivY.raceCentre + 20)}`,
  ];

  return (
    <section aria-labelledby="system-pipeline-heading" className="mb-14">
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="label-caps text-text-low">{t('pipeline.eyebrow')}</p>
          <h2 id="system-pipeline-heading" className="headline-md mt-1 uppercase text-text-hi">
            {t('pipeline.title')}
          </h2>
          <p className="body-sm mt-1.5 max-w-2xl text-text-mid">{t('pipeline.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-[11px] text-text-mid">
          <span className="inline-flex items-center gap-2">
            <span className="h-[2px] w-5 bg-text-mid" aria-hidden="true" />
            {t('pipeline.legendPrimary')}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-0 w-5 border-t-2 border-dashed border-amber-400" aria-hidden="true" />
            {t('pipeline.legendFallback')}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-[2px] border border-accent-text" aria-hidden="true" />
            {t('pipeline.legendGuard')}
          </span>
        </div>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-hairline bg-surface p-3 md:p-5">
        {/* Desktop horizontal pipeline (single cohesive server-drawn SVG) */}
        <svg
          role="img"
          viewBox="0 0 1120 620"
          className="hidden h-auto w-full md:block"
          aria-labelledby="sys-svg-desktop-title sys-svg-desktop-desc"
        >
          <title id="sys-svg-desktop-title">{t('pipeline.svgTitle')}</title>
          <desc id="sys-svg-desktop-desc">{t('pipeline.svgDesc')}</desc>
          <style>{svgStyle}</style>

          {/* Column headers */}
          <text x={20} y={28} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colSources')}
          </text>
          <text x={236} y={28} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colJobs')}
          </text>
          <text x={478} y={28} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colBoundary')}
          </text>
          <text x={704} y={28} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colStorage')}
          </text>
          <text x={934} y={28} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colDelivery')}
          </text>

          {/* Base primary edges + slow animated pulse overlay */}
          <g fill="none" strokeWidth={1.25} className="stroke-hairline">
            {primaryEdges.map((d, i) => (
              <path key={`base-${String(i)}`} d={d} />
            ))}
          </g>
          <g fill="none" strokeWidth={1.25} className="stroke-text-mid/55">
            {primaryEdges.map((d, i) => (
              <path key={`pulse-${String(i)}`} d={d} className="sys-pulse" />
            ))}
          </g>

          {/* Column 1: 7 upstream sources */}
          {sourceNodes.map((node, idx) => (
            <SvgNode
              key={node.id}
              x={20}
              y={srcYs.at(idx) ?? 52}
              w={166}
              h={48}
              title={node.name}
              meta={node.meta}
              tone={node.tone}
            />
          ))}

          {/* Column 2: Scheduled jobs, live engine & F1DB archive seed */}
          <SvgNode
            x={236}
            y={jobY.syncF1}
            w={192}
            h={60}
            title="sync-f1 · 30m"
            meta={statusWord(t, f1Tone, report.checks.f1)}
            tone={f1Tone}
            badge={t('pipeline.guardCronLock')}
          />
          <SvgNode
            x={236}
            y={jobY.liveEngine}
            w={192}
            h={58}
            title={t('pipeline.nodeLiveEngine')}
            meta={statusWord(t, liveEngineTone)}
            tone={liveEngineTone}
            badge={t('pipeline.guardLiveBudget')}
          />
          <SvgNode
            x={236}
            y={jobY.seed}
            w={192}
            h={50}
            title={t('pipeline.nodeSeed')}
            meta={statusWord(t, f1dbSeedTone)}
            tone={f1dbSeedTone}
          />
          <SvgNode
            x={236}
            y={jobY.syncNews}
            w={192}
            h={64}
            title="sync-news · 3h"
            meta={statusWord(t, newsTone, report.checks.news)}
            tone={newsTone}
            badge={t('pipeline.guardVertexCap')}
          />
          <SvgNode
            x={236}
            y={jobY.syncMedia}
            w={192}
            h={58}
            title="sync-media · 6h"
            meta={statusWord(t, mediaTone, report.checks.media)}
            tone={mediaTone}
            badge={t('pipeline.guardCronLock')}
          />
          <SvgNode
            x={236}
            y={jobY.notify}
            w={192}
            h={58}
            title="notify-sessions · 30m"
            meta={statusWord(t, notifyTone, notifyStatus)}
            tone={notifyTone}
            badge={t('pipeline.guardCronLock')}
          />

          {/* Column 3: Boundary checks */}
          <SvgNode
            x={478}
            y={bndY.mrdata}
            w={176}
            h={52}
            title={t('pipeline.nodeBoundaryMrdata')}
            meta={boundaryMeta}
            tone={boundaryTone}
          />
          <SvgNode
            x={478}
            y={bndY.zod}
            w={176}
            h={52}
            title={t('pipeline.nodeBoundaryZod')}
            meta={statusWord(t, liveEngineTone)}
            tone={liveEngineTone}
          />
          <SvgNode
            x={478}
            y={bndY.news}
            w={176}
            h={52}
            title={t('pipeline.nodeBoundaryNews')}
            meta={statusWord(t, newsTone, report.checks.news)}
            tone={newsTone}
          />
          <SvgNode
            x={478}
            y={bndY.license}
            w={176}
            h={52}
            title={t('pipeline.nodeBoundaryLicense')}
            meta={statusWord(t, mediaTone, report.checks.media)}
            tone={mediaTone}
          />

          {/* Column 4: Postgres snapshots, Storage & Redis */}
          <SvgNode
            x={704}
            y={storeY.snapshots}
            w={180}
            h={56}
            title={t('pipeline.nodeDbSnapshots')}
            meta={dbMeta}
            tone={dbTone}
          />
          <SvgNode
            x={704}
            y={storeY.redis}
            w={180}
            h={54}
            title={t('pipeline.nodeRedisObs')}
            meta={statusWord(t, redisObsTone)}
            tone={redisObsTone}
          />
          <SvgNode
            x={704}
            y={storeY.content}
            w={180}
            h={54}
            title={t('pipeline.nodeDbContent')}
            meta={statusWord(t, dbTone, report.checks.db)}
            tone={dbTone}
          />
          <SvgNode
            x={704}
            y={storeY.media}
            w={180}
            h={54}
            title={t('pipeline.nodeStorageMedia')}
            meta={(report.live.packs === undefined ? '–' : t('liveMode.packs', { count: report.live.packs }))}
            tone={replayTone}
          />

          {/* Column 5: Cached Delivery */}
          <SvgNode
            x={934}
            y={delivY.isr}
            w={166}
            h={64}
            title={t('pipeline.nodeIsrPages')}
            meta={isrMeta}
            tone={isrTone}
            badge="revalidate + tags"
          />
          <SvgNode
            x={934}
            y={delivY.raceCentre}
            w={166}
            h={64}
            title={t('pipeline.nodeRaceCentre')}
            meta={raceCentreMeta}
            tone={raceCentreTone}
            badge="live / replay"
          />

          {/* Separate dashed fallback ladder lane */}
          <line x1={20} y1={504} x2={1100} y2={504} className="stroke-hairline" strokeWidth={1} />
          <text
            x={20}
            y={526}
            className="fill-amber-300 font-mono text-[10px] font-bold uppercase tracking-[0.08em]"
          >
            {t('pipeline.fallbackTitle')}
          </text>

          {/* Fallback boxes */}
          <g>
            <rect x={20} y={540} width={224} height={54} rx={8} className="fill-bg stroke-hairline" />
            <text x={32} y={562} className="fill-text-hi font-mono text-[11px] font-semibold">
              {t('pipeline.fallbackT1')}
            </text>
            <text x={32} y={580} className="fill-text-mid font-mono text-[10px]">
              {dbMeta}
            </text>

            <rect
              x={292}
              y={540}
              width={210}
              height={54}
              rx={8}
              className="fill-bg stroke-amber-400/55"
              strokeDasharray="5 4"
            />
            <text x={304} y={562} className="fill-text-hi font-mono text-[11px] font-semibold">
              {t('pipeline.fallbackT2')}
            </text>
            <text x={304} y={580} className="fill-amber-300 font-mono text-[10px]">
              {report.fallback
                ? `24h: ${String(report.fallback.last24h?.t2 ?? '–')} · 30d: ${String(report.fallback.last30d?.t2 ?? '–')}`
                : t('status.unknown')}
            </text>

            <rect
              x={550}
              y={540}
              width={236}
              height={54}
              rx={8}
              className="fill-bg stroke-amber-400/55"
              strokeDasharray="5 4"
            />
            <text x={562} y={562} className="fill-text-hi font-mono text-[11px] font-semibold">
              {t('pipeline.fallbackT3')}
            </text>
            <text x={562} y={580} className="fill-amber-300 font-mono text-[10px]">
              {report.fallback
                ? `24h: ${String(report.fallback.last24h?.t3 ?? '–')} · 30d: ${String(report.fallback.last30d?.t3 ?? '–')}`
                : t('status.unknown')}
            </text>

            <rect
              x={834}
              y={540}
              width={266}
              height={54}
              rx={8}
              className="fill-bg stroke-amber-400/55"
              strokeDasharray="5 4"
            />
            <text x={846} y={562} className="fill-text-hi font-mono text-[11px] font-semibold">
              {t('pipeline.fallbackReplay')}
            </text>
            <text x={846} y={580} className="fill-text-mid font-mono text-[10px]">
              {raceCentreMeta}
            </text>
          </g>

          {/* Dashed fallback connectors */}
          <g fill="none" strokeWidth={1.5} strokeDasharray="5 4" className="stroke-amber-400/75">
            <path d="M 244 567 L 292 567" />
            <path d="M 502 567 L 550 567" />
            {/* Storage replay pack -> Race Centre fallback */}
            <path d={`M 884 ${String(storeY.media + 40)} C 908 ${String(storeY.media + 40)}, 912 ${String(delivY.raceCentre + 48)}, 934 ${String(delivY.raceCentre + 48)}`} />
            {/* Fallback ladder up to ISR Pages */}
            <path d={`M 786 552 C 912 552, 910 ${String(delivY.isr + 54)}, 934 ${String(delivY.isr + 54)}`} />
          </g>
        </svg>

        {/* Mobile vertical pipeline (reads cleanly at 375px without horizontal scrolling) */}
        <svg
          role="img"
          viewBox="0 0 330 1180"
          className="block h-auto w-full md:hidden"
          aria-labelledby="sys-svg-mobile-title sys-svg-mobile-desc"
        >
          <title id="sys-svg-mobile-title">{t('pipeline.svgTitle')}</title>
          <desc id="sys-svg-mobile-desc">{t('pipeline.svgDesc')}</desc>
          <style>{svgStyle}</style>

          {/* Vertical spine */}
          <line x1={165} y1={244} x2={165} y2={288} className="stroke-hairline" strokeWidth={1.5} />
          <line x1={165} y1={244} x2={165} y2={288} className="stroke-text-mid/60 sys-pulse" strokeWidth={1.5} />
          <line x1={165} y1={526} x2={165} y2={566} className="stroke-hairline" strokeWidth={1.5} />
          <line x1={165} y1={526} x2={165} y2={566} className="stroke-text-mid/60 sys-pulse" strokeWidth={1.5} />
          <line x1={165} y1={692} x2={165} y2={732} className="stroke-hairline" strokeWidth={1.5} />
          <line x1={165} y1={692} x2={165} y2={732} className="stroke-text-mid/60 sys-pulse" strokeWidth={1.5} />
          <line x1={165} y1={858} x2={165} y2={896} className="stroke-hairline" strokeWidth={1.5} />
          <line x1={165} y1={858} x2={165} y2={896} className="stroke-text-mid/60 sys-pulse" strokeWidth={1.5} />

          {/* Stage 1: Sources (2-column compact rows, fits 330px cleanly) */}
          <text x={8} y={20} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colSources')}
          </text>
          {sourceNodes.map((node, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            const x = col === 0 ? 8 : 170;
            const y = 32 + row * 54;
            const w = idx === 6 ? 314 : 152;
            return (
              <SvgNode
                key={`m-${node.id}`}
                x={x}
                y={y}
                w={w}
                h={46}
                title={node.name}
                meta={node.meta}
                tone={node.tone}
              />
            );
          })}

          {/* Stage 2: Scheduled jobs & live */}
          <text x={8} y={284} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colJobs')}
          </text>
          <SvgNode x={8} y={296} w={152} h={56} title="sync-f1" meta={statusWord(t, f1Tone, report.checks.f1)} tone={f1Tone} badge={t('pipeline.guardCronLock')} />
          <SvgNode x={170} y={296} w={152} h={56} title="sync-news" meta={statusWord(t, newsTone, report.checks.news)} tone={newsTone} badge={t('pipeline.guardVertexCap')} />
          <SvgNode x={8} y={360} w={152} h={56} title="sync-media" meta={statusWord(t, mediaTone, report.checks.media)} tone={mediaTone} badge={t('pipeline.guardCronLock')} />
          <SvgNode x={170} y={360} w={152} h={56} title="notify-sessions" meta={statusWord(t, notifyTone, notifyStatus)} tone={notifyTone} badge={t('pipeline.guardCronLock')} />
          <SvgNode x={8} y={424} w={194} h={56} title={t('pipeline.nodeLiveEngine')} meta={statusWord(t, liveEngineTone)} tone={liveEngineTone} badge={t('pipeline.guardLiveBudget')} />
          <SvgNode x={210} y={424} w={112} h={56} title={t('pipeline.nodeSeed')} meta={statusWord(t, f1dbSeedTone)} tone={f1dbSeedTone} />

          {/* Stage 3: Boundary */}
          <text x={8} y={560} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colBoundary')}
          </text>
          <SvgNode x={8} y={572} w={152} h={50} title={t('pipeline.nodeBoundaryMrdata')} meta={boundaryMeta} tone={boundaryTone} />
          <SvgNode x={170} y={572} w={152} h={50} title={t('pipeline.nodeBoundaryNews')} meta={statusWord(t, newsTone, report.checks.news)} tone={newsTone} />
          <SvgNode x={8} y={630} w={152} h={50} title={t('pipeline.nodeBoundaryLicense')} meta={statusWord(t, mediaTone, report.checks.media)} tone={mediaTone} />
          <SvgNode x={170} y={630} w={152} h={50} title={t('pipeline.nodeBoundaryZod')} meta={statusWord(t, liveEngineTone)} tone={liveEngineTone} />

          {/* Stage 4: Snapshots & Storage */}
          <text x={8} y={726} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colStorage')}
          </text>
          <SvgNode x={8} y={738} w={152} h={52} title={t('pipeline.nodeDbSnapshots')} meta={dbMeta} tone={dbTone} />
          <SvgNode x={170} y={738} w={152} h={52} title={t('pipeline.nodeRedisObs')} meta={statusWord(t, redisObsTone)} tone={redisObsTone} />
          <SvgNode x={8} y={798} w={152} h={50} title={t('pipeline.nodeDbContent')} meta={statusWord(t, dbTone, report.checks.db)} tone={dbTone} />
          <SvgNode x={170} y={798} w={152} h={50} title={t('pipeline.nodeStorageMedia')} meta={(report.live.packs === undefined ? '–' : t('liveMode.packs', { count: report.live.packs }))} tone={replayTone} />

          {/* Stage 5: Cached Delivery */}
          <text x={8} y={890} className="fill-text-low font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.colDelivery')}
          </text>
          <SvgNode x={8} y={902} w={152} h={56} title={t('pipeline.nodeIsrPages')} meta={isrMeta} tone={isrTone} />
          <SvgNode x={170} y={902} w={152} h={56} title={t('pipeline.nodeRaceCentre')} meta={raceCentreMeta} tone={raceCentreTone} />

          {/* Dashed Fallback Ladder */}
          <line x1={8} y1={980} x2={322} y2={980} className="stroke-hairline" strokeWidth={1} />
          <text x={8} y={1000} className="fill-amber-300 font-mono text-[10px] font-bold uppercase tracking-[0.08em]">
            {t('pipeline.fallbackTitle')}
          </text>
          <rect x={8} y={1012} width={314} height={42} rx={8} className="fill-bg stroke-hairline" />
          <text x={18} y={1037} className="fill-text-hi font-mono text-[10.5px] font-semibold">
            {t('pipeline.fallbackT1')}
          </text>

          <line x1={165} y1={1054} x2={165} y2={1068} strokeDasharray="4 3" className="stroke-amber-400/75" strokeWidth={1.5} />
          <rect x={8} y={1068} width={314} height={42} rx={8} className="fill-bg stroke-amber-400/55" strokeDasharray="5 4" />
          <text x={18} y={1093} className="fill-text-hi font-mono text-[10.5px] font-semibold">
            {t('pipeline.fallbackT2')}
          </text>

          <line x1={165} y1={1110} x2={165} y2={1124} strokeDasharray="4 3" className="stroke-amber-400/75" strokeWidth={1.5} />
          <rect x={8} y={1124} width={314} height={42} rx={8} className="fill-bg stroke-amber-400/55" strokeDasharray="5 4" />
          <text x={18} y={1149} className="fill-text-hi font-mono text-[10.5px] font-semibold">
            {t('pipeline.fallbackT3')}
          </text>
        </svg>
      </div>
    </section>
  );
}
