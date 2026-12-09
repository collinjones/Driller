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

/** The fretting hand covers this many frets in one position: a finger per fret. */
export const HAND_FRETS = 4;

/**
 * Where the hand is: the frets its index finger could be on, given every note fretted since it last moved (`lo`–`hi`;
 * a note at fret 7 alone leaves it anywhere from 4 to 7, a 5 after it narrows that to 4–5), and the string last played.
 * Null: no note yet.
 */
export interface Hand {
  lo: number;
  hi: number;
  string: number;
  /** The fret of the last note fretted (0: none yet): the fingers travel from there. */
  fret: number;
  /** An open string sounds: the hand is free to move while it rings (a shift then costs less, but still by how far). */
  free?: boolean;
}

/**
 * What a move costs: leaving the hand's reach, a shift, by how far the hand moves (one fret past it is a shift too:
 * creeping up a fret at a time is never cheaper than moving once); the fingers' travel from the last note fretted,
 * by the fret (so the next string over beats a leap along the same one); an open string, a little; each string
 * skipped, a little.
 */
const SHIFT = 0.6, PER_FRET = 0.5, TRAVEL = 0.1, OPEN = 0.15, SKIP = 0.25;
/** A move made while an open string rings: no rush, so no shift's fixed cost, but still by the fret. */
const FREE_PER_FRET = 0.6;
/**
 * An open string with the hand up the neck: by the fret past the low positions. Down there it's the easy note; up
 * the neck a bassist frets the note in position (the same tone as the rest, easier to mute) rather than reach back.
 */
const OPEN_UP = 0.3, OPEN_LOW = 2;
/** Higher up the neck costs a little, more past the 12th: of two equal places, the lower is played. */
const height = (fret: number) => fret * 0.05 + Math.max(0, fret - 12) * 0.2;

/**
 * Playing a spot from a hand: what it costs and where the hand is after. An open string leaves the hand where it
 * was; a fret it reaches narrows where it can be; a fret out of reach moves it (the frets it must travel).
 */
export function handStep(hand: Hand | null, sp: Spot): { hand: Hand; cost: number } {
  const skip = hand ? Math.max(0, Math.abs(sp.string - hand.string) - 1) * SKIP : 0;
  // an open string leaves the hand where it was, free to move while it rings
  if (sp.fret === 0) {
    const up = hand ? Math.max(0, hand.lo - OPEN_LOW) * OPEN_UP : 0;
    return { hand: hand ? { ...hand, string: sp.string, free: true } : { lo: 1, hi: HAND_FRETS, string: sp.string, fret: 0, free: true }, cost: OPEN + skip + up };
  }
  const lo = Math.max(1, sp.fret - HAND_FRETS + 1), hi = sp.fret;
  const travel = hand?.fret ? Math.abs(sp.fret - hand.fret) * TRAVEL : 0;
  const cost = skip + travel + height(sp.fret);
  if (!hand) return { hand: { lo, hi, string: sp.string, fret: sp.fret }, cost };
  const a = Math.max(hand.lo, lo), b = Math.min(hand.hi, hi);
  // moved while an open string rang: the hand settles anywhere that reaches the note, paying for the frets it moved
  if (hand.free) return { hand: { lo, hi, string: sp.string, fret: sp.fret }, cost: cost + Math.max(0, a - b) * FREE_PER_FRET };
  if (a <= b) return { hand: { lo: a, hi: b, string: sp.string, fret: sp.fret }, cost };
  return { hand: { lo, hi, string: sp.string, fret: sp.fret }, cost: cost + SHIFT + (a - b) * PER_FRET };
}

/** A note played live: of the places it can be played (`among`, else all), the one that moves the hand least now. */
export function placeNote(inst: Pick<Instrument, 'strings' | 'frets'>, midi: number, hand: Hand | null, among?: readonly Spot[]): { spot: Spot; hand: Hand } | null {
  const cands = among?.length ? among : spotsOf(inst, midi);
  let best: { spot: Spot; hand: Hand; cost: number } | null = null;
  for (const spot of cands) {
    const st = handStep(hand, spot);
    if (!best || st.cost < best.cost) best = { spot, ...st };
  }
  return best && { spot: best.spot, hand: best.hand };
}

