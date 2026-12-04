-- Public Storage bucket for deterministic race replay packs (Faz 32 / Contract S11).
--
-- Objects stored under this bucket:
--   index.json                     (short CDN cache, race index per season)
--   <packId>/manifest.json         (immutable, public client + server metadata)
--   <packId>/timing/<group>.json   (immutable, server frame builder inputs)
--   <packId>/motion-<nn>.bin       (immutable, binary 2 Hz APXM car motion chunks)
--
-- Security & RLS:
--   Public reads are served via Storage CDN (`public = true`).
--   No anon or authenticated insert/update/delete policy is added; only
--   `service_role` (server-side cron / build pipeline, which bypasses storage RLS)
--   may write or delete objects.
--
-- Rollback:
--   1. Remove all objects in bucket 'replay' via Supabase Storage API.
--   2. delete from storage.buckets where id = 'replay';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'replay',
  'replay',
  true,
  5242880,
  array['application/json', 'application/octet-stream']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
