import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, posix, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializePagesDriverCar } from '@/scripts/build-pages-data';
import { COPY } from '@/docs/site/copy.js';
import {
  SCENARIOS,
  findTeammatePath,
  formatCarLabel,
  simulateReadPath,
} from '@/docs/site/model.js';

const ROOT = process.cwd();
const DOCS_DIR = resolve(ROOT, 'docs');

function toPosix(p: string): string {
  return p.split('\\').join('/');
}

/**
 * Snapshot of existing repository files built strictly from literal directory
 * roots (skips node_modules / .next) so existence assertions need no dynamic fs calls.
 */
function buildRepoFileSet(): Set<string> {
  const files = new Set<string>();
  const addDir = (prefix: string, entries: string[]) => {
    for (const rel of entries) {
      files.add(prefix ? `${prefix}/${toPosix(rel)}` : toPosix(rel));
    }
  };

  for (const entry of readdirSync('.', { withFileTypes: true })) {
    if (entry.isFile()) files.add(entry.name);
  }
  addDir('app', readdirSync('app', { recursive: true, encoding: 'utf8' }));
  addDir('components', readdirSync('components', { recursive: true, encoding: 'utf8' }));
  addDir('data', readdirSync('data', { recursive: true, encoding: 'utf8' }));
  addDir('docs', readdirSync('docs', { recursive: true, encoding: 'utf8' }));
  addDir('lib', readdirSync('lib', { recursive: true, encoding: 'utf8' }));
  addDir('scripts', readdirSync('scripts', { recursive: true, encoding: 'utf8' }));
  addDir('supabase', readdirSync('supabase', { recursive: true, encoding: 'utf8' }));
  addDir('tests', readdirSync('tests', { recursive: true, encoding: 'utf8' }));
  return files;
}

const REPO_FILES = buildRepoFileSet();

function isExternalUrl(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('//')
  );
}

describe('GitHub Pages data sync', () => {
  it('docs/site/data/driver-car.json matches scripts/build-pages-data.ts output with zero drift', () => {
    const sourceRaw: unknown = JSON.parse(readFileSync('data/insights/driver-car.json', 'utf8'));
    const expected = serializePagesDriverCar(sourceRaw);
    const actual = readFileSync('docs/site/data/driver-car.json', 'utf8');
    expect(actual).toBe(expected);
  });

  it('docs/.nojekyll exists so GitHub Pages serves static assets without Jekyll', () => {
    expect(existsSync('docs/.nojekyll')).toBe(true);
  });
});

