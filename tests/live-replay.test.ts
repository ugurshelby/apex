import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createReplayLiveSource,
  DEFAULT_REPLAY_SESSION_KEY,
  loadReplayFixture,
} from '@/lib/live/replay';

describe('live replay source — Mexico 2026 fixture (Faz 25.1)', () => {
  it('stays within the 1.5 MB total fixture budget on disk', () => {
    const totalBytes =
      statSync('tests/fixtures/live/11404/meta.json').size +
      statSync('tests/fixtures/live/11404/session.json').size +
      statSync('tests/fixtures/live/11404/drivers.json').size +
      statSync('tests/fixtures/live/11404/position.json').size +
      statSync('tests/fixtures/live/11404/intervals.json').size +
      statSync('tests/fixtures/live/11404/race_control.json').size +
      statSync('tests/fixtures/live/11404/laps.json').size +
      statSync('tests/fixtures/live/11404/stints.json').size +
      statSync('tests/fixtures/live/11404/pit.json').size +
      statSync('tests/fixtures/live/11404/weather.json').size;
    expect(totalBytes).toBeGreaterThan(50_000);
    expect(totalBytes).toBeLessThanOrEqual(1_500_000);
  });

  it('reveals more rows as the simulated clock advances and supports `since` cursors', async () => {
    const fixture = loadReplayFixture(DEFAULT_REPLAY_SESSION_KEY);
    const w0Start = Date.parse(fixture.meta.windows[0].startIso);
    const replay = createReplayLiveSource({
      sessionKey: DEFAULT_REPLAY_SESSION_KEY,
      startSimMs: w0Start,
      wallStartMs: 1_000,
      speedMultiplier: 10,
    });

    const early = await replay.fetchGroup('fast', { nowMs: w0Start + 3 * 60_000 });
    const later = await replay.fetchGroup('fast', { nowMs: w0Start + 12 * 60_000 });

    expect(early.upstreamCalls).toBe(2);
    expect(later.data.position.length).toBeGreaterThan(early.data.position.length);
    expect(later.data.intervals.length).toBeGreaterThan(early.data.intervals.length);

    // `includeIntervals: false` skips intervals and counts 1 upstream call
    const qualiMode = await replay.fetchGroup('fast', {
      nowMs: w0Start + 12 * 60_000,
      includeIntervals: false,
    });
    expect(qualiMode.upstreamCalls).toBe(1);
    expect(qualiMode.data.intervals).toHaveLength(0);

    // Incremental `since` filter for race_control returns only strictly newer rows
    const rcAll = await replay.fetchGroup('control', { nowMs: w0Start + 12 * 60_000 });
    expect(rcAll.data.length).toBeGreaterThan(2);
    const midDate = rcAll.data[Math.floor(rcAll.data.length / 2)].date;
    const rcDelta = await replay.fetchGroup('control', {
      nowMs: w0Start + 12 * 60_000,
      since: midDate,
    });
    expect(rcDelta.data.length).toBeGreaterThan(0);
    expect(rcDelta.data.length).toBeLessThan(rcAll.data.length);
    expect(rcDelta.data.every((m) => Date.parse(m.date) > Date.parse(midDate))).toBe(true);
  });

  it('contains the Lap 44 Safety Car and Lap 45 Red Flag in Window 2', async () => {
    const fixture = loadReplayFixture(DEFAULT_REPLAY_SESSION_KEY);
    const w1 = fixture.meta.windows[1];
    expect(w1).toBeDefined();

    const replay = createReplayLiveSource({ sessionKey: DEFAULT_REPLAY_SESSION_KEY });
    const rc = await replay.fetchGroup('control', { nowMs: Date.parse(w1.endIso) });

    const hasSafetyCar = rc.data.some(
      (m) => m.lap_number === 44 && /SAFETY CAR DEPLOYED/i.test(m.message),
    );
    const hasRedFlag = rc.data.some(
      (m) => m.lap_number === 45 && /RED FLAG/i.test(m.message),
    );
    expect(hasSafetyCar).toBe(true);
    expect(hasRedFlag).toBe(true);
  });

  it('scales simulated time by speedMultiplier', () => {
    const replay = createReplayLiveSource({
      startSimMs: 1_000_000,
      wallStartMs: 5_000,
      speedMultiplier: 4,
    });
    expect(replay.simTimeAt(5_000)).toBe(1_000_000);
    expect(replay.simTimeAt(15_000)).toBe(1_040_000);
  });
});
