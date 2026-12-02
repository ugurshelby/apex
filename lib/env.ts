import { z } from 'zod';

/**
 * Validated environment schemas for Apex (Faz 24.3).
 *
 * Security rules:
 * - Never `.trim()` secrets: only an exact empty string `''` is treated as absent,
 *   while whitespace-only strings (`"   "`) are explicitly rejected.
 * - Service URLs require HTTPS with no control characters or whitespace.
 * - Error messages list variable names only, never raw input values.
 * - Returned config objects are frozen (`Object.freeze`) against runtime mutation.
 * - No escape hatch (`SKIP_ENV_VALIDATION`): CI provides inert placeholders.
 */

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.length === 0) return undefined;
  return value;
}

const CONTROL_OR_SPACE = /[\s\u0000-\u001f\u007f]/;
const CONTROL_CHAR = /[\u0000-\u001f\u007f]/;

const nonBlankString = z
  .string()
  .min(1)
  .refine((v) => !CONTROL_CHAR.test(v), { error: 'Must not contain control characters' })
  .refine((v) => v.trim().length > 0, { error: 'Must not be whitespace-only' });

const optionalString = z.preprocess(emptyToUndefined, nonBlankString.optional());

function makeUrlSchema(options: { allowLocalHttp?: boolean; allowCredentials?: boolean }) {
  return z
    .string()
    .min(1)
    .refine((v) => !CONTROL_OR_SPACE.test(v), {
      error: 'URL must not contain whitespace or control characters',
    })
    .refine(
      (v) => {
        let parsed: URL;
        try {
          parsed = new URL(v);
        } catch {
          return false;
        }
        if (!options.allowCredentials && (parsed.username || parsed.password)) {
          return false;
        }
        if (parsed.protocol === 'https:') return true;
        if (
          options.allowLocalHttp &&
          parsed.protocol === 'http:' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
        ) {
          return true;
        }
        return false;
      },
      { error: options.allowLocalHttp ? 'Must be a valid https:// (or localhost http://) URL' : 'Must be a valid https:// URL' },
    );
}

const httpsServiceUrl = makeUrlSchema({ allowLocalHttp: false, allowCredentials: false });
const optionalHttpsServiceUrl = z.preprocess(emptyToUndefined, httpsServiceUrl.optional());
const optionalSentryDsn = z.preprocess(
  emptyToUndefined,
  makeUrlSchema({ allowLocalHttp: false, allowCredentials: true }).optional(),
);
const optionalSiteUrl = z.preprocess(
  emptyToUndefined,
  makeUrlSchema({ allowLocalHttp: true, allowCredentials: false }).optional(),
);

export const PublicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpsServiceUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonBlankString,
  NEXT_PUBLIC_SITE_URL: optionalSiteUrl,
  NEXT_PUBLIC_SENTRY_DSN: optionalSentryDsn,
});

export type PublicEnv = Readonly<z.infer<typeof PublicEnvSchema>>;

export const LiveSourceSchema = z.enum(['openf1', 'replay']);
export type LiveSourceKind = z.infer<typeof LiveSourceSchema>;

