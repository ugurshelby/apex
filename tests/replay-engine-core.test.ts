import { describe, expect, it } from 'vitest';
import { getBuiltinMexicoIndexEntry, getBuiltinMexicoReplayPack } from '@/lib/replay/builtinFixture';
import { resolveMode } from '@/lib/replay/mode';
import { validateReplayPack } from '@/lib/replay/pack';
import { replayStateAt } from '@/lib/replay/stateAt';
import {
  claimReplayBuildAttempt,
  evaluateReplayHealth,
  REPLAY_DOWN_AFTER_MS,
  REPLAY_LATE_AFTER_MS,
  resetReplayAttemptCooldownForTests,
} from '@/lib/watch/replay';
import { RACE_LIVE_WINDOW_MS } from '@/lib/f1Calendar';

describe('Replay pack build, determinism, mode & watchdog (Faz 32 / S11)', () => {
  it('assembles a valid built-in Mexico City 2026 pack within all §4.6 budgets', () => {
    const pack = getBuiltinMexicoReplayPack();
    const res = validateReplayPack(pack);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.budgets.withinBudget).toBe(true);
    expect(pack.manifest.race.season).toBe(2026);
    expect(pack.manifest.race.round).toBe(20);
    expect(pack.manifest.drs).toBe(false);
    expect(pack.manifest.drivers.length).toBeGreaterThanOrEqual(20);
    expect(pack.manifest.chapters.some((c) => c.kind === 'red')).toBe(true);
    expect(pack.manifest.chapters.some((c) => c.kind === 'sc')).toBe(true);
    expect(pack.manifest.cuts.length).toBeGreaterThanOrEqual(1);
  });

  it('produces byte-for-byte deterministic replayStateAt frames and golden Mexico 2026 states', () => {
    const pack = getBuiltinMexicoReplayPack();
    const t = pack.manifest.startT;
    const f1 = replayStateAt(pack, t);
    const f2 = replayStateAt(pack, t);
    expect(f1).toEqual(f2);
    expect(JSON.stringify(f1)).toBe(JSON.stringify(f2));
    expect(f1.v).toBe(3);
    expect(f1.mode).toBe('replay');
    expect(f1.live).toBe(false);
    expect(f1.replay?.packId).toBe(pack.manifest.packId);
    expect(f1.rows.length).toBeGreaterThanOrEqual(20);
    expect(f1.rows.at(0)?.position).toBe(1);

    // Golden chapters: Safety Car and Red Flag chapters reflect expected track status.
    const scChapter = pack.manifest.chapters.find((c) => c.kind === 'sc');
    expect(scChapter).toBeDefined();
    if (scChapter) {
      const scFrame = replayStateAt(pack, scChapter.t + 4);
      expect(scFrame.track.status).toBe('sc');
    }

    const redChapter = pack.manifest.chapters.find((c) => c.kind === 'red');
    expect(redChapter).toBeDefined();
    if (redChapter) {
      const redFrame = replayStateAt(pack, redChapter.t + 4);
      expect(redFrame.track.status).toBe('red');
      expect(redFrame.session.status).toBe('suspended');
    }
  });

  it('resolves every row of the S11.1 mode truth table accurately', () => {
    const entry = getBuiltinMexicoIndexEntry();
    const index = { v: 1 as const, season: 2026, packs: [entry] };

    // Live when in window, credentials present, not restricted, and no specific round requested.
    expect(
      resolveMode({
        now: 1,
        liveWindow: true,
        hasCredentials: true,
        upstreamRestricted: false,
        index,
      }).mode,
    ).toBe('live');

    // Replay when no credentials or outside live window or upstream restricted.
    expect(
      resolveMode({
        now: 1,
        liveWindow: true,
        hasCredentials: false,
        upstreamRestricted: true,
        index,
      }),
    ).toMatchObject({ mode: 'replay', pack: entry });

    // Requested past round stays in replay even during a live session, with live banner available.
    expect(
      resolveMode({
        now: 1,
        liveWindow: true,
        hasCredentials: true,
        upstreamRestricted: false,
        requested: { year: 2026, round: 20 },
        index,
      }),
    ).toMatchObject({ mode: 'replay', pack: entry, liveBannerAvailable: true });

    // Kill-switch LIVE_REPLAY=off forces fallback.
    expect(
      resolveMode({
        now: 1,
        liveWindow: false,
        hasCredentials: false,
        upstreamRestricted: false,
        index,
        replayDisabled: true,
      }).mode,
    ).toBe('fallback');
  });

  it('evaluates replay watchdog transitions (ok -> late -> down) and enforces hourly cooldown', async () => {
    const raceStart = Date.parse('2026-11-01T20:00:00Z');
    const finishMs = raceStart + RACE_LIVE_WINDOW_MS;
    const races = [{ round: '20', raceName: 'Mexico City Grand Prix', date: '2026-11-01', time: '20:00:00Z' }];
    const emptyIndex = { v: 1 as const, season: 2026, packs: [] };
    const populatedIndex = { v: 1 as const, season: 2026, packs: [getBuiltinMexicoIndexEntry()] };

    expect(evaluateReplayHealth({ races, index: emptyIndex, nowMs: finishMs + 2 * 3_600_000 }).status).toBe('ok');
    expect(evaluateReplayHealth({ races, index: emptyIndex, nowMs: finishMs + REPLAY_LATE_AFTER_MS + 1000 }).status).toBe('late');
    expect(evaluateReplayHealth({ races, index: emptyIndex, nowMs: finishMs + REPLAY_DOWN_AFTER_MS + 1000 }).status).toBe('down');
    expect(evaluateReplayHealth({ races, index: populatedIndex, nowMs: finishMs + REPLAY_DOWN_AFTER_MS + 1000 }).status).toBe('ok');

    resetReplayAttemptCooldownForTests();
    expect(await claimReplayBuildAttempt(2026, 20, 1_000_000)).toBe(true);
    expect(await claimReplayBuildAttempt(2026, 20, 1_000_000 + 60_000)).toBe(false);
    expect(await claimReplayBuildAttempt(2026, 20, 1_000_000 + 3_700_000)).toBe(true);
  });
});