/**
 * Where each note of a line is played, for tab: chosen over the whole line at once (Viterbi), so where the line goes
 * next decides where a note is played now. The hand is a position (the fret its index finger is on, reaching 4
 * frets); each note keeps it or moves it. A move costs by how far (`SHIFT` + `PER_FRET`), more within a chord than on
 * its first note when `changes` says where chords start (a bassist moves on the change and plays the chord in one
 * position), and less while an open string rings (`FREE_PER_FRET`: no rush). The fingers travel from the last note
 * fretted (`TRAVEL`: the next string over beats a leap along one); strings skipped, higher frets and open strings with
 * the hand up the neck cost a little, as in `handStep`. A note off the neck: null, and the line starts afresh after it.
 */
export function tabLine(inst: Pick<Instrument, 'strings' | 'frets'>, midis: readonly number[], changes?: readonly boolean[]): (Spot | null)[] {
  return planTab(inst, midis, changes).map((x) => x?.sp ?? null);
}

/** What one note of a tab costs, by what: the hand moving, the fingers travelling, strings skipped, height up the neck, an open string. */
export interface TabCost { move: number; travel: number; skip: number; height: number; open: number; stretch: number; finger: number; tone: number }
/** A note of a planned tab: where it's played, the hand's position (the index finger's fret, 0: none yet), what it cost, and the total so far. */
/** A note as the plan plays it: its place, the hand (`pos`: the index finger's fret) and the finger (1 index … 4 pinky; 0 an open string). */
export interface TabStep { sp: Spot; pos: number; finger: number; cost: TabCost; total: number }

/**
 * Why a fingering costs what it does: `spots` (one per note, as a tab has them) priced note by note, the hand placed
 * as well as it can be for them. To compare a tab with another way of playing the same line.
 */
/** `tabLine` with the hand: each note's place and the index finger's fret as it's played (0: not placed yet). */
export function tabHand(inst: Pick<Instrument, 'strings' | 'frets'>, midis: readonly number[], changes?: readonly boolean[]): ({ sp: Spot; pos: number } | null)[] {
  return planTab(inst, midis, changes).map((x) => (x ? { sp: x.sp, pos: x.pos } : null));
}
export function explainTab(inst: Pick<Instrument, 'strings' | 'frets'>, spots: readonly (Spot | null)[], changes?: readonly boolean[]): (TabStep | null)[] {
  return planTab(inst, spots.map((sp) => sp?.midi ?? -1), changes, (i, sp) => !!spots[i] && spots[i]!.string === sp.string && spots[i]!.fret === sp.fret);
}