export const ServerEnvSchema = PublicEnvSchema.extend({
  VERCEL_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(['development', 'preview', 'production']).optional(),
  ),
  VERCEL_URL: optionalString,

  SUPABASE_SERVICE_ROLE_KEY: optionalString,

  CRON_SECRET: optionalString,
  CRON_SECRET_KEY: optionalString,
  QSTASH_CURRENT_SIGNING_KEY: optionalString,
  QSTASH_NEXT_SIGNING_KEY: optionalString,
  QSTASH_TOKEN: optionalString,
  QSTASH_URL: optionalHttpsServiceUrl,

  VERTEX_API_KEY: optionalString,
  GEMINI_API_KEY: optionalString,
  GROQ_API_KEY: optionalString,
  VERTEX_NEWS_MODELS: optionalString,
  GEMINI_NEWS_MODELS: optionalString,
  GROQ_NEWS_MODELS: optionalString,

  OPENF1_USERNAME: optionalString,
  OPENF1_PASSWORD: optionalString,
  LIVE_SOURCE: z.preprocess(emptyToUndefined, LiveSourceSchema.optional()),
  LIVE_REPLAY: z.preprocess(emptyToUndefined, z.enum(['on', 'off']).optional()),

  UPSTASH_REDIS_REST_URL: optionalHttpsServiceUrl,
  UPSTASH_REDIS_REST_TOKEN: optionalString,

  SENTRY_DSN: optionalSentryDsn,
  SENTRY_AUTH_TOKEN: optionalString,
  SENTRY_ORG: optionalString,
  SENTRY_PROJECT: optionalString,
  SENTRY_UPLOAD_SOURCE_MAPS: z.preprocess(
    emptyToUndefined,
    z.enum(['true', 'false']).optional(),
  ),

  SITE_URL: optionalSiteUrl,
  MEDIA_CONTACT: optionalString,
  GOOGLE_SITE_VERIFICATION: optionalString,
}).superRefine((env, ctx) => {
  // Symmetric credential pairs: setting half of a pair degrades silently otherwise.
  if (Boolean(env.UPSTASH_REDIS_REST_URL) !== Boolean(env.UPSTASH_REDIS_REST_TOKEN)) {
    ctx.addIssue({
      code: 'custom',
      path: ['UPSTASH_REDIS_REST_URL'],
      message: 'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set or both omitted',
    });
  }

  if (Boolean(env.OPENF1_USERNAME) !== Boolean(env.OPENF1_PASSWORD)) {
    ctx.addIssue({
      code: 'custom',
      path: ['OPENF1_USERNAME'],
      message: 'OPENF1_USERNAME and OPENF1_PASSWORD must both be set or both omitted',
    });
  }

  if (Boolean(env.QSTASH_CURRENT_SIGNING_KEY) !== Boolean(env.QSTASH_NEXT_SIGNING_KEY)) {
    ctx.addIssue({
      code: 'custom',
      path: ['QSTASH_CURRENT_SIGNING_KEY'],
      message: 'QSTASH_CURRENT_SIGNING_KEY and QSTASH_NEXT_SIGNING_KEY must both be set or both omitted',
    });
  }

  if (env.VERCEL_ENV !== 'production') return;

  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    ctx.addIssue({
      code: 'custom',
      path: ['SUPABASE_SERVICE_ROLE_KEY'],
      message: 'Required when VERCEL_ENV=production',
    });
  }

  const hasCronSecret = Boolean(env.CRON_SECRET || env.CRON_SECRET_KEY);
  const hasQStashPair = Boolean(
    env.QSTASH_CURRENT_SIGNING_KEY && env.QSTASH_NEXT_SIGNING_KEY,
  );
  if (!hasCronSecret && !hasQStashPair) {
    ctx.addIssue({
      code: 'custom',
      path: ['CRON_SECRET'],
      message:
        'Production requires CRON_SECRET, CRON_SECRET_KEY, or both QSTASH_CURRENT_SIGNING_KEY and QSTASH_NEXT_SIGNING_KEY',
    });
  }

  if (env.NEXT_PUBLIC_SITE_URL && new URL(env.NEXT_PUBLIC_SITE_URL).protocol !== 'https:') {
    ctx.addIssue({
      code: 'custom',
      path: ['NEXT_PUBLIC_SITE_URL'],
      message: 'Production NEXT_PUBLIC_SITE_URL must use https://',
    });
  }
  if (env.SITE_URL && new URL(env.SITE_URL).protocol !== 'https:') {
    ctx.addIssue({
      code: 'custom',
      path: ['SITE_URL'],
      message: 'Production SITE_URL must use https://',
    });
  }
});

export type ServerEnv = Readonly<z.infer<typeof ServerEnvSchema>>;

