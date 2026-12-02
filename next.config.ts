import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import createNextIntlPlugin from 'next-intl/plugin';
import { validatePublicEnv } from "./lib/env";
import { LEGAL_REDIRECTS } from "./lib/legal/redirects";
import { CSP } from "./lib/security/csp";

const validatedPublicEnv = validatePublicEnv();

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

// CSP lives in lib/security/csp.ts so tests can assert Toolbar font-src.

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  },
];

// next/image may optimize ONLY our own Supabase Storage `media` bucket (re-encoded, license-checked
// WebP written by the sync-media cron). Anything else stays blocked. See docs/reference/media-sistemi.md.
function mediaRemotePatterns(): NonNullable<NonNullable<NextConfig['images']>['remotePatterns']> {
  try {
    const url = new URL(validatedPublicEnv.NEXT_PUBLIC_SUPABASE_URL);
    if (url.protocol !== 'https:') return [];
    return [{ protocol: 'https', hostname: url.hostname, pathname: '/storage/v1/object/public/media/**' }];
  } catch {
    return [];
  }
}

// On Vercel preview deployments, add noindex so search engines don't index staging.
// Production (VERCEL_ENV=production) never gets noindex.
const isPreview = process.env.VERCEL_ENV === 'preview';
const ROBOTS_HEADERS = isPreview
  ? [{ key: 'X-Robots-Tag', value: 'noindex' }]
  : [];

const nextConfig: NextConfig = {
  // Don't advertise the framework — small reverse-engineering surface reduction.
  poweredByHeader: false,
  async redirects() {
    return [
      { source: '/radio', destination: '/anthology', permanent: true },
      ...LEGAL_REDIRECTS,
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [...SECURITY_HEADERS, ...ROBOTS_HEADERS],
      },
    ];
  },
  images: {
    // Drop 2048/3840 so news/srcset never asks the optimizer for 4K variants.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    // External editorial images are intentionally not optimized remotely.
    // Local/openly licensed SVG and raster assets remain supported, while
    // unverified press/team imagery falls back through ApexImage. The only
    // remote source is the media bucket (see mediaRemotePatterns above).
    remotePatterns: mediaRemotePatterns(),
  },
  // Keep heavy/unnecessary files out of serverless function bundles. NOTE:
  // jsdom must NOT be excluded — the news aggregator (lib/news/aggregate.ts)
  // loads it via dynamic import at runtime in the sync-news cron, so excluding
  // it crashes that function ("Cannot find module 'jsdom-…'"). canvas is jsdom's
  // optional peer (not used here) and stays excluded to keep the bundle small.
  outputFileTracingExcludes: {
    '*': [
      './public/**/*',
      './node_modules/canvas/**/*',
      './.next/cache/**/*',
    ],
  },
};

// Org and project come from the environment so no account name is baked into
// the build. Upload runs only when all three are set and the flag is on.
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const sentryOrg = process.env.SENTRY_ORG;
const sentryProject = process.env.SENTRY_PROJECT;
const enableSentrySourceMaps =
  process.env.SENTRY_UPLOAD_SOURCE_MAPS === 'true' &&
  Boolean(sentryAuthToken && sentryOrg && sentryProject);

export default withSentryConfig(withNextIntl(nextConfig), {
  org: sentryOrg,
  project: sentryProject,
  authToken: sentryAuthToken,
  sourcemaps: {
    disable: !enableSentrySourceMaps,
  },
  // Without the upload there is nothing to attach to a release; creating one
  // anyway made every build call `sentry-cli releases new` and log
  // "Project not found" whenever a token was present but the project was not.
  release: {
    create: enableSentrySourceMaps,
    finalize: enableSentrySourceMaps,
  },
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  silent: !process.env.CI,
  errorHandler: (err) => {
    console.warn("[sentry] source map upload skipped:", err.message);
  },
});
