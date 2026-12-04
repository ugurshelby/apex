-- race_stories — one row per (season, round, session): the extracted facts and
-- milestones of a finished session and, once written, its TR/EN narrative
-- (Faz 21.4). Built in-process by sync-f1 and the watchdog (lib/pulse/buildStory.ts);
-- pages read this table, never the narrator.
--
-- Re-generation: `facts_hash` is the SHA-256 of the canonical (sorted-key) facts JSON.
-- A changed hash replaces the row and drops the narrative; changed milestones refresh
-- in place; a result that turns final only sets `source_final`; a final row is never
-- overwritten by a provisional build. A repeated run is a no-op.
-- status: 'facts_only' = facts and milestones, no (valid) narrative yet;
--         'published'  = `narrative` holds the TR/EN text.
--
-- Access: public read; writes only through the service role (RLS bypass is
-- explicit through a policy as well, matching news_stories).
-- Re-runnable: create-if-not-exists, drop-and-create policies, idempotent grants.
-- Rollback: drop table public.race_stories; (nothing else depends on it; the rows are
-- derived from f1_snapshots and rebuilt by the next sync-f1 run).

create table if not exists public.race_stories (
  season       int         not null,
  round        int         not null,
  session      text        not null check (session in ('race', 'sprint', 'qualifying')),
  facts        jsonb       not null,
  facts_hash   text        not null,
  milestones   jsonb       not null default '[]'::jsonb,
  narrative    jsonb,
  status       text        not null check (status in ('facts_only', 'published')),
  source_final boolean     not null default false,
  generated_at timestamptz not null default now(),
  primary key (season, round, session),
  check (round > 0),
  check (status <> 'published' or narrative is not null)
);

alter table public.race_stories enable row level security;

drop policy if exists race_stories_public_read on public.race_stories;
create policy race_stories_public_read on public.race_stories
  for select to anon, authenticated using (true);

drop policy if exists race_stories_service_write on public.race_stories;
create policy race_stories_service_write on public.race_stories
  for all to service_role using (true) with check (true);

revoke all on public.race_stories from public, anon, authenticated;
grant select on public.race_stories to anon, authenticated;
grant select, insert, update, delete on public.race_stories to service_role;
