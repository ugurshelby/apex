/**
 * Apex — Cloud Vision logo & safe-search audit (Faz 9.3 / PLAN D6)
 *
 * Read-only audit tool: scans resolved `media_assets` (`team`, `car`, `circuit`)
 * and local `public/placeholders/*` files via Google Cloud Vision
 * (`LOGO_DETECTION` + `SAFE_SEARCH_DETECTION`) and writes a Markdown report.
 * Never deletes or modifies database rows or files — deletion is always an
 * owner decision.
 *
 * Defaults to `--dry-run` (no network calls, no env required).
 *
 * Usage:
 *   npx tsx scripts/vision-logo-scan.ts --dry-run
 *   npx tsx --env-file=.env.local scripts/vision-logo-scan.ts --execute [--max-requests 250]
 */

import { existsSync, openAsBlob, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

export const PLACEHOLDERS_DIR = 'public/placeholders';
export const DEFAULT_REPORT_DIR = '.work/reports';
export const DEFAULT_REPORT_PATH = '.work/reports/vision-logo-scan.md';
export const DEFAULT_MAX_REQUESTS = 250;
/** Cloud Vision free tier is 1,000 units/month per feature; hard cap keeps the audit free. */
export const HARD_MAX_REQUESTS = 1000;
export const LOGO_SCORE_THRESHOLD = 0.6;
export const VISION_ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';
const SAFE_BASENAME_RE = /^[a-z0-9._-]+$/i;

export type ScanAssetKind = 'team' | 'car' | 'circuit' | 'placeholder';

export interface ScanTarget {
  id: string;
  kind: ScanAssetKind;
  label: string;
  source: 'file' | 'url';
  location: string;
}

export interface DetectedLogo {
  description: string;
  score: number;
}

export type SafeSearchLikelihood =
  | 'UNKNOWN'
  | 'VERY_UNLIKELY'
  | 'UNLIKELY'
  | 'POSSIBLE'
  | 'LIKELY'
  | 'VERY_LIKELY';

export interface SafeSearchResult {
  adult: SafeSearchLikelihood;
  spoof: SafeSearchLikelihood;
  medical: SafeSearchLikelihood;
  violence: SafeSearchLikelihood;
  racy: SafeSearchLikelihood;
}

export interface VisionAnnotationResult {
  logos: DetectedLogo[];
  safeSearch: SafeSearchResult;
}

export interface ScanFinding {
  target: ScanTarget;
  status: 'ok' | 'flagged' | 'car-sponsor-note' | 'dry-run' | 'error';
  logos: DetectedLogo[];
  safeSearchFlags: string[];
  note?: string;
}

export interface ScanArgs {
  dryRun: boolean;
  placeholdersOnly: boolean;
  maxRequests: number;
  outPath: string;
}

const IMAGE_EXT_RE = /\.(webp|png|jpe?g)$/i;
const LIKELIHOOD_VALUES = new Set<SafeSearchLikelihood>([
  'UNKNOWN',
  'VERY_UNLIKELY',
  'UNLIKELY',
  'POSSIBLE',
  'LIKELY',
  'VERY_LIKELY',
]);
const FLAGGED_LIKELIHOODS = new Set<SafeSearchLikelihood>(['LIKELY', 'VERY_LIKELY']);

export function parseArgs(argv: readonly string[]): ScanArgs {
  const args: ScanArgs = {
    dryRun: true,
    placeholdersOnly: false,
    maxRequests: DEFAULT_MAX_REQUESTS,
    outPath: DEFAULT_REPORT_PATH,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv.at(i);
    if (flag === '--dry-run') {
      args.dryRun = true;
    } else if (flag === '--execute') {
      args.dryRun = false;
    } else if (flag === '--placeholders-only') {
      args.placeholdersOnly = true;
    } else if (flag === '--max-requests') {
      const next = argv.at(++i);
      const n = Number(next);
      if (!Number.isInteger(n) || n < 1 || n > HARD_MAX_REQUESTS) {
        throw new Error(`--max-requests must be an integer between 1 and ${String(HARD_MAX_REQUESTS)}`);
      }
      args.maxRequests = n;
    }
  }

  return args;
}

export function collectPlaceholderTargets(): ScanTarget[] {
  if (!existsSync('public/placeholders')) return [];
  const entries = readdirSync('public/placeholders', { withFileTypes: true })
    .filter((entry) => entry.isFile() && SAFE_BASENAME_RE.test(entry.name) && IMAGE_EXT_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  return entries.map((name) => ({
    id: `placeholder:${name}`,
    kind: 'placeholder',
    label: `public/placeholders/${name}`,
    source: 'file',
    location: path.resolve(process.cwd(), 'public', 'placeholders', name),
  }));
}

export function buildVisionRequest(imageBase64: string): {
  requests: Array<{
    image: { content: string };
    features: Array<{ type: 'LOGO_DETECTION' | 'SAFE_SEARCH_DETECTION'; maxResults?: number }>;
  }>;
} {
  return {
    requests: [
      {
        image: { content: imageBase64 },
        features: [
          { type: 'LOGO_DETECTION', maxResults: 10 },
          { type: 'SAFE_SEARCH_DETECTION' },
        ],
      },
    ],
  };
}

function asLikelihood(value: unknown): SafeSearchLikelihood {
  return typeof value === 'string' && LIKELIHOOD_VALUES.has(value as SafeSearchLikelihood)
    ? (value as SafeSearchLikelihood)
    : 'UNKNOWN';
}

/**
 * Strictly parses a Cloud Vision `images:annotate` JSON payload.
 * Rejects empty/malformed `200 {}` responses rather than silently reporting clean.
 */
export function parseVisionResponse(raw: unknown): VisionAnnotationResult {
  if (!raw || typeof raw !== 'object' || !('responses' in raw)) {
    throw new Error('Malformed Vision API response: missing responses array');
  }
  const responses = (raw as { responses?: unknown }).responses;
  if (!Array.isArray(responses) || responses.length === 0) {
    throw new Error('Malformed Vision API response: empty responses array');
  }
  const first: unknown = responses[0];
  if (!first || typeof first !== 'object') {
    throw new Error('Malformed Vision API response: invalid first entry');
  }
  const entry = first as {
    error?: { code?: number; message?: string };
    logoAnnotations?: Array<{ description?: unknown; score?: unknown }>;
    safeSearchAnnotation?: Record<string, unknown>;
  };
  if (entry.error) {
    throw new Error(`Vision API returned error code ${String(entry.error.code ?? 'unknown')}`);
  }

  const logos: DetectedLogo[] = [];
  if (Array.isArray(entry.logoAnnotations)) {
    for (const item of entry.logoAnnotations) {
      if (typeof item.description === 'string' && typeof item.score === 'number' && Number.isFinite(item.score)) {
        logos.push({
          description: item.description.trim(),
          score: Math.round(item.score * 1000) / 1000,
        });
      }
    }
  }

  const ss = entry.safeSearchAnnotation ?? {};
  const safeSearch: SafeSearchResult = {
    adult: asLikelihood(ss.adult),
    spoof: asLikelihood(ss.spoof),
    medical: asLikelihood(ss.medical),
    violence: asLikelihood(ss.violence),
    racy: asLikelihood(ss.racy),
  };

  return { logos, safeSearch };
}

export function classifyFinding(target: ScanTarget, result: VisionAnnotationResult): ScanFinding {
  const highConfidenceLogos = result.logos.filter((l) => l.score >= LOGO_SCORE_THRESHOLD);
  const safeSearchFlags: string[] = [];
  for (const [key, val] of Object.entries(result.safeSearch) as Array<[keyof SafeSearchResult, SafeSearchLikelihood]>) {
    if (FLAGGED_LIKELIHOODS.has(val)) {
      safeSearchFlags.push(`${key}:${val}`);
    }
  }

  if (safeSearchFlags.length > 0) {
    return {
      target,
      status: 'flagged',
      logos: highConfidenceLogos,
      safeSearchFlags,
      note: `SafeSearch flagged (${safeSearchFlags.join(', ')})`,
    };
  }

  if (highConfidenceLogos.length > 0) {
    // Per ROADMAP Faz 31.4, sponsors painted on real race car liveries are noted, not standalone logo assets.
    if (target.kind === 'car') {
      return {
        target,
        status: 'car-sponsor-note',
        logos: highConfidenceLogos,
        safeSearchFlags: [],
        note: 'On-car livery sponsor text detected (informational; verify no standalone logo overlay)',
      };
    }
    return {
      target,
      status: 'flagged',
      logos: highConfidenceLogos,
      safeSearchFlags: [],
      note: 'Logo detected on standalone asset — owner review required',
    };
  }

  return {
    target,
    status: 'ok',
    logos: [],
    safeSearchFlags: [],
  };
}

export function formatMarkdownReport(
  findings: readonly ScanFinding[],
  meta: { generatedAt: string; dryRun: boolean; totalDiscovered: number; scanned: number },
): string {
  const flagged = findings.filter((f) => f.status === 'flagged');
  const carNotes = findings.filter((f) => f.status === 'car-sponsor-note');
  const errors = findings.filter((f) => f.status === 'error');
  const ok = findings.filter((f) => f.status === 'ok');

  const lines: string[] = [
    '# Cloud Vision Logo & SafeSearch Audit Report',
    '',
    `- **Generated:** ${meta.generatedAt}`,
    `- **Mode:** ${meta.dryRun ? 'dry-run (no Vision API calls)' : 'live Vision API'}`,
    `- **Discovered targets:** ${String(meta.totalDiscovered)}`,
    `- **Scanned:** ${String(meta.scanned)}`,
    `- **Flagged (owner review):** ${String(flagged.length)}`,
    `- **Car livery sponsor notes:** ${String(carNotes.length)}`,
    `- **Clean:** ${String(ok.length)}`,
    `- **Errors:** ${String(errors.length)}`,
    '',
    '> Report only. No files or database records were modified. Any removal requires owner approval.',
    '',
    '## Summary Table',
    '',
    '| Asset | Kind | Status | Logos (score >= 0.60) | SafeSearch | Note |',
    '|---|---|---|---|---|---|',
  ];

  const escapeCell = (raw: string): string =>
    raw.replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ').trim();

  for (const f of findings) {
    const logoText =
      f.logos.length > 0
        ? f.logos.map((l) => `${escapeCell(l.description)} (${l.score.toFixed(2)})`).join(', ')
        : '—';
    const ssText = f.safeSearchFlags.length > 0 ? f.safeSearchFlags.join(', ') : '—';
    const noteText = f.note ? escapeCell(f.note) : '—';
    lines.push(
      `| \`${escapeCell(f.target.label)}\` | ${f.target.kind} | **${f.status}** | ${logoText} | ${ssText} | ${noteText} |`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

const SAFE_MEDIA_OBJECT_RE = /^[a-zA-Z0-9._/-]+$/;
const FETCH_TIMEOUT_MS = 15_000;

async function fetchMediaAssetTargets(env: Record<string, string | undefined>): Promise<ScanTarget[]> {
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return [];

  const parsedSupabase = new URL(supabaseUrl);
  if (parsedSupabase.protocol !== 'https:') {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must use https: when authenticating with service key');
  }

  const endpoint = new URL('/rest/v1/media_assets', parsedSupabase.origin);
  endpoint.searchParams.set('select', 'entity_type,entity_key,storage_path,variants');
  endpoint.searchParams.set('status', 'eq.resolved');
  endpoint.searchParams.set('entity_type', 'in.(team,car,circuit)');
  endpoint.searchParams.set('order', 'entity_type.asc,entity_key.asc');

  const res = await fetch(endpoint, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'error',
  });
  if (!res.ok) {
    throw new Error(`Supabase media_assets query failed (HTTP ${String(res.status)})`);
  }
  const rows = (await res.json()) as unknown;
  if (!Array.isArray(rows)) {
    throw new Error('Supabase media_assets query returned non-array payload');
  }

  const origin = parsedSupabase.origin;
  const mediaPrefix = '/storage/v1/object/public/media/';
  const targets: ScanTarget[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as {
      entity_type?: unknown;
      entity_key?: unknown;
      storage_path?: unknown;
      variants?: unknown;
    };
    const kind = row.entity_type;
    const key = row.entity_key;
    if ((kind !== 'team' && kind !== 'car' && kind !== 'circuit') || typeof key !== 'string') continue;

    let objectPath = typeof row.storage_path === 'string' && row.storage_path.length > 0 ? row.storage_path : null;
    if (!objectPath && Array.isArray(row.variants) && row.variants.length > 0) {
      const first: unknown = row.variants[0];
      if (first && typeof first === 'object' && typeof (first as { path?: unknown }).path === 'string') {
        objectPath = (first as { path: string }).path;
      }
    }
    if (!objectPath) continue;

    const cleanPath = objectPath.replace(/^\/+/, '');
    if (!SAFE_MEDIA_OBJECT_RE.test(cleanPath) || cleanPath.includes('..') || cleanPath.includes('//')) {
      continue;
    }
    const resolvedAssetUrl = new URL(`${mediaPrefix}${cleanPath}`, origin);
    if (resolvedAssetUrl.origin !== origin || !resolvedAssetUrl.pathname.startsWith(mediaPrefix)) {
      continue;
    }
    targets.push({
      id: `${kind}:${key}`,
      kind,
      label: `${kind}/${key}`,
      source: 'url',
      location: resolvedAssetUrl.toString(),
    });
  }

  return targets;
}

async function readTargetBase64(target: ScanTarget): Promise<string> {
  if (target.source === 'file') {
    const allowedRoot = path.resolve(process.cwd(), 'public', 'placeholders') + path.sep;
    const resolved = path.resolve(target.location);
    if (!resolved.startsWith(allowedRoot)) {
      throw new Error('Refusing to read file outside public/placeholders');
    }
    const blob = await openAsBlob(resolved);
    const buf = Buffer.from(await blob.arrayBuffer());
    return buf.toString('base64');
  }
  const res = await fetch(target.location, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'error',
  });
  if (!res.ok) {
    throw new Error(`Asset download failed (HTTP ${String(res.status)})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.toString('base64');
}

export type VisionAnnotateFn = (imageBase64: string) => Promise<unknown>;

export async function runVisionLogoScan(opts: {
  targets: readonly ScanTarget[];
  dryRun: boolean;
  maxRequests: number;
  annotate?: VisionAnnotateFn;
  loadBase64?: (target: ScanTarget) => Promise<string>;
  nowIso?: string;
}): Promise<{ findings: ScanFinding[]; report: string }> {
  const safeMax = Math.min(HARD_MAX_REQUESTS, Math.max(0, Math.floor(opts.maxRequests)));
  const slice = opts.targets.slice(0, safeMax);
  const findings: ScanFinding[] = [];
  const load = opts.loadBase64 ?? readTargetBase64;

  for (const target of slice) {
    if (opts.dryRun && !opts.annotate) {
      findings.push({
        target,
        status: 'dry-run',
        logos: [],
        safeSearchFlags: [],
        note: 'Skipped in dry-run mode (pass --execute with GOOGLE_CLOUD_VISION_API_KEY or VERTEX_API_KEY)',
      });
      continue;
    }
    try {
      const base64 = await load(target);
      if (!opts.annotate) {
        throw new Error('No Vision annotate function provided');
      }
      const raw = await opts.annotate(base64);
      const parsed = parseVisionResponse(raw);
      findings.push(classifyFinding(target, parsed));
    } catch (err) {
      findings.push({
        target,
        status: 'error',
        logos: [],
        safeSearchFlags: [],
        note: err instanceof Error ? err.message : 'Scan failed',
      });
    }
  }

  const report = formatMarkdownReport(findings, {
    generatedAt: opts.nowIso ?? new Date().toISOString(),
    dryRun: opts.dryRun,
    totalDiscovered: opts.targets.length,
    scanned: slice.length,
  });

  return { findings, report };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const placeholderTargets = collectPlaceholderTargets();
  const dbTargets = args.placeholdersOnly || args.dryRun ? [] : await fetchMediaAssetTargets(process.env);
  const targets = [...placeholderTargets, ...dbTargets];

  let annotate: VisionAnnotateFn | undefined;
  if (!args.dryRun) {
    const apiKey = process.env.GOOGLE_CLOUD_VISION_API_KEY ?? process.env.VERTEX_API_KEY;
    if (!apiKey) {
      console.error(
        'Missing GOOGLE_CLOUD_VISION_API_KEY (or VERTEX_API_KEY). Run with --dry-run or provide --env-file=.env.local.',
      );
      process.exit(1);
    }
    annotate = async (imageBase64: string) => {
      const res = await fetch(VISION_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(buildVisionRequest(imageBase64)),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        redirect: 'error',
      });
      if (!res.ok) {
        throw new Error(`Vision API HTTP ${String(res.status)}`);
      }
      return res.json();
    };
  }

  const { findings, report } = await runVisionLogoScan({
    targets,
    dryRun: args.dryRun,
    maxRequests: args.maxRequests,
    annotate,
  });

  await mkdir('.work/reports', { recursive: true });
  await writeFile('.work/reports/vision-logo-scan.md', report, 'utf8');
  console.log(
    `[vision-logo-scan] mode=${args.dryRun ? 'dry-run' : 'execute'} targets=${String(targets.length)} scanned=${String(findings.length)} out=${DEFAULT_REPORT_PATH}`,
  );
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err: unknown) => {
    console.error('[vision-logo-scan] fatal:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
