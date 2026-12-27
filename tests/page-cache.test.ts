import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarRace } from '@/lib/f1Calendar';

interface StoredRow {
  data: unknown;
  error: { message: string } | null;
}
const stored = vi.hoisted((): StoredRow => ({ data: null, error: null }));
const revalidateTag = vi.hoisted(() => vi.fn<(tag: string, profile: unknown) => void>());

vi.mock('next/cache', () => ({ revalidateTag, unstable_cache: (fn: () => Promise<boolean>) => fn }));
vi.mock('@/lib/supabase', () => {
  const written = () => Promise.resolve({ error: null });
  const chain = {
    select: () => chain,
    eq: () => chain,
    is: () => chain,
    maybeSingle: () => Promise.resolve({ data: stored.data === null ? null : { data: stored.data }, error: stored.error }),
    upsert: written,
    insert: written,
  };
  return { getSupabaseAdmin: () => ({ from: () => chain }) };
});

import { secondsToNextPhase } from '@/lib/cache/pageCache';
import { revalidatePages } from '@/lib/cache/revalidate';
import { ingestRoundSnapshot, ingestSeasonSnapshot, PAGE_REFRESH_KEY, type IngestStats } from '@/lib/f1Ingest';

const race: CalendarRace = {
  round: '1',
  date: '2026-03-15',
  time: '15:00:00Z',
  Qualifying: { date: '2026-03-14', time: '15:00:00Z' },
};
const at = (iso: string) => Date.parse(iso);

describe('secondsToNextPhase', () => {
  it('keeps the upper bound when nothing changes soon', () => {
    expect(secondsToNextPhase([race], at('2026-03-01T00:00:00Z'), 7200)).toBe(7200);
    expect(secondsToNextPhase([], at('2026-03-01T00:00:00Z'), 7200)).toBe(7200);
    expect(secondsToNextPhase([race], at('2026-04-01T00:00:00Z'), 7200)).toBe(7200);
  });

  it('ends at a session start, a session end and the end of the post-race window', () => {
    expect(secondsToNextPhase([race], at('2026-03-14T14:50:00Z'), 7200)).toBe(600);
    expect(secondsToNextPhase([race], at('2026-03-14T16:20:00Z'), 7200)).toBe(600);
    expect(secondsToNextPhase([race], at('2026-03-15T18:50:00Z'), 7200)).toBe(600);
    expect(secondsToNextPhase([race], at('2026-03-18T18:50:00Z'), 7200)).toBe(600);
  });

  it('never goes below a minute', () => {
    expect(secondsToNextPhase([race], at('2026-03-15T14:59:59Z'), 7200)).toBe(60);
  });
});

describe('ingest change detection', () => {
  const stats = (): IngestStats => ({ upserted: 0, skipped: 0, errors: [] });
  beforeEach(() => {
    stored.data = null;
    stored.error = null;
  });

  it('does not count the same content in another key order', async () => {
    stored.data = { b: [{ y: 1, x: 2 }], a: 1 };
    const s = stats();
    await ingestSeasonSnapshot(2026, 'calendar', { a: 1, b: [{ x: 2, y: 1 }] }, 'jolpica', s);
    expect(s).toMatchObject({ upserted: 1, errors: [] });
    expect(s.changed ?? 0).toBe(0);
  });

  it('counts a row a page refresh wrote, although its content is already current', async () => {
    stored.data = { a: 1, [PAGE_REFRESH_KEY]: true };
    const s = stats();
    await ingestRoundSnapshot(2026, 1, 'results', { a: 1 }, 'jolpica', s);
    expect(s.changed).toBe(1);
  });

  it('counts different content, a new row and an unreadable row', async () => {
    const s = stats();
    stored.data = { a: 1 };
    await ingestRoundSnapshot(2026, 1, 'results', { a: 2 }, 'jolpica', s);
    stored.data = null;
    await ingestRoundSnapshot(2026, 1, 'results', { a: 2 }, 'jolpica', s);
    stored.error = { message: 'down' };
    await ingestRoundSnapshot(2026, 1, 'results', { a: 2 }, 'jolpica', s);
    expect(s.changed).toBe(3);
  });
});

describe('revalidatePages', () => {
  it('expires only the given tags and reports an empty list as nothing done', () => {
    expect(revalidatePages('t', [])).toBe(false);
    expect(revalidatePages('t', ['a', 'b'])).toBe(true);
    expect(revalidateTag.mock.calls).toEqual([['a', { expire: 0 }], ['b', { expire: 0 }]]);
  });
});
