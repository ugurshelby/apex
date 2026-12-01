import { describe, expect, it, vi } from 'vitest';
import { getRaceResultRows } from '@/lib/f1/mrdata';
import { buildRaceStory, type StoryDeps, type StoryInputs, type StoryWrite } from '@/lib/pulse/buildStory';
import { buildRaceFacts } from '@/lib/pulse/facts';
import {
  buildNarrationPrompt,
  narrateRaceStory,
  parseRaceNarrative,
  validateNarrativeFacts,
  type NarrateInput,
  type RaceNarrative,
} from '@/lib/pulse/narrate';
import { MEXICO_2026_CALENDAR, MEXICO_2026_RESULTS } from '@/tests/fixtures/mexico-2026';

function mexicoInput(): NarrateInput {
  const rows = getRaceResultRows(MEXICO_2026_RESULTS);
  const facts = buildRaceFacts({
    rows,
    raceControl: {
      season: 2026,
      round: 19,
      sessionKey: 9999,
      sessionEnd: '2026-11-01T22:00:00Z',
      messages: [
        {
          date: '2026-11-01T20:05:00Z',
          lap: 3,
          category: 'Other',
          flag: null,
          scope: null,
          sector: null,
          driverNumber: null,
          message: 'FIA STEWARDS: TURN 4 INCIDENT INVOLVING CARS 44 (HAM) AND 16 (LEC) UNDER INVESTIGATION - CAUSING A COLLISION (20:05:00)',
        },
        {
          date: '2026-11-01T20:10:00Z',
          lap: 6,
          category: 'Other',
          flag: null,
          scope: null,
          sector: null,
          driverNumber: 16,
          message: 'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 16 (LEC) - CAUSING A COLLISION (20:05:00)',
        },
        {
          date: '2026-11-01T21:00:00Z',
          lap: 44,
          category: 'SafetyCar',
          flag: null,
          scope: null,
          sector: null,
          driverNumber: null,
          message: 'SAFETY CAR DEPLOYED',
        },
        {
          date: '2026-11-01T21:03:00Z',
          lap: 45,
          category: 'Flag',
          flag: 'RED',
          scope: 'Track',
          sector: null,
          driverNumber: null,
          message: 'RED FLAG',
        },
        {
          date: '2026-11-01T21:30:00Z',
          lap: 59,
          category: 'SafetyCar',
          flag: null,
          scope: null,
          sector: null,
          driverNumber: null,
          message: 'SAFETY CAR DEPLOYED',
        },
      ],
    },
    lapPositions: null,
  });

  return {
    season: 2026,
    round: 19,
    raceName: 'Mexico City Grand Prix',
    date: '2026-11-01',
    facts,
    milestones: [
      { kind: 'champion', driverId: 'antonelli', season: 2026, round: 19 },
      {
        kind: 'youngest-champion',
        driverId: 'antonelli',
        age: { years: 20, days: 68 },
        previous: { name: 'Sebastian Vettel', season: 2010, age: { years: 23, days: 134 } },
      },
    ],
    topHeadlines: [
      'Antonelli seals 2026 title in Mexico City',
      'Ferrari intra-team contact investigated',
      'Verstappen wins from fifth on the grid',
    ],
  };
}

function validMexicoNarrative(): RaceNarrative {
  return {
    tr: {
      title: 'Verstappen 5. sıradan kazandı, Antonelli 2026 şampiyonu oldu',
      summary:
        'Max Verstappen 5. sıradan başlayıp Meksika City Grand Prix zaferini aldı. Lewis Hamilton 2. sırada kaldı, Andrea Kimi Antonelli ise 3. olarak 20 yaş 68 günde şampiyonluğu kesinleştirdi.',
      moments: [
        { lap: 3, text: 'Hamilton ve Leclerc 4. virajda temas yaşadı; hakemler olayı incelemeye aldı.' },
        { lap: 6, text: 'Leclerc temas nedeniyle 5 saniye zaman cezası aldı.' },
        { lap: 44, text: '44. turda güvenlik aracı piste çıktı.' },
        { lap: 45, text: '45. turda yarış kırmızı bayrakla durduruldu.' },
        { lap: 59, text: '59. turda ikinci kez güvenlik aracı devreye girdi.' },
        { text: 'Lawson 22. sıradan 7. sıraya yükselerek 15 sıra kazandı.' },
      ],
    },
    en: {
      title: 'Verstappen wins from P5 as Antonelli seals the 2026 title',
      summary:
        'Max Verstappen climbed from 5th on the grid to win the Mexico City Grand Prix ahead of Lewis Hamilton. Andrea Kimi Antonelli finished 3rd to clinch the championship at 20 years and 68 days.',
      moments: [
        { lap: 3, text: 'Hamilton and Leclerc made contact at Turn 4, prompting a stewards investigation.' },
        { lap: 6, text: 'Leclerc received a 5-second time penalty for causing a collision.' },
        { lap: 44, text: 'The safety car was deployed on lap 44.' },
        { lap: 45, text: 'A red flag halted the race on lap 45.' },
        { lap: 59, text: 'A second safety car interrupted the closing laps on lap 59.' },
        { text: 'Lawson climbed from 22nd to 7th, gaining 15 places.' },
      ],
    },
  };
}

