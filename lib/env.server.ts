import { parseServerEnv, type ServerEnv } from './env';

if (typeof window !== 'undefined') {
  throw new Error(
    'lib/env.server.ts is server-only and must never be imported in client code.',
  );
}

/**
 * Validated server-side environment. Eagerly parsed on module load so
 * `instrumentation.ts` fails at boot on missing production secrets.
 */
export const serverEnv: ServerEnv = parseServerEnv(process.env);
