# Apex — reference


Package name: `apex` [VERIFIED: `package.json`]. Product name used in the UI and docs: Apex [VERIFIED: `README.md`, `PRODUCT.md`, `messages/en.json`].

Evidence tags: **[VERIFIED]** means the command was run or the file was read. **[INFERRED]** means a conclusion from that evidence. **[UNVERIFIED]** means it could not be checked, with the reason.

---

## 1. Purpose and intended users (only what the repo states)

Last verified: 2026-10-05

The foundational purpose and vision of this project is defined in `docs/vision/apex-vision.md` (bu projenin temel amacı ve vizyonu `docs/vision/apex-vision.md` dökümanıdır; çalışmalar bu vizyon çerçevesinde yapılmalıdır).

Apex is an unofficial Formula 1 archive and live-data site. The README states that the season calendar, standings, driver and team profiles, circuits, news, and historical stories share one interface [VERIFIED: `README.md`].

`PRODUCT.md` states the users as Formula 1 followers who want to study season results and driver or team performance in depth on desktop, or check them quickly on mobile [VERIFIED: `PRODUCT.md`]. The same file states the purpose as an unofficial, copyright-safe, fast Formula 1 statistics and telemetry archive, with a calm, technical, authoritative brand, and WCAG 2.2 AA as the target [VERIFIED: `PRODUCT.md`].

An earlier root roadmap (retired 2026-10-06) stated a further goal: move the product from a portfolio demo to something thousands of users can rely on, with traceable licenses, measurable SEO, and predictable performance. The current launch target is the 2027 season.

The live URL named in the README is `https://apex-blond-alpha.vercel.app` (since 2026-12-27; the project moved from another Vercel account, where it was `https://apex-seven-vert.vercel.app`) [VERIFIED: `README.md`]. On 2026-10-01 the old URL returned HTTP 200, title `Apex - F1 Archive`, canonical `https://apex-seven-vert.vercel.app` [VERIFIED: `Invoke-WebRequest` to `/`].

No file in the repo states a business owner, a company, or a revenue model. Those are not inferred here.

---

## 2. Current state summary (what works, what is broken, what is half-built; measured, not described)

Last verified: 2026-10-08 (CI line: 2026-10-26; circuit telemetry row: 2026-10-28; glossary points, Faz 21/22.2 & Faz 25 live timing: 2026-12-01)

The web app is a working Next.js product, not a skeleton and not an idea with little code. `components/` contains 95+ `.ts`/`.tsx` files and `app/[locale]/` contains 22 `page.tsx` files [VERIFIED: file search].

### Measured as working on 2026-10-06 (gates re-measured 2026-10-08)

