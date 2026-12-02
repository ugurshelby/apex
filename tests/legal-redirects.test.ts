import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { LEGAL_REDIRECTS } from '@/lib/legal/redirects';
import robots from '@/app/robots';

vi.mock('@/lib/data/circuits', () => ({
  getCircuitIdsForSitemap: () => Promise.resolve([]),
  getCurrentSeasonRaces: () => Promise.resolve([]),
}));
vi.mock('@/lib/data/stories', () => ({
  getStorySitemapEntries: () => Promise.resolve([]),
}));
vi.mock('@/lib/data/entities', () => ({
  getCurrentDrivers: () => Promise.resolve({ rows: [] }),
  getCurrentTeams: () => Promise.resolve({ rows: [] }),
}));
vi.mock('@/lib/data/news', () => ({
  getLatestNews: () => Promise.resolve([]),
}));
vi.mock('@/lib/history/store', () => ({
  allConstructorIds: () => [],
  allDriverIds: () => [],
  resolveDriverId: (id: string) => id,
}));
vi.mock('@/lib/history/ids', () => ({
  resolveConstructorId: (id: string) => id,
}));

const { default: sitemap } = await import('@/app/sitemap');

describe('Phase 35 showcase simplification: /about and 308 redirects', () => {
  it('defines 8 permanent (308) redirects for EN and TR legacy legal routes', () => {
    expect(LEGAL_REDIRECTS).toHaveLength(8);
    const sources = LEGAL_REDIRECTS.map((r) => r.source).sort();
    expect(sources).toEqual([
      '/disclaimer',
      '/dmca',
      '/privacy',
      '/terms',
      '/tr/disclaimer',
      '/tr/dmca',
      '/tr/privacy',
      '/tr/terms',
    ]);
    for (const rule of LEGAL_REDIRECTS) {
      expect(rule.permanent).toBe(true);
      const expectedPrefix = rule.source.startsWith('/tr/') ? '/tr/about' : '/about';
      expect(rule.destination.startsWith(expectedPrefix)).toBe(true);
    }
  });

  it('removes retired standalone legal page files and provides /about', () => {
    expect(existsSync('app/[locale]/(legal)/about/page.tsx')).toBe(true);
    expect(existsSync('app/[locale]/(legal)/disclaimer/page.tsx')).toBe(false);
    expect(existsSync('app/[locale]/(legal)/privacy/page.tsx')).toBe(false);
    expect(existsSync('app/[locale]/(legal)/terms/page.tsx')).toBe(false);
    expect(existsSync('app/[locale]/(legal)/dmca/page.tsx')).toBe(false);
  });

  it('excludes retired legal routes from robots.txt and includes /about', () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    const allow = Array.isArray(rules.allow) ? rules.allow : [rules.allow ?? ''];
    expect(allow).toContain('/about');
    expect(allow).not.toContain('/disclaimer');
    expect(allow).not.toContain('/privacy');
    expect(allow).not.toContain('/terms');
    expect(allow).not.toContain('/dmca');
  });

  it('excludes retired legal routes from sitemap and includes /about and /media-sources', async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith('/about'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/media-sources'))).toBe(true);
    for (const retired of ['/disclaimer', '/privacy', '/terms', '/dmca']) {
      expect(urls.some((u) => u.endsWith(retired))).toBe(false);
    }
  });
});
