// Exercise definitions and voice-leading helpers.
import type { Chord } from './chords';
import { mod } from './notes';

export interface Exercise {
  id: string;
  name: string;
  description: string;
  /** Beats between target notes, counted from each bar line (2 = beats 1 and 3 in 4/4). */
  step: number;
  /** Pitch classes that count as correct over a chord. */
  targetPcs(chord: Chord): number[];
  /** At a chord change, must the note be the nearest target to the previous note? */
  voiceLead: boolean;
}

export const EXERCISES: Record<string, Exercise> = {
  'guide-half': {
    id: 'guide-half',
    name: 'Guide tones, half notes',
    description: 'Play the 3rd or 7th on beats 1 and 3. At each chord change move to the nearest guide tone.',
    step: 2,
    targetPcs: (c) => c.guidePcs,
    voiceLead: true,
  },
  'guide-quarter': {
    id: 'guide-quarter',
    name: 'Guide tones, quarter notes',
    description: 'Play the 3rd or 7th on every beat. At each chord change move to the nearest guide tone.',
    step: 1,
    targetPcs: (c) => c.guidePcs,
    voiceLead: true,
  },
  'chord-quarter': {
    id: 'chord-quarter',
    name: 'Chord tones, quarter notes',
    description: 'Play only chord tones (R, 3, 5, 7) on every beat. No scale tones.',
    step: 1,
    targetPcs: (c) => c.tonePcs,
    voiceLead: false,
  },
};

export function getExercise(id: string): Exercise {
  const ex = EXERCISES[id];
  if (!ex) throw new Error('Unknown exercise ' + id);
  return ex;
}

/** All MIDI notes with a target pitch class that are closest to `prev` (ties included). */
export function nearestTargets(prev: number, targetPcs: number[]): { distance: number; notes: number[] } {
  let best = Infinity;
  let out: number[] = [];
  for (const pc of targetPcs) {
    const up = mod(pc - prev, 12);
    for (const cand of [prev + up, prev + up - 12]) {
      const d = Math.abs(cand - prev);
      if (d < best) { best = d; out = [cand]; }
      else if (d === best && !out.includes(cand)) out.push(cand);
    }
  }
  return { distance: best, notes: out.sort((a, b) => a - b) };
}