describe('parseRaceNarrative (Zod schema)', () => {
  it('accepts a valid bilingual narrative', () => {
    const res = parseRaceNarrative(JSON.stringify(validMexicoNarrative()));
    expect(res.ok).toBe(true);
  });

  it('rejects out-of-schema outputs (too few moments, overlong title, missing locale)', () => {
    const badMoments = validMexicoNarrative();
    badMoments.en.moments = badMoments.en.moments.slice(0, 2);
    expect(parseRaceNarrative(JSON.stringify(badMoments)).ok).toBe(false);

    const longTitle = validMexicoNarrative();
    longTitle.tr.title = 'A'.repeat(95);
    expect(parseRaceNarrative(JSON.stringify(longTitle)).ok).toBe(false);

    expect(parseRaceNarrative('{"tr": {}}').ok).toBe(false);
    expect(parseRaceNarrative('not json').ok).toBe(false);
  });
});

describe('validateNarrativeFacts (fact guard S10)', () => {
  it('passes when every name, number, and lap matches the input facts', () => {
    const result = validateNarrativeFacts(validMexicoNarrative(), mexicoInput());
    expect(result.ok).toBe(true);
    expect(result.rejectedNames).toEqual([]);
    expect(result.rejectedNumbers).toEqual([]);
    expect(result.rejectedLaps).toEqual([]);
  });

  it('rejects an invented driver name not present in facts', () => {
    const nar = validMexicoNarrative();
    nar.en.summary = 'Carlos Sainz chased Verstappen to the flag in Mexico City.';
    const result = validateNarrativeFacts(nar, mexicoInput());
    expect(result.ok).toBe(false);
    expect(result.rejectedNames).toContain('sainz');
  });

  it('rejects an invented lap number in moment.lap or text', () => {
    const nar = validMexicoNarrative();
    nar.en.moments[0] = { lap: 37, text: 'Safety car on lap 37 changed the race.' };
    const result = validateNarrativeFacts(nar, mexicoInput());
    expect(result.ok).toBe(false);
    expect(result.rejectedLaps).toContain(37);
    expect(result.rejectedNumbers).toContain('37');
  });

  it('rejects exclamation marks per house editorial voice', () => {
    const nar = validMexicoNarrative();
    nar.tr.title = 'Verstappen kazandı!';
    const result = validateNarrativeFacts(nar, mexicoInput());
    expect(result.ok).toBe(false);
    expect(result.styleIssues.length).toBeGreaterThan(0);
  });
});

describe('narrateRaceStory (retry & fallback)', () => {
  it('retries once with rejected items listed and succeeds when attempt 2 is clean', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bad = validMexicoNarrative();
    bad.en.moments[0] = { lap: 37, text: 'Sainz spun on lap 37.' };
    const good = validMexicoNarrative();

    const prompts: string[] = [];
    const caller = vi.fn((prompt: string) => {
      prompts.push(prompt);
      return Promise.resolve(JSON.stringify(prompts.length === 1 ? bad : good));
    });

    const out = await narrateRaceStory(mexicoInput(), caller);
    expect(out).toEqual(good);
    expect(caller).toHaveBeenCalledTimes(2);
    expect(prompts[1]).toContain('PREVIOUS ATTEMPT REJECTED');
    expect(prompts[1]).toContain('37');
    expect(prompts[1]).toContain('sainz');
    warn.mockRestore();
  });

  it('returns null after two failed attempts so the row remains facts_only', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bad = validMexicoNarrative();
    bad.tr.moments[0] = { lap: 99, text: '99. turda olay yaşandı.' };
    const caller = vi.fn(() => Promise.resolve(JSON.stringify(bad)));

    const out = await narrateRaceStory(mexicoInput(), caller);
    expect(out).toBeNull();
    expect(caller).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('delimits untrusted data blocks in the prompt', () => {
    const prompt = buildNarrationPrompt(mexicoInput());
    expect(prompt).toContain('<FACTS_JSON>');
    expect(prompt).toContain('<MILESTONES_JSON>');
    expect(prompt).toContain('<PADDOCK_HEADLINES>');
  });
});

describe('buildRaceStory + narrate integration', () => {
  function buildDeps(narrateReturn: RaceNarrative | null) {
    const writes: StoryWrite[] = [];
    const input: StoryInputs = {
      season: 2026,
      round: 19,
      calendar: MEXICO_2026_CALENDAR,
      race: { data: MEXICO_2026_RESULTS, source: 'jolpica' },
      qualifying: null,
      raceControl: null,
      lapPositions: null,
      history: { results: [], sprints: [], qualifying: [] },
    };
    const deps: StoryDeps = {
      loadInputs: () => Promise.resolve(input),
      readStory: () => Promise.resolve(null),
      writeStory: (w) => {
        writes.push(w);
        return Promise.resolve(true);
      },
      narrate: () => Promise.resolve(narrateReturn),
    };
    return { deps, writes };
  }

  it('writes status=published when narration passes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const nar = validMexicoNarrative();
    const { deps, writes } = buildDeps(nar);
    const status = await buildRaceStory({ season: 2026, round: 19, session: 'race', final: true }, deps);
    expect(status).toBe('written');
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      action: 'insert',
      row: { status: 'published', narrative: nar },
    });
    warn.mockRestore();
  });

  it('keeps status=facts_only when narration returns null', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { deps, writes } = buildDeps(null);
    const status = await buildRaceStory({ season: 2026, round: 19, session: 'race', final: true }, deps);
    expect(status).toBe('written');
    expect(writes[0]).toMatchObject({
      action: 'insert',
      row: { status: 'facts_only', narrative: null },
    });
    warn.mockRestore();
  });
});