| Check | Result |
|---|---|
| Unit tests | `npx vitest run`: 59 test files, 514/514 passed (exit 0) [VERIFIED: 2026-10-08] |
| Lint | `npm run lint`: exit 0, 0 errors, 11 warnings (8 intentionally unused params of deprecated no-op helpers in `lib/assets/f1-icons.ts`, 3 in gitignored `scratch/`) [VERIFIED: 2026-10-08] |
| Typecheck | `npx tsc --noEmit`: exit 0, no diagnostics [VERIFIED: 2026-10-08] |
| Production build | `npm run build`: exit 0 (Next.js Turbopack). 50/50 static pages and dynamic routes compiled [VERIFIED: 2026-10-08] |
| Media coverage | `media_assets`: 233/246 resolved, 13 `missing` by design (7 circuits without a free photo, 6 disabled team logos) |
| Locale leaks | 20 live EN pages scanned for Turkish UI text on 2026-10-08: only `/circuits/spa` and `/circuits/monaco` leaked (elevation + lore panels); fixed in `35fd2f0`, plus the season chart title, driver/team photo labels and circuit HUD (`0e06b06`, `8dc5e9b`) [VERIFIED: curl scan before, local production build after] |
| Core Web Vitals (lab) | Lighthouse 13.5 (local Chrome, live site, mobile simulated 4G, 2026-10-08): home LCP 6.5–7.2 s, CLS ≤ 0.04, TBT ~300 ms, score 64–66; `/season/2026` LCP 3.6 s; `/grid` 5.2 s; `/drivers/norris` 4.5 s; `/circuits/spa` 3.4 s, CLS 0.115. Desktop home: LCP 1.7 s, score 91. Home LCP element is the hero circuit photo; removing unoptimized third-party home news thumbnails cut the page payload from 1,716 to ~650 KiB and LCP from 6.8–7.2 s to 5.6–5.8 s. |
| Live home | HTTP 200 [VERIFIED] |
| Live `sitemap.xml` | HTTP 200; first URL is the eight host, with `en` / `tr` / `x-default` alternates [VERIFIED] |
| Live `robots.txt` | HTTP 200; allows `/` and the legal paths; disallows `/api/` and `/api/cron/` [VERIFIED] |
| Live cron without a token | `GET /api/cron/sync-news`, `/sync-f1`, `/sync-radio`, `/notify-sessions` returned HTTP 401 [VERIFIED] |
| Database reachability from this machine | The build logged successful Supabase reads of `news_stories`, `stories`, `radio_moments`, and `f1_snapshots` for season 2026 [VERIFIED: build log] |
| Machinery | `/machinery` index and `/machinery/[id]` dossier routes; each car shows its licensed archive photo (`iconic:<id>`, server `getMediaBatch`) or, only when none exists, a minimal two-tone livery silhouette (`MachineryVisual` → `CarPlaceholder` → `F1CarSilhouette`) [VERIFIED: 2026-10-08] |
| Tech Glossary 2.0 | `PointsSystemPanel` (GP/Sprint/Art. 6.5 ladders, dynamic season ceiling simulator, F1DB points records, 6 scoring eras), `RegulationErasPanel` (1994–2026) and `TyreThermalWindows` (C1–C5) live in `/tech-glossary` [VERIFIED: 2026-12-01, Playwright 1440px/375px] |
| Race Pulse (Faz 21) & News Disclosure (Faz 22.2) | `race_stories` builder (`lib/pulse/buildStory.ts`), bilingual fact-guarded narrator (`lib/pulse/narrate.ts`), home weekend phase hero (`lib/home/weekendPhase.ts`, `RaceStoryHero.tsx`), round race story timeline + lap position SVG chart (`components/round/RaceStory.tsx`), `notify-sessions` watchdog (`lib/watch/raceStory.ts`), and AI rewrite disclosures on `/news` and `/media-sources` live in production [VERIFIED: 2026-12-01, live R22 Qatar GP row `published` in Supabase + Vercel `READY`] |
| Live Race Tracking (Faz 25) & Env Shielding (Faz 24.3) | Tiered live timing engine (`lib/live/{types,cadence,merge,trackStatus,store,engine,source,replay,view}.ts`) coordinating OpenF1 REST polling via L1 memory (<2s) + shared Upstash Redis (`apex:live:state:v2` EX 120, `apex:live:lock` SET NX PX 3500) under a 54/60 req/min budget cap; `/api/live-timing` serves `v:2` with `s-maxage=4, swr=10` (and exact legacy restricted payload on 401; `LIVE_SOURCE=replay` strictly disabled in production and isolated from Redis); UI ships full `LiveBoard` (round page) and compact Top-10 `LiveBoardCompact` (home hero) with 7 explicit states, glossary tyre chips, `aria-live` `TrackStatusBand`, FIA `RaceControlFeed`, and visibility-aware 5s polling; Zod-validated env modules (`lib/env.ts`, `lib/env.server.ts`) wired into `next.config.ts` and `instrumentation.ts` [VERIFIED: 2026-12-01, unit + 2h soak test + Playwright QA] |
| Replay Engine & Race Centre (Faz 32) | Deterministic replay pack builder & APXM binary motion codec (`lib/replay/{pack,motionCodec,track,mode,stateAt,index,store,builtinFixture}.ts`, `lib/replay/build/{cuts,assemble}.ts`, `lib/watch/replay.ts`), public `replay` Supabase Storage bucket (`20261202124112_replay_storage_bucket.sql`), `/api/live-timing?pack=&t=` immutable `v:3` frames (240 req/min) and `?pack=&chunk=` APXM binary chunks, React-free client store + 60 fps canvas (`lib/replay/client/*`, `components/race/*`), Race Centre routes `/live` (ISR 60s, ranked #1 in nav) and `/live/[year]/[round]` (ISR 300s), viewport-deferred `EmbeddedReplay` on `/circuits/[id]` and `/season/[year]/round/[n]`, and `CompactRaceModule` (4× loop + WCAG 2.2.2 pause) on Home [VERIFIED: 2026-12-02, unit + Chromium 1440px/375px QA] |
| Circuits & Telemetry | Topography elevation profiles and curated lore cards live in `/circuits/[id]` [VERIFIED: 2026-10-06]. Since 2026-10-28 (13.4) every current-calendar circuit also shows its measured pole lap from `data/circuits/telemetry/<id>.json` (OpenF1, CC BY-NC-SA 4.0, built by `scripts/build-circuit-telemetry.ts`, read by `getCircuitTelemetry`): `TelemetryTrace` (sector-coloured outline, focusable slow-point pins), `SpeedProfile` (speed by distance, gear/throttle/brake strips), `TelemetryStats` (stored figures + source line); the elevation card shows measured throttle and gear values when the file exists [VERIFIED: 2026-10-28, local `/tr/circuits/monza`] |
| Season & Grid Dynamics | `SeasonProgressionChart`, `GridDeltaBadge`, and `TeammateHeadToHead` live in season and grid [VERIFIED: 2026-10-06] |

### Season history (added 2026-10-02)

- Driver, team, season and grid pages are selectable by season for 1950 onward (`?season=`), with era colours, career-to-date, driver team journey and a team DNA section. Measured on the dev server: 377 pages (all 187 teams, 170 drivers, 20 seasons) and all 22 current drivers and 11 current teams answered HTTP 200 with no `undefined`/`NaN`/`null` text. Colours in `data/history/liveries.ts` (67 curated teams) are editorial approximations, owner review open; other teams use national racing colours.

### Broken or wrong relative to the code and the live host

- Local `npm run build` warns twice that `metadataBase` is not set and resolves to `http://localhost:3000` [VERIFIED: build logs]. Cause is not a missing `NEXT_PUBLIC_SITE_URL`: a build run on 2026-10-02 with `NEXT_PUBLIC_SITE_URL` set to the live host printed the same two warnings. In a production build `getSiteUrl()` already falls back to `PROD_SITE_URL`, and every page under `app/[locale]` inherits `metadataBase` from `app/[locale]/layout.tsx`. The only code outside that layout is `app/not-found.tsx` and `app/global-error.tsx` (plus the file-based `app/opengraph-image.tsx`), so the two warnings most likely come from those two prerendered pages [INFERRED, not isolated]. Effect: only their generated `og:image` meta can point at localhost; the live canonical for real pages is unaffected [VERIFIED: homepage HTML]. No workaround was added. `NEXT_PUBLIC_SITE_URL` is already named in `.env.example` (empty). Note: in `next dev` an unknown URL 500s with "not-found.tsx doesn't have a root layout" (same file, dev only; the live site returns 404 for unknown URLs [VERIFIED: `curl`]).
- Sentry source-map upload during this build was skipped. The CLI reported `Project not found` for the org and project then hardcoded in `next.config.ts`. Since 2026-11-05 both come from `SENTRY_ORG` / `SENTRY_PROJECT`, and upload runs only when they, `SENTRY_AUTH_TOKEN` and `SENTRY_UPLOAD_SOURCE_MAPS=true` are set [VERIFIED: `next.config.ts`]. Whether production Sentry receives events was not checked.
- The single `/about` page (and `/media-sources`) reads its pre-launch contact address from `CONTACT_EMAIL` in `lib/legal-mail.tsx` [VERIFIED: `app/[locale]/(legal)/about/page.tsx`]. The retired `/disclaimer`, `/privacy`, `/terms`, and `/dmca` routes permanently redirect (`308`) to `/about` across both locales (`lib/legal/redirects.ts`).
- Analytics consent (done 2026-10-02, updated 2026-12-02): `@vercel/analytics` and `@vercel/speed-insights` are mounted only after the visitor presses Accept (`components/consent/AnalyticsConsent.tsx`, logic in `lib/consent.ts`, choice in `localStorage` key `apex-analytics-consent`, footer link reopens it, details link points to `/about#privacy`). Privacy disclosures live in `/about#privacy` (`messages` `legal.about.s5*`).

### Half-built, or stated as open while the code has moved on

- The plan previously had unchecked items: tablet breakpoint (WEB-UI.4), season layout (WEB-UI.5), list template (WEB-UI.6), and detail template (WEB-UI.7) were measured in Chromium on 2026-10-05 and marked verified (0 overflow across 375/768/1280px). Lighthouse (WEB-UI.8), permanent 2026 Jolpica snapshot fill, live-race end-to-end check, i18n phase-6 QA, and mobile store release stay open.
- Playwright is a devDependency and is used for headless browser audits [VERIFIED: 2026-10-05 audit].
- `mobile/` exists on disk (Expo ~56, React Native 0.85.3) and is gitignored. `git ls-files mobile` returned 0 tracked files [VERIFIED]. It is not part of the git tree that `main` deploys. Mobile scripts were not run.
- `.github/workflows/ci.yml` runs `npm ci`, `npm audit --omit=dev --audit-level=high`, lint, `npm run typecheck`, `npm test`, `npm run build`, plus a separate Semgrep job, on pull requests to `main` and on pushes to `main` and `wip/**`, on the Node in `.nvmrc` (24). Green on `wip/deps-2026-10` (run 40324388109, 2026-10-26: 75 files, 758 tests). `.github/workflows/security-audit.yml` runs the same production audit weekly (Monday 06:00 UTC) and on dispatch. The other three workflows only call cron endpoints.
- Node: this machine is v22.18.0. `package.json` `engines` and `.nvmrc` say 24. GitHub Actions `sync-f1-race-aware.yml` uses Node 22 [VERIFIED]. Tests and the build passed on Node 22 anyway.


---

## 3. Architecture (stack, structure, data flow, directory map)

Last verified: 2026-10-02 (home page path: 2026-10-12; stack versions: 2026-10-26; `app/api/` row: 2026-10-28)

### Stack

[VERIFIED: `package.json`, `next.config.ts`, `i18n/routing.ts`, `README.md`]

| Layer | What is in the repo |
|---|---|
| Web | Next.js 16.4.2 App Router, React 19.2.4, TypeScript 5 (`strict: true` in `tsconfig.json`) |
| UI | Tailwind CSS 4, Framer Motion 12 |
| i18n | `next-intl` 4. Locales `en` (no prefix) and `tr` (`/tr/...`) via `i18n/routing.ts`. Locale proxy is `proxy.ts` (Next.js 16 proxy convention, not `middleware.ts`) |
| Data | Supabase PostgreSQL through `@supabase/supabase-js`. Anon client for reads, service-role client for writes [VERIFIED: `lib/supabase.ts`] |
| Host | Documented as Vercel. `vercel.json` sets `framework: nextjs` and three daily crons |
| External data | Jolpica (`https://api.jolpi.ca/ergast/f1`), F1DB seed, OpenF1, Open-Meteo, RSS, MyMemory, Groq, Gemini [VERIFIED: source files named in section 4] |
| Observe | `@sentry/nextjs`, Vercel Analytics, Speed Insights |
| Limit | `@upstash/ratelimit` and `@upstash/redis`, with an in-memory fallback [VERIFIED: `lib/rateLimit.ts`, `lib/cronAuth.ts`] |
| Test | Vitest. Playwright is installed and unused |

There is no Supabase Auth usage. A search for `signIn`, `getUser(`, and `supabase.auth` in `*.ts`/`*.tsx` found nothing [VERIFIED].

### Data flow

```
Jolpica / F1DB / OpenF1 / RSS / Open-Meteo / Groq / Gemini / MyMemory
        │  cron only (service role) — not from the browser
        ▼
Supabase tables (RLS: public read where intended, service role writes)
        │  lib/data/* in React Server Components
        ▼
app/[locale]/**/page.tsx  →  components/*
        │
        ▼
Public JSON routes under app/api/*  (rate-limited, snapshot-first where noted)
```

[VERIFIED: `README.md` architecture block, `lib/data/f1.ts` usage from pages, cron route imports, `app/[locale]/(home)/page.tsx` imports `getLatestNews` rather than a live RSS call.]

Rules that the code and the engineering standard both state:

- Historical seasons are read from the database. The current season can fall through to Jolpica when the snapshot is stale or content-invalid [VERIFIED: `docs/reference/muhendislik-dersleri.md` describes this; `tests/f1-read-fallback.test.ts` passed, which covers that read order].
- News pages read `news_stories`, not the visitor’s browser calling RSS [VERIFIED: `docs/vision/technical.md` “Haber hikâyeleri” section; home page imports `getLatestNews`].

### Directory map

Paths below were confirmed by file search or `Test-Path` on 2026-10-06.

| Path | Role |
|---|---|
| `app/[locale]/` | Pages: home, live, live/[year]/[round], season, season year, round, drivers, teams, grid, circuits, machinery, news, news id, anthology, glossary, about, media-sources |
| `app/api/` | 7 active route handlers (cleaned 2026-12-04): four crons (`sync-news`, `sync-f1`, `sync-media`, `notify-sessions` watchdog), `f1-season`, `live-timing` (live v2 + replay v3 frames/motion), and `media`. Unused mobile/radio routes (`sync-radio`, `push/register`, `circuits/[id]`, `drivers/*/career`, `teams/*/career`, `season/*`) and `expo-server-sdk` were removed on 2026-12-04; `/api/news` was removed on 2026-10-28 |
| `app/sitemap.ts`, `app/robots.ts` | Crawl surface |
| `components/` | UI. 89 modules: layout, home, season, news, profile, anthology, glossary, legal, media |
| `lib/` | `data/`, `f1/`, `news/`, `api/`, `security/csp.ts`, `seo.ts`, `cronAuth.ts`, `rateLimit.ts`, `supabase.ts`, `f1Calendar.ts`, `f1Ingest.ts` |
| `data/` | Editorial content: drivers, teams, stories, glossary, circuit facts |
| `data/history/` | F1 history index generated from F1DB (CC BY 4.0): `constructor-index.json`, `constructors.json`, `drivers.json`, `seasons.json`, `meta.json`; editorial `liveries.ts`, `team-dna.ts` |
| `config/team-colors.ts` | Team color tokens |
| `i18n/`, `messages/en.json`, `messages/tr.json` | Locale routing and UI strings |
| `supabase/migrations/` | 8 SQL migrations. `supabase/config.toml` exists |
| `scripts/` | `seed-f1-history.ts`, `seed-stories.ts`, `sync-f1-scheduled.ts`, `verify-seed-coverage.ts`, `dedupe-f1-snapshots.ts` |
| `tests/` | 22 Vitest files. `vitest.config.ts` includes only `tests/**/*.test.ts` |
| `public/` | Client runtime assets: `brand/` (logos), `circuits/` (25 SVGs), `tyres/` (11 SVGs), `glossary-icons/` (20 webp), `stories/` (56 PNGs in 17 story folders; source records: `data/stories/image-credits.ts`, owner worklist: `docs/reference/hikaye-gorselleri-kaynak-listesi.md`). Cleaned of duplicate or unreferenced assets [VERIFIED: 2026-10-06] |
| `assets/` | Build-time datasets and source assets: `brand/`, `data/`, `f1-circuits/`, `raw-glossary-icons/`, `scripts/`, `icons/` |
| `stories-images/` | Retired on 2026-10-06 (100% duplicate of `public/stories/`; backed up to `backup/pre-asset-cleanup-20261006` and removed from git) |
| `.github/workflows/` | `sync-f1-race-aware.yml`, `sync-news.yml`, `notify-sessions.yml`, `sync-media.yml` |
| `mobile/` | Expo app on disk only. Gitignored. Not in git |
| `docs/`, `logs/`, `design/` | Documentation and a separate design folder |
| `railway/`, `pre-plans/` | Not on disk [VERIFIED: `Test-Path`]. Older docs still mention them |

`next.config.ts` sets security headers (CSP from `lib/security/csp.ts`, HSTS, frame, referrer, permissions), `poweredByHeader: false`, a permanent redirect from `/radio` to `/anthology`, empty `images.remotePatterns`, and preview-only `X-Robots-Tag: noindex` when `VERCEL_ENV=preview` [VERIFIED: file]. `proxy.ts` sets the same preview robots header on page requests.

---

## 4. Data and infrastructure (DB, schema, migrations, external APIs, cron jobs, deployment, branch and deploy triggers)

Last verified: 2026-10-08 (OpenF1 row: 2026-10-11; QStash scheduler: 2026-10-12)

### Tables

Initial migration `supabase/migrations/20260603000001_initial_schema.sql` creates `stories`, `radio_moments`, `circuits`, `f1_snapshots`, `news_cache`, enables RLS, grants `SELECT` to `anon` and `authenticated`, and grants writes to `service_role` [VERIFIED].

Later migrations [VERIFIED: each file]:

| File | Change |
|---|---|
| `20260606000001_partial_unique_index.sql` | Partial unique index on `f1_snapshots (season, type) WHERE round IS NULL` |
| `20260625000001_push_subscriptions.sql` | `push_subscriptions`. RLS on. `REVOKE ALL` from `anon` and `authenticated` |
| `20260714000001_notified_sessions.sql` | `notified_sessions` dedupe for push. Same revoke |
| `20260929000001_pitstops_snapshot_type.sql` | Adds `pitstops` to the `f1_snapshots.type` check |
| `20261103105331_race_events_snapshot_types.sql` | Adds `race_control` and `lap_positions` to the `f1_snapshots.type` check |
| `20260929000002_circuit_weather.sql` | `circuit_weather`. Public read. Comment says only the upcoming or current race is kept |
| `20260929000003_news_cache_tr.sql` | `news_cache.title_tr`, `description_tr` |
| `20260929000004_news_stories.sql` | `news_stories`. Public read. Service-role write. 7-day retention is described in the SQL comment |
| `20261006000001_media_assets.sql` | `media_assets` + `media_sync_state`, RLS (anon reads only `resolved` and not `rejected` rows), column-level `GRANT` (diagnostic columns private), public `media` Storage bucket. **Applied live 2026-10-06** (history row registered with the repo version). See `docs/reference/media-sistemi.md` |
| `20261006000002_push_service_role_grants.sql` | Grants `service_role` SELECT/INSERT/UPDATE/DELETE on `push_subscriptions` and `notified_sessions` (the live DB has none: measured 2026-10-06 with `has_table_privilege`), re-asserts the `anon`/`authenticated` revoke, sets `set_updated_at()` `search_path = ''` (security advisor). **Applied live 2026-10-06** (verified: `service_role` full on both tables, anon 401, advisor warning gone) |

Live vs local comparison (Postgres 17): applied migrations match the repo; tables, columns, CHECK constraints, indexes, RLS policies, and `anon`/`authenticated`/`service_role` grants match the migrations across all public tables. Security advisor shows only intended `rls_enabled_no_policy` notices on service-only tables (`push_subscriptions`, `notified_sessions`). `f1_snapshots` holds full 1950–2025 `f1db` history plus live `jolpica` snapshots for the active season.

`f1_snapshots` stores Ergast-shaped JSON. Season-level rows use `round IS NULL`. Allowed `source` values in the initial check are `f1db`, `jolpica`, `openf1` [VERIFIED: initial SQL].

Whether the remote migration history matches these eight files one-for-one was not checked. `npx supabase migration list` was not run [UNVERIFIED: no remote migration diff]. The build did read `news_stories` and `f1_snapshots`, so those objects exist in the database this environment uses [VERIFIED: build log].

### External APIs

| Source | Where it is used | Notes in code |
|---|---|---|
| Jolpica / Ergast | `lib/f1/sources/jolpica.ts`, `app/api/f1-season/route.ts`, `scripts/sync-f1-scheduled.ts` | Proxy path is a whitelist regex. Host is hardcoded. Snapshot is returned before a live call [VERIFIED: `app/api/f1-season/route.ts`] |
| F1DB | `lib/f1/sources/f1db.ts`, `npm run seed:f1db`, and `scripts/build-f1-history-index.ts` (committed history index). **License CC BY 4.0: attribution is shown in the footer** | Historical seed. Local index is `v2026.16.0` (updated 2026-10-05); upstream release is `v2026.16.0` (published 2026-10-04) [VERIFIED: local build + GitHub API] |
| OpenF1 | `lib/f1/sources/openf1.ts`, `app/api/live-timing/route.ts`, `sync-radio` | 3 requests/second shared rate budget. Live route uses 5s edge cache, an in-memory stampede guard, and an 8s timeout. **While a session is live, OpenF1 answers unauthenticated requests with 401.** The adapter maps 401 to `OpenF1RestrictedError` (`lib/f1/sources/openf1Errors.ts`), `live-timing` responds 200 `{live:true, restricted:true, rows:[]}` (`s-maxage=60`, memoised 60s per instance), and `sync-radio` defers cleanly. Optional auth (`OPENF1_USERNAME` + `OPENF1_PASSWORD`) acquires a bearer token from `POST /token` and refreshes proactively before expiry. Post-race: `sync-f1` writes provisional `results`, `qualifying`, `sprint`, and standings (`lib/f1/provisionalSync.ts`, `MRData.apexProvisional: true`) plus `race_control` and `lap_positions` (`lib/f1/raceEventsSync.ts`) until official Jolpica snapshots settle. |
| Open-Meteo | circuit weather cron path described in `20260929000002_circuit_weather.sql` | Page reads are documented as DB-only |
| RSS | `lib/news/aggregate.ts`, `sync-news` | Clustered into `news_stories` |
| Groq, then Gemini | `lib/news/rewrite.ts` | Default models `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, then `gemini-3.5-flash-lite`, `gemini-3.8-flash`. Overridable by `GROQ_NEWS_MODELS` and `GEMINI_NEWS_MODELS` |
| MyMemory | `lib/news/translate.ts` (named in the news_cache TR migration) | No API key. Free quota |
| Expo push | `app/api/push/register/route.ts`, `lib/push/sendExpoPush.ts` | Token must pass `Expo.isExpoPushToken` |

### Cron and schedules

`vercel.json` [VERIFIED]:

| Path | Schedule |
|---|---|
| `/api/cron/sync-news` | `0 6 * * *` |
| `/api/cron/sync-f1?scope=season` | `0 7 * * *` |

*(Removed 2026-12-04: `/api/cron/sync-radio` and Expo push notifications `push/register` + `expo-server-sdk`.)*

`notify-sessions` is not in `vercel.json`.

GitHub Actions [VERIFIED: the three YAML files]:

| Workflow | Schedule | What it does |
|---|---|---|
| `sync-f1-race-aware.yml` | hourly, plus `workflow_dispatch` | `npx tsx@4.22.4 scripts/sync-f1-scheduled.ts` (no `npm ci` since 2026-10-01), which calls `sync-f1?scope=live` only when a session window is due |
| `sync-news.yml` | minute 7 of every hour, plus dispatch | `curl` to `/api/cron/sync-news` with Bearer `CRON_SECRET_KEY`, 420s max |
| `sync-media.yml` | minute 17 of every hour, plus dispatch | `curl` to `/api/cron/sync-media` with Bearer `CRON_SECRET_KEY`, 320s max. The route answers 200 `skipped` until the media migration is applied. Not in `vercel.json` because Hobby crons run once a day [VERIFIED: workflow and route files; not yet run in GitHub Actions] |
| `notify-sessions.yml` | every 10 minutes, plus dispatch | `curl` to `/api/cron/notify-sessions` |

All five cron routes (`sync-media` added 2026-10-06) call `isCronAuthorized` [VERIFIED: grep of `app/api/**/route.ts`]. On 2026-10-05, the four routes that existed then (`sync-news`, `sync-f1`, `sync-radio`, `notify-sessions`) returned HTTP 401 when accessed without authorization [VERIFIED: live curl]. `maxDuration` is 300s for sync-f1, sync-news, and sync-radio, and 60s for notify-sessions [VERIFIED: those files]. GitHub Actions runs on 2026-10-05 completed successfully for notify-sessions, sync-f1 race-aware, and sync-news [VERIFIED: `gh run list`].

`notify-sessions` dedupe (2026-10-08): the route reads subscribers first (a failed read returns 500 and claims nothing, so the next run inside the ±5 min window retries), then claims each due session by inserting its `notified_sessions` row and only sends after a successful claim. A unique violation (`23505`) means an earlier or overlapping caller already sent it (`deduped`); any other insert error skips the send and makes the run return 500 with the session in `failed` (no silent re-send every run). Response fields: `sessionsChecked`, `claimed`, `deduped`, `notified` (accepted Expo tickets only), `failed` [VERIFIED: `app/api/cron/notify-sessions/route.ts`, `tests/notify-sessions-route.test.ts` 7 tests].

**Measured 2026-10-07 (`gh run list`, `schedule` events): GitHub does not honour these schedules.** `notify-sessions` (nominal every 10 min) ran with a median gap of 308 min (min 142, max 562; ~5 runs/day instead of 144); `sync-news` and `sync-media` (nominal hourly) ~5 runs/day with median gaps of 327 and 249 min; `sync-f1-race-aware` (nominal hourly) ~5 runs/day, longest gap 9.4 h. GitHub runs scheduled workflows best-effort and delays or drops them on low-activity repositories. Consequences: the 30-minute push window of `notify-sessions` cannot be hit reliably, and `sync-f1-scheduled.ts` used to look back only 65 minutes (now 12 h, 2026-10-07) so most due windows were missed. A reliable external scheduler was added later (QStash, below) [VERIFIED: `gh run list` gap statistics, `scripts/sync-f1-scheduled.ts`, simulated due-check].

**Why GitHub does this (researched 2026-10-07).** GitHub's own docs say scheduled events can be delayed during periods of high load, that load is highest at the start of every hour, and that queued jobs may be dropped under sufficient load; delivery is best-effort, not a timer. Our crons are valid (5-minute minimum respected, none on minute 0) and the repo is public, so this is a platform limit, not a bug in our workflows. The mistake was architectural: time-critical jobs (push 30 minutes before a session, results 2.5 hours after the flag) were put on a best-effort trigger. [VERIFIED: `gh run list` gaps, workflow files; docs wording via web search, not re-read on the GitHub docs site in this pass]

**Primary scheduler: Upstash QStash (live since 2026-10-12, EU region).** `lib/cron/qstashSchedules.ts` defines four schedules, `scripts/qstash-sync.ts` (`npm run qstash:sync`) creates or updates them idempotently (fixed `Upstash-Schedule-Id`), and since 2026-10-11 the routes accept QStash's own request signature: `isCronAuthorized` (now async) passes either the Bearer cron secret (Vercel Cron, GitHub Actions) or a valid `Upstash-Signature` HS256 JWT checked with `QSTASH_CURRENT_SIGNING_KEY` / `QSTASH_NEXT_SIGNING_KEY` (issuer `Upstash`, exp/nbf ±30 s, `sub` path must equal the route path, body hash) [VERIFIED: `tests/cronAuth.test.ts`]. Schedules therefore forward no secret (a forwarded Bearer stays optional):

| Schedule id | Route | Cron (UTC) | Runs/day | Retries |
|---|---|---|---|---|
| `apex-notify-sessions` | `/api/cron/notify-sessions` | `*/30 * * * *` | 48 | 0 |
| `apex-sync-f1` | `/api/cron/sync-f1` (auto scope: live on a race weekend, season otherwise) | `*/30 * * * *` | 48 | 1 |
| `apex-sync-news` | `/api/cron/sync-news` | `11 */3 * * *` | 8 | 1 |
| `apex-sync-media` | `/api/cron/sync-media` | `41 */6 * * *` | 4 | 1 |

**Schedule sync (`qstash:sync`).** Cron routes export `POST = GET` (same handler, same auth, empty body) so QStash schedules work identically over GET or POST. `npm run qstash:sync -- --prune` applies the four managed `apex-*` schedules defined in `lib/cron/qstashSchedules.ts` (`sync-f1` `*/30`, `sync-news` every 3 h, `sync-media` every 6 h, `notify-sessions` `*/30`; worst-case 168 messages/day within the 1,000/day free quota) and removes any legacy auto-generated `scd_*` duplicates targeting the same routes (`lib/cron/qstashPrune.ts`, `tests/qstash-prune.test.ts`). Manual CI sync lives in `.github/workflows/qstash-sync.yml` (`QSTASH_TOKEN` secret; optional `QSTASH_URL` and `SITE_URL` variables).

Free-plan limits (Upstash pricing page, checked 2026-10-07): 1,000 messages/day, 10 active schedules, 15 minutes max HTTP response duration; each delivery attempt including each retry counts as a message, and the limits are soft (short spikes are not blocked, sustained overage may return 429). Our load: **108 messages on a normal day, 168 worst case (every run fails and retries), 4 of 10 schedules**. `tests/qstash-schedules.test.ts` fails if the worst case exceeds 60% of the quota, if a schedule points at a route that does not exist or lacks `isCronAuthorized`, or if a timeout does not fit the route's `maxDuration`. The routes' 60-second trigger throttle (`isCronTriggerAllowed`) still applies. The GitHub `schedule` triggers stay as a harmless fallback until QStash is verified; then they are removed (workflows keep `workflow_dispatch`) so two callers cannot overlap.

The YAML comments say Vercel Hobby allows one cron run per day, which is why the finer jobs moved to GitHub Actions [VERIFIED: workflow comments]. The actual Vercel plan on the current account was not opened [UNVERIFIED: no Vercel dashboard access in this pass].

Daily Vercel runs and the hourly GitHub runs both hit `sync-news` and `sync-f1`. The news route comment says a 60-second minimum interval and idempotent rewrites [VERIFIED: `sync-news.yml` header]. They can still double the provider cost once a day.

**Page cache (2026-12-27, after the Vercel Hobby CPU and ISR-write limits were exceeded).** Pages are rebuilt when their data changes, not on short timers. `lib/cache/pageCache.ts` tags current-season, news and story pages and ends a page's lifetime at the next session boundary; `sync-f1`, `sync-news`, `sync-media` and the story watchdog drop only those tags (`lib/cache/revalidate.ts`). `sync-f1` compares each fetched payload with the stored row and drops nothing when the content is the same; a row first renewed by a page view carries a `pageRefreshed` marker until `sync-f1` has stored it and dropped the pages; its daily `scope=season` run drops the current season once regardless. Archive pages live 30 days, and a page built after a failed or stale read lives 10 minutes. Links do not prefetch by default (`i18n/routing.ts`), only the message namespaces client components use are sent to the browser (`lib/i18n/clientMessages.ts`), all-time driver and team pages are not in the sitemap, and `robots.txt` disallows `?season=` variants.

`sync-f1` is idempotent per snapshot: a `source='jolpica'` row fetched at least 24h after its due window (`SNAPSHOT_SETTLE_AFTER_MS`) is treated as settled and skipped unless `?force=1` is passed. Results and pit stops are gated separately, and a postponed race un-settles itself when its due window moves. The read path uses stale-while-revalidate: a stale current-season DB row younger than `MAX_SERVE_STALE_MS` (3 days) is served immediately and refreshed asynchronously via `after()` (`lib/data/snapshotRefresh.ts`, skipped during `next build`). A missing, invalid, or expired row falls through live to the Jolpica proxy. Standings refresh exclusively through the scheduled cron so leader-change notifications remain reliable (`lib/data/f1.ts`, `lib/data/snapshotRefresh.ts`).

### Deployment and branches

- Current shipping branch is `main`, even with `origin/main` [VERIFIED: `git status` at the start of this analysis].
- No workflow deploys the site; `ci.yml` only checks (pull requests, pushes to `main` and `wip/**`) [VERIFIED 2026-10-26].
- Docs say Vercel deploys the web app [VERIFIED: `README.md`]. The git event that triggers that deploy was not read from a Vercel project setting [UNVERIFIED].
- `railway/` was removed. The 2026-09-29 log says the Railway cron was never deployed and was replaced by GitHub Actions [VERIFIED: log plus `Test-Path railway` is false].

---

## 5. Security, secrets and cost exposure (env handling, .gitignore coverage, auth, abuse and quota risks)

Last verified: 2026-10-02 (abuse and quota, `live-timing` bullet: 2026-10-11, after the fix; public-route list: 2026-10-28, `/api/news` removed)

### Env handling

`.gitignore` ignores `.env*` and un-ignores `.env.example`. `git ls-files` shows only `.env.example` tracked. `git check-ignore` matches `.env.local`, `.env.local.append`, and `.env.sentry-build-plugin` [VERIFIED].

Names only. No values are recorded here.

`.env.example` keys: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `CRON_SECRET_KEY`, `GEMINI_API_KEY`, `NEXT_PUBLIC_SITE_URL`.

`.env.local` keys present: `CRON_SECRET_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VERCEL_OIDC_TOKEN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `REDIS_URL`, `GROQ_API_KEY`, `GEMINI_API_KEY`.

`.env.local.append` keys: `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`, `CRON_SECRET_KEY`.

`.env.sentry-build-plugin` key: `SENTRY_AUTH_TOKEN`.

Next.js does not load `.env.local.append` by default [INFERRED: Next env file names; the append file is separate]. Sentry DSN names are not in `.env.local`.

Until 2026-10-01 these names were read in code but missing from `.env.example`; they were added with empty values [VERIFIED: `lib/news/rewrite.ts`, `lib/cronAuth.ts`, `lib/rateLimit.ts`, `sentry.*.config.ts`, `instrumentation-client.ts`, `next.config.ts`, `scripts/sync-f1-scheduled.ts`]: `GROQ_API_KEY`, `GROQ_NEWS_MODELS`, `GEMINI_NEWS_MODELS`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_UPLOAD_SOURCE_MAPS`, `SITE_URL`.

`REDIS_URL` is in `.env.local` and is not referenced under `lib/` [VERIFIED: search]. It looks unused.

`CRON_SECRET` is the name Vercel injects. `CRON_SECRET_KEY` is the legacy alias. `isCronAuthorized` accepts either, compares with `timingSafeEqual`, and fails closed when neither is set [VERIFIED: `lib/cronAuth.ts`]. The live unauthenticated call returned 401, so production has some secret configured [VERIFIED]. Which of the two names is set in the Vercel project was not opened [UNVERIFIED].

The 2026-10-01 log says `NEXT_PUBLIC_SITE_URL` on Vercel, and the GitHub Actions secret/variable, were still pending after the move to the eight host [VERIFIED: `logs/2026-10-01.md`]. This pass did not re-check GitHub Actions run history or the Vercel env screen [UNVERIFIED]. The live canonical is already the eight host, so a missing `NEXT_PUBLIC_SITE_URL` is not currently breaking the public canonical [VERIFIED: HTML]. `VERCEL_URL` can explain that without the explicit variable [INFERRED: `getSiteUrl` order].

### Auth

There are no user accounts. Public data is world-readable by RLS design: published stories and radio moments, all circuits, all `f1_snapshots`, all `news_cache`, all `news_stories`, all `circuit_weather` [VERIFIED: SQL]. `push_subscriptions` and `notified_sessions` are revoked from `anon` [VERIFIED: SQL].

Cron writes use the service role on the server [VERIFIED: `lib/supabase.ts` comments and cron imports].

### Abuse and quota

- Public JSON routes call `rateLimit` or `applyRateLimit`: season, careers, circuits, live-timing (30/min), push register (10/min) [VERIFIED: grep and the two route files read]. If Upstash env is absent, the limit is per server instance only [VERIFIED: `lib/rateLimit.ts`]. Local `.env.local` has the Upstash names. Production presence was not confirmed in this pass, and the 2026-09-28 log already said it could not be confirmed [VERIFIED: log]. [UNVERIFIED] for the current eight project.
- Cron routes have a trigger lock. With Upstash it is a distributed SET NX. Without it, the lock is in-memory [VERIFIED: `lib/cronAuth.ts`]. A leaked cron secret can still start a 300s function on every instance if the distributed lock is absent [INFERRED: from that fallback].
- `f1-season` cannot be turned into an open proxy: the only user input is `path`, matched to a whitelist, appended to a fixed Jolpica host [VERIFIED: route].
- `live-timing` can still spend OpenF1 quota on a cache miss. The code treats a fan-out as the failure mode it already fixed once [VERIFIED: route comments and `logs/2026-09-28.md`]. Failure paths are bounded since 2026-10-11: the live-session lock is a cached 200 `restricted` state (edge `s-maxage=60`, 60 s memo, at most one upstream check per minute per instance), any other failure with nothing cached is memoised 15 s (502 + `Retry-After: 15`, no upstream call), and the client tracker slows to 60 s while restricted and backs off 24/48/96/120 s on failures (`lib/home/livePoll.ts`) [VERIFIED: `tests/live-timing-route.test.ts` 14 tests, `tests/live-poll.test.ts`]. Not yet observed in a real locked session (next: R18, 2026-10-25).
- News rewrite runs on the hourly GitHub cron and can call Groq and Gemini for up to 300s [VERIFIED: `maxDuration` and `sync-news.yml`]. The 2026-10-01 log records one real run of about 200s, 94 stories, 51 original EN+TR rewrites [VERIFIED: log text; this pass did not repeat the cron].
- `sync-f1-race-aware.yml` no longer runs `npm ci`: the due-check was run in a copy with no `node_modules` and printed its skip line (2026-10-01). It still wakes hourly; only the install was removed. Not run in GitHub Actions itself.
- Analytics and Speed Insights are now opt-in (see section 2); no vendor call happens before Accept.
- Sentry `tracesSampleRate` is 1.0 in development and 0.1 otherwise [VERIFIED: `sentry.server.config.ts`]. Upload of source maps is gated on `SENTRY_UPLOAD_SOURCE_MAPS=true` plus a token [VERIFIED: `next.config.ts`]. This build tried an upload and the project was not found.

Placeholder legal mailboxes mean a privacy or DMCA request sent from the site goes nowhere [INFERRED: `.example` addresses in the page source].

---

## 6. Quality gates (tests, lint, build, typecheck: what exists, what actually passes)

Last verified: 2026-10-01 (current numbers: section 2, 2026-10-08; versions and CI row: 2026-10-26; typecheck, lint and Semgrep rows: 2026-11-05)

| Gate | Exists | This run (2026-10-01, Node v22.18.0, npm 10.9.3, `node_modules` already present) |
|---|---|---|
| `npm test` | Yes. Vitest 5, node environment, 30s timeout, `tests/**/*.test.ts` | Pass. 178/178 |
| `npm run typecheck` (`tsc --noEmit`) | Yes since 2026-11-05. `tsconfig.json` has `strict` and `noEmit` | Pass. Exit 0 [VERIFIED: 2026-11-05] |
| `npm run lint` | `eslint --max-warnings=0`: Next rules, `typescript-eslint` strict type-checked, `eslint-plugin-security` (as errors). Pre-existing violations (1,890 in 266 files, 2026-11-05) are recorded in `eslint-suppressions.json`; new code cannot add any, and the file only shrinks (`npx eslint . --prune-suppressions`) | Pass. Exit 0 [VERIFIED: 2026-11-05] |
| Semgrep (CI job `semgrep`) | `p/owasp-top-ten`, `p/typescript`, `p/nextjs`, `p/secrets` | [UNVERIFIED] first run pending |
| `npm run build` | Yes. `next build`. `build:vercel` is the same command | Pass. Exit 0. Sentry upload skipped (`Project not found`). `metadataBase` warned as `http://localhost:3000` during this local build. Route table included static legal pages, ISR anthology/circuits/news/teams/glossary, and dynamic home, season, entity, and API routes |
| Playwright | Dependency only | Not run. No config |
| CI on pull request and push (`main`, `wip/**`) | Yes, `.github/workflows/ci.yml` | Green on `wip/deps-2026-10` (2026-10-26, run 40324388109). Whether branch protection requires it is an owner/GitHub setting |
| `npm ci` from a clean tree | Not run | [UNVERIFIED] whether a clean install matches the lockfile on Node 24, which is what `engines` asks for |

The build’s own TypeScript step also finished (“Finished TypeScript in 2.2min”) [VERIFIED: build log].

Mobile (`cd mobile && npm start`) was not run. `mobile/` is outside git and outside the ESLint and `tsconfig` include/exclude rules (`tsconfig` excludes `mobile`) [VERIFIED].

---

## 7. Conventions and working systems (patterns, rules and processes that are well established in this project and could be reused in other projects)

Last verified: 2026-10-01

These are patterns the code and the tests actually share. They are reusable. Rule files that contradicted them were retired.

1. **One temporal module.** `lib/f1Calendar.ts` is the leaf for “what season is it” and “is this session live”. Callers import it. Tests cover it (`tests/f1Calendar.test.ts`).
2. **Read path is database, then static, then live, with an explicit invalid-content check.** Historical seasons do not call the live API. `tests/f1-read-fallback.test.ts` locks the order.
3. **Write path for F1 snapshots is one function.** Lessons and `lib/f1Ingest.ts` describe update-first when `round` is null, because Postgres unique constraints do not collapse NULL. The partial unique index migration is the matching schema fix.
4. **Migrations are timestamped SQL files only.** The lessons file records that an untimestamped file was skipped by the Supabase CLI. The eight files on disk follow `YYYYMMDDHHMMSS_name.sql`.
5. **RLS is not enough.** The initial migration also `GRANT`s. Later private tables `REVOKE ALL` from `anon` instead of relying on missing policies.
6. **Cron auth is shared, timing-safe, and fail-closed.** One helper, covered by `tests/cronAuth.test.ts` and `tests/api-cron-guard.test.ts`.
7. **Public proxies take a whitelist, not a URL.** `f1-season` is the pattern. `tests/api-f1-season.test.ts` (32 tests) and `tests/api-validation.test.ts` cover it.
8. **Rate limits degrade instead of taking the site down.** Upstash when configured, in-memory otherwise. `tests/rateLimit.test.ts` covers the memory window.
9. **Expensive upstream calls are cached and aborted.** Live timing: edge `s-maxage`, stampede guard, hard timeout. News image checks: bounded concurrency. Cron: `maxDuration` plus a trigger interval.
10. **SEO helpers are centralized.** `lib/seo.ts` builds canonicals and hreflang (`en` unprefixed, `tr` under `/tr`). `tests/localized-seo.test.ts` covers them. `sitemap.ts` and `robots.ts` are the crawl source.
11. **Preview deploys send `noindex`.** Both `next.config.ts` and `proxy.ts`.
12. **Images come from three places, each stated on `/media-sources`.** (a) License-checked Wikimedia Commons images copied to Supabase Storage (`media_assets`, `sync-media`, `docs/reference/media-sistemi.md`), read through `lib/media/read.ts` + `components/media/MediaAssetView.tsx`; where no free image exists, dedicated placeholder artwork under `public/placeholders` is rendered. (b) Story photographs under `public/stories`, tracked in `data/stories/image-credits.ts`. (c) News images are never copied: the browser loads the publisher's rendition directly (`lib/news/imageVariants.ts`).
13. **News is original text plus source links, not copied articles.** `lib/news/rewrite.ts` rejects an overlap of 7 or more consecutive words with the source. `tests/news-stories.test.ts` exists. Pages are not supposed to call the model.
14. **Logs are dated files.** `logs/YYYY-MM-DD.md`. A commit on 2026-10-01 deleted logs older than 15 days and said they remain in git history (`c23acc2`).
15. **Small unit tests around pure logic, not a browser, are the default gate.** Vitest config says so in a comment.


---

## 8. History and recurring problems (from logs and git history: past bugs, repeated mistakes, what fixed them)

Last verified: 2026-10-06

247 commits on `main` [VERIFIED: `git rev-list --count HEAD`]. Logs on disk are only `logs/2026-09-21.md`, `2026-09-28.md`, `2026-09-29.md`, and `2026-10-01.md`, because older logs were deleted from the working tree on 2026-10-01 [VERIFIED: `logs/` search and commit `c23acc2`]. Older incidents below are from `docs/reference/muhendislik-dersleri.md` (dated 2026-06-10 in its header) and from commit subjects. Where the lessons file disagrees with later code, the later code wins. The lessons file is a history source, not a current map.

### Repeated themes

| Theme | What went wrong | What fixed it | Evidence |
|---|---|---|---|
| Production hostname drift | Docs and code have used `five`, then `seven`, then `eight`. Commit `6ab76cb` (2026-07-05) is `fix: kritik — hardcoded prod URL güncellendi (five → seven)`. `siteUrl.ts` still says seven. Live site is eight. Seven returns 404 | Update every hardcoded host in the same change as the Vercel project move. Prefer env over a constant | [VERIFIED: grep of the three hostnames, commit subject, live HTTP] |
| Docs frozen at the 2026-06-21 UI wipe | README, `proje-dizini.md`, `technical.md`, and all three constitution files said `components/` was deleted and pages are placeholders | The UI was rebuilt. The sentence was copied and not removed | [VERIFIED: those files versus 89 component files] |
| Stale or empty DB snapshots served as fresh | `fetched_at` was new but names were blank, so the UI showed dashes. Home and season also showed different points because revalidate differed | `isSeasonSnapshotContentInvalid()`, historical seasons stay on the DB, current season can fall through to Jolpica, season page is dynamic | [VERIFIED: lessons file; 2026-10-05 check confirmed 2026 calendar (23 races, R1 Australian GP) and standings (23 drivers, 11 teams) return HTTP 200 with X-Data-Source: snapshot and non-empty content] |
| NULL in unique keys | `UNIQUE (season, round, type)` treated each `round IS NULL` as distinct, so season rows duplicated | Partial unique index plus update-first ingest | [VERIFIED: lessons file and `20260606000001_partial_unique_index.sql`] |
| RLS without GRANT | Policies existed and anon still got Postgres `42501` | Explicit `GRANT SELECT` | [VERIFIED: lessons file and the grants in the initial migration] |
| Untimestamped migration skipped | Supabase CLI ignored a file whose name was not a timestamp | `20260603000001_...` pattern | [VERIFIED: lessons file; current filenames match] |
| Cron auth and schedule | Hobby plan cannot run sub-daily Vercel crons. A GitHub schedule without the repo secret failed every hour. Missing Vercel secret made the platform cron return 401 | Daily `vercel.json` plus GitHub Actions for hourly and 10-minute work. Bearer check. Schedule was re-enabled 2026-09-28 after the secret and `SITE_URL` var were set | [VERIFIED: lessons file, workflow comments, `logs/2026-09-28.md`; on 2026-10-05 gh run list confirmed all three workflows green and all four cron routes returned 401 without bearer] |
| Unlicensed images shipped | Real driver photos, team logos, car renders, and circuit photos were in production with no license record | Removed 2026-09-28 (`398739f`). Helpers return null. Fallback badges | [VERIFIED: `logs/2026-09-28.md`, `public/drivers` absent]. Anthology `public/stories` (124 files) was not in that removal list [VERIFIED: master plan removal list versus file count] |
| OpenF1 fan-out | `Cache-Control: no-store` on live timing meant one upstream call per viewer, against a shared 3 req/s cap | `s-maxage=5`, stampede guard, 8s timeout | [VERIFIED: `logs/2026-09-28.md` and `app/api/live-timing/route.ts`] |
| Encoding and layout | Mojibake (`Â·`, `â€”`) and a tablet season page blown out to ~4000px by flex `min-width: auto` | Character cleanup and `min-w-0` / `max-w-full` on the season strips (`a55e196`) | [VERIFIED: `logs/2026-09-29.md`] |
| News detail 404 | Database id and live aggregate id differed | Commit `9a148c9` (2026-07-13). Later, pages moved to `news_stories` ids | [VERIFIED: commit subject; current read path in technical.md] |
| Accidental commit of a half-finished route move | A pathspec-less commit included another contributor’s incomplete `[locale]` move and would have broken the build | `git reset --soft` before push, then two separate commits. The log says they were not pushed until the owner agreed | [VERIFIED: `logs/2026-09-28.md`] |
| Parallel `next build` | Second build hit “Another next build process is already running” | Do not run two builds. Clear `.next` only when the lock is stale | [VERIFIED: lessons file. Not reproduced in this pass; one build was run] |
| Asset path and diacritics | Hardcoded `/drivers/{slug}.svg` 404’d after a season-folder move. Accented Ergast ids missed files | Season-aware resolver and alias tests. Later made moot for photos by the null-icon policy | [VERIFIED: lessons file and `tests/f1-icons.test.ts` still passing] |
| F1DB field name | Mapper read `driverResults`; the file uses `raceResults`, so results were empty | Mapper rewrite and a re-seed | [VERIFIED: lessons file. The 2026-09-28 log says a 1950–2017 backfill then showed 77/77 seasons. Not re-counted in this pass] |
| F1DB race and circuit names | Same class of bug again: the mapper read `race.name` and `race.circuit.*`, which do not exist (F1DB `races[]` carries only `grandPrixId` / `circuitId`), so every historical calendar row has blank `raceName`, `circuitName`, locality and country. Live: 22/22, 24/24, 24/24 blank for 2022/2024/2025, 0 blank for 2026. Historical round pages render an empty `<h1>` and a ` 2025 \| Apex` title | Adapter now resolves names through `grandsPrix` / `circuits` / `countries` (2026-10-06). Owner approved the re-seed; `seed-f1-history.ts --from 1950 --to 2025` ran against the live DB (2550 upserts, 0 errors; 2026 deliberately excluded so Jolpica rows are not overwritten by F1DB). After it: 0 blank names for 1950/1976/1988/2003/2009/2022/2024/2025, `/season/2025/round/3` title `Japanese Grand Prix 2025 \| Apex` and a filled `SportsEvent` | [VERIFIED: live `/api/season/{year}?cb=…` (the plain URL is CDN-cached for a few minutes), page `<title>`/`<h1>`/JSON-LD, 1149 F1DB races 1950–2025 with 0 blank name fields offline, `tests/f1db-adapter.test.ts`] |

The 2026-10-01 log says production `sync-f1` and `sync-news` were checked after the hostname move (92 stories, 42 original rewrites) and that GitHub’s secret/variable and Vercel `NEXT_PUBLIC_SITE_URL` were still to do [VERIFIED: log]. This analysis did not call the cron with a secret.

---

## 9. Documentation inventory (every tracked doc: purpose and status)

Last verified: 2026-11-13

Measured with `git ls-files docs README.md`. "Current" means no claim in it was found false in this pass; the date is the last full review.

### Root

| File | Purpose | Status |
|---|---|---|
| `README.md` | Setup, routes, env table, stack, live URL | Current (2026-10-06) |
| `LICENSE` | Licence | Current |

### docs/

| File | Purpose | Status |
|---|---|---|
| `docs/README.md` | Documentation map | Current |
| `docs/PRODUCT.md` | Product showcase and overview | Current |
| `docs/vision/apex-vision.md` | Vision and mission | Authoritative |
| `docs/vision/technical.md` | Short technical summary | Current |
| `docs/design/apex-component-rules.md` | Component design specifications | Current |
| `docs/design/apex-design.md`, `tokens.json` | Design system and token mirror of `app/globals.css` | Current |
| `docs/reference/apex-reference.md` | This file: measured state and baselines | Living |
| `docs/reference/mimari.md` | Backend architecture and data flow | Current |
| `docs/reference/media-sistemi.md` | Media system: sources, licensing gates, API | Current |
| `docs/reference/muhendislik-dersleri.md` | Engineering lessons and post-mortems | Historical memory |
| `docs/reference/guvenlik-durum-tespiti.md` | Security assessment | Current |
| `docs/reference/hikaye-gorselleri-kaynak-listesi.md` | Source tracking for story images (generated by `npm run stories:credits -- --write`) | Active |
| `docs/reference/anthology-image-map.md` | Mapping of anthology stories to their images | Current |

### Retired docs

- Older planning briefs, ingestion reports, brainstorm drafts, and generic prompt/reference files were retired and removed from the active docs tree (full history remains in git).

## 10. Open Operational Items

1. **Contact address (`lib/legal-mail.tsx`):** replace the single `CONTACT_EMAIL` placeholder with a monitored address before public launch.
2. **Anthology image credits (`public/stories`):** complete source attribution records in `data/stories/image-credits.ts` (tracked via `npm run stories:credits`).
3. **Observability & Error Tracking:** Sentry integration stays dormant until `SENTRY_DSN`, `SENTRY_ORG`, and `SENTRY_PROJECT` are configured; analytics remain strictly opt-in.
4. **End-to-end resilience coverage:** expand automated end-to-end tests covering upstream failure injection (5xx, timeouts, malformed payloads) and snapshot fallback verification.
