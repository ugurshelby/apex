/**
 * Bilingual copy for the Apex engineering documentation page.
 * Default language in docs/index.html is English; Turkish is written natively
 * for technical readers rather than translated phrase by phrase.
 */

export const COPY = {
  en: {
    pageTitle: 'Apex — Engineering Notes',
    skipLink: 'Skip to main content',
    navCutWire: 'Cut a wire',
    navCarDriver: 'Car or driver',
    navCases: 'Case notes',
    navSecurity: 'Security',
    navLimits: 'Limits',
    navRun: 'Run & licences',
    langToggleLabel: 'TR',
    langToggleAria: 'Switch language to Turkish',

    heroEyebrow: 'APEX / ENGINEERING NOTES',
    heroTitle: 'Six external feeds, one predictable read path.',
    heroSummary:
      'Apex is a Formula 1 data system built to keep Jolpica, F1DB, OpenF1, Open-Meteo, RSS, and Wikimedia Commons coherent behind Postgres snapshots, Redis single-flight locks, and deterministic fallbacks—never exposing an upstream outage to the browser.',
    heroLiveLink: 'Live deployment',
    heroSourceLink: 'Source on GitHub',
    metaStackLabel: 'Runtime',
    metaStackVal: 'Next.js 16 App Router · React 19 · TypeScript · Tailwind 4',
    metaInfraLabel: 'Data & state',
    metaInfraVal: 'Supabase Postgres (RLS) · Upstash Redis & QStash · Supabase Storage',
    metaRoutesLabel: 'API surface',
    metaRoutesVal: '7 route handlers (4 signed crons, f1-season, live-timing, media)',
    metaBoundaryLabel: 'Browser boundary',
    metaBoundaryVal: '0 direct browser calls to Jolpica, OpenF1, RSS, or Wikimedia',

    exhibitAEyebrow: 'EXHIBIT A · INTERACTIVE MODEL',
    exhibitATitle: 'Cut a wire',
    exhibitADesc:
      'Switch off upstream, Postgres, or Redis—or send a malformed response—to trace which tier answers, what reaches the visitor, and what gets refused.',
    exhibitANote:
      'Client-side pure-function model mirroring server logic in lib/data/f1.ts, lib/live/engine.ts, and lib/live/store.ts. Truth table covered by tests/pages-site.test.ts.',
    scenarioLegend: 'Request path',
    scenarioCurrent: 'Current season (RSC)',
    scenarioArchive: 'Archive season (1950–prev)',
    scenarioLive: 'Live timing (/api/live-timing)',
    wiresLegend: 'Inject faults',
    wireUpstream: 'Upstream API down',
    wireDb: 'Postgres (Supabase) down',
    wireRedis: 'Upstash Redis down',
    wireMalformed: 'Malformed upstream payload',
    wireStateOn: 'FAULT ACTIVE',
    wireStateOff: 'HEALTHY',
    wireReset: 'Restore all wires',
    traceAnswerLabel: 'Answering tier',
    traceStatusLabel: 'Path status',
    traceCacheLabel: 'Cache lifetime',
    traceDegradedLabel: 'Degraded flags',
    traceStepsHeading: 'Step-by-step evaluation',
    traceVisitorHeading: 'What the visitor sees',
    traceRefusedHeading: 'What is refused',
    traceCodeHeading: 'Source files modelled',
    noneFlag: 'none',

    status_ok: 'NOMINAL',
    status_degraded: 'DEGRADED',
    status_empty: 'EMPTY / FALLBACK',
    status_error: 'STALE OR 502',

    tier_tier1_db: 'Tier 1 — Supabase f1_snapshots',
    tier_tier3_proxy: 'Tier 3 — /api/f1-season (Jolpica proxy)',
    tier_none: 'None — explicit empty state',
    tier_live_redis_openf1: 'L1 memory + Redis L2 + OpenF1',
    tier_live_l1_openf1: 'Instance L1 memory + OpenF1 (2× cadence)',
    tier_live_last_good_or_502: 'Last-good cache (≤60s) or HTTP 502',

    cache_isr_season_86400s: 'ISR tag apex-current-season · max 86,400s (bounded by next session)',
    cache_isr_archive_30d: 'ISR archive lifetime (30d) · no live revalidation',
    cache_isr_expire_600s: 'expirePageSoon() · clamped to 600s so outage never sticks',
    cache_edge_4s_swr_10s: 'public, s-maxage=4, stale-while-revalidate=10',
    cache_no_store_retry_15s: 'Cache-Control: no-store · Retry-After: 15 (on 502)',

    outcome_hit: 'HIT',
    outcome_miss: 'MISS',
    outcome_degraded: 'DEGRADED',
    outcome_refused: 'REFUSED',
    outcome_skipped: 'SKIPPED',
    outcome_fail: 'FAIL',

    stepName_tier1_db: 'Tier 1 · Postgres',
    stepName_tier2_static: 'Tier 2 · Static JSON',
    stepName_tier3_proxy: 'Tier 3 · Jolpica proxy',
    stepName_obs_redis: 'Redis · Observability / RL',
    stepName_live_lock: 'Redis · Single-flight lock',
    stepName_live_upstream: 'OpenF1 · Upstream poll',
    stepName_live_guard: 'Zod · Row boundary',

    step_db_hit_current: 'Fresh current-season MRData row returned from f1_snapshots (anon client under RLS).',
    step_db_hit_archive: 'Historical F1DB snapshot returned from f1_snapshots; immutable archive path.',
    step_db_fail_expire: 'Query failed or timed out; expirePageSoon() clamps page lifetime to 600s.',
    step_static_skipped: 'Not read when Tier 1 answers.',
    step_static_miss: 'readPublicJson() checked; public/data/f1 is absent in default deploy.',
    step_proxy_skipped_fresh: 'Not called while Postgres holds a fresh, content-valid snapshot.',
    step_proxy_hit_live: '/api/f1-season validates path whitelist, fetches Jolpica within 8s, returns MRData.',
    step_proxy_upstream_down: 'Jolpica timed out (8s) or returned 5xx; proxy responds 502/504, read path returns null.',
    step_proxy_malformed_rejected: 'Response lacks MRData envelope; hasMrData() rejects it and returns null.',
    step_proxy_refused_archive: 'Blocked by season >= CURRENT_SEASON guard; historical seasons never hit Jolpica.',
    step_redis_ok_tier1: 'Tier 1 reads never write fallback counters; rate limiter uses Redis sliding window.',
    step_redis_recorded_t3: 'scheduleReadTier(3) increments apex:obs:tier:<date> after response via after().',
    step_redis_degraded_page: 'Rate limiter degrades to per-instance memory; page render unaffected.',
    step_redis_degraded_tier: 'Fallback counter write skipped silently (never throws); rate limiter runs in-memory.',
    step_redis_no_tier_hit: 'No Tier 2/3 hit to record.',
    step_redis_unused_archive: 'Archive DB hits do not touch Redis.',
    step_live_db_isolated: 'Postgres is not on the live hot path; live timing reads only L1 + Redis + OpenF1.',
    step_live_db_isolated_down: 'Postgres outage ignored: live timing is decoupled from Supabase.',
    step_live_redis_lock: 'SET apex:live:lock NX PX 3500 coordinates instances; losers serve L2 state.',
    step_live_redis_down: 'Degrades to instance memory + local 3.5s lock; cadence doubles (REDIS_FALLBACK_MULTIPLIER = 2).',
    step_live_upstream_ok: 'Due groups fetched concurrently inside 54/60 req/min rolling budget and 8s hard timeout.',
    step_live_upstream_dirty: 'OpenF1 responded with schema-drifted or partial rows.',
    step_live_upstream_down: 'OpenF1 failed; 10s error cooldown recorded so failing groups do not burn budget.',
    step_live_zod_ok: 'All rows pass parseValidRows() schemas and merge cleanly into LiveTimingV2Response.',
    step_live_zod_drop: 'Malformed rows dropped individually by parseValidRows() with warning; valid rows kept.',
    step_live_guard_skipped: 'No upstream payload to validate.',

    visitor_current_db_ok: 'Full current-season calendar and standings rendered from Postgres; zero upstream latency.',
    visitor_current_db_redis_down: 'Full current-season page from Postgres; rate limiting falls back to per-instance memory.',
    visitor_current_proxy_ok: 'Live current-season data served via Tier 3 proxy; page will retry Postgres within 600s.',
    visitor_current_proxy_redis_down: 'Live current-season data served via Tier 3 proxy; fallback metric skipped without error.',
    visitor_current_malformed: 'Explicit empty/unavailable UI state rather than broken cells; retries within 600s.',
    visitor_current_all_down: 'Explicit empty/unavailable UI state (no 500 error page); retries within 600s.',
    visitor_archive_db_ok: 'Complete historical season served from F1DB rows in Postgres with 30-day cache.',
    visitor_archive_db_down: 'Explicit unavailable state; archive pages refuse to proxy Jolpica.',
    visitor_live_ok: 'Live timing v2 (positions, gaps, tyres, race control, weather) cached 4s at the edge.',
    visitor_live_redis_down: 'Live timing continues with degraded: ["redis"] and 2× slower polling interval (10s fast).',
    visitor_live_malformed: 'Coherent live board built from valid rows only; malformed rows never reach the UI.',
    visitor_live_malformed_redis_down: 'Valid rows rendered on slower 2× local cadence with degraded: ["redis"].',
    visitor_live_upstream_down: 'Last-good snapshot (≤60s) served with no-store, or 502 on cold start; Replay stays available explicitly.',
    visitor_live_upstream_redis_down: 'Instance-local last-good snapshot (≤60s, no-store) or 502; Replay remains selectable.',

    refused_unneeded_upstream: 'Live Jolpica call skipped while Postgres row is fresh and content-valid.',
    refused_anon_writes: 'Database writes from public read paths (anon role has SELECT only under RLS).',
    refused_long_cache_outage: 'Caching an outage or fallback response for the full 86,400s route lifetime.',
    refused_8s_hang: 'Hanging upstream sockets past the 8s AbortController timeout.',
    refused_proxy_non_whitelist: 'Any query key other than path, or any path failing F1_SEASON_PATH_WHITELIST.',
    refused_missing_mrdata: 'Malformed upstream JSON lacking the MRData envelope (rejected by hasMrData).',
    refused_archive_jolpica: 'Live Jolpica proxy calls for seasons older than CURRENT_SEASON.',
    refused_stampede: 'Parallel upstream fetches across instances while apex:live:lock is held.',
    refused_over_budget: 'Non-fast calls above 54 req/min and all calls above the 60 req/min hard cap.',
    refused_bad_openf1_rows: 'Rows failing Zod schemas (dropped individually without throwing).',
    refused_cdn_cache_cold_error: 'CDN caching of cold-start failures or fake { live: false } payloads (no-store).',
    refused_error_storm: 'Immediate retries against failing OpenF1 groups during the 10s error cooldown.',

    exhibitBEyebrow: 'EXHIBIT B · MIXED-EFFECTS MODEL',
    exhibitBTitle: 'Car or driver?',
    exhibitBIntro:
      'Every figure below is read at runtime from the trimmed F1DB variance-decomposition dataset (Blom normal scores + REML mixed-effects fit across the largest connected teammate component).',
    exhibitBEraHeading: 'Variance share by decade (point estimate & bootstrap interval)',
    exhibitBLegendCar: 'Car',
    exhibitBLegendDriver: 'Driver',
    exhibitBLegendNoise: 'Race noise',
    exhibitBIntervalNote: 'Whiskers mark bootstrap intervals [lo, hi]; asterisk (*) denotes an in-progress decade.',
    exhibitBOverallHeading: 'All-era decomposition & out-of-sample check',
    exhibitBChainHeading: 'How many teammates apart?',
    exhibitBChainDesc:
      'Because the model separates car and driver only across shared machinery, cross-era comparisons depend on the teammate graph. Pick any two drivers to find the shortest chain (preferring frequent partners).',
    exhibitBFromLabel: 'From driver',
    exhibitBToLabel: 'To driver',
    exhibitBSwap: 'Swap',
    exhibitBHonestLabel: 'What the model gets wrong',
    exhibitBHonestText:
      'It drops every unclassified finish (hiding both mechanical failure and driver error), assumes flat career skill with no age curve, ignores team orders and wet races, and separates customer machinery only where entrant records exist.',
    exhibitBLoading: 'Loading model data from ./site/data/driver-car.json…',
    exhibitBError: 'Could not load ./site/data/driver-car.json. Serve docs/ over HTTP to view the interactive charts.',
    exhibitBStatSeasons: 'Seasons',
    exhibitBStatRaces: 'Races',
    exhibitBStatObs: 'Classified finishes',
    exhibitBStatExcluded: 'Excluded rows',
    exhibitBStatGraph: 'Connected drivers',
    exhibitBStatCars: 'Season cars',
    exhibitBValTitle: 'Out-of-sample teammate duels',
    exhibitBValModel: 'REML model',
    exhibitBValRaw: 'Raw average',
    exhibitBValCoin: 'Coin flip',
    exhibitBValAcc: 'Accuracy',
    exhibitBValBrier: 'Brier',
    exhibitBValLogLoss: 'Log-loss',
    exhibitBColDecade: 'Decade',
    exhibitBColCar: 'Car [lo–hi]',
    exhibitBColDriver: 'Driver [lo–hi]',
    exhibitBColNoise: 'Noise [lo–hi]',
    exhibitBColObs: 'n',
    exhibitBHopsZero: '0 steps — same driver selected.',
    exhibitBHopsNone: 'No teammate path found between these drivers.',
    exhibitBHopsSingular: '1 teammate step',
    exhibitBHopsPlural: 'teammate steps',
    exhibitBRacesSingular: 'race',
    exhibitBRacesPlural: 'races',
    exhibitBSkillLabel: 'Skill (90% CI)',

    casesEyebrow: 'SECTION 02 · SIX CASE NOTES',
    casesTitle: 'Problems, trade-offs, and code that survived',
    casesIntro:
      'Six concrete engineering problems from the repository: what failed or could fail, what was chosen, what that choice costs, and the exact file and test that enforce it.',
    labelProblem: 'Problem',
    labelFailure: 'What went wrong / could',
    labelDecision: 'Decision',
    labelCost: 'What it costs',
    labelProof: 'Proof',

    c1Title: '01 · Single-flight live polling under a 60 req/min cap',
    c1Problem:
      'OpenF1 enforces 60 req/min on its Sponsor tier while serverless functions fan out across multiple warm instances during a race.',
    c1Failure:
      'Concurrent visitors trigger parallel upstream refreshes across instances, blowing the 60 req/min limit into cascading 429s—or caching a cold-start failure at the CDN as { live: false }.',
    c1Decision:
      'Coordinate instances through L1 memory (< 2s) + Upstash Redis (apex:live:state:v2 EX 120) behind a non-deleting expiry lock (SET apex:live:lock NX PX 3500), in-process inflight coalescing, and a rolling 60s call log capped at 54 soft / 60 hard req/min. On Redis failure, cadence doubles automatically.',
    c1Cost:
      'A lock-holder that crashes mid-fetch adds up to 3.5s of extra lag (locks expire rather than release), and a Redis outage cuts update frequency in half.',

    c2Title: '02 · Bit-packed binary replay motion outside React',
    c2Problem:
      'Replaying 20 cars across a two-hour race at 2 Hz with smooth 60 fps motion without shipping multi-megabyte JSON or running 60 React renders per second.',
    c2Failure:
      'JSON (x, y) streams bloat payloads; putting high-frequency car coordinates or player.t into React state stalls main-thread frames and drains battery in background tabs.',
    c2Decision:
      'Pack every car sample into one little-endian Uint16 (APXM v1: 14-byte header, 14-bit progress 0..16383, bit 14 DRS, bit 15 off-line, 0xFFFF missing with collision guard) mapped through a 2048-entry arc-length LUT. replayStateAt(pack, t) is a pure function reusing lib/live/merge.ts; TrackCanvas draws inside one requestAnimationFrame loop that pauses when hidden or off-screen and drops to 1 Hz under reduced motion.',
    c2Cost:
      'Cars follow a 1D centerline (lateral overtaking lines and pit geometry collapse into the off-line bit) and binary chunks cannot be eyeballed like plain JSON.',

    c3Title: '03 · NULLs in a Postgres UNIQUE constraint & TOCTOU races',
    c3Problem:
      'f1_snapshots stores both round-level rows (round = 1..99) and season-level rows (round IS NULL for calendar and standings) in one table.',
    c3Failure:
      'PostgreSQL UNIQUE(season, round, type) treats every NULL as distinct, so .upsert() silently duplicated calendar and standings rows. Switching to update-then-insert created a TOCTOU race where two concurrent containers both updated 0 rows and collided on insert.',
    c3Decision:
      'Add a partial unique index on (season, type) WHERE round IS NULL and invert the write path to atomic INSERT-first: catch unique violation 23505 and fall back to UPDATE.',
    c3Cost:
      'Once a season row exists, every refresh pays two round-trips (an expected 23505 then UPDATE), and round === null stays a separate code path from round upserts.',

    c4Title: '04 · Facts-hash compare-and-swap & deterministic guard on LLM text',
    c4Problem:
      'Post-race stories and bilingual RSS summaries run on overlapping crons and external LLM providers that can arrive out of order, hallucinate numbers, or copy publisher phrasing.',
    c4Failure:
      'A delayed provisional OpenF1 build could overwrite a final Jolpica story; post-race penalties could leave stale prose published; an LLM could invent a lap count or copy a source sentence verbatim.',
    c4Decision:
      'Hash canonical sorted-key facts JSON with SHA-256 and gate race_stories writes with .eq("facts_hash", expectedHash) plus source_final = false compare-and-swap—changed facts drop the old narrative, and provisional runs cannot overwrite final rows. News rewrites reject any draft sharing 7+ consecutive words with a source (copiesSource) or containing any number or known driver/team name absent from the sources (headlineFactsInSources).',
    c4Cost:
      'Documented blind spot in factGuard.ts: swapping subject and object ("Russell leads Antonelli" vs "Antonelli leads Russell") still passes when both names appear in the source; strict matching also rejects valid unit conversions.',

    c5Title: '05 · Schedule quota as a unit test & signed cron routes',
    c5Problem:
      'GitHub Actions scheduled workflows dropped most runs on a quiet repo (measured median gap ~5 h for a 10-minute job), while moving to Upstash QStash free tier introduces a 1,000 messages/day quota (retries included) and public cron endpoints that must fail closed.',
    c5Failure:
      'A quiet schedule tweak could exhaust daily quota; forwarding a static secret puts credentials inside scheduler payloads; a signature for one route could be replayed against another.',
    c5Decision:
      'Verify Upstash-Signature HS256 JWTs in lib/cronAuth.ts (timingSafeEqual, issuer Upstash, exp/nbf ±30s, SHA-256 body hash, and exact sub pathname equality), backed by a distributed Redis SET NX EX trigger throttle. tests/qstash-schedules.test.ts fails CI if worst-case daily messages (168 vs 108 normal) exceed 60% of the 1,000/day quota, if a target route lacks isCronAuthorized(req), or if timeouts exceed maxDuration + 30s.',
    c5Cost:
      'runsPerDay intentionally rejects non-minute/hour cron fields rather than guessing, and editing lib/cron/qstashSchedules.ts requires running npm run qstash:sync to update live schedules.',

    c6Title: '06 · Licence allow-list & SSRF-hardened image re-encoding',
    c6Problem:
      'Driver, team, car, and circuit pages need real photography without hotlinking external servers, serving restricted licences, or exposing serverless functions to SSRF, pixel bombs, or SVG XSS.',
    c6Failure:
      'A block-list misses odd NC/ND tags; following redirects automatically can hop off Wikimedia onto private IPs; a lying Content-Length or 100 MP image OOMs the function.',
    c6Decision:
      'Allow-list only CC BY, CC BY-SA, CC0, and Public Domain in classifyLicense (everything else rejected on doubt). downloadImage checks upload.wikimedia.org / thumb.wikimedia.org on every manual redirect hop (max 3), streams through readCapped (12 MiB hard ceiling), sniffs magic bytes (JPEG/PNG/WebP only—never SVG), and re-encodes WebP variants via Sharp with limitInputPixels: 60_000_000. Separate safeFetch blocks private/reserved IPv4 & IPv6 CIDRs and pins the resolved IP on a fresh socket.',
    c6Cost:
      'Entities without an allow-listed Wikimedia file render placeholders instead of press photos, and image ingestion spends cron time and Supabase Storage space.',

    secEyebrow: 'SECTION 03 · SECURITY CONTROLS',
    secTitle: 'Threat, control, proof',
    secIntro: 'Only controls implemented and verified in the repository. No planned mitigations are listed here.',
    secColThreat: 'Threat',
    secColControl: 'Control in code',
    secColProof: 'Proof',

    sec1Threat: 'Unauthorised cron triggers & cross-route signature replay',
    sec1Control:
      'Fail-closed isCronAuthorized verifies constant-time Bearer secret or Upstash-Signature HS256 JWT (issuer, exp/nbf ±30s, SHA-256 body hash, exact sub pathname match); Redis SET NX EX trigger throttle prevents rapid re-runs.',
    sec2Threat: 'SSRF & DNS rebinding on server-side HTTP fetches',
    sec2Control:
      '/api/f1-season restricts path to F1_SEASON_PATH_WHITELIST on hardcoded ERGAST_BASE; media download checks Wikimedia host allow-list on every manual redirect hop; safeFetch blocks non-public IPv4/IPv6 CIDRs, rejects numeric IPv4 spellings, strips cross-origin headers, and pins resolved IPs on fresh sockets.',
    sec3Threat: 'Pixel bombs, lying Content-Length & SVG script payloads',
    sec3Control:
      'Streaming 12 MiB hard cap (readCapped), magic-byte sniffing (JPEG/PNG/WebP only), Sharp WebP re-encoding with 60 MP input pixel ceiling (strips EXIF), and next/image remotePatterns locked to our own Supabase media bucket.',
    sec4Threat: 'Public database writes & internal diagnostic leakage',
    sec4Control:
      'Separate anon (RLS SELECT only) and service-role clients (getSupabaseAdmin throws if service key is absent—no silent anon fallback); REVOKE ALL + column-level GRANT SELECT on media_assets hides last_error, attempts, and rejected_files.',
    sec5Threat: 'Public route scraping & spoofed X-Forwarded-For bypass',
    sec5Control:
      'Upstash Redis sliding-window rate limits per route with in-memory fallback; prefers platform x-real-ip or rightmost x-forwarded-for hop; missing IP headers share a single fallback:unknown bucket at 1/5 normal capacity.',
    sec6Threat: 'LLM spend runaway & hallucinated or copied news text',
    sec6Control:
      'Fail-closed Redis UTC daily call cap on paid Vertex AI tier (VERTEX_DAILY_CALL_CAP = 16), 25s request timeouts, per-field character caps, 7-word shingle copy rejection, and number/name fact guard against source text.',
    sec7Threat: 'Error text, secret name, or internal route leak via health view',
    sec7Control:
      'getSystemReport parses its entire output through nested z.strictObject schemas (SystemReportSchema); unexpected keys, stacks, env names, IPs, and route paths cannot serialize.',
    sec8Threat: 'Silent secret misconfiguration & test-fixture leak in production',
    sec8Control:
      'Zod boot validation rejects whitespace-only secrets, requires symmetric credential pairs, freezes config objects, logs variable names only (never values), and unconditionally disables LIVE_SOURCE=replay in production.',
    sec9Threat: 'XSS, clickjacking, MIME sniffing & unvalidated query parameters',
    sec9Control:
      'Single-source CSP, HSTS preload, COOP same-origin, nosniff, Permissions-Policy, poweredByHeader: false, and strict Zod query schemas (z.strictObject) rejecting unknown keys with HTTP 400.',

    limitsEyebrow: 'SECTION 04 · LIMITS & OPEN WORK',
    limitsTitle: 'What is not done or carries a trade-off',
    limitsIntro: 'Known gaps verified directly in the repository rather than papered over.',
    lim1Title: '1,699 suppressed ESLint findings across 233 files',
    lim1Body:
      'eslint-suppressions.json holds legacy strict-type and security-plugin findings (largest buckets: 455 restrict-template-expressions, 245 detect-object-injection, 203 no-unnecessary-condition). New code must pass eslint --max-warnings=0 and suppressions may only shrink, but existing debt remains.',
    lim2Title: "script-src still includes 'unsafe-inline'",
    lim2Body:
      "lib/security/csp.ts allows 'unsafe-inline' scripts because ISR/static Next.js pages cannot attach per-request cryptographic nonces to Next's inline bootstrap scripts without making every cached page dynamic. Moving to strict nonce CSP requires dynamic rendering or edge nonce rewriting.",
    lim3Title: '56 anthology story images lack verified source records',
    lim3Body:
      'Every entry in data/stories/image-credits.ts (56 static PNGs under public/stories/) is currently marked status: "unverified" (legacy Canva exports and raw web files without recorded author/licence metadata). Unlike the Wikimedia media pipeline, these still await source verification or replacement.',
    lim4Title: 'No automated browser E2E failure suite yet',
    lim4Body:
      'Resilience paths (upstream timeouts, malformed payloads, Redis degradation, stale fallback) are covered by Vitest unit and route tests, but there is no e2e/ Playwright fault-injection suite in the repository yet to assert degraded UI rendering in a real browser.',
    lim5Title: 'Semantic limits of the guards and statistical model',
    lim5Body:
      'lib/news/factGuard.ts checks token presence, not syntax—it cannot detect a swapped subject and object when both names appear in the source. lib/insights/model.ts drops unclassified finishes, assumes no driver age curve, and ignores wet races and team orders. Without paid OpenF1 credentials, live sessions return the explicit restricted state.',

    runEyebrow: 'SECTION 05 · LOCAL RUN & LICENCES',
    runTitle: 'Run locally, data sources, and independence',
    runSubheading: 'Local setup',
    runIntro:
      'Requires Node 24.x (see package.json engines). Optional services degrade gracefully: without Redis keys rate limits and locks run in-memory; without LLM keys news keeps source text; without OpenF1 credentials live sessions show the restricted state.',
    licSubheading: 'Data sources & licences',
    licColSource: 'Source',
    licColScope: 'Used for',
    licColLicence: 'Licence / terms',
    licF1dbScope: 'Historical seasons (1950–present), archive index, driver–car dataset',
    licJolpicaScope: 'Current-season calendar, standings, qualifying, results & pit-stop snapshots',
    licOpenf1Scope: 'In-session live timing, race control, circuit pole laps & replay packs',
    licOpenMeteoScope: 'Circuit weather forecasts (cron-ingested into Postgres)',
    licOpenMeteoLic: 'Open-Meteo non-commercial API terms',
    licWikimediaScope: 'Driver, team, car & circuit photography (re-encoded to WebP)',
    licWikimediaLic: 'CC BY / CC BY-SA / CC0 / Public Domain allow-list only',
    licRssScope: 'Paddock news clustering & original summaries with publisher links',
    licRssLic: 'Original publisher attribution & direct source link on every item',
    indepHeading: 'Independence & non-commercial notice',
    indepBody:
      'Apex is an independent, unofficial, non-commercial engineering project. It is not affiliated with or endorsed by Formula 1, Formula One Licensing B.V., the FIA, or any team, driver, circuit, or sponsor. Formula 1, F1, FIA, Grand Prix, and all team, driver, and circuit names belong to their respective owners and appear solely for descriptive and historical context.',
    footerNote: 'Static engineering notes · zero third-party requests, zero web fonts, zero cookies.',
  },

  tr: {
    pageTitle: 'Apex — Mühendislik Notları',
    skipLink: 'Ana içeriğe geç',
    navCutWire: 'Bir hattı kes',
    navCarDriver: 'Araç mı pilot mu',
    navCases: 'Vaka notları',
    navSecurity: 'Güvenlik',
    navLimits: 'Sınırlar',
    navRun: 'Kurulum ve lisanslar',
    langToggleLabel: 'EN',
    langToggleAria: 'Dili İngilizceye çevir',

    heroEyebrow: 'APEX / MÜHENDİSLİK NOTLARI',
    heroTitle: 'Altı dış kaynak, tek öngörülebilir okuma hattı.',
    heroSummary:
      'Apex; Jolpica, F1DB, OpenF1, Open-Meteo, RSS ve Wikimedia Commons akışlarını Postgres anlık görüntüleri, Redis tek-uçuşlu kilitleri ve deterministik yedek kademeleri arkasında tutarlı biçimde birleştiren, dış kaynak kesintilerini tarayıcıya yansıtmayan bir Formula 1 veri sistemidir.',
    heroLiveLink: 'Canlı dağıtım',
    heroSourceLink: 'GitHub kaynak kodu',
    metaStackLabel: 'Çalışma zamanı',
    metaStackVal: 'Next.js 16 App Router · React 19 · TypeScript · Tailwind 4',
    metaInfraLabel: 'Veri ve durum',
    metaInfraVal: 'Supabase Postgres (RLS) · Upstash Redis & QStash · Supabase Storage',
    metaRoutesLabel: 'API yüzeyi',
    metaRoutesVal: '7 rota işleyicisi (4 imzalı cron, f1-season, live-timing, media)',
    metaBoundaryLabel: 'Tarayıcı sınırı',
    metaBoundaryVal: 'Tarayıcıdan Jolpica, OpenF1, RSS veya Wikimedia’ya 0 doğrudan istek',

    exhibitAEyebrow: 'GÖSTERİM A · ETKİLEŞİMLİ MODEL',
    exhibitATitle: 'Bir hattı kes',
    exhibitADesc:
      'Dış kaynağı, Postgres’i veya Redis’i devre dışı bırakın ya da bozuk bir yanıt gönderin; hangi kademenin cevap verdiğini, ziyaretçinin ne gördüğünü ve neyin reddedildiğini adım adım izleyin.',
    exhibitANote:
      'lib/data/f1.ts, lib/live/engine.ts ve lib/live/store.ts içindeki sunucu kurallarını yansıtan saf istemci modeli. Tüm doğruluk tablosu tests/pages-site.test.ts ile sınanır.',
    scenarioLegend: 'İstek yolu',
    scenarioCurrent: 'Güncel sezon (RSC)',
    scenarioArchive: 'Arşiv sezonu (1950–önceki)',
    scenarioLive: 'Canlı zamanlama (/api/live-timing)',
    wiresLegend: 'Arıza enjekte et',
    wireUpstream: 'Dış API erişilemez',
    wireDb: 'Postgres (Supabase) erişilemez',
    wireRedis: 'Upstash Redis erişilemez',
    wireMalformed: 'Bozuk dış yanıt (şema sapması)',
    wireStateOn: 'ARIZA AKTİF',
    wireStateOff: 'SAĞLIKLI',
    wireReset: 'Tüm hatları onar',
    traceAnswerLabel: 'Yanıt veren kademe',
    traceStatusLabel: 'Hat durumu',
    traceCacheLabel: 'Önbellek ömrü',
    traceDegradedLabel: 'Düşük kip işaretleri',
    traceStepsHeading: 'Adım adım değerlendirme',
    traceVisitorHeading: 'Ziyaretçi ne görür',
    traceRefusedHeading: 'Neler reddedilir',
    traceCodeHeading: 'Modellenen kaynak dosyalar',
    noneFlag: 'yok',

    status_ok: 'NORMAL',
    status_degraded: 'KISITLI / YEDEK',
    status_empty: 'BOŞ DURUM',
    status_error: 'ESKİ ÖNBELLEK VEYA 502',

    tier_tier1_db: 'Kademe 1 — Supabase f1_snapshots',
    tier_tier3_proxy: 'Kademe 3 — /api/f1-season (Jolpica vekili)',
    tier_none: 'Yok — açık boş/erişilemez durum',
    tier_live_redis_openf1: 'L1 bellek + Redis L2 + OpenF1',
    tier_live_l1_openf1: 'Örnek içi L1 bellek + OpenF1 (2× aralık)',
    tier_live_last_good_or_502: 'Son geçerli önbellek (≤60 sn) veya HTTP 502',

    cache_isr_season_86400s: 'ISR etiketi apex-current-season · en fazla 86.400 sn (sonraki seansla sınırlı)',
    cache_isr_archive_30d: 'Arşiv ISR ömrü (30 gün) · canlı yenileme yapılmaz',
    cache_isr_expire_600s: 'expirePageSoon() · kesinti kalıcı olmasın diye 600 sn ile sınırlanır',
    cache_edge_4s_swr_10s: 'public, s-maxage=4, stale-while-revalidate=10',
    cache_no_store_retry_15s: 'Cache-Control: no-store · Retry-After: 15 (502 durumunda)',

    outcome_hit: 'İSABET',
    outcome_miss: 'YOK',
    outcome_degraded: 'YEDEK',
    outcome_refused: 'RED',
    outcome_skipped: 'ATLANDI',
    outcome_fail: 'HATA',

    stepName_tier1_db: 'Kademe 1 · Postgres',
    stepName_tier2_static: 'Kademe 2 · Statik JSON',
    stepName_tier3_proxy: 'Kademe 3 · Jolpica vekili',
    stepName_obs_redis: 'Redis · Gözlem / Hız sınırı',
    stepName_live_lock: 'Redis · Tek-uçuş kilidi',
    stepName_live_upstream: 'OpenF1 · Üst kaynak yoklaması',
    stepName_live_guard: 'Zod · Satır sınırı',

    step_db_hit_current: 'f1_snapshots tablosundan taze güncel sezon MRData satırı döndü (RLS altında anon istemci).',
    step_db_hit_archive: 'f1_snapshots içindeki değişmez F1DB arşiv satırı döndü.',
    step_db_fail_expire: 'Sorgu başarısız oldu veya zaman aşımına uğradı; expirePageSoon() ömrü 600 sn’ye çekti.',
    step_static_skipped: 'Kademe 1 yanıt verdiği için okunmadı.',
    step_static_miss: 'readPublicJson() kontrol edildi; varsayılan dağıtımda public/data/f1 bulunmuyor.',
    step_proxy_skipped_fresh: 'Postgres taze ve içerikçe geçerli satır tuttuğu için çağrılmadı.',
    step_proxy_hit_live: '/api/f1-season yol izin listesini doğruladı, Jolpica’dan 8 sn içinde MRData döndürdü.',
    step_proxy_upstream_down: 'Jolpica 8 sn’de zaman aşımına uğradı veya 5xx döndü; okuma katmanı null verdi.',
    step_proxy_malformed_rejected: 'Yanıtta MRData zarfı yok; hasMrData() reddetti ve null döndürdü.',
    step_proxy_refused_archive: 'season >= CURRENT_SEASON kapısı tarafından engellendi; arşiv asla Jolpica’ya gitmez.',
    step_redis_ok_tier1: 'Kademe 1 okumaları sayaç yazmaz; hız sınırı Redis kayan penceresini kullanır.',
    step_redis_recorded_t3: 'scheduleReadTier(3) yanıt sonrası after() ile apex:obs:tier:<tarih> sayacını artırır.',
    step_redis_degraded_page: 'Hız sınırı örnek içi belleğe düşer; sayfa üretimi etkilenmez.',
    step_redis_degraded_tier: 'Yedek sayaç yazımı sessizce atlanır (hata fırlatmaz); hız sınırı bellekte sürer.',
    step_redis_no_tier_hit: 'Kaydedilecek Kademe 2/3 kullanımı yok.',
    step_redis_unused_archive: 'Arşiv veritabanı okuması Redis’e dokunmaz.',
    step_live_db_isolated: 'Postgres canlı yolun dışındadır; canlı zamanlama yalnız L1 + Redis + OpenF1 okur.',
    step_live_db_isolated_down: 'Postgres kesintisi etkisiz: canlı zamanlama Supabase’ten tamamen ayrıştırılmış.',
    step_live_redis_lock: 'SET apex:live:lock NX PX 3500 örnekleri eşgüdümler; kilidi alamayan L2 durumunu sunar.',
    step_live_redis_down: 'Örnek içi belleğe ve 3,5 sn yerel kilide düşer; yoklama aralığı 2 katına çıkar.',
    step_live_upstream_ok: 'Süresi dolan gruplar 54/60 istek/dk bütçesi ve 8 sn zaman aşımı içinde paralel çekildi.',
    step_live_upstream_dirty: 'OpenF1 şeması kaymış veya eksik satırlar içeren bir yanıt verdi.',
    step_live_upstream_down: 'OpenF1 başarısız; bütçeyi yakmamak için 10 sn hata soğuma süresi yazıldı.',
    step_live_zod_ok: 'Tüm satırlar parseValidRows() şemalarından geçip LiveTimingV2Response içine birleşti.',
    step_live_zod_drop: 'Bozuk satırlar parseValidRows() ile tek tek elenip uyarılandı; sağlam satırlar korundu.',
    step_live_guard_skipped: 'Doğrulanacak dış yanıt yok.',

    visitor_current_db_ok: 'Güncel sezon takvimi ve puan durumu Postgres’ten sıfır dış kaynak gecikmesiyle gelir.',
    visitor_current_db_redis_down: 'Sayfa Postgres’ten eksiksiz açılır; hız sınırı örnek içi bellekte devam eder.',
    visitor_current_proxy_ok: 'Güncel sezon verisi Kademe 3 vekilinden gelir; sayfa 600 sn içinde Postgres’i tekrar dener.',
    visitor_current_proxy_redis_down: 'Veri Kademe 3 vekilinden gelir; yedek sayaç yazımı hata vermeden atlanır.',
    visitor_current_malformed: 'Bozuk hücreler yerine açık boş/erişilemez durum gösterilir; 600 sn içinde yeniden denenir.',
    visitor_current_all_down: '500 çökmesi olmadan açık boş/erişilemez durum gösterilir; 600 sn içinde yeniden denenir.',
    visitor_archive_db_ok: 'Tarihsel sezon Postgres’teki F1DB satırlarından 30 günlük önbellekle sunulur.',
    visitor_archive_db_down: 'Açık erişilemez durum gösterilir; arşiv sayfaları Jolpica’ya vekil isteği atmayı reddeder.',
    visitor_live_ok: 'Canlı zamanlama v2 (sıralama, farklar, lastikler, yarış kontrolü, hava) uçta 4 sn önbelleklenir.',
    visitor_live_redis_down: 'Canlı akış degraded: ["redis"] işaretiyle ve 2× yavaş yoklama aralığıyla (hızlı grup 10 sn) sürer.',
    visitor_live_malformed: 'Yalnız geçerli satırlardan oluşan tutarlı tablo gösterilir; bozuk satırlar arayüze sızmaz.',
    visitor_live_malformed_redis_down: 'Geçerli satırlar 2× yerel aralıkla ve degraded: ["redis"] işaretiyle sunulur.',
    visitor_live_upstream_down: 'Son geçerli durum (≤60 sn) no-store ile döner, soğuk başlangıçta 502 verilir; Tekrar kipi açıkça kullanılabilir.',
    visitor_live_upstream_redis_down: 'Örnek içi son geçerli durum (≤60 sn, no-store) veya 502 döner; Tekrar kipi erişilebilir kalır.',

    refused_unneeded_upstream: 'Postgres satırı taze ve içerikçe geçerliyken canlı Jolpica çağrısı.',
    refused_anon_writes: 'Halka açık okuma yollarından veritabanı yazımı (RLS altında anon yalnızca SELECT yapabilir).',
    refused_long_cache_outage: 'Bir kesinti veya yedek yanıtın 86.400 sn boyunca önbellekte kalması.',
    refused_8s_hang: '8 sn AbortController sınırını aşan askıda dış kaynak bağlantıları.',
    refused_proxy_non_whitelist: 'path dışındaki sorgu anahtarları veya F1_SEASON_PATH_WHITELIST’e uymayan yollar.',
    refused_missing_mrdata: 'MRData zarfı taşımayan bozuk üst kaynak JSON’u (hasMrData reddeder).',
    refused_archive_jolpica: 'CURRENT_SEASON öncesi sezonlar için canlı Jolpica vekil çağrıları.',
    refused_stampede: 'apex:live:lock tutulurken farklı sunucu örneklerinin paralel üst kaynak isteği atması.',
    refused_over_budget: '54 istek/dk üstünde hızlı-olmayan çağrılar ve 60 istek/dk sert sınırı üstünde tüm çağrılar.',
    refused_bad_openf1_rows: 'Zod şemasını geçemeyen OpenF1 satırları (hata fırlatmadan tek tek elenir).',
    refused_cdn_cache_cold_error: 'Soğuk başlangıç hatalarının veya sahte { live: false } yanıtlarının CDN’de önbelleklenmesi.',
    refused_error_storm: '10 sn soğuma penceresi içinde hata veren OpenF1 gruplarını yeniden yoklamak.',

    exhibitBEyebrow: 'GÖSTERİM B · KARMA ETKİLİ MODEL',
    exhibitBTitle: 'Araç mı, pilot mu?',
    exhibitBIntro:
      'Aşağıdaki tüm sayılar çalışma zamanında kırpılmış F1DB varyans ayrıştırma veri setinden okunur (en büyük bağlantılı takım arkadaşı bileşeni üzerinde Blom normal puanları + REML karma etkili model).',
    exhibitBEraHeading: 'On yıllara göre varyans payı (nokta tahmini ve bootstrap aralığı)',
    exhibitBLegendCar: 'Araç',
    exhibitBLegendDriver: 'Pilot',
    exhibitBLegendNoise: 'Yarış gürültüsü',
    exhibitBIntervalNote: 'Çizgiler bootstrap aralıklarını [alt, üst] gösterir; yıldız (*) henüz tamamlanmamış on yılı işaretler.',
    exhibitBOverallHeading: 'Tüm dönem ayrıştırması ve örneklem dışı doğrulama',
    exhibitBChainHeading: 'Arada kaç takım arkadaşı var?',
    exhibitBChainDesc:
      'Model araç ile pilotu yalnızca ortak ekipman üzerinden ayırabildiği için dönemler arası kıyaslama takım arkadaşı grafına dayanır. En kısa zinciri görmek için iki pilot seçin (sık birlikte yarışan ikililer önceliklendirilir).',
    exhibitBFromLabel: 'Başlangıç pilotu',
    exhibitBToLabel: 'Hedef pilot',
    exhibitBSwap: 'Değiştir',
    exhibitBHonestLabel: 'Modelin ıskaladıkları',
    exhibitBHonestText:
      'Sınıflandırılmamış tüm bitişleri dışarıda bırakır (hem mekanik arızayı hem pilot hatasını gizler), yaş eğrisi olmadan sabit bir kariyer yeteneği varsayar, takım emirlerini ve yağmurlu yarışları ayırmaz; müşteri araçlarını yalnızca katılımcı kaydı bulunabildiğinde ayırır.',
    exhibitBLoading: './site/data/driver-car.json verisi yükleniyor…',
    exhibitBError: './site/data/driver-car.json yüklenemedi. Etkileşimli grafikleri görmek için docs/ dizinini HTTP üzerinden sunun.',
    exhibitBStatSeasons: 'Sezon aralığı',
    exhibitBStatRaces: 'Yarış',
    exhibitBStatObs: 'Sınıflandırılmış bitiş',
    exhibitBStatExcluded: 'Dışlanan satır',
    exhibitBStatGraph: 'Bağlantılı pilot',
    exhibitBStatCars: 'Sezon aracı',
    exhibitBValTitle: 'Örneklem dışı takım arkadaşı düelloları',
    exhibitBValModel: 'REML modeli',
    exhibitBValRaw: 'Ham ortalama',
    exhibitBValCoin: 'Yazı-tura',
    exhibitBValAcc: 'Doğruluk',
    exhibitBValBrier: 'Brier',
    exhibitBValLogLoss: 'Log-kayıp',
    exhibitBColDecade: 'On yıl',
    exhibitBColCar: 'Araç [alt–üst]',
    exhibitBColDriver: 'Pilot [alt–üst]',
    exhibitBColNoise: 'Gürültü [alt–üst]',
    exhibitBColObs: 'n',
    exhibitBHopsZero: '0 adım — aynı pilot seçili.',
    exhibitBHopsNone: 'Bu iki pilot arasında takım arkadaşı zinciri bulunamadı.',
    exhibitBHopsSingular: '1 takım arkadaşı adımı',
    exhibitBHopsPlural: 'takım arkadaşı adımı',
    exhibitBRacesSingular: 'yarış',
    exhibitBRacesPlural: 'yarış',
    exhibitBSkillLabel: 'Yetenek (%90 GA)',

    casesEyebrow: 'BÖLÜM 02 · ALTI VAKA NOTU',
    casesTitle: 'Sorunlar, ödünler ve ayakta kalan kod',
    casesIntro:
      'Depodan altı somut mühendislik problemi: neyin ters gittiği ya da gidebileceği, ne karar verildiği, bunun maliyeti ve onu koruyan dosya ile test.',
    labelProblem: 'Sorun',
    labelFailure: 'Ne ters gitti / gidebilir',
    labelDecision: 'Karar',
    labelCost: 'Maliyeti',
    labelProof: 'Kanıt',

    c1Title: '01 · 60 istek/dk sınırı altında tek-uçuşlu canlı yoklama',
    c1Problem:
      'OpenF1 Sponsor katmanı dakikada 60 istekle sert sınır koyarken, sunucusuz işlevler yarış sırasında birden çok sıcak örneğe yayılır.',
    c1Failure:
      'Eşzamanlı ziyaretçiler farklı örneklerden paralel OpenF1 çağrıları tetikleyip 429 fırtınası başlatabilir ya da soğuk başlangıç hatasını CDN’de { live: false } diye önbellekleyebilir.',
    c1Decision:
      'Örnekler L1 bellek (< 2 sn) + Upstash Redis (apex:live:state:v2 EX 120) üzerinden silinmeyen süreli kilit (SET apex:live:lock NX PX 3500), süreç içi inflight birleştirme ve 54 yumuşak / 60 sert istek/dk kayan bütçeyle eşgüdümlenir. Redis düştüğünde yoklama aralığı otomatik iki katına çıkar.',
    c1Cost:
      'Kilidi alan örnek yarıda çökerse kilit erken silinmediği için en fazla 3,5 sn ek gecikme oluşur; Redis kesintisinde güncelleme sıklığı yarıya iner.',

    c2Title: '02 · React dışında bit-paketli ikili tekrar hareketi',
    c2Problem:
      'İki saatlik bir yarıştaki 20 aracı 2 Hz örnekleme ile 60 fps akıcı biçimde oynatmak; bunu çok megabaytlık JSON taşımadan ve saniyede 60 React yenilemesi tetiklemeden yapmak.',
    c2Failure:
      'Ham (x, y) JSON akışları yükü şişirir; yüksek frekanslı araç koordinatlarını veya player.t değerini React durumuna almak ana iş parçacığını tıkar ve arka plan sekmelerde pili tüketir.',
    c2Decision:
      'Her araç örneği tek bir little-endian Uint16 içine paketlenir (APXM v1: 14 bayt başlık, 14 bit pist ilerlemesi 0..16383, 14. bit DRS, 15. bit pist dışı, çakışma korumalı 0xFFFF eksik değeri) ve 2048 girdili yay uzunluğu tablosuyla (LUT) izdüşürülür. replayStateAt(pack, t) saf işlevdir ve lib/live/merge.ts mantığını birebir yeniden kullanır; TrackCanvas sekme gizlenince veya görünür alandan çıkınca duran tek bir requestAnimationFrame döngüsüyle çizer, azaltılmış harekette 1 Hz’e iner.',
    c2Cost:
      'Araçlar tek boyutlu merkez çizgisine oturur (yanal geçiş çizgileri ve pit geometrisi offLine bitine indirgenir) ve ikili parçalar düz JSON gibi çıplak gözle okunamaz.',

    c3Title: '03 · Postgres UNIQUE anahtarında NULL ve TOCTOU yarışı',
    c3Problem:
      'f1_snapshots tablosu hem yarış turu satırlarını (round = 1..99) hem de sezon düzeyindeki satırları (takvim ve puan durumu için round IS NULL) birlikte tutar.',
    c3Failure:
      'Standart PostgreSQL UNIQUE(season, round, type) kısıtı her NULL değerini farklı saydığı için .upsert() sessizce mükerrer takvim ve puan durumu satırları ekledi. Önce güncelle, yoksa ekle yaklaşımı ise iki eşzamanlı kapsayıcının 0 satır güncelleyip eklemede çarpıştığı TOCTOU yarışı doğurdu.',
    c3Decision:
      '(season, type) WHERE round IS NULL üzerinde kısmi tekil indeks tanımlandı ve yazma yolu atomik önce-INSERT modeline çevrildi: 23505 tekillik hatası yakalanıp UPDATE’e düşülür.',
    c3Cost:
      'Sezon satırı bir kez oluştuktan sonra her yenileme iki gidiş-geliş öder (beklenen 23505 + UPDATE) ve round === null yolu normal tur upsert’ünden ayrı tutulmak zorundadır.',

    c4Title: '04 · Olgu özetiyle compare-and-swap ve üretilen metinde olgu kapısı',
    c4Problem:
      'Yarış sonrası hikâyeler ve iki dilli RSS özetleri örtüşen cron tetikleri ve dış dil modelleriyle çalışır; geçici ve kesin sonuçlar sırasız gelebilir, modeller sayı uydurabilir veya kaynağı kopyalayabilir.',
    c4Failure:
      'Yavaş kalan bir geçici OpenF1 yazımı kesin Jolpica hikâyesini ezebilir; yarış sonrası cezalar eski anlatıyı yayında bırakabilir; dil modeli kaynakta olmayan tur sayısı uydurabilir veya cümle kopyalayabilir.',
    c4Decision:
      'Anahtarları sıralanmış kanonik facts JSON’u SHA-256 ile özetlenir; race_stories güncellemeleri .eq("facts_hash", expectedHash) ve source_final = false koşuluyla compare-and-swap yapılır—olgular değişirse eski anlatı silinir, geçici sonuç kesin satırı ezemez. Haberlerde kaynakla 7+ ardışık sözcük örtüşen taslaklar (copiesSource) ile kaynakta geçmeyen sayı veya bilinen pilot/takım adı taşıyan başlıklar (headlineFactsInSources) reddedilir.',
    c4Cost:
      'factGuard.ts içinde belgelenmiş kör nokta: kaynakta iki ad da geçiyorsa özne-nesne takası ("Russell, Antonelli’nin önünde" yerine tersi) geçer; sıkı eşleşme geçerli birim dönüşümlerini de eleyebilir.',

    c5Title: '05 · Birim test olarak zamanlama bütçesi ve imzalı cron rotaları',
    c5Problem:
      'GitHub Actions zamanlanmış işleri düşük trafikli depoda çoğu çalışmayı düşürdü (10 dakikalık iş için ölçülen ortanca boşluk ~5 saat); Upstash QStash ücretsiz katmanına geçmekse günlük 1.000 mesaj sınırı (yeniden denemeler dahil) ve kapalı-fail cron güvenliği gerektirir.',
    c5Failure:
      'Masum bir sıklık artışı günlük kotayı sessizce aşabilir; statik sır iletmek kimlik bilgisini zamanlayıcı yüküne taşır; bir rota için alınan imza başka bir cron rotasında tekrar oynatılabilir.',
    c5Decision:
      'lib/cronAuth.ts, Upstash-Signature HS256 JWT’lerini sabit zamanlı timingSafeEqual, Upstash yayıncısı, ±30 sn exp/nbf, SHA-256 gövde özeti ve birebir sub yol eşitliğiyle doğrular; üzerine Redis SET NX EX tetik freni ekler. tests/qstash-schedules.test.ts en kötü gün yükü (168; normal günde 108) 1.000/gün kotasının %60’ını geçerse, hedef rota isCronAuthorized(req) taşımıyorsa veya zaman aşımı maxDuration + 30 sn’yi aşarsa CI’ı kırar.',
    c5Cost:
      'runsPerDay tahmin yürütmek yerine dakika/saat dışındaki cron alanlarını bilerek reddeder ve lib/cron/qstashSchedules.ts değişikliklerinin canlıya yansıması için npm run qstash:sync gerekir.',

    c6Title: '06 · Lisans izin listesi ve SSRF korumalı görsel yeniden kodlama',
    c6Problem:
      'Pilot, takım, araç ve pist sayfaları dış sunuculara sıcak bağlantı vermeden, telif ihlali yapmadan ve sunucusuz işlevleri SSRF, piksel bombası veya SVG betiğine açmadan gerçek fotoğraf göstermelidir.',
    c6Failure:
      'Kara liste alışılmadık NC/ND etiketlerini kaçırır; otomatik yönlendirme Wikimedia’dan çıkıp iç ağ IP’sine sıçrayabilir; yalan Content-Length veya 100 MP görsel belleği taşırır.',
    c6Decision:
      'classifyLicense yalnızca CC BY, CC BY-SA, CC0 ve Kamu Malı izin listesini kabul eder; şüphede reddeder. downloadImage her elle yönlendirme adımında (en fazla 3) upload.wikimedia.org / thumb.wikimedia.org denetimi yapar, readCapped ile 12 MiB akış sınırı koyar, sihirli baytlarla yalnızca JPEG/PNG/WebP kabul eder (SVG hiç saklanmaz) ve Sharp ile 60 MP sınırında EXIF temizlenmiş WebP üretir. Ayrı safeFetch özel/ayrılmış IPv4/IPv6 bloklarını keser ve çözülen IP’yi taze sokete sabitler.',
    c6Cost:
      'İzin listesinde Wikimedia fotoğrafı olmayan varlıklar basın görseli yerine yer tutucu gösterir; görsel işleme cron süresi ve Supabase Storage alanı tüketir.',

    secEyebrow: 'BÖLÜM 03 · GÜVENLİK DENETİMLERİ',
    secTitle: 'Tehdit, önlem, kanıt',
    secIntro: 'Yalnızca kodda uygulanmış ve doğrulanmış denetimler. Planlanan önlemler burada yer almaz.',
    secColThreat: 'Tehdit',
    secColControl: 'Koddaki denetim',
    secColProof: 'Kanıt',

    sec1Threat: 'Yetkisiz cron tetiklemesi ve rotalar arası imza tekrarı',
    sec1Control:
      'Kapalı-fail isCronAuthorized sabit zamanlı Bearer sırrı veya Upstash-Signature HS256 JWT (yayıncı, ±30 sn exp/nbf, SHA-256 gövde özeti, birebir sub yol eşleşmesi) doğrular; Redis SET NX EX tetik freni art arda çalıştırmayı keser.',
    sec2Threat: 'Sunucu tarafı HTTP çağrılarında SSRF ve DNS rebinding',
    sec2Control:
      '/api/f1-season, path değerini sabit ERGAST_BASE üzerinde F1_SEASON_PATH_WHITELIST ile sınırlar; görsel indirme her elle yönlendirme adımında Wikimedia alan adını doğrular; safeFetch özel IPv4/IPv6 CIDR’larını ve sayısal IPv4 yazımlarını reddeder, köken değişince başlıkları temizler ve çözülen IP’yi taze sokete sabitler.',
    sec3Threat: 'Piksel bombası, sahte Content-Length ve SVG betik yükleri',
    sec3Control:
      'Akış sırasında 12 MiB sert tavan (readCapped), sihirli bayt doğrulaması (yalnızca JPEG/PNG/WebP), 60 MP tavanlı Sharp WebP yeniden kodlaması (EXIF silinir) ve yalnızca kendi Supabase media kovasına kilitli next/image remotePatterns.',
    sec4Threat: 'Halka açık veritabanı yazımı ve iç tanılama sütunu sızıntısı',
    sec4Control:
      'Ayrı anon (RLS yalnızca SELECT) ve service-role istemcileri (getSupabaseAdmin anahtar yoksa sessizce anon’a düşmez, hata fırlatır); media_assets üzerinde REVOKE ALL + sütun düzeyinde GRANT SELECT ile last_error, attempts ve rejected_files gizlenir.',
    sec5Threat: 'Halka açık rota kazıma ve sahte X-Forwarded-For aşımı',
    sec5Control:
      'Bellek yedekli Upstash Redis kayan pencere hız sınırları; platformun koyduğu x-real-ip veya en sağdaki x-forwarded-for adımını kullanır; IP başlığı eksik istekler atlanmaz, normal kapasitenin 1/5’iyle tek fallback:unknown kovasını paylaşır.',
    sec6Threat: 'Dil modeli maliyet taşması ve uydurma/kopya haber metni',
    sec6Control:
      'Ücretli Vertex AI katmanında kapalı-fail günlük UTC Redis sınırı (VERTEX_DAILY_CALL_CAP = 16), 25 sn zaman aşımı, alan bazlı karakter üst sınırları, 7 sözcüklü kopya reddi ve kaynak metne karşı sayı/ad olgu koruması.',
    sec7Threat: 'Sistem durumu ekranından hata metni, sır adı veya iç rota sızıntısı',
    sec7Control:
      'getSystemReport tüm çıktıyı iç içe z.strictObject şemalarından (SystemReportSchema) geçirir; beklenmeyen alanlar, yığın izleri, ortam değişken adları, IP’ler ve rota yolları dışarı çıkamaz.',
    sec8Threat: 'Sessiz gizli anahtar hatası ve canlıda test verisi sızıntısı',
    sec8Control:
      'Açılışta Zod ortam doğrulaması yalnızca boşluk içeren sırları reddeder, çiftli kimlik bilgilerini zorunlu kılar, yapılandırmayı dondurur, yalnızca değişken adını loglar ve üretimde LIVE_SOURCE=replay kipini koşulsuz kapatır.',
    sec9Threat: 'XSS, tıklama hırsızlığı, MIME tahmini ve doğrulamasız sorgu parametreleri',
    sec9Control:
      'Tek kaynaklı CSP, HSTS preload, COOP same-origin, nosniff, Permissions-Policy, poweredByHeader: false ve bilinmeyen anahtarları HTTP 400 ile reddeden katı Zod sorgu şemaları (z.strictObject).',

    limitsEyebrow: 'BÖLÜM 04 · SINIRLAR VE TAMAMLANMAMIŞ İŞLER',
    limitsTitle: 'Henüz yapılmayanlar ve bilinçli ödünler',
    limitsIntro: 'Üstü örtülmeden doğrudan depodan doğrulanmış açık noktalar.',
    lim1Title: '233 dosyada 1.699 bastırılmış ESLint bulgusu',
    lim1Body:
      'eslint-suppressions.json eski tip-duyarlı ve güvenlik eklentisi bulgularını tutar (en büyük kalemler: 455 restrict-template-expressions, 245 detect-object-injection, 203 no-unnecessary-condition). Yeni kod eslint --max-warnings=0 geçmek zorundadır ve liste yalnızca küçülebilir; ancak geçmiş borç hâlâ duruyor.',
    lim2Title: "script-src politikasında hâlâ 'unsafe-inline' var",
    lim2Body:
      "lib/security/csp.ts betikler için 'unsafe-inline' izni verir; çünkü ISR/statik Next.js sayfaları önbelleklenebilirliğini bozmadan Next’in satır içi önyükleme betiklerine istek başına nonce ekleyemez. Sıkı nonce CSP’ye geçmek dinamik sunum veya uç katmanda nonce enjeksiyonu gerektirir.",
    lim3Title: '56 antoloji hikâye fotoğrafının kaynak kaydı doğrulanmadı',
    lim3Body:
      'data/stories/image-credits.ts içindeki tüm girdiler (public/stories/ altındaki 56 statik PNG) şu an status: "unverified" durumundadır (yazar/lisans üstverisi bulunmayan eski Canva çıktıları ve ham web dosyaları). Wikimedia medya hattından farklı olarak bunların kaynak doğrulaması veya değişimi henüz açık.',
    lim4Title: 'Arıza senaryoları için otomatik tarayıcı E2E paketi henüz yok',
    lim4Body:
      'Dayanıklılık yolları (üst kaynak zaman aşımı, bozuk yük, Redis düşüşü, bayat yedek) Vitest birim ve rota testleriyle kapsanıyor; ancak gerçek tarayıcıda bozulmuş arayüz durumlarını sınayan bir e2e/ Playwright arıza enjeksiyon paketi depoda henüz kurulmadı.',
    lim5Title: 'Koruyucuların ve istatistik modelinin anlamsal sınırları',
    lim5Body:
      'lib/news/factGuard.ts sözdizimini değil sözcük varlığını denetler; iki ad da kaynakta varsa özne-nesne yer değişikliğini yakalayamaz. lib/insights/model.ts sınıflandırılmamış bitişleri dışlar, pilot yaş eğrisi kullanmaz ve yağmurlu yarışlarla takım emirlerini ayırmaz. Ücretli OpenF1 kimliği olmadan canlı seanslar açık kısıtlı durum döner.',

    runEyebrow: 'BÖLÜM 05 · YEREL KURULUM VE LİSANSLAR',
    runTitle: 'Yerelde çalıştırma, veri kaynakları ve bağımsızlık',
    runSubheading: 'Yerel kurulum',
    runIntro:
      'Node 24.x gerekir (package.json engines). İsteğe bağlı servisler yumuşak biçimde yedeklenir: Redis yoksa hız sınırları ve kilitler bellekte çalışır; dil modeli anahtarı yoksa haberler kaynak metnini korur; OpenF1 kimliği yoksa canlı seanslar kısıtlı durum gösterir.',
    licSubheading: 'Veri kaynakları ve lisanslar',
    licColSource: 'Kaynak',
    licColScope: 'Kullanım alanı',
    licColLicence: 'Lisans / koşullar',
    licF1dbScope: 'Tarihsel sezonlar (1950–günümüz), arşiv dizini, araç–pilot veri seti',
    licJolpicaScope: 'Güncel sezon takvimi, puan durumu, sıralama, sonuçlar ve pit stop kayıtları',
    licOpenf1Scope: 'Seans içi canlı zamanlama, yarış kontrolü, pist pole turları ve tekrar paketleri',
    licOpenMeteoScope: 'Pist hava tahminleri (cron ile Postgres’e yazılır)',
    licOpenMeteoLic: 'Open-Meteo ticari olmayan API koşulları',
    licWikimediaScope: 'Pilot, takım, araç ve pist fotoğrafları (WebP olarak yeniden kodlanır)',
    licWikimediaLic: 'Yalnızca CC BY / CC BY-SA / CC0 / Kamu Malı izin listesi',
    licRssScope: 'Padok haber kümeleme ve yayıncı bağlantılı özgün özetler',
    licRssLic: 'Her haberde özgün yayıncı atfı ve doğrudan kaynak bağlantısı',
    indepHeading: 'Bağımsızlık ve ticari olmama bildirimi',
    indepBody:
      'Apex bağımsız, resmî olmayan ve kâr amacı gütmeyen bir mühendislik projesidir. Formula 1, Formula One Licensing B.V., FIA veya herhangi bir takım, pilot, pist ya da sponsor ile bağlantılı değildir ve onaylanmamıştır. Formula 1, F1, FIA, Grand Prix ve ilgili tüm takım, pilot ve pist adları kendi hak sahiplerine aittir; yalnızca betimleyici ve tarihsel bağlamda kullanılır.',
    footerNote: 'Statik mühendislik notları · sıfır üçüncü taraf isteği, sıfır web fontu, sıfır çerez.',
  },
};

/** Safe lookup without dynamic bracket indexing (satisfies security/detect-object-injection). */
export function getDict(lang) {
  return lang === 'tr' ? COPY.tr : COPY.en;
}

export function t(lang, key) {
  const dict = getDict(lang);
  const entry = Object.entries(dict).find(([k]) => k === key);
  return entry ? entry[1] : key;
}