function planTab(inst: Pick<Instrument, 'strings' | 'frets'> & { anchor?: number }, midis: readonly number[], changes?: readonly boolean[], only?: (i: number, sp: Spot) => boolean): (TabStep | null)[] {
  const out: (TabStep | null)[] = new Array(midis.length).fill(null);
  /** `pos`: the index finger's fret (0: not placed yet); `free`: an open string rings, the hand may move; `fret`: the last fretted. */
  type State = { sp: Spot; pos: number; finger: number; free: boolean; fret: number; cost: number; parts: TabCost; back: number };
  let prev: State[] = [], layers: State[][] = [], start = 0;
  const flush = (end: number) => {
    if (!prev.length) return;
    let k = prev.reduce((b, s, i) => (s.cost < prev[b].cost ? i : b), 0);
    for (let i = end - 1; i >= start; i--) {
      const st = layers[i - start][k];
      out[i] = { sp: st.sp, pos: st.pos, finger: st.finger, cost: st.parts, total: st.cost };
      k = st.back;
    }
  };
  const sum = (c: TabCost) => c.move + c.travel + c.skip + c.height + c.open + c.stretch + c.finger + c.tone;
  const low = inst.anchor ?? 0;
  midis.forEach((midi, i) => {
    const every = spotsOf(inst, midi), spots = every.filter((sp) => !only || only(i, sp));
    if (!spots.length) { flush(i); prev = []; layers = []; start = i + 1; return; }
    const mid = !!changes && !changes[i];
    const best = new Map<string, State>();
    const offer = (st: State) => {
      const key = `${st.sp.string}:${st.pos}:${st.free ? 1 : 0}`;
      const was = best.get(key);
      if (!was || st.cost < was.cost) best.set(key, st);
    };
    const from: (State | null)[] = prev.length ? prev : [null];
    from.forEach((f, j) => {
      const back = f ? j : -1, base = f?.cost ?? 0;
      for (const sp of spots) {
        const skip = f ? Math.max(0, Math.abs(sp.string - f.sp.string) - 1) * SKIP : 0;
        if (sp.fret === 0) {
          // the hand stays where it is, free to move while the string rings (up the neck, better fretted in position)
          const pos = f?.pos ?? 0;
          const parts = { move: 0, travel: 0, skip, height: 0, open: OPEN + Math.max(0, pos - OPEN_LOW) * OPEN_UP, stretch: 0, finger: 0, tone: 0 };
          offer({ sp, pos, finger: 0, free: true, fret: f?.fret ?? 0, cost: base + sum(parts), parts, back });
          continue;
        }
        const reach = f?.fret ? Math.abs(sp.fret - f.fret) * TRAVEL : 0;
        // the hand reaches HAND_FRETS frets from the index finger's; from STRETCH_FROM up, the pinky stretches one more,
        // at a price: staying put and stretching beats moving the whole hand, a note within reach beats a stretch
        for (let pos = Math.max(1, sp.fret - HAND_FRETS); pos <= sp.fret; pos++) {
          // (a stretch that walks two frets or more along one string, 7 9 11, is the hand out of place: far dearer)
          const along = !!f && f.sp.fret > 0 && f.sp.string === sp.string && Math.abs(sp.fret - f.sp.fret) >= 2;
          const stretch = sp.fret - pos >= HAND_FRETS ? (pos >= STRETCH_FROM ? (along ? STRETCH_ALONG : STRETCH) : Infinity) : 0;
          if (stretch === Infinity) continue;
          // never a stretch for a note the hand holds on another string in this position: that place it is
          if (stretch && every.some((o) => o.fret > 0 && o.fret >= pos && o.fret < pos + HAND_FRETS)) continue;
          const d = f?.pos ? Math.abs(pos - f.pos) : 0;
          // a shift goes where the line leaps (the hand travels anyway); between notes a step apart it breaks the
          // line: an approach and its target, a scale run, are played under the fingers, chord change or not
          const step = !!f && Math.abs(sp.midi - f.sp.midi) <= STEP_SEMIS;
          const fretted = step ? SHIFT + d * PER_FRET * MID_PER_FRET + MID_CHORD : mid ? SHIFT + d * PER_FRET + MID_LEAP : SHIFT * ON_CHANGE + d * PER_FRET;
          // while an open string rings the hand moves at leisure: never dearer than the same move without it
          const move = !d ? 0 : f!.free ? Math.min(d * FREE_PER_FRET, fretted) : fretted;
          // the fingers' travel counts with the hand on the move; in place, each finger has its fret (a little, to break ties)
          const travel = d ? reach : reach * IN_PLACE;
          // the finger: one per fret from the index's, the pinky on a stretch
          const finger = Math.min(4, sp.fret - pos + 1);
          // the same finger twice running: across to the next string at the same fret, a roll (a little); to another
          // string as the hand shifts, a jump (the finger leaves one string for another while the hand moves)
          const same = !!f && f.finger === finger && f.sp.string !== sp.string;
          const fing = !same ? 0 : d ? FINGER_JUMP : ROLL;
          // walking lines sit on the thicker strings: each string up from the low E a little dearer; a 5-string's low B
          // is an extension, for notes under the E or to stay in place, not a home (G1 on E3, not B8)
          const tone = Math.max(0, sp.string - low) * TONE + Math.max(0, low - sp.string) * BELOW;
          const parts = { move, travel, skip, height: handHeight(pos), open: 0, stretch, finger: fing, tone };
          offer({ sp, pos, finger, free: false, fret: sp.fret, cost: base + sum(parts), parts, back });
        }
      }
    });
    // far costlier ways are never worth keeping
    const floor = Math.min(...[...best.values()].map((x) => x.cost));
    const cur = [...best.values()].filter((x) => x.cost <= floor + PRUNE);
    layers.push(cur);
    prev = cur;
  });
  flush(midis.length);
  return setHand(out);
}

/**
 * Where the hand sits: the plan knows its notes fit between shifts, not which of the places that hold them a player
 * takes. A player's index goes on the lowest fret still to come before the next shift, and the hand settles up as low
 * frets fall behind, but only where it's free to (a leap, an open string), never under a step or a half step. The
 * notes stay where the plan put them; only the hand, and so each finger, moves.
 */
