/**
 * Auto-play's dynamics, normalized: a line's own velocities (0-1) mapped linearly into a range the player sets,
 * keeping their shape (accents still louder, ghost notes still softer). The source span is the line's own, read
 * between its 5th and 95th percentile so a stray accent or ghost note doesn't squash the rest.
 */

/** The span a line's velocities really use: [5th percentile, 95th]. */
export function velSpan(vels: readonly number[]): [number, number] {
  if (!vels.length) return [0.25, 1];
  const s = [...vels].sort((a, b) => a - b);
  const at = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
  return [at(0.05), at(0.95)];
}

/** A velocity from `span` placed at the same point of `range` (both 0-1), clamped to it; one level if the span is flat. */
export function normalizeVel(vel: number, span: readonly [number, number], range: readonly [number, number]): number {
  const [a, b] = span;
  const [lo, hi] = range;
  if (b - a < 1e-6) return (lo + hi) / 2;
  const t = Math.max(0, Math.min(1, (vel - a) / (b - a)));
  return lo + t * (hi - lo);
}
