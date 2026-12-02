import type { ReplayIndex, ReplayIndexEntry } from './pack';

/**
 * Pure Race Centre mode selector (Faz 32 / Contract S11.1).
 *
 * Truth table:
 * - `live`:     no specific `requested` race AND credentials present AND `now`
 *               inside a live session window AND upstream not `restricted`.
 * - `replay`:   not `live` AND `replayDisabled !== true` AND the requested race
 *               (or latest completed race) exists in the replay index.
 * - `fallback`: everything else (emergency Lights Out panel during a live race,
 *               or standard weekend phase outside a race).
 */

export type RaceMode = 'live' | 'replay' | 'fallback';

export interface ResolveModeInput {
  now: number;
  liveWindow: boolean;
  hasCredentials: boolean;
  upstreamRestricted: boolean;
  requested?: { year: number; round: number } | null;
  index: ReplayIndex | null;
  replayDisabled?: boolean;
}

export interface ResolveModeResult {
  mode: RaceMode;
  pack: ReplayIndexEntry | null;
  /** True when user is watching a replay while a live session is simultaneously running. */
  liveBannerAvailable: boolean;
}

export function resolveMode(input: ResolveModeInput): ResolveModeResult {
  const liveAvailable =
    input.hasCredentials && input.liveWindow && !input.upstreamRestricted;

  // 1. Live mode takes precedence only when no specific historical round was requested.
  if (!input.requested && liveAvailable) {
    return { mode: 'live', pack: null, liveBannerAvailable: false };
  }

  // 2. Replay mode if not explicitly kill-switched via LIVE_REPLAY=off.
  if (!input.replayDisabled && input.index && input.index.packs.length > 0) {
    let selected: ReplayIndexEntry | null = null;
    if (input.requested) {
      if (input.index.season === input.requested.year) {
        selected = input.index.packs.find((p) => p.round === input.requested?.round) ?? null;
      }
    } else {
      // Latest completed race in the index (highest round number).
      const sorted = [...input.index.packs].sort((a, b) => b.round - a.round);
      selected = sorted.at(0) ?? null;
    }

    if (selected) {
      return {
        mode: 'replay',
        pack: selected,
        liveBannerAvailable: liveAvailable,
      };
    }
  }

  return {
    mode: 'fallback',
    pack: null,
    liveBannerAvailable: liveAvailable,
  };
}
