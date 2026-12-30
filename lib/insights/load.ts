import data from '../../data/insights/driver-car.json';
import { driverCarSchema, type Edge } from './schema';

export { duelProbability } from './probability';

export const driverCar = driverCarSchema.parse(data);

/**
 * Breadth-first shortest teammate chain between two driver indices, breaking ties
 * deterministically by the most races raced together (then lower driver indices).
 */
export function teammatePath(
  teammates: readonly Edge[],
  from: number,
  to: number,
): number[] | null {
  const adjacent = new Map<number, number[]>();
  const ordered = [...teammates].sort((a, b) => b[4] - a[4] || a[0] - b[0] || a[1] - b[1]);
  for (const [a, b] of ordered) {
    adjacent.set(a, [...(adjacent.get(a) ?? []), b]);
    adjacent.set(b, [...(adjacent.get(b) ?? []), a]);
  }

  const queue: number[][] = [[from]];
  const seen = new Set<number>([from]);
  for (const path of queue) {
    const node = path[path.length - 1];
    if (node === to) return path;
    for (const next of adjacent.get(node) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }
  return null;
}
