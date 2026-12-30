import { createHash } from 'node:crypto';
import { mkdirSync, openAsBlob, writeFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import {
  countMultiEntrantConstructors,
  histories,
  officialWins,
  pairs,
  prepare,
  type Archive,
  type Finish,
} from '../lib/insights/archive';
import { bootstrapShares, fit, largestComponent, required } from '../lib/insights/model';
import { randomStream, standardNormal } from '../lib/insights/probability';
import { driverCarSchema, type DriverCar, type Edge } from '../lib/insights/schema';
import { validate } from '../lib/insights/validation';

const SEED = 19502026;
const BOOTSTRAP_REPLICATES = 250;
const MONTE_CARLO_DRAWS = 100_000;
const FETCH_TIMEOUT_MS = 120_000;
const RELEASE_API_BASE = 'https://api.github.com/repos/f1db/f1db/releases';

interface GitHubRelease {
  tag_name?: string;
  assets?: { name: string; browser_download_url: string }[];
}

function readFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx < 0) return undefined;
  const value = args.at(idx + 1);
  if (!value || value.startsWith('--')) {
    throw new Error(`Expected a value after ${flag}`);
  }
  return value;
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, ms);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'apex-f1/1.0' },
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads F1DB release metadata + raw f1db.json text so release tag and SHA-256 stay exact. */
async function fetchArchiveFromRelease(requestedTag?: string): Promise<{
  release: string;
  raw: string;
}> {
  const releaseUrl = requestedTag
    ? `${RELEASE_API_BASE}/tags/${encodeURIComponent(requestedTag)}`
    : `${RELEASE_API_BASE}/latest`;
  const relRes = await fetchWithTimeout(releaseUrl, 15_000);
  if (!relRes.ok) throw new Error(`F1DB release API ${String(relRes.status)}`);
  const rel = (await relRes.json()) as GitHubRelease;
  const release = rel.tag_name;
  if (!release) throw new Error('F1DB release response missing tag_name');

  const jsonAsset = rel.assets?.find((a) => a.name === 'f1db.json');
  const zipAsset = rel.assets?.find((a) => a.name === 'f1db-json-single.zip');
  const asset = jsonAsset ?? zipAsset;
  if (!asset) throw new Error('F1DB release: neither f1db.json nor f1db-json-single.zip found');

  const dataRes = await fetchWithTimeout(asset.browser_download_url, FETCH_TIMEOUT_MS);
  if (!dataRes.ok) throw new Error(`F1DB asset download ${String(dataRes.status)}`);

  if (asset.name.endsWith('.zip')) {
    const files = unzipSync(new Uint8Array(await dataRes.arrayBuffer()));
    const entry = Object.keys(files).find((k) => k.endsWith('f1db.json'));
    if (!entry) throw new Error('f1db.json not found inside zip');
    const bytes = new Map(Object.entries(files)).get(entry);
    if (!bytes) throw new Error('f1db.json bytes missing inside zip');
    return { release, raw: new TextDecoder().decode(bytes) };
  }
  return { release, raw: await dataRes.text() };
}

async function readLocalArchive(path: string): Promise<string> {
  if (!path.endsWith('.json')) throw new Error('Expected --from <f1db.json>');
  const archive = await openAsBlob(path);
  return archive.text();
}

/**
 * Estimates P(best driver on the current grid in equal cars) via Cholesky sampling of the exact
 * joint posterior covariance matrix of current drivers.
 */
function sampleCurrentBest(
  drivers: DriverCar['drivers'],
  covariance: (a: string, b: string) => number,
  random: () => number,
) {
  const active = drivers.filter((d) => d.current);
  const lower = active.map((a) => active.map((b) => covariance(a.id, b.id)));

  // In-place lower-triangular Cholesky decomposition of the joint posterior covariance matrix.
  for (const [i, row] of lower.entries()) {
    for (let j = 0; j <= i; j++) {
      const previous = required(lower.at(j));
      let value = required(row.at(j));
      for (let k = 0; k < j; k++) {
        value -= required(row.at(k)) * required(previous.at(k));
      }
      row.splice(j, 1, i === j ? Math.sqrt(Math.max(0, value)) : value / required(previous.at(j)));
    }
  }

  const counts = active.map(() => ({ wins: 0 }));
  const z: number[] = [];
  for (let draw = 0; draw < MONTE_CARLO_DRAWS; draw++) {
    let winner = 0;
    let maximum = -Infinity;
    z.length = 0;
    for (const [i, row] of lower.entries()) {
      z.push(standardNormal(random));
      let value = required(active.at(i)).skill;
      for (let j = 0; j <= i; j++) {
        value += required(row.at(j)) * required(z.at(j));
      }
      if (value > maximum) {
        maximum = value;
        winner = i;
      }
    }
    required(counts.at(winner)).wins++;
  }

  return active.map(({ id, name, skill, se }, i) => ({
    id,
    name,
    skill,
    se,
    pBest: required(counts.at(i)).wins / MONTE_CARLO_DRAWS,
  }));
}

