import { describe, expect, it } from 'vitest';
import { DEFAULT_REPLAY_SESSION_KEY, loadReplayFixture } from '@/lib/live/replay';
import { deriveTrackStatus, selectRecentControlMessages } from '@/lib/live/trackStatus';
import type { RawLiveRaceControl } from '@/lib/live/source';

describe('live track status derivation (Faz 25.2)', () => {
  it('derives sc on lap 44, red on lap 45, and green on restart from Mexico 2026 fixture', () => {
    const fixture = loadReplayFixture(DEFAULT_REPLAY_SESSION_KEY);
    const messages = fixture.raceControl;

    const scIdx = messages.findIndex(
      (m) => m.lap_number === 44 && /SAFETY CAR DEPLOYED/i.test(m.message),
    );
    const redIdx = messages.findIndex(
      (m) => m.lap_number === 45 && /RED FLAG/i.test(m.message),
    );
    expect(scIdx).toBeGreaterThan(-1);
    expect(redIdx).toBeGreaterThan(scIdx);

    const atSc = deriveTrackStatus(messages.slice(0, scIdx + 1), fixture.session.date_start);
    expect(atSc.status).toBe('sc');
    expect(atSc.sinceLap).toBe(44);

    const atRed = deriveTrackStatus(messages.slice(0, redIdx + 1), fixture.session.date_start);
    expect(atRed.status).toBe('red');
    expect(atRed.sinceLap).toBe(45);

    // Real timestamp slices during Mexico 2026's 39-minute Red Flag: same-second
    // sector CLEAR and mid-red-flag TRACK CLEAR must NEVER clear status='red'.
    for (const redSliceIso of [
      '2026-11-01T21:06:10.000Z',
      '2026-11-01T21:15:00.000Z',
      '2026-11-01T21:35:00.000Z',
    ]) {
      const cutoff = Date.parse(redSliceIso);
      const slice = messages.filter((m) => Date.parse(m.date) <= cutoff);
      expect(deriveTrackStatus(slice, fixture.session.date_start).status).toBe('red');
    }

    const afterRestart = deriveTrackStatus(messages, fixture.session.date_start);
    expect(afterRestart.status).toBe('green');
  });

  it('orders mixed whole-second and fractional ISO timestamps chronologically', () => {
    const seq: RawLiveRaceControl[] = [
      { date: '2026-11-01T20:05:00.100000+00:00', lap_number: 5, category: 'Flag', flag: 'CLEAR', message: 'CLEAR IN TRACK SECTOR 2', scope: 'Sector' },
      { date: '2026-11-01T20:05:00+00:00', lap_number: 5, category: 'Flag', flag: 'YELLOW', message: 'YELLOW IN TRACK SECTOR 2', scope: 'Sector' },
    ];
    // 20:05:00.100 is AFTER 20:05:00, so CLEAR wins over YELLOW
    expect(deriveTrackStatus(seq, '2026-11-01T20:00:00Z').status).toBe('green');
  });

  it('handles VSC, yellow, clear, and chequered flag transitions', () => {
    const base = '2026-11-01T20:00:00Z';
    const seq: RawLiveRaceControl[] = [
      { date: '2026-11-01T20:05:00Z', lap_number: 3, category: 'Flag', flag: 'YELLOW', message: 'YELLOW IN TRACK SECTOR 4', scope: 'Sector' },
      { date: '2026-11-01T20:06:00Z', lap_number: 4, category: 'Flag', flag: 'CLEAR', message: 'CLEAR IN TRACK SECTOR 4', scope: 'Sector' },
      { date: '2026-11-01T20:10:00Z', lap_number: 8, category: 'SafetyCar', flag: null, message: 'VSC DEPLOYED', scope: 'Track' },
      { date: '2026-11-01T20:12:00Z', lap_number: 9, category: 'SafetyCar', flag: null, message: 'VSC ENDING', scope: 'Track' },
      { date: '2026-11-01T21:30:00Z', lap_number: 71, category: 'Flag', flag: 'CHEQUERED', message: 'CHEQUERED FLAG', scope: 'Track' },
    ];

    expect(deriveTrackStatus(seq.slice(0, 1), base).status).toBe('yellow');
    expect(deriveTrackStatus(seq.slice(0, 2), base).status).toBe('green');
    expect(deriveTrackStatus(seq.slice(0, 3), base).status).toBe('vsc');
    expect(deriveTrackStatus(seq.slice(0, 4), base).status).toBe('green');
    expect(deriveTrackStatus(seq, base).status).toBe('chequered');
  });

  it('keeps at most 6 newest race control messages and classifies their kinds', () => {
    const msgs: RawLiveRaceControl[] = Array.from({ length: 10 }, (_, idx) => ({
      date: `2026-11-01T20:${String(idx).padStart(2, '0')}:00Z`,
      lap_number: idx + 1,
      category: idx === 9 ? 'SafetyCar' : idx === 8 ? 'Drs' : 'Other',
      flag: null,
      message:
        idx === 9
          ? 'SAFETY CAR DEPLOYED'
          : idx === 8
            ? 'DRS ENABLED'
            : idx === 7
              ? '5 SECOND TIME PENALTY FOR CAR 44 (HAM)'
              : idx === 6
                ? 'TURN 1 INCIDENT NOTED'
                : `MESSAGE ${String(idx)}`,
      scope: null,
    }));

    const selected = selectRecentControlMessages(msgs);
    expect(selected).toHaveLength(6);
    expect(selected[0].kind).toBe('safety_car');
    expect(selected[1].kind).toBe('drs');
    expect(selected[2].kind).toBe('penalty');
    expect(selected[3].kind).toBe('incident');
  });
});
