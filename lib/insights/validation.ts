import { histories, pairs, type Finish } from './archive';
import { fit, largestComponent, required } from './model';
import { duelProbability, normalCdf } from './probability';

/** Splits archive strictly before `season` for training and at `season` for out-of-sample testing. */
export function splitSeason(races: Finish[][], season: number) {
  return {
    train: races.filter((race) => race[0].year < season).flat(),
    test: races.filter((race) => race[0].year === season),
  };
}

/**
 * Forward-chaining teammate duel validation across seasons 2000..last.
 * Each season trains strictly on earlier seasons and evaluates classified teammate pairs
 * where both drivers were already in the training set's largest connected component.
 */
export function validate(races: Finish[][], last: number) {
  let n = 0;
  const calibration = Array.from({ length: 10 }, (_, i) => ({
    pLow: i / 10,
    pHigh: (i + 1) / 10,
    n: 0,
    predicted: 0,
    observed: 0,
  }));

  function metric() {
    let correct = 0;
    let brier = 0;
    let loss = 0;
    return {
      add(p: number, outcome: number): void {
        correct += p === 0.5 ? 0.5 : Number((p > 0.5) === Boolean(outcome));
        brier += (p - outcome) ** 2;
        loss -= Math.log(Math.max(1e-15, outcome ? p : 1 - p));
      },
      result: () => ({ accuracy: correct / n, brier: brier / n, logLoss: loss / n }),
    };
  }

  const model = metric();
  const rawAverage = metric();
  const careerWins = metric();
  const coin = metric();

  for (let year = 2000; year <= last; year++) {
    const { train, test } = splitSeason(races, year);
    const stats = histories(train);
    const connected = largestComponent(train);
    const testDrivers = [...new Set(test.flat().map((r) => r.driver))];
    const fitted = fit(train, testDrivers);

    for (const race of test) {
      for (const [a, b] of pairs(race)) {
        if (!connected.has(a.driver) || !connected.has(b.driver)) continue;
        const left = required(stats.get(a.driver));
        const right = required(stats.get(b.driver));
        const outcome = Number(a.y > b.y);
        const p = duelProbability(
          required(fitted.drivers.get(a.driver)),
          required(fitted.drivers.get(b.driver)),
          fitted.variance.noise,
          fitted.covariance(a.driver, b.driver),
        );
        model.add(p, outcome);
        rawAverage.add(
          normalCdf((left.sum / left.starts - right.sum / right.starts) / Math.SQRT2),
          outcome,
        );
        careerWins.add(left.wins === right.wins ? 0.5 : Number(left.wins > right.wins), outcome);
        coin.add(0.5, outcome);
        n++;
        const bin = calibration[Math.min(9, Math.floor(10 * p))];
        bin.n++;
        bin.predicted += p;
        bin.observed += outcome;
      }
    }
  }

  for (const bin of calibration) {
    if (bin.n) {
      bin.predicted /= bin.n;
      bin.observed /= bin.n;
    }
  }

  return {
    seasons: [2000, last] as [number, number],
    n,
    model: model.result(),
    rawAverage: rawAverage.result(),
    careerWins: careerWins.result(),
    coin: coin.result(),
    calibration,
  };
}
