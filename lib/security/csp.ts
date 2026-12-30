/**
 * Content-Security-Policy — single source for next.config headers + tests.
 * Keep this in lockstep with origins the app actually talks to.
 */
export const CSP_DIRECTIVES = [
  "default-src 'self'",
  // Static pages cannot carry per-request nonces for inline Next bootstrap scripts.
  "script-src 'self' 'unsafe-inline' https://vercel.live https://va.vercel-scripts.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  // next/font is same-origin; Vercel Toolbar (preview) loads Geist from vercel.live.
  "font-src 'self' data: https://vercel.live",
  "frame-src 'self' https://vercel.live",
  "connect-src 'self' data: https://*.supabase.co https://*.sentry.io https://*.ingest.sentry.io https://*.vercel-insights.com https://va.vercel-scripts.com",
  "frame-ancestors 'self' https://portfolio-orcin-chi-ad77scl275.vercel.app",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'self' https:",
  "upgrade-insecure-requests",
] as const;

/** React's development build rebuilds server stack traces with eval; production never does. */
export function buildCsp(isDevelopment: boolean): string {
  return CSP_DIRECTIVES.map((directive) =>
    isDevelopment && directive.startsWith('script-src') ? `${directive} 'unsafe-eval'` : directive,
  ).join('; ');
}

export const CSP = buildCsp(process.env.NODE_ENV === 'development');
