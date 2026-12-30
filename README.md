# Apex

[![CI](https://github.com/ugurshelby/apex/actions/workflows/ci.yml/badge.svg)](https://github.com/ugurshelby/apex/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Unofficial, non-commercial Formula 1 data engineering showcase proving multi-source ingestion, deterministic fallback, live timing coordination, and statistical modelling in one Next.js 16 + Supabase system.

Live: [apex-blond-alpha.vercel.app](https://apex-blond-alpha.vercel.app) · Engineering notes: [ugurshelby.github.io/apex](https://ugurshelby.github.io/apex/) · Türkçe: [README.tr.md](README.tr.md)

## What is interesting here

1. **Separating driver from car ([`/insights`](https://apex-blond-alpha.vercel.app/insights))**
   - **Problem:** Championship points and race wins confound driver skill with car performance across regulation eras and customer entrants.
   - **Approach:** Fits crossed random effects (`car = season + constructor + entrant`, `driver`) to Blom normal scores via sparse LDL^T **Henderson mixed-model equations / BLUP with REML** (analytical gradient through Takahashi selected inverse and projected BFGS). Restricts rankings to the largest connected teammate component, estimates uncertainty via parametric bootstrap and Cholesky Monte Carlo draws, and validates out-of-sample with forward-chaining teammate duels from 2000 onward. Results are pre-computed from F1DB and displayed on `/insights`.
   - **Proof:** [`lib/insights/model.ts`](lib/insights/model.ts), [`lib/insights/archive.ts`](lib/insights/archive.ts), [`lib/insights/validation.ts`](lib/insights/validation.ts), [`scripts/build-driver-car-model.ts`](scripts/build-driver-car-model.ts) · Tests: [`tests/insights-model.test.ts`](tests/insights-model.test.ts), [`tests/insights-data.test.ts`](tests/insights-data.test.ts).

2. **Three-tier read fallback, stale-while-revalidate, and public health ([`/system`](https://apex-blond-alpha.vercel.app/system))**
   - **Problem:** Volunteer F1 APIs rate-limit, lag behind checkered flags, or drop out; pages must stay fast without hiding degraded dependencies.
   - **Approach:** F1 reads cascade from Supabase `f1_snapshots` (Tier 1) to build-time static JSON if present (Tier 2) to an SSRF-whitelisted `/api/f1-season` proxy for the current season only (Tier 3). Stale-but-recent rows serve immediately via **stale-while-revalidate** and refresh post-response through Next.js `after()`. Tier 2/3 counters, cron outcomes (atomic Lua `EVAL`), and upstream latency percentiles flush to Upstash Redis and render on `/system` through a strict Zod whitelist.
   - **Proof:** [`lib/data/f1.ts`](lib/data/f1.ts), [`lib/data/snapshotRefresh.ts`](lib/data/snapshotRefresh.ts), [`lib/observe/tier.ts`](lib/observe/tier.ts), [`lib/observe/upstream.ts`](lib/observe/upstream.ts), [`lib/health/report.ts`](lib/health/report.ts), [`lib/health/checks.ts`](lib/health/checks.ts) · Tests: [`tests/f1-read-fallback.test.ts`](tests/f1-read-fallback.test.ts), [`tests/read-tier.test.ts`](tests/read-tier.test.ts), [`tests/system-report.test.ts`](tests/system-report.test.ts).

3. **Live timing single-flight coordination and upstream budget ([`/live`](https://apex-blond-alpha.vercel.app/live))**
   - **Problem:** Uncoordinated serverless polling during a live session would exhaust OpenF1's 60 req/min sponsor cap under concurrent traffic.
   - **Approach:** Combines in-process request coalescing with a two-tier store (2 s L1 memory plus shared Upstash Redis state and a non-deleting `SET NX PX` **single-flight** lock). Seven endpoint groups run on tiered cadences with per-row Zod filtering, 429 exponential backoff, and rolling 54/60 req/min soft and hard caps.
   - **Proof:** [`lib/live/engine.ts`](lib/live/engine.ts), [`lib/live/cadence.ts`](lib/live/cadence.ts), [`lib/live/store.ts`](lib/live/store.ts), [`app/api/live-timing/route.ts`](app/api/live-timing/route.ts) · Tests: [`tests/live-budget.test.ts`](tests/live-budget.test.ts), [`tests/live-engine.test.ts`](tests/live-engine.test.ts).

4. **Deterministic replay engine and binary `APXM` motion codec ([`/live`](https://apex-blond-alpha.vercel.app/live))**
   - **Problem:** Live telemetry is unavailable outside active sessions, and driving 20 cars at 60 fps through React state creates render overhead and large payloads.
   - **Approach:** Pre-built replay packs in Supabase Storage (`replay` bucket, plus a built-in Mexico City 2026 pack) serve deterministic 4 s timing frames (`replayStateAt`) and 16-bit packed `APXM` 2 Hz binary motion chunks (14-bit normalized track progress, DRS bit, off-line bit, `0xFFFF` missing sentinel). The browser reads motion chunks via an external store (`useSyncExternalStore` + `requestAnimationFrame`) outside React state and always labels replay race, year, and source.
   - **Proof:** [`lib/replay/motionCodec.ts`](lib/replay/motionCodec.ts), [`lib/replay/stateAt.ts`](lib/replay/stateAt.ts), [`lib/replay/mode.ts`](lib/replay/mode.ts), [`lib/replay/client/raceStore.ts`](lib/replay/client/raceStore.ts) · Tests: [`tests/replay-motion-codec.test.ts`](tests/replay-motion-codec.test.ts), [`tests/replay-engine-core.test.ts`](tests/replay-engine-core.test.ts).

5. **Fact-guarded news/story synthesis and compare-and-swap writes**
   - **Problem:** LLM summaries hallucinate numbers or names and copy source wording; concurrent cron and watchdog runs can overwrite final race records with provisional data.
   - **Approach:** Five RSS feeds are clustered non-transitively and rewritten in batches through Vertex AI (16 calls/UTC day Redis cap, fail-closed) -> Gemini -> Groq. Every rewrite must pass a 7-word shingle copy check and `factGuard` (all numbers and known F1 names must appear in sources). Race stories (`race_stories`) hash canonical facts (SHA-256) and update through SQL **compare-and-swap** on `facts_hash` and `source_final` so provisional data never replaces a final row.
   - **Proof:** [`lib/news/rewrite.ts`](lib/news/rewrite.ts), [`lib/news/factGuard.ts`](lib/news/factGuard.ts), [`lib/news/stories.ts`](lib/news/stories.ts), [`lib/pulse/buildStory.ts`](lib/pulse/buildStory.ts), [`lib/pulse/narrate.ts`](lib/pulse/narrate.ts) · Tests: [`tests/news-rewrite-guard.test.ts`](tests/news-rewrite-guard.test.ts), [`tests/pulse-build-story.test.ts`](tests/pulse-build-story.test.ts), [`tests/pulse-narrate.test.ts`](tests/pulse-narrate.test.ts).

6. **SSRF-safe image probing and license allow-list pipeline**
   - **Problem:** RSS cover URLs are untrusted network inputs (SSRF and DNS-rebinding risk), and Wikimedia Commons contains mixed licenses incompatible with redistribution.
   - **Approach:** `safeFetch` blocks private/reserved IPv4 and IPv6 ranges, pins the validated IP per redirect hop, enforces redirect limits, and strips sensitive headers across origins. Media sync admits only CC BY, CC BY-SA, CC0, and Public Domain files, downloads exclusively from Wikimedia upload hosts with byte and pixel caps, re-encodes to WebP variants with `sharp`, and serves from Supabase Storage with attribution.
   - **Proof:** [`lib/security/safeFetch.ts`](lib/security/safeFetch.ts), [`lib/media/license.ts`](lib/media/license.ts), [`lib/media/process.ts`](lib/media/process.ts), [`app/api/media/route.ts`](app/api/media/route.ts) · Tests: [`tests/safe-fetch.test.ts`](tests/safe-fetch.test.ts), [`tests/media-license.test.ts`](tests/media-license.test.ts), [`tests/media-process.test.ts`](tests/media-process.test.ts).

## Data flow

```mermaid
flowchart LR
  subgraph Sources["Upstream sources"]
    F1DB["F1DB releases"]
    JOL["Jolpica API"]
    OF1["OpenF1 API"]
    OM["Open-Meteo"]
    RSS["5 RSS feeds + Vertex / Gemini / Groq"]
    WM["Wikimedia Commons"]
  end

  subgraph Sched["Schedulers & 4 cron handlers"]
    QS["Upstash QStash + Vercel daily fallback"]
    CF1["/api/cron/sync-f1"]
    CNW["/api/cron/sync-news"]
    CMD["/api/cron/sync-media"]
    CWD["/api/cron/notify-sessions (watchdog)"]
  end

  subgraph State["Persistence & coordination"]
    PG["Supabase Postgres (12 tables)"]
    ST["Supabase Storage (media, replay)"]
    RD["Upstash Redis (live lock, obs, limits)"]
    DATA["Committed data/ (history, insights, telemetry)"]
  end

  subgraph App["Next.js 16 App Router (EN + /tr)"]
    API["Public APIs (/api/f1-season, /api/live-timing, /api/media)"]
    RSC["RSC read layer (lib/data, lib/health, lib/replay, lib/insights)"]
    UI["Pages (/, /live, /system, /insights, /season, /drivers, /teams, /circuits, /news, /anthology, /machinery)"]
  end

  F1DB -->|"seed & offline model"| PG
  F1DB -->|"offline build"| DATA
  QS --> CF1 & CNW & CMD & CWD
  JOL & OF1 & OM --> CF1 --> PG
  RSS --> CNW --> PG
  WM --> CMD --> ST
  CMD --> PG
  CWD --> PG
  OF1 -->|"single-flight + budget"| API
  PG & ST & RD --> API
  PG & ST & RD & DATA --> RSC
  API -->|"Tier 3 current season"| RSC
  RSC --> UI
```

## Run it locally

Requires Node 24 ([`.nvmrc`](.nvmrc)). Full variable reference: [`.env.example`](.env.example).

```bash
git clone https://github.com/ugurshelby/apex.git
cd apex
npm install
cp .env.example .env.local
```

[`next.config.ts`](next.config.ts) validates `NEXT_PUBLIC_SUPABASE_URL` (`https://` URL) and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (non-blank string) at startup via [`lib/env.ts`](lib/env.ts). To run with zero external accounts or API keys, put inert placeholders in `.env.local` (matching CI):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://ci-placeholder.invalid
NEXT_PUBLIC_SUPABASE_ANON_KEY=ci-placeholder
npm run dev
```

What works with no real keys: `/insights` (committed model output), `/live` (built-in Mexico City 2026 replay pack), `/anthology`, `/machinery`, `/tech-glossary`, `/about`, `/media-sources`, historical `/drivers`, `/teams`, and `/grid` views (committed F1DB index under `data/history/`), and current-season `/`, `/season`, `/circuits` pages (keyless Jolpica fallback via `/api/f1-season`). `/system` renders `unknown`/`down` states without fabricating data; `/news` renders its empty state because news reads only from Postgres. `npm test`, `npm run lint`, and `npm run typecheck` run with no environment variables.

## Quality gates

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pull requests to `main` and pushes to `main` and `wip/**`:

- **`verify` (Node 24, inert Supabase placeholders):** `npm ci` -> `npm audit --omit=dev --audit-level=high` -> `npm run lint` (`eslint --max-warnings=0`) -> `npm run typecheck` (`tsc --noEmit`) -> `npm test` (140 Vitest test files) -> `npm run build`.
- **`semgrep`:** `semgrep scan --config p/owasp-top-ten --config p/typescript --config p/nextjs --config p/secrets --error --metrics=off --exclude mobile`.

[`.github/workflows/security-audit.yml`](.github/workflows/security-audit.yml) runs the production `npm audit` weekly on Mondays at 06:00 UTC. The four cron trigger workflows (`sync-f1-race-aware.yml`, `sync-news.yml`, `sync-media.yml`, `notify-sessions.yml`), `qstash-sync.yml`, and `lighthouse.yml` are `workflow_dispatch` only; production scheduling runs on Upstash QStash ([`lib/cron/qstashSchedules.ts`](lib/cron/qstashSchedules.ts)) with two daily Vercel Cron fallbacks ([`vercel.json`](vercel.json)).

## Known limits

- **Playwright E2E is planned, not built:** `@playwright/test` is used by `scripts/capture-screenshots.ts` for visual checks; automated browser failure-injection specs (`e2e/`) do not exist yet.
- **No service worker registration:** `public/sw.js` sits in the repository but is never registered; only `app/manifest.ts` is active.
- **Fact guard boundary:** [`lib/news/factGuard.ts`](lib/news/factGuard.ts) verifies numbers and known F1 names against sources, but cannot catch a swapped subject and object when both names appear in the source.
- **Live OpenF1 credentials:** Real-time timing during an active session requires `OPENF1_USERNAME` and `OPENF1_PASSWORD`; without them `/live` stays on deterministic replay or the locked fallback panel.
- **Redis optional degradation:** Without Upstash Redis, rate limits, cron locks, and live coordination degrade to per-instance memory, the Vertex AI cap fails closed (falling through to free Gemini/Groq), and `/system` reports `unknown` for cron and fallback metrics.
- **Model assumptions:** The driver/car model excludes non-classified finishes, has no age curve or driver-car interaction term, and does not separate wet races or team orders.
- **Static vs. dynamic data:** Season, round, and live standings state come from [`lib/f1Calendar.ts`](lib/f1Calendar.ts) and database snapshots, while derived archives (`data/history/`, `data/insights/`, `data/circuits/telemetry/`) and editorial datasets (`data/drivers/`, `data/teams/`, `data/machinery/`, `data/stories/`, `config/team-colors.ts`) are committed in the repo.

## Data sources and licences

- **F1DB** (CC BY 4.0) — historical archive seed, committed history index, and mixed-effects model input.
- **Jolpica / Ergast API** (CC BY-NC-SA 4.0) — current-season calendar, standings, results, qualifying, sprint, and pit stops.
- **OpenF1** (CC BY-NC-SA 4.0) — live timing, post-session provisional results, race control, lap data, and replay packs.
- **Open-Meteo** (CC BY 4.0) — forward-looking circuit weather forecasts and coordinate timezone lookup.
- **Wikimedia Commons** — CC BY, CC BY-SA, CC0, and Public Domain driver, car, and circuit photos, re-encoded to WebP with attribution.
- **RSS feeds** (The Race, Autosport, Motorsport.com, BBC Sport F1, RaceFans) — clustered into original EN/TR briefs with source links (7-day retention).
- **Editorial story images** (`public/stories/`) — credits tracked in [`data/stories/image-credits.ts`](data/stories/image-credits.ts) and published on `/media-sources`.

More documentation: [`docs/README.md`](docs/README.md), [`docs/PRODUCT.md`](docs/PRODUCT.md), [`docs/reference/mimari.md`](docs/reference/mimari.md).

## Independence notice

Apex is an independent, unofficial, non-commercial engineering project. It is not affiliated with Formula 1, the FIA, or any constructor, driver, or sponsor; names and marks are used descriptively only. Legacy legal URLs (`/disclaimer`, `/privacy`, `/terms`, `/dmca`) permanently redirect to `/about`.

## Licence

Source code is licensed under the [MIT License](LICENSE). Third-party images, upstream datasets (including CC BY-NC-SA 4.0 non-commercial terms), and trademarks remain under their respective licenses and rights.
