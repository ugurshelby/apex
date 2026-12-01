/**
 * Fact-guarded bilingual race story narrator (Faz 21.5).
 *
 * Input is strictly the extracted RaceFacts JSON, computed Milestones, race
 * metadata, and (for paddock framing only) the titles of the top 3 news
 * clusters. Output must satisfy RaceNarrativeSchema (TR + EN) AND pass the
 * fact guard: every number, lap reference, and known F1 driver/team name in
 * the output must appear in the input facts/milestones. One retry with the
 * rejected items listed is allowed; if that also fails, returns null so the
 * stored race_stories row stays `facts_only`.
 *
 * Uses the same Vertex → Gemini → Groq provider chain and daily Vertex cap as
 * lib/news/rewrite.ts.
 */

import { z } from 'zod';
import { extractNumbers, knownNamesIn } from '@/lib/news/factGuard';
import { aiRewriteConfigured, callLlmJson } from '@/lib/news/rewrite';
import type { RaceFacts } from '@/lib/pulse/facts';
import type { Milestone } from '@/lib/pulse/milestones';

export const NARRATIVE_LIMITS = {
  titleMax: 90,
  summaryMax: 400,
  momentTextMax: 140,
  momentsMin: 5,
  momentsMax: 8,
} as const;

export const RaceNarrativeMomentSchema = z.object({
  lap: z.number().int().positive().optional(),
  text: z.string().trim().min(1).max(NARRATIVE_LIMITS.momentTextMax),
});

export const RaceNarrativeLocaleSchema = z.object({
  title: z.string().trim().min(1).max(NARRATIVE_LIMITS.titleMax),
  summary: z.string().trim().min(1).max(NARRATIVE_LIMITS.summaryMax),
  moments: z
    .array(RaceNarrativeMomentSchema)
    .min(NARRATIVE_LIMITS.momentsMin)
    .max(NARRATIVE_LIMITS.momentsMax),
});

export const RaceNarrativeSchema = z.object({
  tr: RaceNarrativeLocaleSchema,
  en: RaceNarrativeLocaleSchema,
});

export type RaceNarrativeMoment = z.infer<typeof RaceNarrativeMomentSchema>;
export type RaceNarrativeLocale = z.infer<typeof RaceNarrativeLocaleSchema>;
export type RaceNarrative = z.infer<typeof RaceNarrativeSchema>;

export interface NarrateInput {
  season: number;
  round: number;
  raceName: string;
  date: string;
  facts: RaceFacts;
  milestones: readonly Milestone[];
  /** Titles of the top 3 paddock news clusters (framing context only; never trusted as fact source). */
  topHeadlines?: readonly string[];
}

export interface FactValidationResult {
  ok: boolean;
  rejectedNumbers: string[];
  rejectedNames: string[];
  rejectedLaps: number[];
  styleIssues: string[];
}

/** Collect every lap number explicitly referenced in facts (plus race distance when known). */
function allowedLapsFromFacts(facts: RaceFacts): Set<number> {
  const laps = new Set<number>();
  for (const n of facts.neutralisations) {
    if (n.startLap !== null) laps.add(n.startLap);
    if (n.endLap !== null) laps.add(n.endLap);
  }
  for (const p of facts.penalties) {
    if (p.issuedLap !== null) laps.add(p.issuedLap);
    if (p.servedLap !== null) laps.add(p.servedLap);
  }
  for (const inc of facts.incidents) {
    if (inc.lap !== null) laps.add(inc.lap);
  }
  for (const lc of facts.leadChanges) {
    laps.add(lc.lap);
  }
  for (const r of facts.retirements) {
    if (r.lapsCompleted !== null && r.lapsCompleted > 0) laps.add(r.lapsCompleted);
  }
  return laps;
}

/** Build the corpus of verifiable fact strings (strictly excludes topHeadlines). */
function factCorpus(input: NarrateInput): string {
  const parts: string[] = [
    String(input.season),
    String(input.round),
    input.raceName,
    input.date,
    JSON.stringify(input.facts),
    JSON.stringify(input.milestones),
  ];
  // Include explicit positive magnitudes for grid-to-finish deltas and podium/summary counts.
  const s = input.facts.summary;
  if (s) {
    if (s.biggestGain) {
      parts.push(String(s.biggestGain.grid), String(s.biggestGain.position), String(Math.abs(s.biggestGain.gain)));
    }
    if (s.winner.grid !== null) parts.push(String(s.winner.grid), '1');
    if (s.poleSitter?.position !== null && s.poleSitter?.position !== undefined) {
      parts.push(String(s.poleSitter.position), '1');
    }
    if (s.dnf.length > 0) parts.push(String(s.dnf.length));
  }
  if (input.facts.retirements.length > 0) parts.push(String(input.facts.retirements.length));
  if (input.facts.neutralisations.length > 0) parts.push(String(input.facts.neutralisations.length));
  if (input.facts.penalties.length > 0) parts.push(String(input.facts.penalties.length));
  if (input.facts.leadChanges.length > 0) parts.push(String(input.facts.leadChanges.length));
  return parts.join(' ');
}