describe('Exhibit A — Cut a wire truth table (all 48 fault combinations)', () => {
  const flags = [false, true] as const;

  const allCases: Array<{
    scenario: 'current' | 'archive' | 'live';
    upstreamDown: boolean;
    dbDown: boolean;
    redisDown: boolean;
    malformed: boolean;
  }> = [];

  for (const scenario of SCENARIOS) {
    for (const upstreamDown of flags) {
      for (const dbDown of flags) {
        for (const redisDown of flags) {
          for (const malformed of flags) {
            allCases.push({ scenario, upstreamDown, dbDown, redisDown, malformed });
          }
        }
      }
    }
  }

  it('covers all 48 combinations with valid copy keys and existing repo file references', () => {
    expect(allCases).toHaveLength(48);
    const enKeys = new Set(Object.keys(COPY.en));
    const trKeys = new Set(Object.keys(COPY.tr));

    for (const tc of allCases) {
      const res = simulateReadPath(tc);

      expect(enKeys.has(`status_${res.status}`)).toBe(true);
      expect(trKeys.has(`status_${res.status}`)).toBe(true);
      expect(enKeys.has(`tier_${res.answeringTier}`)).toBe(true);
      expect(trKeys.has(`tier_${res.answeringTier}`)).toBe(true);
      expect(enKeys.has(`cache_${res.cachePolicy}`)).toBe(true);
      expect(trKeys.has(`cache_${res.cachePolicy}`)).toBe(true);
      expect(enKeys.has(res.visitorKey)).toBe(true);
      expect(trKeys.has(res.visitorKey)).toBe(true);

      for (const step of res.steps) {
        expect(enKeys.has(`stepName_${step.id}`)).toBe(true);
        expect(enKeys.has(`outcome_${step.outcome}`)).toBe(true);
        expect(enKeys.has(step.detailKey)).toBe(true);
        expect(trKeys.has(step.detailKey)).toBe(true);
      }

      for (const refKey of res.refusedKeys) {
        expect(enKeys.has(refKey)).toBe(true);
        expect(trKeys.has(refKey)).toBe(true);
      }

      for (const ref of res.refs) {
        expect(REPO_FILES.has(ref.path), `missing ref ${ref.path}`).toBe(true);
      }
    }
  });

  it('enforces exact tier-order and isolation invariants', () => {
    for (const upstreamDown of flags) {
      for (const malformed of flags) {
        for (const redisDown of flags) {
          const r = simulateReadPath({
            scenario: 'current',
            upstreamDown,
            dbDown: false,
            redisDown,
            malformed,
          });
          expect(r.answeringTier).toBe('tier1_db');
          expect(r.cachePolicy).toBe('isr_season_86400s');
          expect(r.status).toBe(redisDown ? 'degraded' : 'ok');
          expect(r.degradedFlags).toEqual(redisDown ? ['redis'] : []);
        }
      }
    }

    for (const redisDown of flags) {
      const okProxy = simulateReadPath({
        scenario: 'current',
        upstreamDown: false,
        dbDown: true,
        redisDown,
        malformed: false,
      });
      expect(okProxy.answeringTier).toBe('tier3_proxy');
      expect(okProxy.cachePolicy).toBe('isr_expire_600s');
      expect(okProxy.status).toBe('degraded');

      const badProxy = simulateReadPath({
        scenario: 'current',
        upstreamDown: false,
        dbDown: true,
        redisDown,
        malformed: true,
      });
      expect(badProxy.answeringTier).toBe('none');
      expect(badProxy.status).toBe('empty');
      expect(badProxy.steps.find((s) => s.id === 'tier3_proxy')?.outcome).toBe('refused');

      const downProxy = simulateReadPath({
        scenario: 'current',
        upstreamDown: true,
        dbDown: true,
        redisDown,
        malformed: false,
      });
      expect(downProxy.answeringTier).toBe('none');
      expect(downProxy.status).toBe('empty');
      expect(downProxy.steps.find((s) => s.id === 'tier3_proxy')?.outcome).toBe('fail');
    }

    for (const upstreamDown of flags) {
      for (const malformed of flags) {
        for (const redisDown of flags) {
          const hit = simulateReadPath({
            scenario: 'archive',
            upstreamDown,
            dbDown: false,
            redisDown,
            malformed,
          });
          expect(hit.answeringTier).toBe('tier1_db');
          expect(hit.cachePolicy).toBe('isr_archive_30d');
          expect(hit.steps.find((s) => s.id === 'tier3_proxy')?.outcome).toBe('refused');

          const miss = simulateReadPath({
            scenario: 'archive',
            upstreamDown,
            dbDown: true,
            redisDown,
            malformed,
          });
          expect(miss.answeringTier).toBe('none');
          expect(miss.status).toBe('empty');
          expect(miss.steps.find((s) => s.id === 'tier3_proxy')?.outcome).toBe('refused');
        }
      }
    }

    for (const dbDown of flags) {
      const healthyLive = simulateReadPath({
        scenario: 'live',
        upstreamDown: false,
        dbDown,
        redisDown: false,
        malformed: false,
      });
      expect(healthyLive.answeringTier).toBe('live_redis_openf1');
      expect(healthyLive.status).toBe('ok');

      const noRedis = simulateReadPath({
        scenario: 'live',
        upstreamDown: false,
        dbDown,
        redisDown: true,
        malformed: false,
      });
      expect(noRedis.answeringTier).toBe('live_l1_openf1');
      expect(noRedis.status).toBe('degraded');
      expect(noRedis.degradedFlags).toContain('redis');

      const dirtyLive = simulateReadPath({
        scenario: 'live',
        upstreamDown: false,
        dbDown,
        redisDown: false,
        malformed: true,
      });
      expect(dirtyLive.answeringTier).toBe('live_redis_openf1');
      expect(dirtyLive.status).toBe('degraded');
      expect(dirtyLive.steps.find((s) => s.id === 'live_guard')?.outcome).toBe('refused');

      const downLive = simulateReadPath({
        scenario: 'live',
        upstreamDown: true,
        dbDown,
        redisDown: false,
        malformed: false,
      });
      expect(downLive.answeringTier).toBe('live_last_good_or_502');
      expect(downLive.cachePolicy).toBe('no_store_retry_15s');
      expect(downLive.status).toBe('error');
    }
  });
});

