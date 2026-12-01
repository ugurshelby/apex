/**
 * Shared race-control message classifier (used by both Faz 21 `lib/pulse/facts.ts`
 * and Faz 25 `lib/live/trackStatus.ts` so there is only one parser).
 */

export interface RaceControlLike {
  date: string;
  lap: number | null;
  category: string;
  flag: string | null;
  message: string;
}

export type RaceControlSignal =
  | 'sc_deployed'
  | 'sc_ending'
  | 'vsc_deployed'
  | 'vsc_ending'
  | 'red_flag'
  | 'restart'
  | 'yellow'
  | 'chequered'
  | 'green'
  | 'none';

/**
 * Classify a single FIA race control message into a canonical track/neutralisation signal.
 */
export function classifyRaceControlSignal(msg: RaceControlLike): RaceControlSignal {
  const text = msg.message.trim();
  const upperFlag = msg.flag?.toUpperCase() ?? null;

  if (msg.category === 'SafetyCar') {
    if (/^SAFETY CAR DEPLOYED/i.test(text)) return 'sc_deployed';
    if (/^SAFETY CAR IN THIS LAP/i.test(text)) return 'sc_ending';
    if (/^VSC DEPLOYED/i.test(text)) return 'vsc_deployed';
    if (/^VSC ENDING/i.test(text)) return 'vsc_ending';
  }

  if (/^RED FLAG/i.test(text) || upperFlag === 'RED') {
    return 'red_flag';
  }

  if (upperFlag === 'CHEQUERED' || /^CHEQUERED FLAG/i.test(text)) {
    return 'chequered';
  }

  if (
    /^(STANDING|ROLLING) START/i.test(text) ||
    (msg.category === 'SessionStatus' && text === 'SESSION STARTED')
  ) {
    return 'restart';
  }

  if (upperFlag === 'YELLOW' || upperFlag === 'DOUBLE YELLOW') {
    return 'yellow';
  }

  if (upperFlag === 'GREEN' || upperFlag === 'CLEAR' || /^TRACK CLEAR/i.test(text)) {
    return 'green';
  }

  return 'none';
}
