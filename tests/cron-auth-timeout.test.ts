import { expect, it, vi } from 'vitest';
import { isCronTriggerAllowed } from '@/lib/cronAuth';

it('bounds the lock request and still throttles locally after timeout', async () => {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.invalid');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'fixture');
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    return Promise.resolve(Response.json({ result: 'OK' }));
  }));
  try {
    expect(await isCronTriggerAllowed('timeout', 60000)).toBe(true);
    expect(await isCronTriggerAllowed('timeout', 60000)).toBe(false);
    expect(timeout).toHaveBeenCalledWith(2000);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
