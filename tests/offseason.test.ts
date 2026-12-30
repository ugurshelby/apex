import { expect, it } from 'vitest';
import { seasonAt } from '@/lib/f1Calendar';

it.each([
  ['2026-12-31T23:59:59Z', 2026],
  ['2027-01-01T00:00:00Z', 2026],
  ['2027-02-28T23:59:59Z', 2026],
  ['2027-03-01T00:00:00Z', 2027],
  ['2027-12-31T23:59:59Z', 2027],
  // Leap day still belongs to the finished season.
  ['2028-02-29T12:00:00Z', 2027],
])('keeps the finished season on screen until March (%s)', (at, season) => {
  expect(seasonAt(new Date(at))).toBe(season);
});
