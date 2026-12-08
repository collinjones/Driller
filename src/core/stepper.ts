// The chord stepper: walking a chart by hand, chord by chord, with the band stopped.
import type { Chart, Segment } from './chart';
import { nearestTargets } from './exercises';
import { mod } from './notes';
import { chartChanges } from './voicingGrader';

export interface ChordStop {
  /** Chart-local beat the chord starts on. */
  start: number;
  /** Its index in `chartChanges` (and so in `suggestedVoicings`). */
  change: number;
  seg: Segment;
}

/**
 * One stop per change: every chord, and a chord held into the next bar (or a % bar) again at each bar, so a repeated
 * chord (Em7 | Em7) is stepped bar by bar, as it's played and written out.
 */
export function chordStops(chart: Chart): ChordStop[] {
  return chartChanges(chart).map((ch, change) => ({ start: ch.start, change, seg: ch.seg }));
}

/** The next stop one way or the other, wrapping round the chart; from nowhere (null), the first or the last. */
export function stepFrom(count: number, cur: number | null, dir: 1 | -1): number | null {
  if (count <= 0) return null;
  if (cur === null) return dir > 0 ? 0 : count - 1;
  return mod(cur + dir, count);
}

/**
 * A line drill's targets, one note per stop: the first the nearest target to `from`, each after it the nearest to the
 * one before (the lower of a tie), as the drill asks at each change.
 */
export function stepLine(stops: ChordStop[], targetPcs: (stop: ChordStop) => number[], from = 64): number[] {
  const out: number[] = [];
  let prev = from;
  for (const st of stops) {
    const n = nearestTargets(prev, targetPcs(st)).notes[0] ?? prev;
    out.push(n);
    prev = n;
  }
  return out;
}
