/**
 * Pure client-side model of Apex's read path, live timing coordinator, and
 * driver-teammate graph. Mirrors server code in:
 *   - lib/data/f1.ts
 *   - lib/cache/pageCache.ts
 *   - lib/observe/tier.ts
 *   - lib/live/engine.ts
 *   - lib/live/store.ts
 *   - lib/live/cadence.ts
 *   - lib/live/types.ts
 *   - app/api/f1-season/route.ts
 *   - app/api/live-timing/route.ts
 *   - lib/insights/load.ts
 */

/** @type {readonly ('current' | 'archive' | 'live')[]} */
export const SCENARIOS = Object.freeze(['current', 'archive', 'live']);

/**
 * @typedef {{
 *   scenario?: 'current' | 'archive' | 'live',
 *   upstreamDown?: boolean,
 *   dbDown?: boolean,
 *   redisDown?: boolean,
 *   malformed?: boolean,
 * }} ReadPathInput
 */

/** @type {Readonly<Required<ReadPathInput>>} */
export const WIRE_DEFAULTS = Object.freeze({
  scenario: 'current',
  upstreamDown: false,
  dbDown: false,
  redisDown: false,
  malformed: false,
});

const CURRENT_REFS = Object.freeze([
  { label: 'lib/data/f1.ts', path: 'lib/data/f1.ts' },
  { label: 'lib/cache/pageCache.ts', path: 'lib/cache/pageCache.ts' },
  { label: 'lib/observe/tier.ts', path: 'lib/observe/tier.ts' },
  { label: 'app/api/f1-season/route.ts', path: 'app/api/f1-season/route.ts' },
]);

const ARCHIVE_REFS = Object.freeze([
  { label: 'lib/data/f1.ts', path: 'lib/data/f1.ts' },
  { label: 'lib/cache/pageCache.ts', path: 'lib/cache/pageCache.ts' },
  { label: 'tests/f1-read-fallback.test.ts', path: 'tests/f1-read-fallback.test.ts' },
]);

const LIVE_REFS = Object.freeze([
  { label: 'lib/live/engine.ts', path: 'lib/live/engine.ts' },
  { label: 'lib/live/store.ts', path: 'lib/live/store.ts' },
  { label: 'lib/live/cadence.ts', path: 'lib/live/cadence.ts' },
  { label: 'lib/live/types.ts', path: 'lib/live/types.ts' },
  { label: 'app/api/live-timing/route.ts', path: 'app/api/live-timing/route.ts' },
]);

function normalizeScenario(raw) {
  if (raw === 'archive' || raw === 'live') return raw;
  return 'current';
}

function simulateCurrentSeason({ upstreamDown, dbDown, redisDown, malformed }) {
  if (!dbDown) {
    return {
      scenario: 'current',
      status: redisDown ? 'degraded' : 'ok',
      answeringTier: 'tier1_db',
      cachePolicy: 'isr_season_86400s',
      degradedFlags: redisDown ? ['redis'] : [],
      steps: [
        { id: 'tier1_db', outcome: 'hit', detailKey: 'step_db_hit_current' },
        { id: 'tier2_static', outcome: 'skipped', detailKey: 'step_static_skipped' },
        { id: 'tier3_proxy', outcome: 'skipped', detailKey: 'step_proxy_skipped_fresh' },
        {
          id: 'obs_redis',
          outcome: redisDown ? 'degraded' : 'hit',
          detailKey: redisDown ? 'step_redis_degraded_page' : 'step_redis_ok_tier1',
        },
      ],
      visitorKey: redisDown ? 'visitor_current_db_redis_down' : 'visitor_current_db_ok',
      refusedKeys: ['refused_unneeded_upstream', 'refused_anon_writes'],
      refs: CURRENT_REFS,
    };
  }

  // DB down -> expirePageSoon() (600s) -> Tier 2 static checked (absent in default deploy) -> Tier 3 Jolpica proxy
  const baseSteps = [
    { id: 'tier1_db', outcome: 'fail', detailKey: 'step_db_fail_expire' },
    { id: 'tier2_static', outcome: 'miss', detailKey: 'step_static_miss' },
  ];

  if (upstreamDown) {
    const flags = ['db', 'upstream'];
    if (redisDown) flags.push('redis');
    return {
      scenario: 'current',
      status: 'empty',
      answeringTier: 'none',
      cachePolicy: 'isr_expire_600s',
      degradedFlags: flags,
      steps: [
        ...baseSteps,
        { id: 'tier3_proxy', outcome: 'fail', detailKey: 'step_proxy_upstream_down' },
        {
          id: 'obs_redis',
          outcome: redisDown ? 'degraded' : 'skipped',
          detailKey: redisDown ? 'step_redis_degraded_tier' : 'step_redis_no_tier_hit',
        },
      ],
      visitorKey: 'visitor_current_all_down',
      refusedKeys: ['refused_long_cache_outage', 'refused_8s_hang', 'refused_proxy_non_whitelist'],
      refs: CURRENT_REFS,
    };
  }

  if (malformed) {
    const flags = ['db', 'malformed'];
    if (redisDown) flags.push('redis');
    return {
      scenario: 'current',
      status: 'empty',
      answeringTier: 'none',
      cachePolicy: 'isr_expire_600s',
      degradedFlags: flags,
      steps: [
        ...baseSteps,
        { id: 'tier3_proxy', outcome: 'refused', detailKey: 'step_proxy_malformed_rejected' },
        {
          id: 'obs_redis',
          outcome: redisDown ? 'degraded' : 'skipped',
          detailKey: redisDown ? 'step_redis_degraded_tier' : 'step_redis_no_tier_hit',
        },
      ],
      visitorKey: 'visitor_current_malformed',
      refusedKeys: ['refused_missing_mrdata', 'refused_long_cache_outage'],
      refs: CURRENT_REFS,
    };
  }

  const flags = ['db'];
  if (redisDown) flags.push('redis');
  return {
    scenario: 'current',
    status: 'degraded',
    answeringTier: 'tier3_proxy',
    cachePolicy: 'isr_expire_600s',
    degradedFlags: flags,
    steps: [
      ...baseSteps,
      { id: 'tier3_proxy', outcome: 'hit', detailKey: 'step_proxy_hit_live' },
      {
        id: 'obs_redis',
        outcome: redisDown ? 'degraded' : 'hit',
        detailKey: redisDown ? 'step_redis_degraded_tier' : 'step_redis_recorded_t3',
      },
    ],
    visitorKey: redisDown ? 'visitor_current_proxy_redis_down' : 'visitor_current_proxy_ok',
    refusedKeys: ['refused_proxy_non_whitelist', 'refused_long_cache_outage'],
    refs: CURRENT_REFS,
  };
}

