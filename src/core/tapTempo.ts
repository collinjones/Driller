// Tap tempo: tempo from the times of a few taps. Pure.

/** A pause longer than this starts a new count. */
export const TAP_RESET_MS = 2000;
/** Only the most recent taps count, so the tempo follows you if you speed up or slow down. */
export const TAP_KEEP = 8;

/** The taps to keep after a new one at `t` (ms): a long pause or a clock going backwards starts over. */
export function addTap(taps: readonly number[], t: number): number[] {
  const last = taps[taps.length - 1];
  if (last === undefined || t <= last || t - last > TAP_RESET_MS) return [t];
  return [...taps, t].slice(-TAP_KEEP);
}

/**
 * The tempo the taps imply (bpm), or null with fewer than two. Averages over the whole span, so one early or
 * late tap moves it less than a single interval would. Rounded to `step` and kept within `min`..`max`.
 */
export function tapBpm(taps: readonly number[], min = 40, max = 260, step = 2): number | null {
  if (taps.length < 2) return null;
  const beatMs = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
  const bpm = Math.round(60000 / beatMs / step) * step;
  return Math.min(max, Math.max(min, bpm));
}