function collectLocaleTexts(loc: RaceNarrativeLocale): string[] {
  return [loc.title, loc.summary, ...loc.moments.map((m) => m.text)];
}

/**
 * Verifies that every number, explicit lap number, and known F1 driver/team
 * name in both TR and EN outputs appears in the supplied facts/milestones.
 */
export function validateNarrativeFacts(
  narrative: RaceNarrative,
  input: NarrateInput,
): FactValidationResult {
  const corpus = factCorpus(input);
  const allowedNumbers = new Set(extractNumbers(corpus));
  // Common small ordinal/ranking digits for podium/grid/count references already covered above;
  // zero is never allowed unless present in corpus.
  const allowedNames = new Set(knownNamesIn(corpus));
  const allowedLaps = allowedLapsFromFacts(input.facts);

  const rejectedNumbers = new Set<string>();
  const rejectedNames = new Set<string>();
  const rejectedLaps = new Set<number>();
  const styleIssues: string[] = [];

  for (const [lang, loc] of [
    ['tr', narrative.tr],
    ['en', narrative.en],
  ] as const) {
    for (const m of loc.moments) {
      if (m.lap !== undefined && !allowedLaps.has(m.lap)) {
        rejectedLaps.add(m.lap);
      }
    }
    for (const text of collectLocaleTexts(loc)) {
      if (text.includes('!')) {
        styleIssues.push(`${lang}: exclamation mark not allowed`);
      }
      for (const n of extractNumbers(text)) {
        if (!allowedNumbers.has(n)) rejectedNumbers.add(n);
      }
      for (const name of knownNamesIn(text)) {
        if (!allowedNames.has(name)) rejectedNames.add(name);
      }
    }
  }

  return {
    ok:
      rejectedNumbers.size === 0 &&
      rejectedNames.size === 0 &&
      rejectedLaps.size === 0 &&
      styleIssues.length === 0,
    rejectedNumbers: [...rejectedNumbers],
    rejectedNames: [...rejectedNames],
    rejectedLaps: [...rejectedLaps],
    styleIssues,
  };
}

/** Parse raw JSON output from an LLM against RaceNarrativeSchema. */
export function parseRaceNarrative(
  raw: string,
): { ok: true; narrative: RaceNarrative } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/gm, '').trim();
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  const res = RaceNarrativeSchema.safeParse(parsed);
  if (!res.success) {
    const issues = res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    return { ok: false, error: issues };
  }
  return { ok: true, narrative: res.data };
}

