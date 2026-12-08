// The fretboard: where a note sits on a fretted instrument's neck, and the position boxes a scale is learned in.
// Pure. Strings are counted from the lowest (0), frets from the nut (0 = the open string).
import type { Instrument } from './instrument';

export interface Spot { string: number; fret: number; midi: number }
/** A scale note on the neck: `deg` is its index in the scale (0 = the tonic). */
export interface ScaleSpot extends Spot { deg: number }
/** A hand position: frets `lo`–`hi`, anchored on the scale note `deg` (its fret on the low E string). */
export interface Box { lo: number; hi: number; deg: number }

/** A box spans this many frets by default: one finger per fret and a stretch. The player can widen it, up to an octave. */
export const BOX_FRETS = 5;
export const BOX_MIN = 4, BOX_MAX = 12;

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Every spot on the neck, string by string. */
export function allSpots(inst: Pick<Instrument, 'strings' | 'frets'>): Spot[] {
  return inst.strings.flatMap((open, string) => Array.from({ length: inst.frets + 1 }, (_, fret) => ({ string, fret, midi: open + fret })));
}

/** Where a note can be played (the same pitch on several strings), lowest string first. */
export function spotsOf(inst: Pick<Instrument, 'strings' | 'frets'>, midi: number): Spot[] {
  return inst.strings.flatMap((open, string) => midi >= open && midi <= open + inst.frets ? [{ string, fret: midi - open, midi }] : []);
}

/**
 * The positions a scale is played in, one per scale note, in scale order: the box starting a fret below where that
 * note falls on the low E string (`anchor`; frets 1–11, or the open position on the open string), so a 5-string's
 * boxes are a 4-string's with the low B under them. Box 0 is the tonic's: the scale itself; box n starts from the
 * scale's (n+1)th note, the shape a mode of it is learned by.
 */
export function scaleBoxes(inst: Pick<Instrument, 'strings' | 'frets' | 'anchor'>, tonic: number, semis: readonly number[], width = BOX_FRETS): Box[] {
  const low = inst.strings[inst.anchor];
  return semis.map((semi, deg) => {
    const f = mod(tonic + semi - low, 12);
    const lo = Math.max(0, Math.min(f - 1, inst.frets - width + 1));
    return { lo, hi: lo + width - 1, deg };
  });
}

/**
 * Every position of a scale up the neck, lowest first: a box `width` frets wide from a fret below each scale note on
 * the low E string, and again an octave up while it fits on the neck; boxes that land on the same frets (E and F
 * both start at the nut) counted once. ‹ › walk through these.
 */
export function neckBoxes(inst: Pick<Instrument, 'strings' | 'frets' | 'anchor'>, tonic: number, semis: readonly number[], width = BOX_FRETS): Box[] {
  const low = inst.strings[inst.anchor];
  const byLo = new Map<number, Box>();
  semis.forEach((semi, deg) => {
    for (let f = mod(tonic + semi - low, 12); f <= inst.frets; f += 12) {
      const lo = Math.max(0, f - 1);
      if (lo + width - 1 > inst.frets) break;
      if (!byLo.has(lo)) byLo.set(lo, { lo, hi: lo + width - 1, deg });
    }
  });
  return [...byLo.values()].sort((a, b) => a.lo - b.lo);
}

/** The box nearest a fret (where the hand was): -1 asks for the tonic's own box, the scale's first position. */
export function boxNear(boxes: readonly Box[], fret: number, tonicBox: Box): Box {
  if (fret < 0) return boxes.find((b) => b.lo === tonicBox.lo) ?? boxes[0];
  return boxes.reduce((a, b) => (Math.abs(b.lo - fret) < Math.abs(a.lo - fret) ? b : a));
}

/** The scale's notes on the neck: in a box, or (null) the whole neck. */
export function scaleSpots(inst: Pick<Instrument, 'strings' | 'frets'>, tonic: number, semis: readonly number[], box: Box | null): ScaleSpot[] {
  const deg = new Map(semis.map((s, i) => [mod(tonic + s, 12), i]));
  return allSpots(inst).flatMap((sp) => {
    const d = deg.get(mod(sp.midi, 12));
    if (d === undefined || (box && (sp.fret < box.lo || sp.fret > box.hi))) return [];
    return [{ ...sp, deg: d }];
  });
}

/** Fret markers: dots at 3 5 7 9, a double dot at 12, and again an octave up. */
export function fretMarker(fret: number): 0 | 1 | 2 {
  const f = fret > 12 ? fret - 12 : fret;
  return fret % 12 === 0 && fret > 0 ? 2 : [3, 5, 7, 9].includes(f) ? 1 : 0;
}
