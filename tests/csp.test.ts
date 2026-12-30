import { describe, it, expect } from 'vitest';
import { buildCsp, CSP, CSP_DIRECTIVES } from '@/lib/security/csp';

describe('CSP', () => {
  it('allows Vercel Toolbar fonts from vercel.live', () => {
    const fontSrc = CSP_DIRECTIVES.find((d) => d.startsWith('font-src'));
    expect(fontSrc).toContain("'self'");
    expect(fontSrc).toContain('data:');
    expect(fontSrc).toContain('https://vercel.live');
  });

  it('limits embedding and connections in production', () => {
    expect(CSP).not.toContain("'unsafe-eval'");
    expect(CSP).toContain("frame-ancestors 'self' https://portfolio-orcin-chi-ad77scl275.vercel.app;");
    expect(CSP).not.toMatch(/jolpi|openf1|open-meteo/);
  });

  it('permits eval in local development only', () => {
    expect(buildCsp(false)).not.toContain('unsafe-eval');
    expect(buildCsp(true)).toContain("'unsafe-eval'");
  });

  it('already allows the Toolbar script and frame hosts', () => {
    expect(CSP).toContain("script-src 'self' 'unsafe-inline' https://vercel.live");
    expect(CSP).toContain("frame-src 'self' https://vercel.live");
  });
});