describe('Exhibit B — Teammate graph BFS and car label formatting', () => {
  it('finds shortest path preferring frequent partners, handles same node and disconnected nodes', () => {
    const edges: Array<[number, number, number, string, number]> = [
      [0, 1, 2001, 'alpha', 2],
      [1, 3, 2002, 'beta', 2],
      [0, 2, 2000, 'gamma', 5],
      [2, 3, 2005, 'alpha', 3],
    ];
    expect(findTeammatePath(edges, 0, 3)?.nodes).toEqual([0, 2, 3]);
    expect(findTeammatePath(edges, 1, 1)).toEqual({ nodes: [1], hops: [] });
    expect(findTeammatePath(edges, 3, 4)).toBeNull();
  });

  it('connects Fangio to Verstappen on the published dataset', () => {
    const data = JSON.parse(readFileSync('docs/site/data/driver-car.json', 'utf8')) as {
      drivers: Array<{ id: string }>;
      teammates: Array<[number, number, number, string, number]>;
    };
    const from = data.drivers.findIndex((d) => d.id === 'juan-manuel-fangio');
    const to = data.drivers.findIndex((d) => d.id === 'max-verstappen');
    expect(from).toBeGreaterThanOrEqual(0);
    expect(to).toBeGreaterThanOrEqual(0);
    const path = findTeammatePath(data.teammates, from, to);
    expect(path).not.toBeNull();
    expect(path?.hops.length).toBeGreaterThan(0);
    expect(path?.nodes.at(0)).toBe(from);
    expect(path?.nodes.at(-1)).toBe(to);
  });

  it('formats both simple constructor ids and finer entrant:constructor car ids', () => {
    expect(formatCarLabel('red-bull')).toBe('Red Bull');
    expect(formatCarLabel('scuderia-ferrari:ferrari')).toBe('Scuderia Ferrari / Ferrari');
    expect(formatCarLabel('brm')).toBe('BRM');
  });
});

