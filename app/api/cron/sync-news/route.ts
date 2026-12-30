/**
 * Cron: sync-news
 *
 * RSS -> stories. Articles from every outlet are clustered by event; each
 * story is stored ONCE in `news_stories` with an original EN+TR brief, the
 * best reachable cover image and the list of source links.
 * - Auth: Authorization: Bearer ${CRON_SECRET} (legacy CRON_SECRET_KEY also accepted)
 * - Rewrite: free-tier AI (GEMINI_API_KEY / GROQ_API_KEY), only for new or
 *   changed stories, inside a time budget; the rest is picked up next run.
 * - Retention: 7 days (news_stories by published_at; legacy news_cache too).
 *
 * Response shape: { stories, merged, rewritten, pending, translatedFallback,
 *                   aiConfigured, deleted, errors, durationMs }
 */

import { NextRequest, NextResponse } from 'next/server';
import { CACHE_TAGS } from '@/lib/cache/pageCache';
import { revalidatePages } from '@/lib/cache/revalidate';
import { fetchRawNews } from '@/lib/news/aggregate';
import { buildStoryRows, changedStories, NEWS_RETENTION_MS } from '@/lib/news/stories';
import { isCronAuthorized, isCronTriggerAllowed } from '@/lib/cronAuth';
import { withCronRun } from '@/lib/cron/runRecord';
import { getSupabaseAdmin } from '@/lib/supabase';
import type { NewsStoryRow } from '@/types/database';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function authError(): NextResponse {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

const MIN_TRIGGER_INTERVAL_MS = 60_000;
/** Leave headroom under maxDuration for image probes + upsert. */
const WORK_BUDGET_MS = 200_000;
const UPSERT_BATCH_SIZE = 50;

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!(await isCronAuthorized(req))) return authError();
  if (!(await isCronTriggerAllowed('sync-news', MIN_TRIGGER_INTERVAL_MS))) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  return withCronRun('sync-news', async (ctx) => {
    const startedAt = Date.now();
    const errors: string[] = [];
    let deleted = 0;
    let stories = 0;
    let stats: Awaited<ReturnType<typeof buildStoryRows>>['stats'] | null = null;

    try {
    const db = getSupabaseAdmin();
    const cutoff = new Date(Date.now() - NEWS_RETENTION_MS).toISOString();

    // 1) Fetch RSS + load the stories already stored (within retention).
    const raw = await fetchRawNews();
    console.log(`[sync-news] fetched ${raw.length} articles in ${Date.now() - startedAt}ms`);
    const { data: existingRows, error: readError } = await db.from('news_stories')
      .select('*')
      .gte('published_at', cutoff);
    // Without the stored rows every story looks new: finished briefs would be overwritten and paid for again.
    if (readError) throw new Error(`stories read: ${readError.message}`);

    // 2) Cluster, pick images, rewrite what is new/changed.
    const built = await buildStoryRows(raw, existingRows as NewsStoryRow[], {
      deadlineMs: startedAt + WORK_BUDGET_MS,
    });
    stats = built.stats;
    console.log(`[sync-news] built ${built.rows.length} stories (rewritten ${stats.rewritten}) at ${Date.now() - startedAt}ms`);
    // Vertex use per run in the logs (9.2/9.7 cost check): the counter itself lives in the integration's Redis.
    const v = stats.vertex;
    console.log(`[sync-news] vertex calls=${v.calls} day=${v.dayCount ?? 'n/a'} tokens in=${v.promptTokens} out=${v.outputTokens}`);

    // 3) Upsert (batched).
    for (let i = 0; i < built.rows.length; i += UPSERT_BATCH_SIZE) {
      const batch = built.rows.slice(i, i + UPSERT_BATCH_SIZE);
      const { error } = await db.from('news_stories').upsert(batch, { onConflict: 'id' });
      if (error) errors.push(`stories upsert offset ${i}: ${error.message}`);
      else stories += batch.length;
    }

    // 4) 7-day retention (stories + the legacy raw table).
    const s = await db.from('news_stories').delete({ count: 'exact' }).lt('published_at', cutoff);
    if (s.error) errors.push(`stories retention: ${s.error.message}`);
    else deleted += s.count ?? 0;
    const c = await db.from('news_cache').delete({ count: 'exact' }).lt('published_at', cutoff);
    if (c.error) errors.push(`news_cache retention: ${c.error.message}`);
    else deleted += c.count ?? 0;

    // Show new or changed stories on the news list, the home wire and their own pages; nothing else is dropped.
    // Every run upserts the whole 7-day window, so only a real difference counts. Expired rows leave the list
    // with the next change or its time limit.
    const changedRows = changedStories(built.rows, existingRows as NewsStoryRow[]);
    const changed = changedRows.length;
    const revalidated =
      changed > 0
        ? revalidatePages('sync-news', [
            CACHE_TAGS.news,
            ...changedRows.map((r) => CACHE_TAGS.story(r.id)),
          ])
        : false;

    ctx.setErrorCount(errors.length);
    if (raw.length === 0 || (built.rows.length > 0 && stories === 0)) ctx.setOk(false);
    return NextResponse.json({
      stories,
      merged: stats.merged,
      rewritten: stats.rewritten,
      pending: stats.pending,
      splits: stats.splits,
      translatedFallback: stats.translatedFallback,
      aiConfigured: stats.aiConfigured,
      vertex: stats.vertex,
      deleted,
      changed,
      revalidated,
      errors,
      durationMs: Date.now() - startedAt,
    });
  } catch (err) {
    // Generic client-facing message; full detail goes to logs/Sentry (B-7).
    console.error('[cron sync-news] failed:', err);
    ctx.setErrorCount(errors.length + 1);
    return NextResponse.json(
      { error: 'Sync failed', stories, deleted, errors, durationMs: Date.now() - startedAt },
      { status: 500 },
    );
  }
  });
}

/** QStash schedules deliver via POST (empty body); same handler and auth as GET. */
export const POST = GET;