/**
 * Format Zod validation errors using variable names and safe static descriptions
 * only — never echo raw secret or invalid input values.
 */
function formatEnvIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const key = issue.path.length > 0 ? issue.path.join('.') : 'env';
      if (issue.code === 'invalid_value') {
        return `${key}: invalid value`;
      }
      return `${key}: ${issue.message}`;
    })
    .join('; ');
}

export function parsePublicEnv(
  source: Record<string, string | undefined>,
): PublicEnv {
  const result = PublicEnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid public environment variables: ${formatEnvIssues(result.error.issues)}`,
    );
  }
  return Object.freeze(result.data);
}

/**
 * Parse only the OpenF1 credential pair (used by `lib/f1/sources/openf1.ts`).
 * Returns `null` when absent or incomplete; never trims secrets.
 */
export function parseOpenF1Credentials(
  source: Record<string, string | undefined>,
): { username: string; password: string } | null {
  const u = optionalString.safeParse(source.OPENF1_USERNAME);
  const p = optionalString.safeParse(source.OPENF1_PASSWORD);
  if (!u.success || !p.success || !u.data || !p.data) return null;
  return { username: u.data, password: p.data };
}

/**
 * Determine whether fixture replay mode is enabled.
 * Strictly disabled in production (`VERCEL_ENV === 'production'` or non-Vercel
 * production builds without an explicit preview/development `VERCEL_ENV`).
 */
export function isLiveReplayEnabled(
  source: Record<string, string | undefined>,
): boolean {
  if (source.VERCEL_ENV === 'production') return false;
  if (
    source.NODE_ENV === 'production' &&
    source.VERCEL_ENV !== 'preview' &&
    source.VERCEL_ENV !== 'development'
  ) {
    return false;
  }
  return source.LIVE_SOURCE === 'replay';
}

/**
 * Production Race Centre replay kill-switch (`LIVE_REPLAY=off`, Faz 32 / §12).
 * Defaults to enabled (`false`) unless explicitly set to `off`.
 */
export function isLiveReplayDisabled(
  source: Record<string, string | undefined> = process.env,
): boolean {
  return source.LIVE_REPLAY?.trim().toLowerCase() === 'off';
}

export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = ServerEnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid server environment variables: ${formatEnvIssues(result.error.issues)}`,
    );
  }
  return Object.freeze(result.data);
}

/**
 * Literal `process.env.NEXT_PUBLIC_*` reads so Next.js can inline them in client
 * bundles at build time.
 */
function readLiteralPublicEnv(): Record<string, string | undefined> {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  };
}

let cachedPublicEnv: PublicEnv | null = null;

/** Validate and return the public environment. Called at config load in `next.config.ts`. */
export function validatePublicEnv(): PublicEnv {
  cachedPublicEnv = parsePublicEnv(readLiteralPublicEnv());
  return cachedPublicEnv;
}

/** Clear cached public env (intended for unit tests stubbing `process.env`). */
export function resetPublicEnvCacheForTests(): void {
  cachedPublicEnv = null;
}

function getPublicEnv(): PublicEnv {
  if (cachedPublicEnv) return cachedPublicEnv;
  return validatePublicEnv();
}

/**
 * Validated `NEXT_PUBLIC_*` values. Safe for both client and server modules.
 * Lazily validated on property read (and eagerly checked at build time by `next.config.ts`).
 */
export const publicEnv: PublicEnv = Object.freeze({
  get NEXT_PUBLIC_SUPABASE_URL() {
    return getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
  },
  get NEXT_PUBLIC_SUPABASE_ANON_KEY() {
    return getPublicEnv().NEXT_PUBLIC_SUPABASE_ANON_KEY;
  },
  get NEXT_PUBLIC_SITE_URL() {
    return getPublicEnv().NEXT_PUBLIC_SITE_URL;
  },
  get NEXT_PUBLIC_SENTRY_DSN() {
    return getPublicEnv().NEXT_PUBLIC_SENTRY_DSN;
  },
});