describe('Pages site integrity: links, repo refs, zero external loads, bilingual parity', () => {
  const html = readFileSync('docs/index.html', 'utf8');
  const css = readFileSync('docs/site/style.css', 'utf8');
  const jsSources: Array<{ repoPath: string; content: string }> = [
    { repoPath: 'docs/site/site.js', content: readFileSync('docs/site/site.js', 'utf8') },
    { repoPath: 'docs/site/model.js', content: readFileSync('docs/site/model.js', 'utf8') },
    { repoPath: 'docs/site/copy.js', content: readFileSync('docs/site/copy.js', 'utf8') },
  ];

  it('has no image or font files inside docs/site/ and covers every JS file in docs/site/', () => {
    const siteEntries = readdirSync('docs/site', { recursive: true, encoding: 'utf8' }).map(toPosix);
    const forbidden = /\.(png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf|otf|eot)$/i;
    for (const file of siteEntries) {
      expect(forbidden.test(file), `unexpected asset file docs/site/${file}`).toBe(false);
    }

    const diskJs = siteEntries.filter((f) => f.endsWith('.js')).map((f) => `docs/site/${f}`).sort();
    expect(diskJs).toEqual(jsSources.map((s) => s.repoPath).sort());
  });

  it('loads zero resources from any external origin (no CDN, web fonts, analytics, or remote fetches)', () => {
    const resourceTagRe = /<(?:link|script|img|source|iframe)\b[^>]*\b(?:href|src)="([^"]+)"/gi;
    const htmlResourceUrls = [...html.matchAll(resourceTagRe)].map((m) => m[1]);
    expect(htmlResourceUrls.length).toBeGreaterThanOrEqual(2);
    for (const url of htmlResourceUrls) {
      expect(isExternalUrl(url), `external HTML resource: ${url}`).toBe(false);
    }

    const scriptTags = [...html.matchAll(/<script\b[^>]*>/gi)];
    expect(scriptTags).toHaveLength(1);
    expect(scriptTags[0]?.[0]).toContain('type="module"');

    expect(/@import\b/i.test(css)).toBe(false);
    expect(/@font-face\b/i.test(css)).toBe(false);
    const cssUrls = [...css.matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/gi)].map((m) => m[1]);
    for (const url of cssUrls) {
      expect(isExternalUrl(url), `external CSS url: ${url}`).toBe(false);
    }

    for (const { repoPath, content } of jsSources) {
      const fetchArgs = [...content.matchAll(/\bfetch\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1]);
      for (const target of fetchArgs) {
        expect(isExternalUrl(target), `external fetch in ${repoPath}: ${target}`).toBe(false);
      }
      expect(/\bXMLHttpRequest\b/.test(content), `XHR in ${repoPath}`).toBe(false);
    }
  });

  it('every local href/src, internal #anchor, and JS relative import/fetch resolves cleanly', () => {
    const attrRe = /\b(?:href|src)="([^"]+)"/g;
    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

    for (const match of html.matchAll(attrRe)) {
      const target = match[1];
      if (isExternalUrl(target) || target.startsWith('data:')) continue;
      if (target.startsWith('#')) {
        const anchor = target.slice(1);
        expect(ids.has(anchor), `missing anchor #${anchor} in docs/index.html`).toBe(true);
      } else {
        const relFromRoot = toPosix(relative(ROOT, resolve(DOCS_DIR, target)));
        expect(REPO_FILES.has(relFromRoot), `missing local target ${target} (${relFromRoot})`).toBe(
          true,
        );
      }
    }

    for (const { repoPath, content } of jsSources) {
      const importRe = /\bfrom\s+['"](\.[^'"]+)['"]/g;
      for (const m of content.matchAll(importRe)) {
        const rel = m[1];
        const resolved = posix.normalize(posix.join(dirname(repoPath), rel));
        expect(REPO_FILES.has(resolved), `missing JS import ${rel} from ${repoPath}`).toBe(true);
      }
      const dataRe = /DATA_PATH\s*=\s*['"](\.[^'"]+)['"]/g;
      for (const m of content.matchAll(dataRe)) {
        const rel = m[1];
        const resolved = posix.normalize(posix.join('docs', rel));
        expect(REPO_FILES.has(resolved), `missing DATA_PATH ${rel}`).toBe(true);
      }
    }
  });

  it('every referenced repository file on GitHub /blob/main/ exists in the workspace', () => {
    const blobRe = /https:\/\/github\.com\/ugurshelby\/apex\/blob\/main\/([^"'\s#<]+)/g;
    const paths = new Set<string>();
    for (const m of html.matchAll(blobRe)) {
      paths.add(m[1]);
    }
    expect(paths.size).toBeGreaterThanOrEqual(20);
    for (const repoPath of paths) {
      expect(REPO_FILES.has(repoPath), `referenced repo file missing: ${repoPath}`).toBe(true);
    }
  });

  it('keeps every code excerpt in case notes within 12 lines', () => {
    const caseSection = html.split('id="case-notes"')[1]?.split('id="security"')[0] ?? '';
    const blocks = [...caseSection.matchAll(/<pre class="code-excerpt"><code>([\s\S]*?)<\/code><\/pre>/g)];
    expect(blocks).toHaveLength(6);
    for (const block of blocks) {
      const code = block[1];
      const lines = code.split('\n');
      expect(lines.length).toBeLessThanOrEqual(12);
      expect(lines.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('keeps EN and TR copy dictionaries in lockstep and covers every data-i18n attribute', () => {
    const enKeys = Object.keys(COPY.en).sort();
    const trKeys = Object.keys(COPY.tr).sort();
    expect(trKeys).toEqual(enKeys);

    const keySet = new Set(enKeys);
    const htmlKeys = [...html.matchAll(/\bdata-i18n="([^"]+)"/g)].map((m) => m[1]);
    expect(htmlKeys.length).toBeGreaterThan(40);
    for (const key of htmlKeys) {
      expect(keySet.has(key), `missing copy key for data-i18n="${key}"`).toBe(true);
    }
  });
});
