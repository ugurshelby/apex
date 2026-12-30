import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { driverCarSchema, type DriverCar } from '../lib/insights/schema';

export interface PagesDriver {
  id: string;
  name: string;
  from: number;
  to: number;
  starts: number;
  wins: number;
  skill: number;
  se: number;
  lo: number;
  hi: number;
  rank: number | null;
  current: boolean;
}

export interface PagesDriverCar {
  meta: DriverCar['meta'];
  variance: DriverCar['variance'];
  eras: DriverCar['eras'];
  drivers: PagesDriver[];
  validation: Omit<DriverCar['validation'], 'calibration'>;
  teammates: DriverCar['teammates'];
}

/**
 * Produces the trimmed driver-car payload published under `docs/site/data/`.
 * Keeps driver indices intact so every `[a, b, season, car, races]` teammate
 * edge resolves identically to `data/insights/driver-car.json`.
 */
export function buildPagesDriverCar(source: unknown): PagesDriverCar {
  const parsed = driverCarSchema.parse(source);
  const v = parsed.validation;

  return {
    meta: parsed.meta,
    variance: parsed.variance,
    eras: parsed.eras,
    drivers: parsed.drivers.map((d) => ({
      id: d.id,
      name: d.name,
      from: d.from,
      to: d.to,
      starts: d.starts,
      wins: d.wins,
      skill: d.skill,
      se: d.se,
      lo: d.lo,
      hi: d.hi,
      rank: d.rank,
      current: d.current,
    })),
    validation: {
      seasons: v.seasons,
      n: v.n,
      model: v.model,
      rawAverage: v.rawAverage,
      careerWins: v.careerWins,
      coin: v.coin,
    },
    teammates: parsed.teammates,
  };
}

export function serializePagesDriverCar(source: unknown): string {
  return `${JSON.stringify(buildPagesDriverCar(source))}\n`;
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return resolve(entry) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  const sourceText = readFileSync('data/insights/driver-car.json', 'utf8');
  const raw: unknown = JSON.parse(sourceText);
  const output = serializePagesDriverCar(raw);
  const outPath = 'docs/site/data/driver-car.json';
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, output, 'utf8');
  console.log(`Wrote ${outPath} (${String(Buffer.byteLength(output, 'utf8'))} bytes)`);
}