function simulateArchiveSeason({ dbDown, redisDown }) {
  if (!dbDown) {
    return {
      scenario: 'archive',
      status: 'ok',
      answeringTier: 'tier1_db',
      cachePolicy: 'isr_archive_30d',
      degradedFlags: [],
      steps: [
        { id: 'tier1_db', outcome: 'hit', detailKey: 'step_db_hit_archive' },
        { id: 'tier2_static', outcome: 'skipped', detailKey: 'step_static_skipped' },
        { id: 'tier3_proxy', outcome: 'refused', detailKey: 'step_proxy_refused_archive' },
        {
          id: 'obs_redis',
          outcome: 'skipped',
          detailKey: redisDown ? 'step_redis_unused_archive' : 'step_redis_ok_tier1',
        },
      ],
      visitorKey: 'visitor_archive_db_ok',
      refusedKeys: ['refused_archive_jolpica', 'refused_anon_writes'],
      refs: ARCHIVE_REFS,
    };
  }

  return {
    scenario: 'archive',
    status: 'empty',
    answeringTier: 'none',
    cachePolicy: 'isr_expire_600s',
    degradedFlags: redisDown ? ['db', 'redis'] : ['db'],
    steps: [
      { id: 'tier1_db', outcome: 'fail', detailKey: 'step_db_fail_expire' },
      { id: 'tier2_static', outcome: 'miss', detailKey: 'step_static_miss' },
      { id: 'tier3_proxy', outcome: 'refused', detailKey: 'step_proxy_refused_archive' },
      {
        id: 'obs_redis',
        outcome: redisDown ? 'degraded' : 'skipped',
        detailKey: redisDown ? 'step_redis_degraded_tier' : 'step_redis_no_tier_hit',
      },
    ],
    visitorKey: 'visitor_archive_db_down',
    refusedKeys: ['refused_archive_jolpica', 'refused_long_cache_outage'],
    refs: ARCHIVE_REFS,
  };
}

