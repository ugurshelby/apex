import { describe, expect, it } from 'vitest';
import {
  buildVisionRequest,
  classifyFinding,
  collectPlaceholderTargets,
  DEFAULT_MAX_REQUESTS,
  HARD_MAX_REQUESTS,
  parseArgs,
  parseVisionResponse,
  runVisionLogoScan,
  type ScanTarget,
} from '@/scripts/vision-logo-scan';

describe('vision-logo-scan (Faz 9.3 / PLAN D6)', () => {
  it('defaults to --dry-run and validates --max-requests bounds', () => {
    const def = parseArgs([]);
    expect(def.dryRun).toBe(true);
    expect(def.maxRequests).toBe(DEFAULT_MAX_REQUESTS);

    const exec = parseArgs(['--execute', '--max-requests', '50', '--placeholders-only']);
    expect(exec.dryRun).toBe(false);
    expect(exec.maxRequests).toBe(50);
    expect(exec.placeholdersOnly).toBe(true);

    expect(() => parseArgs(['--max-requests', '0'])).toThrow();
    expect(() => parseArgs(['--max-requests', String(HARD_MAX_REQUESTS + 1)])).toThrow();
  });

  it('discovers local placeholder assets deterministically', () => {
    const targets = collectPlaceholderTargets();
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((t) => t.kind === 'placeholder' && t.source === 'file')).toBe(true);
  });

  it('builds a Vision API request requesting LOGO_DETECTION and SAFE_SEARCH_DETECTION', () => {
    const req = buildVisionRequest('AQID');
    expect(req.requests).toHaveLength(1);
    expect(req.requests[0].image.content).toBe('AQID');
    expect(req.requests[0].features.map((f) => f.type)).toEqual([
      'LOGO_DETECTION',
      'SAFE_SEARCH_DETECTION',
    ]);
  });

  it('parses valid Vision API responses and rejects malformed 200 {} payloads', () => {
    const parsed = parseVisionResponse({
      responses: [
        {
          logoAnnotations: [
            { description: 'Formula 1', score: 0.9123 },
            { description: 'Weak Noise', score: 0.25 },
          ],
          safeSearchAnnotation: {
            adult: 'VERY_UNLIKELY',
            spoof: 'UNLIKELY',
            medical: 'VERY_UNLIKELY',
            violence: 'VERY_UNLIKELY',
            racy: 'VERY_UNLIKELY',
          },
        },
      ],
    });
    expect(parsed.logos).toEqual([
      { description: 'Formula 1', score: 0.912 },
      { description: 'Weak Noise', score: 0.25 },
    ]);
    expect(parsed.safeSearch.adult).toBe('VERY_UNLIKELY');

    expect(() => parseVisionResponse({})).toThrow(/Malformed/);
    expect(() => parseVisionResponse({ responses: [] })).toThrow(/empty/);
    expect(() => parseVisionResponse({ responses: [{ error: { code: 403, message: 'denied' } }] })).toThrow(/403/);
  });

  it('classifies standalone logos as flagged, car liveries as informational, and safe-search hits as flagged', () => {
    const placeholderTarget: ScanTarget = {
      id: 'placeholder:team.webp',
      kind: 'placeholder',
      label: 'public/placeholders/team.webp',
      source: 'file',
      location: '/tmp/team.webp',
    };
    const carTarget: ScanTarget = {
      id: 'car:ferrari-sf26',
      kind: 'car',
      label: 'car/ferrari-sf26',
      source: 'url',
      location: 'https://example.invalid/car.webp',
    };

    const logoResult = parseVisionResponse({
      responses: [
        {
          logoAnnotations: [{ description: 'Pirelli', score: 0.84 }],
          safeSearchAnnotation: { adult: 'VERY_UNLIKELY' },
        },
      ],
    });
    expect(classifyFinding(placeholderTarget, logoResult).status).toBe('flagged');
    expect(classifyFinding(carTarget, logoResult).status).toBe('car-sponsor-note');

    const unsafeResult = parseVisionResponse({
      responses: [{ safeSearchAnnotation: { violence: 'LIKELY' } }],
    });
    const flagged = classifyFinding(carTarget, unsafeResult);
    expect(flagged.status).toBe('flagged');
    expect(flagged.safeSearchFlags).toContain('violence:LIKELY');
  });

  it('generates a complete Markdown report in --dry-run mode and with a stubbed Vision response', async () => {
    const targets: ScanTarget[] = [
      { id: 'placeholder:a.webp', kind: 'placeholder', label: 'public/placeholders/a.webp', source: 'file', location: '/a' },
      { id: 'team:mercedes', kind: 'team', label: 'team/mercedes', source: 'url', location: 'https://example.invalid/m' },
    ];

    const dry = await runVisionLogoScan({
      targets,
      dryRun: true,
      maxRequests: 10,
      nowIso: '2026-12-02T12:00:00Z',
    });
    expect(dry.findings).toHaveLength(2);
    expect(dry.findings.every((f) => f.status === 'dry-run')).toBe(true);
    expect(dry.report).toContain('dry-run (no Vision API calls)');
    expect(dry.report).toContain('public/placeholders/a.webp');

    const stubbed = await runVisionLogoScan({
      targets,
      dryRun: true,
      maxRequests: 10,
      nowIso: '2026-12-02T12:00:00Z',
      loadBase64: () => Promise.resolve('AQID'),
      annotate: () =>
        Promise.resolve({
          responses: [
            {
              logoAnnotations: [{ description: 'TestBrand', score: 0.92 }],
              safeSearchAnnotation: { adult: 'VERY_UNLIKELY', violence: 'VERY_UNLIKELY' },
            },
          ],
        }),
    });
    expect(stubbed.findings.filter((f) => f.status === 'flagged')).toHaveLength(2);
    expect(stubbed.report).toContain('TestBrand (0.92)');
    expect(stubbed.report).toContain('Flagged (owner review):** 2');
  });
});
