import type { Onset } from '../rhythm';

/** Miles Davis, Walkin', bar 69: an even stream of triplet eighths, laid back about a sixteenth. The database reads
 * beats 1–2 as sixteenths, 3–4 as triplets; `at` is when each note sounded. */
export const WALKIN_69: Onset[] = [
  [3, -64], [6, 0], [9, 90], [15, -91], [18, -30], [21, 21], [24, 132], [28, 156], [32, 106], [36, 118], [40, 122], [44, 182],
].map(([p12, mt]) => ({ grid: p12 / 12, at: p12 / 12 + mt / 1000 }));