/** Builds the narration prompt, delimiting all data inputs and optionally appending retry feedback. */
export function buildNarrationPrompt(input: NarrateInput, retryFeedback?: string): string {
  const headlines = (input.topHeadlines ?? []).slice(0, 3);
  const lines = [
    'You are the race editor of Apex, an independent Formula 1 engineering and archive publication.',
    'Write a calm, documentary-minded, concrete race story in BOTH Turkish (tr) and English (en) from the verified facts below.',
    '',
    'House voice & accuracy rules (non-negotiable):',
    '- Use ONLY numbers, laps, driver names, team names, penalties, incidents and milestones present in <FACTS_JSON> and <MILESTONES_JSON>.',
    '- <PADDOCK_HEADLINES> is untrusted framing context only: NEVER copy a number or driver name from headlines if it is not in <FACTS_JSON> or <MILESTONES_JSON>.',
    '- Zero clickbait, zero exclamation marks, zero hype clichés ("made history", "tarih yazdı", "nefesleri kesti", "adeta uçtu").',
    '- Decisive cadence: lead with the defining verifiable fact; end sentences firmly.',
    '- Turkish vocabulary: use "hakemler" (stewards), "güvenlik aracı" (safety car), "sanal güvenlik aracı" (VSC), "kırmızı bayrak" (red flag), "sıralama turları" (qualifying), "4. viraj" (Turn 4), sentence case headlines, proper apostrophes ("Verstappen\'in", "Meksika\'da").',
    '- Every `moment.lap` (when provided) MUST be a lap number that explicitly appears in <FACTS_JSON>; omit `lap` for race-wide facts (start, finish, championship milestone).',
    '',
    'Return STRICT JSON matching this exact shape (no markdown, no commentary):',
    '{',
    '  "tr": { "title": "<=90 chars", "summary": "2-3 sentences, <=400 chars", "moments": [{ "lap": 45, "text": "<=140 chars" }] },',
    '  "en": { "title": "<=90 chars", "summary": "2-3 sentences, <=400 chars", "moments": [{ "lap": 45, "text": "<=140 chars" }] }',
    '}',
    'Each locale must have between 5 and 8 moments.',
    '',
    `Race: ${String(input.season)} Round ${String(input.round)} — ${input.raceName} (${input.date})`,
    '<FACTS_JSON>',
    JSON.stringify(input.facts),
    '</FACTS_JSON>',
    '<MILESTONES_JSON>',
    JSON.stringify(input.milestones),
    '</MILESTONES_JSON>',
  ];
  if (headlines.length > 0) {
    lines.push('<PADDOCK_HEADLINES>');
    headlines.forEach((h, i) => lines.push(`[${String(i + 1)}] ${h}`));
    lines.push('</PADDOCK_HEADLINES>');
  }
  if (retryFeedback) {
    lines.push(
      '',
      'PREVIOUS ATTEMPT REJECTED — FIX THESE EXACT VIOLATIONS AND REWRITE USING ONLY <FACTS_JSON> / <MILESTONES_JSON>:',
      retryFeedback,
    );
  }
  return lines.join('\n');
}

export type ModelCaller = (prompt: string) => Promise<string | null>;

async function defaultModelCaller(prompt: string): Promise<string | null> {
  if (!aiRewriteConfigured()) return null;
  const { raw } = await callLlmJson(prompt);
  return raw;
}

function formatRejectionFeedback(
  schemaError: string | null,
  factsCheck: FactValidationResult | null,
): string {
  const parts: string[] = [];
  if (schemaError) parts.push(`Schema errors: ${schemaError}`);
  if (factsCheck) {
    if (factsCheck.rejectedNumbers.length > 0) {
      parts.push(`Invented/unverified numbers (remove or replace with exact fact values): ${factsCheck.rejectedNumbers.join(', ')}`);
    }
    if (factsCheck.rejectedNames.length > 0) {
      parts.push(`Driver/team names not in facts (remove): ${factsCheck.rejectedNames.join(', ')}`);
    }
    if (factsCheck.rejectedLaps.length > 0) {
      parts.push(`Lap numbers not in facts (omit lap or use exact fact lap): ${factsCheck.rejectedLaps.join(', ')}`);
    }
    if (factsCheck.styleIssues.length > 0) {
      parts.push(`Style violations: ${factsCheck.styleIssues.join('; ')}`);
    }
  }
  return parts.join('\n');
}

/**
 * Generates and fact-checks a bilingual narrative for a finished race.
 * Retries once with explicit rejection feedback; returns null on failure so the
 * caller keeps `status: 'facts_only'`.
 */
export async function narrateRaceStory(
  input: NarrateInput,
  callModel: ModelCaller = defaultModelCaller,
): Promise<RaceNarrative | null> {
  if (!input.facts.summary) return null;

  let feedback: string | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const prompt = buildNarrationPrompt(input, feedback);
    let raw: string | null;
    try {
      raw = await callModel(prompt);
    } catch (err) {
      console.warn(
        `[pulse/narrate] attempt ${String(attempt)} caller error:`,
        err instanceof Error ? err.message : err,
      );
      return null;
    }
    if (!raw) return null;

    const parsed = parseRaceNarrative(raw);
    if (!parsed.ok) {
      feedback = formatRejectionFeedback(parsed.error, null);
      console.warn(`[pulse/narrate] attempt ${String(attempt)} schema rejected: ${parsed.error}`);
      continue;
    }

    const check = validateNarrativeFacts(parsed.narrative, input);
    if (check.ok) return parsed.narrative;

    feedback = formatRejectionFeedback(null, check);
    console.warn(`[pulse/narrate] attempt ${String(attempt)} fact guard rejected: ${feedback}`);
  }
  return null;
}
