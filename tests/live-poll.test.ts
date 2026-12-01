import { describe, expect, it } from 'vitest';
import {
  MAX_BACKOFF_MS,
  POLL_INTERVAL_MS,
  RESTRICTED_POLL_MS,
  nextPollDelay,
} from '@/lib/home/livePoll';

describe('live tracker poll pacing (Faz 25.4)', () => {
  it('polls every 5s while healthy and visible', () => {
    expect(POLL_INTERVAL_MS).toBe(5_000);
    expect(nextPollDelay({ failures: 0, restricted: false })).toBe(5_000);
  });

  it('pauses polling completely when the browser tab is hidden', () => {
    expect(nextPollDelay({ failures: 0, restricted: false, hidden: true })).toBeNull();
    expect(nextPollDelay({ failures: 2, restricted: false, hidden: true })).toBeNull();
    expect(nextPollDelay({ failures: 0, restricted: true, hidden: true })).toBeNull();
  });

  it('drops to once a minute while OpenF1 locks the live session', () => {
    expect(nextPollDelay({ failures: 0, restricted: true })).toBe(RESTRICTED_POLL_MS);
  });

  it('backs off exponentially on failures, capped at 2 minutes', () => {
    const delays = [1, 2, 3, 4, 5, 8].map((failures) =>
      nextPollDelay({ failures, restricted: false }),
    );
    expect(delays).toEqual([10_000, 20_000, 40_000, 80_000, MAX_BACKOFF_MS, MAX_BACKOFF_MS]);
  });
});
