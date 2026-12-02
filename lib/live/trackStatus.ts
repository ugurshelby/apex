/**
 * Pure track-status and race-control feed derivation (Faz 25.2).
 *
 * Delegates flag/neutralisation recognition to the shared classifier in
 * `lib/pulse/raceControl.ts` so Faz 21 and Faz 25 never diverge.
 *
 * Critical FIA message semantics:
 * - Timestamps are ordered by epoch ms (`Date.parse`), never `localeCompare`
 *   (OpenF1 mixes fractional `.408000+00:00` and whole-second `+00:00` formats).
 * - `red` (session suspended) exits ONLY on an explicit `restart` signal
 *   (`STANDING START`, `ROLLING START`, `SESSION STARTED`) — never on sector
 *   `CLEAR` or `TRACK CLEAR` while cars sit in the pit lane.
 * - Sector-scoped `CLEAR`/`GREEN` messages clear `yellow` only, never `sc`,
 *   `vsc`, or `red`.
 */

import { classifyRaceControlSignal } from '@/lib/pulse/raceControl';
import type { RawLiveRaceControl } from './source';
import type { LiveControlMessage, LiveMessageKind, TrackStatusCode } from './types';

export interface DerivedTrackStatus {
  status: TrackStatusCode;
  sinceLap?: number;
  since: string;
}

const MAX_PUBLIC_MESSAGES = 6;

function epochMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function classifyMessageKind(msg: RawLiveRaceControl): LiveMessageKind {
  const upperText = msg.message.toUpperCase();
  const cat = msg.category.toUpperCase();

  if (cat === 'SAFETYCAR' || /SAFETY CAR|VSC/.test(upperText)) return 'safety_car';
  if (/PENALTY|TIME PENALTY|STOP\/GO|DRIVE THROUGH/.test(upperText)) return 'penalty';
  if (/INCIDENT|INVESTIGATION|NOTED|STEWARDS/.test(upperText)) return 'incident';
  if (cat === 'DRS' || /\bDRS\b/.test(upperText)) return 'drs';
  if (cat === 'FLAG' || msg.flag) return 'flag';
  return 'other';
}

/**
 * Derive current track status (`green` | `yellow` | `sc` | `vsc` | `red` | `chequered`)
 * from chronological OpenF1 race control messages.
 */
export function deriveTrackStatus(
  messages: readonly RawLiveRaceControl[],
  fallbackSinceIso: string,
): DerivedTrackStatus {
  const sorted = [...messages].sort((a, b) => epochMs(a.date) - epochMs(b.date));
  let status: TrackStatusCode = 'green';
  let since = fallbackSinceIso;
  let sinceLap: number | undefined;

  for (const m of sorted) {
    const signal = classifyRaceControlSignal({
      date: m.date,
      lap: m.lap_number,
      category: m.category,
      flag: m.flag,
      message: m.message,
    });

    const lap = m.lap_number !== null && m.lap_number > 0 ? m.lap_number : undefined;
    const isSectorScope = m.scope?.toLowerCase() === 'sector';

    switch (signal) {
      case 'chequered':
        status = 'chequered';
        since = m.date;
        sinceLap = lap;
        break;
      case 'red_flag':
        if (status !== 'chequered') {
          status = 'red';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'sc_deployed':
        if (status !== 'chequered' && status !== 'red') {
          status = 'sc';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'vsc_deployed':
        if (status !== 'chequered' && status !== 'red' && status !== 'sc') {
          status = 'vsc';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'sc_ending':
        if (status === 'sc') {
          status = 'green';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'vsc_ending':
        if (status === 'vsc') {
          status = 'green';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'restart':
        if (status === 'red' || status === 'sc' || status === 'vsc' || status === 'yellow') {
          status = 'green';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'yellow':
        if (status === 'green') {
          status = 'yellow';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'green':
        // Red flags end ONLY on an explicit restart (standing/rolling/session start).
        // Sector-level CLEAR/GREEN messages never cancel track-wide SC/VSC.
        if (status === 'yellow') {
          status = 'green';
          since = m.date;
          sinceLap = lap;
        } else if (!isSectorScope && (status === 'sc' || status === 'vsc')) {
          status = 'green';
          since = m.date;
          sinceLap = lap;
        }
        break;
      case 'none':
        break;
    }
  }

  return sinceLap !== undefined ? { status, sinceLap, since } : { status, since };
}

/**
 * Return the latest 6 FIA race control messages (newest first) in the public v2 shape.
 * Message text stays verbatim English (official FIA race-control language).
 */
export function selectRecentControlMessages(
  messages: readonly RawLiveRaceControl[],
): LiveControlMessage[] {
  const sorted = [...messages].sort((a, b) => epochMs(b.date) - epochMs(a.date));
  return sorted.slice(0, MAX_PUBLIC_MESSAGES).map((m) => {
    const out: LiveControlMessage = {
      at: m.date,
      kind: classifyMessageKind(m),
      text: m.message,
    };
    if (m.lap_number !== null && m.lap_number > 0) {
      out.lap = m.lap_number;
    }
    return out;
  });
}
