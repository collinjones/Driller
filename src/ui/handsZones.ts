// Hands together on a piano: each hand's zone (a labelled band) and the two handles that set them. Pure.
import { midiName } from '../core/notes';
import { noteLbl } from './format';
import { RUN_SPLITS, RUN_TOPS, runsOn, togetherLhLo, type Settings } from './settings';

export interface Zone { lo: number; hi: number; label: string; cls: string }
/** A draggable boundary on the piano: on the left edge of key `at`, or its right edge. `id` names the setting it sets. */
export interface Handle { id: 'runSplit' | 'runTop' | 'compLo' | 'compHi' | 'split'; at: number; edge: 'left' | 'right'; allowed: readonly number[]; label: string; aria: string }

const name = (m: number) => noteLbl(midiName(m));

/**
 * Hands together: the left hand below the split (as far down as its range reaches), the right hand's run from the split
 * to the top. Lines' runs are the right hand alone: only the run. Together's targets and solo: the right hand from the
 * split up (no top to turn at).
 */
export function handZones(s: Settings): Zone[] {
  const rh: Zone = runsOn(s) ? { lo: s.runSplit, hi: s.runTop, label: `RH run · ${name(s.runSplit)}–${name(s.runTop)} ⇄`, cls: 'rh' }
    : { lo: s.runSplit, hi: s.runTop, label: `RH · from ${name(s.runSplit)}`, cls: 'rh' };
  if (s.mode !== 'together') return [rh];
  const lo = togetherLhLo(s);
  return [{ lo, hi: s.runSplit - 1, label: `LH · ${name(lo)}–${name(s.runSplit - 1)}`, cls: 'lh' }, rh];
}

/** The split (the run's lowest note; under Hands together the left hand plays below it) and the run's top. */
export function handHandles(s: Settings): Handle[] {
  const split: Handle = { id: 'runSplit', at: s.runSplit, edge: 'left', allowed: RUN_SPLITS, label: name(s.runSplit), aria: s.mode === 'together' ? 'Split: the left hand plays below it, the right hand from it up' : 'Bottom of the run' };
  if (!runsOn(s)) return [split]; // Together's targets and solo: only the split
  return [split, { id: 'runTop', at: s.runTop, edge: 'right', allowed: RUN_TOPS, label: name(s.runTop), aria: 'Top of the right hand\'s run' }];
}