function setHand(steps: (TabStep | null)[]): (TabStep | null)[] {
  for (let a = 0; a < steps.length; ) {
    if (!steps[a]) { a++; continue; }
    let b = a + 1;
    while (b < steps.length && steps[b] && steps[b]!.pos === steps[a]!.pos) b++;
    if (steps[a]!.pos > 0) {
      // the lowest fret from each note to the end of the stretch, and no higher than where the hand goes next (it
      // doesn't creep up only to come back down)
      const ahead: number[] = new Array(b - a), next = b < steps.length && steps[b] && steps[b]!.pos > 0 ? steps[b]!.pos : Infinity;
      for (let i = b - 1, lo = next; i >= a; i--) {
        if (steps[i]!.sp.fret > 0) lo = Math.min(lo, steps[i]!.sp.fret);
        ahead[i - a] = lo;
      }
      let pos = steps[a]!.pos;
      for (let i = a; i < b; i++) {
        const x = steps[i]!, was = i > a ? steps[i - 1]! : null;
        const free = !was || was.sp.fret === 0 || Math.abs(x.sp.midi - was.sp.midi) > 2;
        if (free && ahead[i - a] < Infinity) pos = Math.max(pos, ahead[i - a]);
        steps[i] = { ...x, pos, finger: x.sp.fret ? Math.min(4, x.sp.fret - pos + 1) : 0 };
      }
    }
    a = b;
  }
  return steps;
}

/**
 * Where the hand may move. Between notes a step apart (`STEP_SEMIS`: an approach and its target, a scale run) a move
 * breaks the line: it costs `MID_CHORD` more and each fret `MID_PER_FRET` times as much, chord change or not. Where
 * the line leaps the hand travels anyway: a move there costs least, on a chord's first note only `ON_CHANGE` of the
 * shift's fixed cost, within a chord `MID_LEAP` more.
 */
const MID_CHORD = 1.0, ON_CHANGE = 0.5, MID_PER_FRET = 2, STEP_SEMIS = 2, MID_LEAP = 0.3;

/** A way through a line this much costlier than the best so far is dropped (a few shifts' worth). */
const PRUNE = 6;
/** A 5-fret reach (index to a stretched pinky): from this fret up, at this cost; never reached two frets or more along a string. */
const STRETCH_FROM = 3, STRETCH = 0.7, STRETCH_ALONG = Infinity, IN_PLACE = 0.25;
/** The same finger twice running: a jump to another string as the hand shifts; a roll across strings in place. */
const FINGER_JUMP = 0.4, ROLL = 0.1;
/** A note a string higher (thinner) than the low E, against the warmer ones under it; on a string below the E (the low B). */
const TONE = 0.05, BELOW = 0.3;
/** The hand's place on the neck: anywhere from the nut to the 7th as good as any other (the middle of the neck is home), dearer up from there. */
const handHeight = (pos: number) => Math.max(0, pos - 7) * 0.1 + Math.max(0, pos + 3 - 12) * 0.2;

/** A scale's fingering from its root: the box and its notes, each marked if it sounds below the root it starts on. */
export interface RootFingering { box: Box; root: Spot; spots: (ScaleSpot & { low: boolean })[] }

/**
 * A scale fingered from its root, as a chord's scale is looked up: the root on the low E string (`anchor`), the box
 * a fret below it to `width` frets (the tonic's box, as the Monitor's neck shows it), the scale's notes in it. Notes
 * under the root (on the low E, below its fret) are marked `low`: the fingering starts at the root.
 */
export function rootFingering(inst: Pick<Instrument, 'strings' | 'frets' | 'anchor'>, tonic: number, semis: readonly number[], width = BOX_FRETS): RootFingering {
  const box = scaleBoxes(inst, tonic, semis, width)[0];
  const low = inst.strings[inst.anchor];
  const fret = mod(tonic - low, 12);
  const root: Spot = { string: inst.anchor, fret, midi: low + fret };
  const spots = scaleSpots(inst, tonic, semis, box).filter((sp) => sp.string >= inst.anchor).map((sp) => ({ ...sp, low: sp.midi < root.midi }));
  return { box, root, spots };
}
