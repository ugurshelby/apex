import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parsePublicEnv,
  parseServerEnv,
  publicEnv,
  resetPublicEnvCacheForTests,
  validatePublicEnv,
} from '@/lib/env';

const BASE_PUBLIC = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://ci-placeholder.invalid',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'ci-placeholder-anon-key',
};

describe('lib/env validation (Faz 24.3)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetPublicEnvCacheForTests();
  });

  it('accepts valid public placeholders outside production and freezes results', () => {
    const pub = parsePublicEnv(BASE_PUBLIC);
    expect(pub.NEXT_PUBLIC_SUPABASE_URL).toBe(BASE_PUBLIC.NEXT_PUBLIC_SUPABASE_URL);
    expect(pub.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe(BASE_PUBLIC.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    expect(Object.isFrozen(pub)).toBe(true);

    const srv = parseServerEnv({
      ...BASE_PUBLIC,
      VERCEL_ENV: 'preview',
      OPENF1_USERNAME: '',
      OPENF1_PASSWORD: '',
      LIVE_SOURCE: '',
    });
    expect(srv.OPENF1_USERNAME).toBeUndefined();
    expect(srv.OPENF1_PASSWORD).toBeUndefined();
    expect(srv.LIVE_SOURCE).toBeUndefined();
    expect(Object.isFrozen(srv)).toBe(true);
  });

  it('rejects missing, non-HTTPS, credential-bearing, or control-char URLs', () => {
    expect(() => parsePublicEnv({})).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: 'javascript:alert(1)',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: 'http://169.254.169.254/latest/meta-data/',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: 'https://proj.supabase.co\r\nX-Injected: 1',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: 'https://user:pass@proj.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it('allows Sentry DSN with key-in-userinfo and localhost http site URL outside production', () => {
    const srv = parseServerEnv({
      ...BASE_PUBLIC,
      VERCEL_ENV: 'development',
      NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      NEXT_PUBLIC_SENTRY_DSN: 'https://publickey@o123.ingest.sentry.io/456',
      SENTRY_DSN: 'https://serverkey@o123.ingest.sentry.io/456',
    });
    expect(srv.NEXT_PUBLIC_SITE_URL).toBe('http://localhost:3000');
    expect(srv.SENTRY_DSN).toContain('ingest.sentry.io');

    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        VERCEL_ENV: 'production',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
        CRON_SECRET: 'cron-secret',
        NEXT_PUBLIC_SITE_URL: 'HTTP://localhost:3000',
      }),
    ).toThrow(/NEXT_PUBLIC_SITE_URL/);

    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        VERCEL_URL: 'evil.invalid\r\nX-Inject: 1',
      }),
    ).toThrow(/VERCEL_URL/);
  });

  it('rejects whitespace-only secrets while preserving leading/trailing spaces in real secrets', () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: 'https://proj.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: '   \t\n ',
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_ANON_KEY/);

    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        VERCEL_ENV: 'production',
        SUPABASE_SERVICE_ROLE_KEY: '   ',
        CRON_SECRET: 'valid-secret',
      }),
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);

    const srv = parseServerEnv({
      ...BASE_PUBLIC,
      CRON_SECRET: '  padded-secret  ',
      OPENF1_USERNAME: 'user@example.test',
      OPENF1_PASSWORD: ' pass ',
    });
    expect(srv.CRON_SECRET).toBe('  padded-secret  ');
    expect(srv.OPENF1_PASSWORD).toBe(' pass ');
  });

  it('enforces production requirements (service role + cron auth) and symmetric secret pairs', () => {
    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        VERCEL_ENV: 'production',
        CRON_SECRET: 'secret-value',
      }),
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);

    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        VERCEL_ENV: 'production',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
      }),
    ).toThrow(/CRON_SECRET/);

    // Partial QStash, Upstash, and OpenF1 pairs are rejected
    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        QSTASH_CURRENT_SIGNING_KEY: 'only-current',
      }),
    ).toThrow(/QSTASH_CURRENT_SIGNING_KEY/);

    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        UPSTASH_REDIS_REST_URL: 'https://redis.upstash.io',
      }),
    ).toThrow(/UPSTASH_REDIS_REST_URL/);

    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        OPENF1_USERNAME: 'user@example.test',
      }),
    ).toThrow(/OPENF1_USERNAME/);

    // Legacy CRON_SECRET_KEY and full QStash signing pair both satisfy production
    const withLegacy = parseServerEnv({
      ...BASE_PUBLIC,
      VERCEL_ENV: 'production',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
      CRON_SECRET_KEY: 'legacy-cron-secret',
    });
    expect(withLegacy.CRON_SECRET_KEY).toBe('legacy-cron-secret');

    const withQStash = parseServerEnv({
      ...BASE_PUBLIC,
      VERCEL_ENV: 'production',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
      QSTASH_CURRENT_SIGNING_KEY: 'qstash-cur',
      QSTASH_NEXT_SIGNING_KEY: 'qstash-next',
    });
    expect(withQStash.QSTASH_CURRENT_SIGNING_KEY).toBe('qstash-cur');
  });

  it('validates optional OPENF1_* and LIVE_SOURCE fields', () => {
    const srv = parseServerEnv({
      ...BASE_PUBLIC,
      OPENF1_USERNAME: 'driver@example.test',
      OPENF1_PASSWORD: 'pw',
      LIVE_SOURCE: 'replay',
    });
    expect(srv.OPENF1_USERNAME).toBe('driver@example.test');
    expect(srv.LIVE_SOURCE).toBe('replay');

    expect(() =>
      parseServerEnv({
        ...BASE_PUBLIC,
        LIVE_SOURCE: 'invalid-source',
      }),
    ).toThrow(/LIVE_SOURCE/);
  });

  it('never leaks raw secret values even when the failing field itself contains the secret', () => {
    const secret = 'SUPER_SECRET_SHOULD_NOT_APPEAR';
    for (const badInput of [
      { ...BASE_PUBLIC, NEXT_PUBLIC_SUPABASE_URL: `bad-${secret}` },
      { ...BASE_PUBLIC, SENTRY_DSN: `http://${secret}.invalid` },
      { ...BASE_PUBLIC, LIVE_SOURCE: secret },
      { ...BASE_PUBLIC, VERCEL_ENV: secret },
    ]) {
      try {
        parseServerEnv(badInput);
        expect.unreachable('should have thrown');
      } catch (err) {
        expect(err instanceof Error ? err.message : String(err)).not.toContain(secret);
      }
    }
  });

  it('validates and caches publicEnv via validatePublicEnv()', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key-123');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://apex-blond-alpha.vercel.app');

    const validated = validatePublicEnv();
    expect(validated.NEXT_PUBLIC_SUPABASE_URL).toBe('https://proj.supabase.co');
    expect(publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe('anon-key-123');
    expect(publicEnv.NEXT_PUBLIC_SITE_URL).toBe('https://apex-blond-alpha.vercel.app');
    expect(Object.isFrozen(publicEnv)).toBe(true);
  });
});