function buildEra(
  races: Finish[][],
  decade: number,
  last: number,
  random: () => number,
): DriverCar['eras'][number] {
  const rows = races.flat();
  const { shares } = bootstrapShares(rows, { replicates: BOOTSTRAP_REPLICATES, random });
  const { constructorSeasons, multiEntrantConstructors } = countMultiEntrantConstructors(rows);
  return {
    decade,
    partial: last < decade + 9,
    observations: rows.length,
    constructorSeasons,
    multiEntrantConstructors,
    shares,
  };
}

async function main(): Promise<void> {
  const start = performance.now();
  const args = process.argv.slice(2);
  const fromPath = readFlag(args, '--from');
  const releaseFlag = readFlag(args, '--release');

  let release: string;
  let raw: string;
  if (fromPath) {
    if (!releaseFlag) {
      throw new Error('Expected --release <tag> when loading a local file with --from');
    }
    release = releaseFlag;
    raw = await readLocalArchive(fromPath);
  } else {
    ({ release, raw } = await fetchArchiveFromRelease(releaseFlag));
  }

  const inputSha256 = createHash('sha256').update(raw).digest('hex');
  const db = JSON.parse(raw) as Archive;
  const { races, excluded, results, entrants } = prepare(db);
  const rows = races.flat();
  const first = rows[0].year;
  const last = rows[rows.length - 1].year;
  const random = randomStream(SEED);

  const currentDriverIds = [...new Set(rows.filter((r) => r.year === last).map((r) => r.driver))];
  const fitted = fit(rows, currentDriverIds);
  const connected = largestComponent(rows);
  const stats = histories(rows);
  const people = new Map(db.drivers.map((d) => [d.id, d]));
  const teams = new Map(db.constructors.map((c) => [c.id, c.name]));
  const entrantNames = new Map((db.entrants ?? []).map((e) => [e.id, e.name]));

  // Keep car metadata keyed by exact car key so top-40 cars resolve constructor + entrant cleanly.
  const carMeta = new Map<
    string,
    { season: number; constructorId: string; entrantId: string | null }
  >();
  for (const row of rows) {
    if (!carMeta.has(row.car)) {
      carMeta.set(row.car, {
        season: row.year,
        constructorId: row.constructorId,
        entrantId: row.entrantId,
      });
    }
  }

  let rank = 0;
  const careerWins = officialWins(db);
  const drivers = [...connected]
    .map((id) => {
      const { name, nationalityCountryId } = required(people.get(id));
      const { from, to, starts } = required(stats.get(id));
      const { skill, se } = required(fitted.drivers.get(id));
      return {
        id,
        name,
        countryId: nationalityCountryId,
        from,
        to,
        starts,
        wins: careerWins.get(id) ?? 0,
        skill,
        se,
        lo: skill - 1.644853627 * se,
        hi: skill + 1.644853627 * se,
        current: to === last,
      };
    })
    .sort((a, b) => b.skill - a.skill || a.id.localeCompare(b.id))
    .map((d) => ({ ...d, rank: d.starts >= 40 ? ++rank : null }));

  const current = sampleCurrentBest(drivers, fitted.covariance, random);

  const cars = [...fitted.cars]
    .sort((a, b) => b[1].skill - a[1].skill || a[0].localeCompare(b[0]))
    .slice(0, 40)
    .map(([carKey, { skill, se }]) => {
      const info = required(carMeta.get(carKey));
      return {
        constructorId: info.constructorId,
        name: required(teams.get(info.constructorId)),
        entrantId: info.entrantId,
        entrantName: info.entrantId ? (entrantNames.get(info.entrantId) ?? info.entrantId) : null,
        season: info.season,
        effect: skill,
        se,
      };
    });

  const indices = new Map(drivers.map((d, i) => [d.id, i]));
  const edges = new Map<string, Edge>();
  for (const race of races) {
    for (const [a, b] of pairs(race)) {
      const i = indices.get(a.driver);
      const j = indices.get(b.driver);
      if (i === undefined || j === undefined) continue;
      const low = Math.min(i, j);
      const high = Math.max(i, j);
      const key = `${String(low)}:${String(high)}`;
      const edge = edges.get(key) ?? [low, high, a.year, a.constructorId, 0];
      edge[4]++;
      edges.set(key, edge);
    }
  }
  const teammates = [...edges.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const eras: DriverCar['eras'] = [];
  for (let decade = first; decade <= last; decade += 10) {
    const decadeRaces = races.filter((r) => r[0].year >= decade && r[0].year < decade + 10);
    eras.push(buildEra(decadeRaces, decade, last, random));
  }

  // Record explicit metadata notes if any era share sits at the 0 boundary outside its interval.
  const boundaryNotes: NonNullable<DriverCar['meta']['boundaryNotes']> = [];
  for (const era of eras) {
    const shareEntries = [
      ['driver', era.shares.driver],
      ['car', era.shares.car],
      ['noise', era.shares.noise],
    ] as const;
    for (const [share, bounds] of shareEntries) {
      const est = Number(bounds.est.toFixed(4));
      const lo = Number(bounds.lo.toFixed(4));
      const hi = Number(bounds.hi.toFixed(4));
      if (est < lo || est > hi) {
        boundaryNotes.push({
          decade: era.decade,
          share,
          reason:
            'Estimate sits at or near the zero variance boundary where the parametric bootstrap percentile distribution is truncated at 0.',
        });
      }
    }
  }

  const data: DriverCar = {
    meta: {
      source: 'F1DB https://github.com/f1db/f1db',
      licence: 'CC BY 4.0',
      release,
      inputSha256,
      modelVersion: 'blom-reml-2',
      seed: SEED,
      seasons: [first, last],
      races: races.length,
      observations: rows.length,
      results,
      excluded,
      entrantResolved: entrants.entrantResolved,
      entrantAmbiguous: entrants.entrantAmbiguous,
      entrantMissing: entrants.entrantMissing,
      drivers: stats.size,
      cars: fitted.cars.size,
      largestComponentDrivers: connected.size,
      bootstrap: BOOTSTRAP_REPLICATES,
      draws: MONTE_CARLO_DRAWS,
      limits: [
        'noAgeCurve',
        'retirementsIgnored',
        'noDriverCarInteraction',
        'teamOrders',
        'wetNotSeparated',
        'customerCarsByEntrant',
      ],
      ...(boundaryNotes.length > 0 ? { boundaryNotes } : {}),
    },
    variance: fitted.variance,
    eras,
    drivers,
    current,
    cars,
    validation: validate(races, last),
    teammates,
  };

  const json = JSON.stringify(data, (_, value: unknown) =>
    typeof value === 'number' ? Number(value.toFixed(4)) : value,
  );
  driverCarSchema.parse(JSON.parse(json));
  mkdirSync('data/insights', { recursive: true });
  writeFileSync('data/insights/driver-car.json', json);

  const elapsedSeconds = ((performance.now() - start) / 1000).toFixed(2);
  console.log(
    `F1DB ${release} (${inputSha256.slice(0, 12)}): ${String(data.meta.observations)} observations,`,
    `entrants resolved=${String(entrants.entrantResolved)} ambiguous=${String(entrants.entrantAmbiguous)} missing=${String(entrants.entrantMissing)},`,
    `cars=${String(data.meta.cars)},`,
    `shares=${JSON.stringify(data.variance.shares)},`,
    `validation acc=${data.validation.model.accuracy.toFixed(4)} brier=${data.validation.model.brier.toFixed(4)} logLoss=${data.validation.model.logLoss.toFixed(4)},`,
    `runtime=${elapsedSeconds}s`,
  );
}

void main();
