/**
 * Local Replay Pack builder & budget validator (Faz 32 / PLAN M1).
 *
 * Downloads historical OpenF1 race data (or uses `--builtin` for zero-network
 * verification), assembles a deterministic replay pack, enforces S11 §4.6
 * budgets, and prints a concise size report. Never uploads to Storage.
 *
 * Usage:
 *   npx tsx scripts/build-replay-pack.ts --builtin
 *   npx tsx scripts/build-replay-pack.ts --session 11404 --season 2026 --round 20 --circuit rodriguez --name "Mexico City Grand Prix" --laps 71 --date 2026-11-01
 */

import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assembleReplayPack, type RawLocationPoint } from '@/lib/replay/build/assemble';
import { getBuiltinMexicoReplayPack } from '@/lib/replay/builtinFixture';
import { validateReplayPack } from '@/lib/replay/pack';
import type {
  RawLiveDriver,
  RawLiveInterval,
  RawLiveLap,
  RawLivePit,
  RawLivePosition,
  RawLiveRaceControl,
  RawLiveSession,
  RawLiveStint,
} from '@/lib/live/source';
import { fetchOpenF1History } from './lib/openf1-history';

export interface BuildPackCliArgs {
  builtin: boolean;
  sessionKey?: number;
  season?: number;
  round?: number;
  circuitId?: string;
  raceName?: string;
  totalLaps?: number;
  raceDate?: string;
  includeLocation: boolean;
}

export function parseBuildPackArgs(argv: readonly string[]): BuildPackCliArgs {
  const args: BuildPackCliArgs = { builtin: false, includeLocation: false };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv.at(i);
    if (flag === '--builtin') args.builtin = true;
    else if (flag === '--with-location') args.includeLocation = true;
    else if (flag === '--session') args.sessionKey = Number(argv.at(++i));
    else if (flag === '--season') args.season = Number(argv.at(++i));
    else if (flag === '--round') args.round = Number(argv.at(++i));
    else if (flag === '--circuit') args.circuitId = argv.at(++i);
    else if (flag === '--name') args.raceName = argv.at(++i);
    else if (flag === '--laps') args.totalLaps = Number(argv.at(++i));
    else if (flag === '--date') args.raceDate = argv.at(++i);
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseBuildPackArgs(process.argv.slice(2));
  if (args.builtin || !args.sessionKey) {
    const pack = getBuiltinMexicoReplayPack();
    const res = validateReplayPack(pack);
    console.log(
      JSON.stringify(
        {
          packId: pack.manifest.packId,
          ok: res.ok,
          durationS: pack.manifest.durationS,
          cars: pack.manifest.motion.cars.length,
          chunks: pack.manifest.motion.chunks,
          chapters: pack.manifest.chapters.length,
          cuts: pack.manifest.cuts,
          budgets: res.budgets,
          errors: res.errors,
        },
        null,
        2,
      ),
    );
    if (!res.ok) process.exit(1);
    return;
  }

  const key = args.sessionKey;
  const sessions = await fetchOpenF1History<RawLiveSession>('sessions', { session_key: String(key) });
  const session = sessions.at(0);
  if (!session) throw new Error(`Session ${String(key)} not found on OpenF1`);

  const drivers = await fetchOpenF1History<RawLiveDriver>('drivers', { session_key: String(key) });
  const position = await fetchOpenF1History<RawLivePosition>('position', { session_key: String(key) });
  const intervals = await fetchOpenF1History<RawLiveInterval>('intervals', { session_key: String(key) });
  const laps = await fetchOpenF1History<RawLiveLap>('laps', { session_key: String(key) });
  const stints = await fetchOpenF1History<RawLiveStint>('stints', { session_key: String(key) });
  const pit = await fetchOpenF1History<RawLivePit>('pit', { session_key: String(key) });
  const raceControl = await fetchOpenF1History<RawLiveRaceControl>('race_control', { session_key: String(key) });

  const locations: RawLocationPoint[] = [];
  if (args.includeLocation) {
    for (const d of drivers) {
      const rows = await fetchOpenF1History<RawLocationPoint>('location', {
        session_key: String(key),
        driver_number: String(d.driver_number),
      });
      locations.push(...rows);
    }
  }

  const pack = assembleReplayPack({
    season: args.season ?? session.year,
    round: args.round ?? 1,
    raceName: args.raceName ?? session.country_name ?? session.circuit_short_name,
    circuitId: args.circuitId ?? session.circuit_short_name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    totalLaps: args.totalLaps ?? 58,
    raceDate: args.raceDate ?? session.date_start.slice(0, 10),
    fetchedAt: new Date().toISOString(),
    session,
    drivers,
    position,
    intervals,
    laps,
    stints,
    pit,
    raceControl,
    trackPoints: [],
    locations: locations.length > 0 ? locations : undefined,
    drs: false,
  });

  const res = validateReplayPack(pack);
  console.log(JSON.stringify({ packId: pack.manifest.packId, ok: res.ok, budgets: res.budgets, errors: res.errors }, null, 2));
  if (!res.ok) process.exit(1);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err: unknown) => {
    console.error('[build-replay-pack] fatal:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