function simulateLiveTiming({ upstreamDown, dbDown, redisDown, malformed }) {
  const dbStep = {
    id: 'tier1_db',
    outcome: 'skipped',
    detailKey: dbDown ? 'step_live_db_isolated_down' : 'step_live_db_isolated',
  };

  const lockStep = {
    id: 'live_lock',
    outcome: redisDown ? 'degraded' : 'hit',
    detailKey: redisDown ? 'step_live_redis_down' : 'step_live_redis_lock',
  };

  if (upstreamDown) {
    const flags = ['upstream'];
    if (redisDown) flags.push('redis');
    return {
      scenario: 'live',
      status: 'error',
      answeringTier: 'live_last_good_or_502',
      cachePolicy: 'no_store_retry_15s',
      degradedFlags: flags,
      steps: [
        dbStep,
        lockStep,
        { id: 'live_upstream', outcome: 'fail', detailKey: 'step_live_upstream_down' },
        { id: 'live_guard', outcome: 'skipped', detailKey: 'step_live_guard_skipped' },
      ],
      visitorKey: redisDown ? 'visitor_live_upstream_redis_down' : 'visitor_live_upstream_down',
      refusedKeys: ['refused_cdn_cache_cold_error', 'refused_error_storm'],
      refs: LIVE_REFS,
    };
  }

  if (malformed) {
    const flags = ['malformed'];
    if (redisDown) flags.push('redis');
    return {
      scenario: 'live',
      status: 'degraded',
      answeringTier: redisDown ? 'live_l1_openf1' : 'live_redis_openf1',
      cachePolicy: 'edge_4s_swr_10s',
      degradedFlags: flags,
      steps: [
        dbStep,
        lockStep,
        { id: 'live_upstream', outcome: 'hit', detailKey: 'step_live_upstream_dirty' },
        { id: 'live_guard', outcome: 'refused', detailKey: 'step_live_zod_drop' },
      ],
      visitorKey: redisDown ? 'visitor_live_malformed_redis_down' : 'visitor_live_malformed',
      refusedKeys: ['refused_bad_openf1_rows', 'refused_over_budget'],
      refs: LIVE_REFS,
    };
  }

  return {
    scenario: 'live',
    status: redisDown ? 'degraded' : 'ok',
    answeringTier: redisDown ? 'live_l1_openf1' : 'live_redis_openf1',
    cachePolicy: 'edge_4s_swr_10s',
    degradedFlags: redisDown ? ['redis'] : [],
    steps: [
      dbStep,
      lockStep,
      { id: 'live_upstream', outcome: 'hit', detailKey: 'step_live_upstream_ok' },
      { id: 'live_guard', outcome: 'hit', detailKey: 'step_live_zod_ok' },
    ],
    visitorKey: redisDown ? 'visitor_live_redis_down' : 'visitor_live_ok',
    refusedKeys: ['refused_stampede', 'refused_over_budget'],
    refs: LIVE_REFS,
  };
}

/**
 * Simulates the step-by-step response of Apex's read or live path under fault injection.
 * @param {ReadPathInput} [input]
 */
export function simulateReadPath(input = WIRE_DEFAULTS) {
  const scenario = normalizeScenario(input.scenario);
  const state = {
    upstreamDown: Boolean(input.upstreamDown),
    dbDown: Boolean(input.dbDown),
    redisDown: Boolean(input.redisDown),
    malformed: Boolean(input.malformed),
  };

  if (scenario === 'archive') return simulateArchiveSeason(state);
  if (scenario === 'live') return simulateLiveTiming(state);
  return simulateCurrentSeason(state);
}

/**
 * Shortest teammate path between two driver indices, mirroring `lib/insights/load.ts`.
 * Prefers frequent partners when multiple shortest paths exist.
 */
export function findTeammatePath(teammates, fromIdx, toIdx) {
  if (!Number.isInteger(fromIdx) || !Number.isInteger(toIdx) || fromIdx < 0 || toIdx < 0) {
    return null;
  }
  if (fromIdx === toIdx) {
    return { nodes: [fromIdx], hops: [] };
  }

  const sorted = [...teammates].sort((a, b) => b[4] - a[4] || a[0] - b[0] || a[1] - b[1]);
  const adjacent = new Map();
  const edgeLookup = new Map();

  for (const edge of sorted) {
    const a = edge[0];
    const b = edge[1];
    const listA = adjacent.get(a) ?? [];
    listA.push(b);
    adjacent.set(a, listA);

    const listB = adjacent.get(b) ?? [];
    listB.push(a);
    adjacent.set(b, listB);

    const pairKey = a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
    if (!edgeLookup.has(pairKey)) {
      edgeLookup.set(pairKey, { season: edge[2], car: edge[3], races: edge[4] });
    }
  }

  const queue = [[fromIdx]];
  const seen = new Set([fromIdx]);

  for (const path of queue) {
    const node = path.at(path.length - 1);
    if (node === toIdx) {
      const hops = [];
      for (let i = 0; i < path.length - 1; i++) {
        const u = path.at(i);
        const v = path.at(i + 1);
        const pairKey = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
        const meta = edgeLookup.get(pairKey);
        if (meta) {
          hops.push({ from: u, to: v, season: meta.season, car: meta.car, races: meta.races });
        }
      }
      return { nodes: path, hops };
    }

    const neighbors = adjacent.get(node) ?? [];
    for (const next of neighbors) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }

  return null;
}

/**
 * Formats a constructor or finer `entrant:constructor` identifier without hardcoding
 * a team list, so regenerated data with finer car IDs renders cleanly.
 */
export function formatCarLabel(rawId) {
  if (typeof rawId !== 'string' || rawId.trim().length === 0) return '—';
  const parts = rawId
    .split(/[:/]+/)
    .map((segment) =>
      segment
        .trim()
        .split(/[-_]+/)
        .filter(Boolean)
        .map((word) => {
          if (/^[0-9]+$/.test(word)) return word;
          if (word.length <= 3 && /^(rb|brm|bmw|ags|ats|era|hrt|ram|sh|vr)$/i.test(word)) {
            return word.toUpperCase();
          }
          return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' '),
    )
    .filter(Boolean);

  return parts.join(' / ');
}
