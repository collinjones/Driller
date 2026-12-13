// Stitched solos: a solo built from real bars of the Weimar Jazz Database (WJD), ported from JazzSoloGenerator's
// src/stitch.py. Every bar of the chart gets a real bar played over the same harmony (the same chord family on each
// beat, the same root motion), transposed to the chart's root, keeping the player's own rhythm and dynamics. A beam
// search picks the sequence: smooth joins inside a phrase, a real phrase start after a rest, source bars that lead to
// the same next chord, a similar tempo, runs from one source capped, no bar used twice, and bars made of shared jazz
// language (the generator's mined vocabulary) favoured. Then the line is read for its jazz words (enclosures,
// arpeggios, 1-2-3-5...), so each note carries the figure it belongs to, as an invented solo's notes do.
//
// The data is exported by JazzSoloGenerator (`python -m src.export`) and loaded by the UI; this module is pure.
// With `noise: 0` the search is deterministic and picks what the Python one picks (see stitch.test.ts).
import { inTriplet, layBackPlace, readRhythm } from './rhythm';
import type { Chart } from './chart';
import type { Chord } from './chords';
import type { Device } from './licks';
import type { Figure } from './licks';
import { mod } from './notes';
import { rng, type SoloNote } from './solo';

// ------------------------------------------------------------------ the data, as exported

export interface StitchData {
  version: number;
  credit: string;
  families: string[];
  solos: { performer: string[]; title: string[]; style: string[]; tempo: number[]; instrument: string[] };
  units: {
    solo: number[]; bar: number[]; root: number[]; fam: string[]; rel: string[]; nxt: number[]; lang: number[];
    ends: number[]; n0: number[]; nc: number[];
  };
  notes: { p12: number[]; mt: number[]; pitch: number[]; dur: number[]; vel: number[]; ps: number[] };
  seams: { iv: number[][]; io: number[][]; edges: number[] };
  vocab: {
    tables: Record<string, Record<string, [number, number]>>; ctx: Record<string, Record<string, number>>; ctxMax: Record<string, number>;
    /** How many players use each fragment. */
    players?: Record<string, number>;
  };
}

/** A chord family, as the WJD bars are indexed: major, minor, dominant, sus, half-diminished, diminished, augmented. */
export type Family = 'M' | 'm' | '7' | 's' | 'h' | 'o' | '+';
const FAM_Q: Record<Family, string> = { M: 'maj7', m: 'min7', '7': 'dom7', s: 'sus', h: 'm7b5', o: 'dim', '+': 'aug' };
const CHORD_TONES: Record<Family, number[]> = {
  M: [0, 4, 7, 11, 9], m: [0, 3, 7, 10], '7': [0, 4, 7, 10], s: [0, 5, 7, 10], h: [0, 3, 6, 10], o: [0, 3, 6, 9], '+': [0, 4, 8],
};
/** When a harmony is rare: sus, aug and dim as dominants, ø as minor. */
const SUBST: Partial<Record<Family, Family>> = { s: '7', '+': '7', o: '7', h: 'm' };

/**
 * Chords with the same notes, for a chosen player who never played over a chord: each family as another, its root
 * that many semitones up. Dm7 (D Dorian) is G7 (G Mixolydian) a 4th up; Cmaj7 (C Ionian) is G7 a 5th up; Bm7♭5
 * (B Locrian) is G7 a minor 6th up; B°7 is G7♭9 from its 3rd. Tried as a dominant, then a minor, then a major chord.
 */
const SAME_SCALE: readonly Partial<Record<Family, [Family, number]>>[] = [
  { m: ['7', 5], M: ['7', 7], h: ['7', 8], o: ['7', 8], '7': ['7', 0], s: ['7', 0], '+': ['7', 0] },
  { '7': ['m', 7], s: ['m', 7], M: ['m', 2], h: ['m', 3], m: ['m', 0] },
  { '7': ['M', 5], s: ['M', 5], m: ['M', 10], h: ['M', 1], M: ['M', 0] },
];

/** One real bar. Notes are indices into the bank's note columns. */
interface Unit {
  solo: number;
  bar: number;
  root: number;
  key: string; // "fam|rel": families per beat and roots per beat relative to `root`
  nxt: number; // next bar's first chord: rel root * 8 + family index; -1 none
  lang: number;
  ends: boolean;
  n0: number;
  nc: number;
  pmin: number;
  pmax: number;
  pmean: number;
  /** The words it holds, read in its own harmony. */
  words: Set<Word>;
  /** Its length in beats (4, or 3 in a waltz...), and how many of its notes start in its first k beats (upto[k]). */
  beats: number;
  upto: number[];
  /** Its first k beats as a cell, worked out when first asked for. */
  takes: (Take | undefined)[];
}

/**
 * A unit's first beats as they fill a cell: its notes there, their range, whether its phrase ends there; and the
 * phrases inside it, by the solo's phrase rule (`phraseBreak`): the notes before its first break (`head`: all of them
 * if it has none), after its last (`tail`), the whole phrases between (`inner`) and the rests at its breaks (`rests`).
 */
interface Take {
  nc: number; pmin: number; pmax: number; pmean: number; ends: boolean; cut: boolean;
  head: number; tail: number; inner: number[]; rests: number[];
}

/** The solo's phrase rule (as `stitchSolo` marks phrases): a new one after a 3/4-beat rest, or a 1/4-beat one where its player started one. */
const phraseBreak = (gap: number, ps: boolean) => gap >= 0.75 || (ps && gap >= 0.25);

function takeOf(bank: StitchBank, i: number, k: number): Take {
  const u = bank.units[i];
  let t = u.takes[k];
  if (t) return t;
  const N = bank.data.notes;
  const cut = k < u.beats;
  const nc = cut ? u.upto[k] : u.nc;
  let pmin = 0, pmax = 0, sum = 0;
  if (nc) { pmin = Infinity; pmax = -Infinity; for (let j = u.n0; j < u.n0 + nc; j++) { const p = N.pitch[j]; pmin = Math.min(pmin, p); pmax = Math.max(pmax, p); sum += p; } }
  // cut: its phrase ends there if the note after the cut starts one (or there's none left in the bar and it ended)
  const ends = !cut ? u.ends : nc < u.nc ? !!N.ps[u.n0 + nc] : u.ends;
  // its phrases: breaks between its notes (each held at most to the next)
  const brks: number[] = [], rests: number[] = [];
  for (let j = u.n0 + 1; j < u.n0 + nc; j++) {
    const prev = N.p12[j - 1] / 12, gap = N.p12[j] / 12 - (prev + Math.min(N.dur[j - 1] / 96, N.p12[j] / 12 - prev));
    if (phraseBreak(gap, !!N.ps[j])) { brks.push(j - u.n0); rests.push(gap); }
  }
  const head = brks.length ? brks[0] : nc, tail = brks.length ? nc - brks[brks.length - 1] : nc;
  const inner = brks.slice(1).map((b, x) => b - brks[x]);
  t = { nc, pmin, pmax, pmean: nc ? sum / nc : 0, ends, cut, head, tail, inner, rests };
  u.takes[k] = t;
  return t;
}

/** The data made ready to search: units indexed by harmony, vocabulary and seams as lookups. */
export interface StitchBank {
  data: StitchData;
  units: Unit[];
  index: Map<string, number[]>;
  langMid: number;
  /** Players and eras with how many bars each has. */
  players: { name: string; bars: number; style: string }[];
  eras: { name: string; bars: number }[];
  /**
   * Per note, for fitting a chord scale (the same in every key): its pitch class over its bar's root (`pu`), the beat
   * of its bar it's on (`nb`), and whether it's strong (on a beat, or held 3/4 of a beat or more).
   */
  pu: Uint8Array;
  nb: Uint8Array;
  strong: Uint8Array;
  /**
   * How rare each breath and phrase length is in real 4/4 solos (by the solo's phrase rule), as a cost: -ln(p / p of
   * the commonest). `rest[b]`: a rest of b quarter beats (the last bin: 8 beats or more); `notes[n]`: a phrase of n
   * notes (the last: 48 or more). For `StitchStyle.breath` 'natural'.
   */
  breath: { rest: number[]; notes: number[] };
  /**
   * How far behind the beat each note's player sits there (beats; core/rhythm `layBack`), once the notes are timed
   * against their solo's smoothed beats (core/wjdBeats `retimeBank`): a laid-back note is written where it's heard
   * (`layBackPlace`), not where WJD's sixteenths put it. Absent: every note written as WJD has it.
   */
  lag?: Float32Array;
}

// ------------------------------------------------------------------ the jazz words

/** The words a line is read for: the invented solo's devices that can be heard in a real line. */
export const WORDS = ['enclosure', 'chromatic', 'arpeggio', 'pivot', 'digital', 'dominant', 'bebop', 'blues', 'fourths', 'triplets', 'grace'] as const satisfies readonly Device[];
export type Word = (typeof WORDS)[number];

const tonesOf = (f: Family) => CHORD_TONES[f];
/** Colours an enclosure may target besides the chord tones (semitones over the root). */
const COLOUR_TARGETS: Record<Family, number[]> = { M: [2], m: [2, 5], '7': [2, 9], s: [2], h: [5], o: [], '+': [] };

/**
 * Whether `lead` (the notes before `t`, in order) encloses it: each within a whole step of it, never on it, from both
 * sides. Two notes: one either side (D B into C). Three: all that close and different (D D♭ B, B D D♭ into C), or a
 * delayed one: a step one side, a dip to the other side (a 4th at most), a step back in (D A B into C).
 */
export function encloses(lead: readonly number[], t: number): boolean {
  const d = lead.map((x) => x - t);
  const near = (x: number) => x !== 0 && Math.abs(x) <= 2;
  if (d.length === 2) return near(d[0]) && near(d[1]) && d[0] * d[1] < 0;
  if (d.length !== 3 || d.includes(0) || new Set(d).size < 3) return false;
  if (d.every(near)) return d.some((x) => x > 0) && d.some((x) => x < 0);
  return near(d[0]) && near(d[2]) && d[0] * d[2] < 0 && d[1] * d[2] > 0 && Math.abs(d[1]) <= 5;
}

/** A note as the word reader sees it. */
interface LineNote { grid: number; pitch: number; dur: number; bar: number; /** When it sounded (beats), if not on its grid. */ exact?: number }
/**
 * A cell of the target, filled by one source bar: a bar of up to 4 beats, or part of a longer one (5 = 3 + 2,
 * 7 = 4 + 3...). The root of its first chord, family per beat, root per beat relative to it; where it starts (beats
 * from the solo's start, all choruses), how long it is, and its bar (counted through the choruses).
 */
export interface TargetBar {
  root: number; fam: Family[]; rel: number[]; start: number; beats: number; bar: number;
  /** Each beat's chart segment (its index in the chart's segments). */
  seg: number[];
}

/**
 * The jazz words in a line, per note: each note's figure (the strongest word it's part of; a chord tone on the beat
 * otherwise reads as a target, anything else as line) and an id per word heard, so a figure's notes can be grouped.
 * `chordAt(n)`: the root and family under a note.
 */
export function readWords(notes: readonly LineNote[], chordAt: (n: LineNote) => [number, Family]): { fig: Figure; inst: number; words: Word[] }[] {
  const ch = notes.map(chordAt);
  const deg = notes.map((n, k) => mod(n.pitch - ch[k][0], 12));
  const fam = ch.map((c) => c[1]);
  const iv = notes.map((n, k) => (k ? n.pitch - notes[k - 1].pitch : 0));
  const ct = (k: number) => tonesOf(fam[k]).includes(deg[k]);
  // an enclosure's target: a chord tone, or a colour the chord takes as its own (a 9th; a minor's 11th, a dominant's 13th)
  const encT = (k: number) => ct(k) || COLOUR_TARGETS[fam[k]].includes(deg[k]);
  // a figure is heard only in notes that follow each other closely (no gap of a beat or more)
  const close = (a: number, k: number) => { for (let j = a + 1; j <= k; j++) if (notes[j].grid - notes[j - 1].grid >= 1.01) return false; return true; };
  const out = notes.map(() => ({ fig: 'scale' as Figure, rank: 0, inst: -1, words: new Set<Word>() }));
  // triplets as they're heard (core/rhythm): an even run of triplet eighths, or a third through a beat; a swung "and" isn't one
  const rhythm = readRhythm(notes.map((n) => ({ grid: n.grid, at: n.exact ?? n.grid })));
  let inst = 0;
  /** Mark notes a..b with a figure, if it ranks above what they have. */
  const mark = (w: Word, figs: [number, Figure][], rank: number) => {
    const id = inst++;
    for (const [k, f] of figs) {
      out[k].words.add(w);
      if (rank > out[k].rank) { out[k].fig = f; out[k].rank = rank; out[k].inst = id; }
    }
  };
  for (let k = 0; k < notes.length; k++) {
    const p = notes[k].pitch;
    if (encT(k)) {
      // three notes into it first (D D♭ B C, B D D♭ C, delayed D A B C), then two (D B C): the longer figure names it
      if (k >= 3 && close(k - 3, k) && encloses([notes[k - 3].pitch, notes[k - 2].pitch, notes[k - 1].pitch], p)) {
        mark('enclosure', [[k - 3, 'enc-three'], [k - 2, 'enc-three'], [k - 1, 'enc-three'], [k, 'target']], 9);
      }
      if (k >= 2 && close(k - 2, k) && encloses([notes[k - 2].pitch, notes[k - 1].pitch], p)) {
        const a = notes[k - 2].pitch - p, b = notes[k - 1].pitch - p;
        // both a half step off, the one above off the scale (♭9, ♯9, ♯11, ♭13 over the target's chord): chromatic
        const up = mod(notes[a > 0 ? k - 2 : k - 1].pitch - ch[k][0], 12);
        const offScale = [1, 3, 6, 8].includes(up) && !tonesOf(fam[k]).includes(up);
        const f: Figure = Math.abs(a) === 1 && Math.abs(b) === 1 && offScale ? 'enc-chromatic' : a > 0 ? 'enc-above-below' : 'enc-below-above';
        mark('enclosure', [[k - 2, f], [k - 1, f], [k, 'target']], 9);
      }
    }
    if (k >= 2 && ct(k) && close(k - 2, k) && Math.abs(iv[k]) === 1 && Math.abs(iv[k - 1]) === 1 && iv[k] === iv[k - 1]) {
      const f: Figure = iv[k] > 0 ? 'dbl-chr-below' : 'dbl-chr-above';
      mark('chromatic', [[k - 2, f], [k - 1, f], [k, 'target']], 8);
    }
    if (k >= 3 && close(k - 3, k) && [k - 1, k].every((j) => ct(j) && Math.abs(iv[j]) >= 3 && Math.abs(iv[j]) <= 4)
      && ct(k - 2) && Math.sign(iv[k]) === Math.sign(iv[k - 1])) {
      mark('arpeggio', [[k - 2, 'arpeggio'], [k - 1, 'arpeggio'], [k, 'arpeggio']], 5);
    }
    if (k >= 2 && close(k - 2, k) && ch[k - 2][0] === ch[k][0] && fam[k - 2] === fam[k]) {
      // a pivot: a chord tone, the next one up an octave down, and on up the chord (C, the E below, G, B); or the
      // same coming down. The fourth note joins it when it carries on.
      const root = ch[k][0];
      const [a, b, c] = [k - 2, k - 1, k].map((j) => notes[j].pitch);
      // a major chord's arpeggio is 1 3 5 7 or 1 3 5 6
      for (const tones of fam[k] === 'M' ? [[0, 4, 7, 11], [0, 4, 7, 9]] : [tonesOf(fam[k])]) {
        const isT = (m: number) => tones.includes(mod(m - root, 12));
        const next = (m: number, s: number) => { for (let x = m + s; ; x += s) if (isT(x)) return x; };
        for (const s of [1, -1]) {
          if (!isT(a) || next(a, s) - 12 * s !== b || next(b, s) !== c) continue;
          const on = k + 1 < notes.length && close(k, k + 1) && ch[k + 1][0] === root && notes[k + 1].pitch === next(c, s);
          mark('pivot', [k - 2, k - 1, k, ...(on ? [k + 1] : [])].map((j): [number, Figure] => [j, 'pivot']), 7);
        }
      }
    }
    if (k >= 3 && close(k - 3, k)) {
      const d = [deg[k - 3], deg[k - 2], deg[k - 1], deg[k]].join(',');
      if (['0,2,4,7', '0,2,3,7', '7,4,2,0', '7,3,2,0'].includes(d)) mark('digital', [[k - 3, 'digital'], [k - 2, 'digital'], [k - 1, 'digital'], [k, 'digital']], 6);
    }
    if (fam[k] === '7' && deg[k] === 1) mark('dominant', [[k, 'dominant']], 4);
    if (fam[k] === '7' && deg[k] === 11 && k >= 1 && Math.abs(iv[k]) === 1) mark('bebop', [[k, 'bebop']], 3);
    if ((fam[k] === 'M' || fam[k] === '7') && (deg[k] === 3 || deg[k] === 6) && k >= 1 && Math.abs(iv[k]) <= 2) mark('blues', [[k, 'blues']], 2);
    if (k >= 2 && close(k - 2, k) && iv[k] === iv[k - 1] && Math.abs(iv[k]) === 5) mark('fourths', [[k - 2, 'fourths'], [k - 1, 'fourths'], [k, 'fourths']], 5);
    if (inTriplet(rhythm, k)) mark('triplets', [[k, 'triplet']], 1);
    if (notes[k].dur < 0.15 && k + 1 < notes.length && Math.abs(notes[k + 1].pitch - p) <= 2) mark('grace', [[k, out[k].fig]], 0);
  }
  return out.map((o, k) => {
    const onBeat = Math.abs(notes[k].grid - Math.round(notes[k].grid)) < 1e-6;
    const fig = o.rank === 0 && ct(k) && onBeat ? 'target' : o.fig;
    return { fig, inst: o.inst, words: [...o.words] };
  });
}

// ------------------------------------------------------------------ chords spelled in the line

/**
 * Each family's chord built in 3rds, rung by rung (1 3 5 7 9 11 13): the semitones (over the root) each rung may be,
 * its plain one first, with how an altered one is written. A sus chord's 3rd is its 4th.
 */
const LADDER: Record<Family, [deg: string, semis: [number, string][]][]> = {
  M: [['1', [[0, '1']]], ['3', [[4, '3']]], ['5', [[7, '5']]], ['7', [[11, '7'], [9, '6']]], ['9', [[2, '9']]], ['11', [[6, '#11']]], ['13', [[9, '13']]]],
  m: [['1', [[0, '1']]], ['3', [[3, '3']]], ['5', [[7, '5']]], ['7', [[10, '7'], [11, 'maj7'], [9, '6']]], ['9', [[2, '9']]], ['11', [[5, '11']]], ['13', [[9, '13'], [8, 'b13']]]],
  '7': [['1', [[0, '1']]], ['3', [[4, '3']]], ['5', [[7, '5'], [8, '#5'], [6, 'b5']]], ['7', [[10, '7']]], ['9', [[2, '9'], [1, 'b9'], [3, '#9']]], ['11', [[6, '#11']]], ['13', [[9, '13'], [8, 'b13']]]],
  s: [['1', [[0, '1']]], ['4', [[5, '4']]], ['5', [[7, '5']]], ['7', [[10, '7']]], ['9', [[2, '9']]], ['11', []], ['13', [[9, '13']]]],
  h: [['1', [[0, '1']]], ['3', [[3, '3']]], ['5', [[6, '5']]], ['7', [[10, '7']]], ['9', [[2, '9'], [1, 'b9']]], ['11', [[5, '11']]], ['13', [[8, 'b13']]]],
  o: [['1', [[0, '1']]], ['3', [[3, '3']]], ['5', [[6, '5']]], ['7', [[9, '7']]], ['9', [[2, '9']]], ['11', [[5, '11']]], ['13', [[8, 'b13']]]],
  '+': [['1', [[0, '1']]], ['3', [[4, '3']]], ['5', [[8, '5']]], ['7', [[10, '7'], [11, 'maj7']]], ['9', [[2, '9']]], ['11', [[6, '#11']]], ['13', []]],
};

/** A chord's name by its stacked 3rds (semitones between neighbours), as the line spells it from its bottom rung. */
const STACK_Q: Record<string, string> = {
  '4,3': '', '3,4': 'm', '3,3': 'dim', '4,4': '+', '5,2': 'sus4',
  '4,3,4': 'maj7', '4,3,3': '7', '3,4,3': 'm7', '3,3,4': 'm7b5', '3,3,3': 'dim7', '3,4,4': 'm(maj7)', '4,4,3': '+maj7', '4,4,2': '7#5', '5,2,3': '7sus4', '4,3,2': '6', '3,4,2': 'm6',
};

/** A chord spelled in the line: notes `first`..`last` (line indices), its degrees over the chord in stack order. */
export interface ChordStack {
  first: number; last: number;
  /** The degrees as stacked in 3rds from the lowest rung: ['3', '5', '7', '9'] (♭ ♯ as b #). */
  degs: string[];
  /** The chord they spell, from the lowest rung: semitones over the chord's root and its quality (3-5-7-9 of Fm: 3, 'maj7', A♭maj7). */
  rel: number; q?: string;
}

/** Fewest notes a stack needs: four, or three when it reaches past the 7th (an upper-structure triad: 5-7-9, 9-11-13). */
export const STACK_MIN = 4;

/**
 * The chords spelled in a line: runs of notes over one chord, each a leap of a minor 3rd to a 6th (3 to 9 semitones)
 * the same way, every note a different rung of the chord built in 3rds (`LADDER`: its tones and tensions), the rungs
 * next to each other (3 5 7 9, 7 9 11 13, round the top: 11 13 1 3); in any inversion, so long as it keeps going one way
 * (A♭ C E♭ G or G E♭ C A♭ over Fm: 3-5-7-9). Pure.
 */
export function readStacks(notes: readonly LineNote[], chordAt: (n: LineNote) => [number, Family]): ChordStack[] {
  const ch = notes.map(chordAt);
  // every rung a note could be (F♯ over C7: ♭5 or ♯11); the run around it decides
  const rungs = notes.map((n, k): [number, string][] => {
    const [root, f] = ch[k], d = mod(n.pitch - root, 12);
    return LADDER[f].flatMap(([, opts], r) => opts.filter(([x]) => x === d).map(([, lbl]): [number, string] => [r, lbl]));
  });
  const runOf = (rs: number[]): number | null => {
    // cyclically contiguous: some start with every rung from it on, wrapping
    for (const st of rs) if (rs.every((x) => mod(x - st, 7) < rs.length)) return st;
    return null;
  };
  /** Stacked from its lowest rung, every neighbour a 3rd apart (a tie between readings goes to that one). */
  const thirds = (k: number, rs: number[]) => {
    const st = runOf(rs);
    if (st === null) return false;
    const semis = rs.map((_, i) => mod(notes[k + rs.indexOf(mod(st + i, 7))].pitch - ch[k][0], 12));
    return semis.slice(1).every((x, i) => [3, 4].includes(mod(x - semis[i], 12)));
  };
  /** The longest stack from note k on, given its rungs so far (each note's rung tried, so a later one can fit). */
  const grow = (k: number, j: number, rs: number[], lbl: string[], dir: number): { rs: number[]; lbl: string[]; j: number } => {
    let best = { rs, lbl, j };
    const n = j + 1;
    if (n >= notes.length || rs.length >= 7) return best;
    const iv = notes[n].pitch - notes[j].pitch;
    if (ch[n][0] !== ch[k][0] || ch[n][1] !== ch[k][1] || notes[n].grid - notes[j].grid >= 1.01) return best;
    if (Math.abs(iv) < 3 || Math.abs(iv) > 9 || (dir && Math.sign(iv) !== dir)) return best;
    for (const [x, l] of rungs[n]) {
      if (rs.includes(x) || runOf([...rs, x]) === null) continue;
      const g = grow(k, n, [...rs, x], [...lbl, l], Math.sign(iv));
      if (g.j > best.j || (g.j === best.j && thirds(k, g.rs) && !thirds(k, best.rs))) best = g;
    }
    return best;
  };
  const out: ChordStack[] = [];
  let k = 0;
  while (k < notes.length) {
    const best = rungs[k].map(([r, l]) => grow(k, k, [r], [l], 0)).sort((a, b) => b.j - a.j || Number(thirds(k, b.rs)) - Number(thirds(k, a.rs)))[0];
    const st = best && runOf(best.rs), len = best ? best.j - k + 1 : 0;
    if (best && st !== null && (len >= STACK_MIN || (len === 3 && best.rs.some((r) => r >= 4)))) {
      const order = best.rs.map((_, i) => mod(st + i, 7));
      const at = (r: number) => best.rs.indexOf(r);
      const degs = order.map((r) => best.lbl[at(r)]);
      const semis = order.map((r) => mod(notes[k + at(r)].pitch - ch[k][0], 12));
      const gaps = semis.slice(1).map((x, i) => mod(x - semis[i], 12)).slice(0, 3);
      out.push({ first: k, last: best.j, degs, rel: semis[0], q: STACK_Q[gaps.join(',')] });
      k = best.j + 1;
    } else k++;
  }
  return out;
}

// ------------------------------------------------------------------ the bank

const FAMILIES: Family[] = ['M', 'm', '7', 's', 'h', 'o', '+'];
const keyOf = (fam: readonly Family[], rel: readonly number[]) => fam.join('') + '|' + rel.join(',');

/** Make the exported data ready to search (once per load). */
export function prepareStitch(data: StitchData): StitchBank {
  const U = data.units, N = data.notes;
  const units: Unit[] = [];
  const index = new Map<string, number[]>();
  for (let i = 0; i < U.solo.length; i++) {
    const fam = [...U.fam[i]] as Family[];
    const rel = [...U.rel[i]].map((h) => parseInt(h, 16));
    const n0 = U.n0[i], nc = U.nc[i];
    let pmin = 0, pmax = 0, sum = 0;
    if (nc) { pmin = Infinity; pmax = -Infinity; for (let k = n0; k < n0 + nc; k++) { const p = N.pitch[k]; pmin = Math.min(pmin, p); pmax = Math.max(pmax, p); sum += p; } }
    const beats = fam.length;
    const key = keyOf(fam, rel);
    const upto = [0];
    for (let k = 1; k <= beats; k++) { let c = upto[k - 1]; while (c < nc && N.p12[n0 + c] < 12 * k) c++; upto.push(c); }
    const u: Unit = {
      solo: U.solo[i], bar: U.bar[i], root: U.root[i], key, nxt: U.nxt[i], lang: U.lang[i] / 1000, ends: !!U.ends[i],
      n0, nc, pmin, pmax, pmean: nc ? sum / nc : 0, words: new Set(), beats, upto, takes: [],
    };
    if (nc) {
      const line: LineNote[] = [];
      for (let k = n0; k < n0 + nc; k++) line.push({ grid: N.p12[k] / 12, exact: N.p12[k] / 12 + N.mt[k] / 1000, pitch: N.pitch[k], dur: N.dur[k] / 96, bar: 0 });
      for (const r of readWords(line, (n) => { const b = Math.min(beats - 1, Math.max(0, Math.floor(n.grid))); return [u.root + rel[b], fam[b]]; })) {
        for (const w of r.words) u.words.add(w);
      }
    }
    units.push(u);
    // indexed by the harmony of its first k beats, for cells of k beats: a 4-beat cell takes 4/4 bars whole (as the
    // generator does); a shorter one, a bar of its own length or the first beats of a longer one (a cut)
    for (let k = 1; k <= Math.min(4, beats); k++) {
      if (k === 4 && beats !== 4) continue;
      const kk = k + ':' + keyOf(fam.slice(0, k), rel.slice(0, k));
      let list = index.get(kk);
      if (!list) index.set(kk, (list = []));
      list.push(i);
    }
  }
  // the middle language strength of 4/4 bars, as the generator has it (its bars are all 4/4)
  const langs = units.filter((u) => u.beats === 4).map((u) => u.lang).sort((a, b) => a - b);
  const m = langs.length >> 1;
  const langMid = langs.length % 2 ? langs[m] : (langs[m - 1] + langs[m]) / 2;
  const count = (names: string[]) => {
    const c = new Map<string, number>();
    for (const u of units) if (u.nc) c.set(names[u.solo], (c.get(names[u.solo]) ?? 0) + 1);
    return c;
  };
  const byPlayer = count(data.solos.performer), byEra = count(data.solos.style);
  const styleOf = new Map<string, Map<string, number>>();
  for (let s = 0; s < data.solos.performer.length; s++) {
    const p = data.solos.performer[s];
    if (!styleOf.has(p)) styleOf.set(p, new Map());
    const m2 = styleOf.get(p)!;
    m2.set(data.solos.style[s], (m2.get(data.solos.style[s]) ?? 0) + 1);
  }
  const pu = new Uint8Array(N.pitch.length), nb = new Uint8Array(N.pitch.length), strong = new Uint8Array(N.pitch.length);
  for (const u of units) {
    for (let k = u.n0; k < u.n0 + u.nc; k++) {
      pu[k] = mod(N.pitch[k] - u.root, 12);
      nb[k] = Math.min(u.beats - 1, Math.max(0, Math.floor(N.p12[k] / 12)));
      strong[k] = N.p12[k] % 12 === 0 || N.dur[k] >= 72 ? 1 : 0;
    }
  }
  // real players' breaths and phrase lengths (4/4 solos, their bars in a row)
  const restN = new Array<number>(33).fill(0), notesN = new Array<number>(49).fill(0);
  {
    let solo = -1, off = 0, prevOn = 0, prevDur = 0, len = 0, fourFour = false;
    const close = () => { if (len && fourFour) notesN[Math.min(48, len)]++; len = 0; };
    for (const u of units) {
      if (u.solo !== solo) { close(); solo = u.solo; off = 0; fourFour = true; prevOn = -1; }
      if (u.beats !== 4) fourFour = false;
      for (let k = u.n0; k < u.n0 + u.nc; k++) {
        const on = off + N.p12[k] / 12;
        if (prevOn >= 0) {
          const gap = on - (prevOn + Math.min(prevDur, on - prevOn));
          if (phraseBreak(gap, !!N.ps[k])) { close(); if (fourFour) restN[Math.min(32, Math.round(gap * 4))]++; }
        }
        len++; prevOn = on; prevDur = N.dur[k] / 96;
      }
      off += u.beats;
    }
    close();
  }
  const costs = (n: number[]) => { const top = Math.max(...n) + 1; return n.map((x) => Math.max(0, -Math.log((x + 1) / top))); };
  const mainStyle = (p: string) => [...(styleOf.get(p) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return {
    data, units, index, langMid, pu, nb, strong, breath: { rest: costs(restN), notes: costs(notesN) },
    players: [...byPlayer].map(([name, bars]) => ({ name, bars, style: mainStyle(name) })).sort((a, b) => a.name.localeCompare(b.name)),
    eras: [...byEra].map(([name, bars]) => ({ name, bars })).sort((a, b) => b.bars - a.bars),
  };
}

// ------------------------------------------------------------------ the target

/** A Driller chord's family, as the WJD bars are indexed. */
export function familyOf(c: Chord): Family {
  switch (c.type) {
    case 'maj7': case '6': return 'M';
    case 'm7': case 'mMaj7': case 'm6': return 'm';
    case 'm7b5': return 'h';
    case 'dim7': return 'o';
    case 'aug': return '+';
    default: return c.third === 5 ? 's' : '7';
  }
}

/** A bar of this many beats as cells of at most 4, as it's felt: 5 = 3 + 2, 6 = 3 + 3, 7 = 4 + 3, 9 = 3 + 3 + 3. */
export function cellsOf(beats: number): number[] {
  const known: Record<number, number[]> = { 5: [3, 2], 6: [3, 3], 7: [4, 3], 8: [4, 4], 9: [3, 3, 3], 10: [4, 3, 3], 11: [4, 4, 3], 12: [4, 4, 4] };
  if (beats <= 4) return [beats];
  if (known[beats]) return known[beats];
  const out: number[] = [];
  let left = beats;
  while (left > 4) { const k = left - 4 === 1 ? 3 : 4; out.push(k); left -= k; }
  return [...out, left];
}

/**
 * The chart as target cells (each beat's chord; a chord on an "and" counts from its beat), `choruses` times through:
 * a cell per bar of up to 4 beats, longer bars cut as they're felt (`cellsOf`).
 */
export function chartTarget(chart: Chart, choruses = 1): TargetBar[] {
  const out: TargetBar[] = [];
  for (let c = 0; c < choruses; c++) {
    chart.bars.forEach((bar, i) => {
      let at = 0;
      for (const k of cellsOf(bar.beats)) {
        const per = Array.from({ length: k }, (_, j) => {
          const segs = bar.segments.filter((s) => Math.round(s.startBeat - bar.startBeat) <= at + j);
          const sg = segs[segs.length - 1] ?? bar.segments[0];
          return [sg.chord.root.pc, familyOf(sg.chord), sg.index] as const;
        });
        const r0 = per[0][0];
        out.push({
          root: r0, fam: per.map((p) => p[1]), rel: per.map((p) => mod(p[0] - r0, 12)),
          start: c * chart.totalBeats + bar.startBeat + at, beats: k, bar: c * chart.bars.length + i, seg: per.map((p) => p[2]),
        });
        at += k;
      }
    });
  }
  return out;
}

// ------------------------------------------------------------------ the controls

/** How the solo is put together: the player's controls. */
export interface StitchStyle {
  /** Words whose bars are preferred, and words whose bars are kept out where there's a choice. */
  favour: Word[];
  avoid: Word[];
  /** Only these eras' and players' bars, where there are enough (empty: everyone). */
  eras: string[];
  players: string[];
  /** 0: rarer, more personal bars; 0.5: as the generator was tuned by ear; 1: shared jazz language above all. */
  language: number;
  /** Bars in a row from one source solo, at most. */
  run: number;
  /** 0: space, rests and short bars; 1: busy, notes everywhere. */
  busy: number;
  /** A phrase's length (beats) before it's pushed to breathe. */
  phrase: number;
  /**
   * How the lines meet the chart's chord scales. Both pick the same bars: those whose notes fit each chord's scale
   * (chromatic approach notes are free). 'regular' plays them as played; 'fit' then moves the player's chord tones that
   * fall outside the scale into it (`Stitched.fitted`), leaving passing, chromatic and altered notes as they were.
   */
  fit: FitMode;
  /**
   * How the solo breathes. 'classic': as the generator was tuned (a phrase ends after a beat's rest, a breath under a
   * beat and a half costs). 'natural': phrases end as the solo marks them (a 3/4-beat rest, or a 1/4 where the player
   * started one) and each breath and each phrase's length costs as rare as it is in real solos (`StitchBank.breath`),
   * so quick breaths and short phrases come in as often as players play them.
   */
  breath?: Breath;
}
export type Breath = 'classic' | 'natural';
export const BREATHS: readonly Breath[] = ['classic', 'natural'];
/** How much the real players' breath and phrase-length costs count, with breath 'natural'. */
export const BREATH_WEIGHT = { rest: 0.6, length: 1 } as const;
export type FitMode = 'regular' | 'fit';
export const FIT_MODES: readonly FitMode[] = ['regular', 'fit'];
/** A stored fit mode, including the three of before: As played and Fit are Regular now, Adjust is Fit. */
export const fitModeOf = (v: unknown): FitMode => (v === 'fit' || v === 'adapt' ? 'fit' : 'regular');

export const DEFAULT_STITCH_STYLE: StitchStyle = { favour: [], avoid: [], eras: [], players: [], language: 0.5, run: 4, busy: 0.5, phrase: 14, fit: 'regular', breath: 'classic' };

export interface StitchOptions {
  target: TargetBar[];
  tempo: number;
  lo: number;
  hi: number;
  seed: number;
  style?: StitchStyle;
  /** Search width. Defaults as the generator's server: 30 beams, 250 candidates a bar. */
  beam?: number;
  perBar?: number;
  /** Randomness in the static cost (the generator's 0.35); 0 is deterministic. */
  noise?: number;
  /** The chord scale per cell and beat, as a 12-bit mask over that beat's chord root (bit r: the scale has r). None: no fit. */
  masks?: number[][];
  /**
   * Cells kept as they are (a locked piece, or what a reroll of some pieces leaves): [cell, unit, transposition]. The
   * search takes exactly these there (whatever the range or style now) and fits the other cells around them; a kept
   * unit is never picked for another cell.
   */
  fixed?: readonly (readonly [number, number, number])[];
  /** Bars rerolled away (a picked piece's): dearer anywhere, so a reroll brings something new where there's choice. */
  stale?: readonly number[];
}

/** What a rerolled-away bar costs: enough to lose to a fresh one of a like fit. */
export const STALE_COST = 4;

/** A scale's notes over its root (0-11) as a 12-bit mask. */
export const scaleMask = (rels: readonly number[]): number => rels.reduce((m, r) => m | (1 << mod(r, 12)), 0);

/** What a word does to a bar's cost: each favoured word in it, a bar of notes with none of them, each avoided word. */
export const WORD_COST = { favour: 2, without: 0.6, avoid: 3 } as const;

/** The cost of the notes outside the scale, per note: on a beat or held, off the beat; a chromatic approach note. */
export const FIT_COST = { strong: 1, weak: 0.4, approach: 0.15 } as const;

/**
 * Whether note k of a line, outside the scale, is a chromatic approach: a half step into a scale tone (or into a
 * chromatic note that is, a double chromatic), or one of an enclosure's notes into a scale tone (`encloses`, as the
 * words read it). `pitch(j)`/`inS(j)` read the line; `has(j)`: note j is there and follows on from j - 1 in time.
 */
function isApproach(k: number, has: (j: number) => boolean, pitch: (j: number) => number, inS: (j: number) => boolean): boolean {
  if (has(k + 1)) {
    const a = pitch(k), b = pitch(k + 1);
    if (Math.abs(b - a) === 1) {
      if (inS(k + 1)) return true;
      if (has(k + 2) && pitch(k + 2) - b === b - a && inS(k + 2)) return true;
    }
  }
  // k as the first, second or third note of an enclosure's two or three
  for (const n of [2, 3]) {
    for (let first = k - n + 1; first <= k; first++) {
      if (first < 0) continue;
      const t = first + n;
      let ok = true;
      for (let j = first + 1; j <= t && ok; j++) ok = has(j);
      if (ok && inS(t) && encloses(Array.from({ length: n }, (_, i) => pitch(first + i)), pitch(t))) return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ the search

interface State {
  cost: number;
  parent: State | null;
  unit: number;
  tr: number;
  lastPitch: number | null;
  lastEnd: number;
  lastOn: number;
  prevPitch: number | null;
  prevOn: number;
  openEnd: boolean;
  tail: TailNote[];
  pending: [TailNote[], number] | null;
  run: number;
  phraseBeats: number;
  /** Its unit filled the cell whole (a run from its source may go on into the next bar). */
  full: boolean;
  /** The notes of the phrase still open (breath 'natural'). */
  phraseNotes: number;
}
/** pitch, abs12, quality, root */
type TailNote = [number, number, string, number];

const picksOf = (s: State): [number, number][] => {
  const out: [number, number][] = [];
  for (let x: State | null = s; x && x.unit >= 0; x = x.parent) out.push([x.unit, x.tr]);
  return out.reverse();
};

const ioiClass = (d: number) => (d <= 2 ? 0 : d === 3 ? 1 : d === 4 ? 2 : d <= 7 ? 3 : d <= 10 ? 4 : d <= 15 ? 5 : 6);

/** The strongest vocabulary fragment running across the join between notes seam-1 and seam, in its harmony. */
function crossStrength(bank: StitchBank, ns: readonly TailNote[], seam: number): number {
  return crossBest(bank, ns, seam).strength;
}

/** ...and which fragment it is: its id, first note and length (fid -1: none). */
function crossBest(bank: StitchBank, ns: readonly TailNote[], seam: number): { strength: number; fid: number; at: number; notes: number } {
  const { tables, ctx, ctxMax } = bank.data.vocab;
  const sym: number[] = [];
  for (let j = 1; j < ns.length; j++) {
    const intv = Math.max(-24, Math.min(24, ns[j][0] - ns[j - 1][0])) + 24;
    sym.push(intv * 8 + ioiClass(ns[j][1] - ns[j - 1][1]));
  }
  let best = 0, bestFid = -1, bestAt = 0, bestL = 0;
  for (let L = 4; L <= 10; L++) {
    const table = tables[L];
    if (!table) continue;
    for (let i = Math.max(0, seam - L + 1); i <= Math.min(seam - 1, ns.length - L); i++) {
      const hit = table[sym.slice(i, i + L - 1).join(',')];
      if (!hit) continue;
      const [fid, st0] = hit;
      const n = ctx[fid]?.[`${ns[i][2]}|${mod(ns[i][0] - ns[i][3], 12)}`] ?? 0;
      const st = st0 * (n + 0.5) / ((ctxMax[fid] ?? 0) + 0.5);
      if (st > best) { best = st; bestFid = fid; bestAt = i; bestL = L; }
    }
  }
  return { strength: best, fid: bestFid, at: bestAt, notes: bestL };
}

function seamCost(bank: StitchBank, ivPrev: number | null, iv: number, ioPrev: number | null, io: number): number {
  const { iv: T, io: O, edges } = bank.data.seams;
  const cl = (x: number) => Math.max(-12, Math.min(12, Math.trunc(x))) + 12;
  const bi = (x: number) => { let k = 0; while (k < edges.length && edges[k] < x) k++; return k; };
  let c = 0;
  if (ivPrev !== null) c += T[cl(ivPrev)][cl(iv)];
  if (ioPrev !== null) c += O[bi(ioPrev)][bi(io)];
  return c;
}

/** The source bars picked for each target bar: [unit, transposition]. Throws if a bar can't be filled. */
export function stitch(bank: StitchBank, o: StitchOptions): [number, number][] {
  const { units, data } = bank;
  const N = data.notes;
  const st = o.style ?? DEFAULT_STITCH_STYLE;
  const beam = o.beam ?? 30, perBar = o.perBar ?? 250, noise = o.noise ?? 0.35, spread = 0.25;
  const wLang = -2 + 8 * st.language, wSeam = Math.max(0, wLang);
  const density = 0.06 + (st.busy - 0.5) * 0.5;
  const restShift = (0.5 - st.busy) * 0.8; // a bar's rest is cheaper the more space is wanted
  const maxRun = st.run, maxPhrase = st.phrase;
  const natural = st.breath === 'natural';
  const B = bank.breath;
  /** A breath of this many beats, a phrase of this many notes: as rare as in real solos. */
  const restCost = (gap: number) => BREATH_WEIGHT.rest * B.rest[Math.max(1, Math.min(32, Math.round(gap * 4)))];
  const lenCost = (n: number) => (n > 0 ? BREATH_WEIGHT.length * B.notes[Math.min(48, n)] : 0);
  const random = rng(o.seed * 7919 + 17);
  const gumbel = () => -Math.log(-Math.log(Math.max(1e-12, random())));
  const mid = (o.lo + o.hi) / 2;
  const tempoOf = (i: number) => data.solos.tempo[units[i].solo];
  const near = (i: number) => Math.abs(Math.log(tempoOf(i) / o.tempo)) <= spread;
  const who = (st.eras.length || st.players.length)
    ? (i: number) => st.eras.includes(data.solos.style[units[i].solo]) || st.players.includes(data.solos.performer[units[i].solo])
    : null;
  const favour = new Set(st.favour), avoid = new Set(st.avoid);
  const fitOn = !!o.masks;
  const P = N.pitch;
  /** How far cell t's take of unit i is from the cell's chord scales. */
  const fitCost = (i: number, t: number, by: number) => {
    const u = units[i], tg = o.target[t], m = o.masks![t], tk = takeOf(bank, i, tg.beats), end = u.n0 + tk.nc;
    const inS = (k: number) => ((m[bank.nb[k]] >> mod(bank.pu[k] + by - tg.rel[bank.nb[k]], 12)) & 1) === 1;
    const has = (k: number) => k > u.n0 && k < end;
    let c = 0;
    for (let k = u.n0; k < end; k++) {
      if (inS(k)) continue;
      c += isApproach(k, has, (j) => P[j], inS) ? FIT_COST.approach : bank.strong[k] ? FIT_COST.strong : FIT_COST.weak;
    }
    return c;
  };
  /** Favoured words pull a bar in (and a bar of notes with none of them is a little dearer); avoided ones push it out. */
  const wordCost = (i: number) => {
    let c = 0, has = false;
    for (const w of units[i].words) {
      if (favour.has(w)) { c -= WORD_COST.favour; has = true; } else if (avoid.has(w)) c += WORD_COST.avoid;
    }
    if (favour.size && !has && units[i].nc) c += WORD_COST.without;
    return c;
  };
  const favoured = (i: number) => { for (const w of units[i].words) if (favour.has(w)) return true; return false; };

  /** Bars at a like tempo, and any bar of the wider pool holding a favoured word (a rare word may be at another tempo). */
  const withWords = (close: number[], all: number[]) => {
    if (!favour.size) return close;
    const have = new Set(close);
    return [...close, ...all.filter((i) => !have.has(i) && favoured(i))];
  };
  /** The harmony's keys to look up, closest first: as written, rare chords substituted, the first chord all through. */
  const keysFor = (fam: Family[], rel: number[]) => {
    const sub = fam.map((f) => SUBST[f] ?? f);
    const k = fam.length, same = (f: Family) => Array<Family>(k).fill(f), zeros = Array<number>(k).fill(0);
    return [keyOf(fam, rel), keyOf(sub, rel), keyOf(same(fam[0]), zeros), keyOf(same(sub[0]), zeros)].map((x) => k + ':' + x);
  };
  /**
   * The bars that may fill a cell, and for each the semitones its root lands above the cell's (0, unless it's a
   * chosen player's bar over a chord with the same notes). Chosen players or eras: only theirs, over the harmony as
   * written or, where they have too few, over the same notes; anyone's only where they have nothing at all.
   */
  const lookup = (fam: Family[], rel: number[]): { cands: number[]; shift: Map<number, number> } => {
    const shift = new Map<number, number>();
    if (who) {
      const variants = [{ fam, rel, by: 0 }];
      for (const to of SAME_SCALE) {
        const per = fam.map((f, b) => { const m = to[f]; return m ? [m[0], mod(rel[b] + m[1], 12)] as const : null; });
        if (per.some((x) => !x)) continue;
        const by = per[0]![1];
        variants.push({ fam: per.map((x) => x![0]), rel: per.map((x) => mod(x![1] - by, 12)), by });
      }
      for (const v of variants) {
        for (const key of keysFor(v.fam, v.rel)) for (const i of bank.index.get(key) ?? []) if (who(i) && !shift.has(i)) shift.set(i, v.by);
        if (shift.size >= 12) break; // enough of theirs over the chords as written (or this substitute)
      }
      if (shift.size) {
        const mine = [...shift.keys()], close = mine.filter(near);
        return { cands: close.length >= 12 ? withWords(close, mine) : mine, shift };
      }
    }
    for (const key of keysFor(fam, rel)) {
      const c = bank.index.get(key) ?? [];
      const close = c.filter(near);
      if (close.length >= 20) return { cands: withWords(close, c), shift };
      if (c.length >= 20) return { cands: c, shift };
    }
    return { cands: [], shift };
  };
  const fixedAt = new Map<number, readonly [number, number]>();
  for (const [t, i, tr] of o.fixed ?? []) if (t >= 0 && t < o.target.length && units[i]) fixedAt.set(t, [i, tr]);
  const fixedUnits = new Set([...fixedAt.values()].map(([i]) => i));
  const stale = new Set(o.stale ?? []);
  const nextOf = (i: number) => (i + 1 < units.length && units[i + 1].solo === units[i].solo && units[i + 1].bar === units[i].bar + 1 ? i + 1 : null);

  let beams: State[] = [{
    cost: 0, parent: null, unit: -1, tr: 0, lastPitch: null, lastEnd: -99, lastOn: -99, prevPitch: null, prevOn: -99,
    openEnd: false, tail: [], pending: null, run: 0, phraseBeats: 0, full: true, phraseNotes: 0,
  }];
  for (let t = 0; t < o.target.length; t++) {
    const { root: r0, fam, rel, start, beats: K } = o.target[t];
    const fx = fixedAt.get(t);
    const found = fx ? { cands: [fx[0]], shift: new Map<number, number>() } : lookup(fam, rel);
    const shift = found.shift, cands = fx ? found.cands : found.cands.filter((i) => !fixedUnits.has(i));
    const shiftOf = (i: number) => shift.get(i) ?? 0;
    if (!cands.length) throw new Error(`Bar ${o.target[t].bar + 1}: no real bar has a harmony like it`);
    const nx = o.target[t + 1];
    const nxtT = nx ? mod(nx.root - r0, 12) * 8 + FAMILIES.indexOf(nx.fam[0]) : null;
    const stat = new Map<number, number>();
    for (const i of cands) {
      if (fx) { stat.set(i, 0); continue; } // kept: the only choice, nothing to rank
      const by = shiftOf(i);
      const nextHere = nxtT === null ? null : by ? mod(nx!.root - r0 - by, 12) * 8 + FAMILIES.indexOf(nx!.fam[0]) : nxtT;
      stat.set(i, (nextHere === null || units[i].nxt === nextHere ? 0 : 1.2) + 3 * Math.abs(Math.log(tempoOf(i) / o.tempo))
        + gumbel() * noise + (who && !who(i) ? 4 : 0) + wordCost(i) + (units[i].beats > K ? 1 : 0) // a cut bar (its last beats dropped): bars of its own length first
        + (shift.has(i) && units[i].key !== '' && (by || units[i].key[0] !== fam[0]) ? 0.8 : 0) // the player's bar over other chords (the same notes)
        + (fitOn ? fitCost(i, t, by) : 0) + (stale.has(i) ? STALE_COST : 0));
    }
    const shortlist = [...cands].sort((a, b) => stat.get(a)! - stat.get(b)!).slice(0, perBar);
    const notesOf = new Map<string, TailNote[]>();
    const next: State[] = [];
    for (const s of beams) {
      const used = new Set<number>();
      for (let x: State | null = s; x && x.unit >= 0; x = x.parent) used.add(x.unit);
      const prevI = s.unit >= 0 ? s.unit : null;
      const options = new Set(shortlist);
      const cont0 = prevI === null || !s.full ? null : nextOf(prevI);
      if (cont0 !== null && !fx && !fixedUnits.has(cont0)) options.add(cont0);
      for (const i of options) {
        if (!stat.has(i)) continue;
        // a bar heard already: never again, unless the solo is one player's (or era's), who has fewer: then at a price
        const again = fx ? 0 : used.has(i) ? (who ? 2.5 : -1) : 0;
        if (again < 0) continue;
        const u = units[i], tk = takeOf(bank, i, K);
        const empty = tk.nc === 0;
        let cont = prevI !== null && s.full && u.solo === units[prevI].solo && u.bar === units[prevI].bar + 1;
        const base = mod(r0 + (i === cont0 && !shift.has(i) ? 0 : shiftOf(i)) - u.root, 12);
        let trs: number[];
        if (fx) { trs = [fx[1]]; cont &&= fx[1] === s.tr; } // kept: as it was
        else if (cont && mod(base - s.tr, 12) === 0) trs = [s.tr]; // a run from one source keeps its octave
        else {
          cont = false;
          const anchor = s.lastPitch ?? mid;
          const first = empty ? anchor : tk.pmean;
          trs = [-24, -12, 0, 12, 24].map((d) => base + d).sort((a, b) => Math.abs(first + a - anchor) - Math.abs(first + b - anchor)).slice(0, 2);
        }
        for (const tr of trs) {
          if (!fx && !empty && (tk.pmin + tr < o.lo || tk.pmax + tr > o.hi)) continue;
          let c = stat.get(i)! + again - density * Math.min(tk.nc, 8); // a pull toward playing; the source sets how busy
          c -= wLang * (u.lang - bank.langMid); // bars made of shared jazz language
          const run = cont ? s.run + 1 : 1;
          if (cont) c -= run <= maxRun ? 1 : -3;
          let phraseBeats = s.phraseBeats;
          let end: number, lp: number | null, lon: number;
          const g0 = empty ? 0 : N.p12[u.n0] / 12;
          if (!empty) {
            const on = start + g0;
            const gap = on - s.lastEnd;
            const samePhrase = s.lastPitch !== null && (natural ? !phraseBreak(gap, !!N.ps[u.n0]) : gap < 1);
            if (natural) {
              // the breaths inside this bar, and the phrases it closes or holds whole, as rare as players have them. The
              // open phrase is charged as it grows (its cost so far, `lenCost(phraseNotes)`, is in the state's cost), so
              // the beam feels a phrase running long while it runs, not only when it ends
              for (const r of tk.rests) c += restCost(r);
              let closed = 0;
              if (tk.rests.length) {
                closed += lenCost(samePhrase ? s.phraseNotes + tk.head : tk.head);
                if (!samePhrase) closed += lenCost(s.phraseNotes);
                for (const n of tk.inner) closed += lenCost(n);
              } else if (!samePhrase) closed += lenCost(s.phraseNotes);
              const open = tk.rests.length ? tk.tail : samePhrase ? s.phraseNotes + tk.nc : tk.nc;
              c += closed + lenCost(open) - lenCost(s.phraseNotes);
            }
            if (samePhrase && s.lastPitch !== null) { // same phrase: the join must be smooth
              if (!cont) {
                const pu = units[prevI!];
                const p0 = N.pitch[u.n0] + tr;
                c += 0.35 * Math.max(0, Math.abs(p0 - s.lastPitch) - 3);
                c += N.ps[u.n0] ? 0.6 : 0;
                c += on - s.lastOn < 0.24 ? 1.5 : 0; // crowding the previous note
                const ivPrev = s.prevPitch === null ? null : s.lastPitch - s.prevPitch;
                const ioPrev = s.prevPitch !== null ? s.lastOn - s.prevOn : null;
                c += 0.5 * seamCost(bank, ivPrev, p0 - s.lastPitch, ioPrev, on - s.lastOn);
                if (tk.nc > 1) c += 0.5 * seamCost(bank, p0 - s.lastPitch, N.pitch[u.n0 + 1] - N.pitch[u.n0], on - s.lastOn, N.p12[u.n0 + 1] / 12 - g0);
                c += data.solos.style[u.solo] !== data.solos.style[pu.solo] ? 0.8 : 0;
                c += data.solos.performer[u.solo] !== data.solos.performer[pu.solo] ? 0.25 : 0;
              }
              phraseBeats += K;
            } else { // a new phrase: it should start like one, and the last one should have ended
              c += N.ps[u.n0] ? 0 : 0.9;
              if (natural) { if (s.lastPitch !== null) c += restCost(gap); } // the breath (the phrase it ended: above)
              else c += gap < 1.5 && s.lastPitch !== null ? 1 : 0; // a breath, at least
              c += s.openEnd ? 1.2 : 0;
              phraseBeats = K - g0;
            }
            if (phraseBeats > maxPhrase) c += 0.4 * (phraseBeats - maxPhrase) / 4;
            const kl = u.n0 + tk.nc - 1;
            end = start + N.p12[kl] / 12 + N.dur[kl] / 96;
            if (tk.cut) end = Math.min(end, start + K); // cut: its last note is let go at the cell's end
            lp = N.pitch[kl] + tr;
            lon = start + N.p12[kl] / 12;
          } else {
            // a bar's rest: good after a phrase ('natural': the phrase it ends is charged already, the breath is where the next starts)
            c += natural ? -restShift : (phraseBeats < 6 ? 0.3 : -0.2) - restShift;
            c += s.openEnd && s.lastEnd > start - 1 ? 1.2 : 0;
            end = s.lastEnd; lp = s.lastPitch; lon = s.lastOn;
            phraseBeats = 0;
          }
          let tail: TailNote[] = [], pending: [TailNote[], number] | null = null;
          if (!empty) {
            const k = i + ':' + tr;
            let mine = notesOf.get(k);
            if (!mine) {
              mine = [];
              for (let j = u.n0; j < u.n0 + tk.nc; j++) {
                const b = Math.min(K - 1, Math.trunc(N.p12[j] / 12));
                mine.push([N.pitch[j] + tr, Math.round((start + N.p12[j] / 12) * 12), FAM_Q[fam[b]], mod(r0 + rel[b], 12)]);
              }
              notesOf.set(k, mine);
            }
            const joined = s.tail.length > 0 && (natural ? s.lastPitch !== null && !phraseBreak(start + g0 - s.lastEnd, !!N.ps[u.n0]) : start + g0 - s.lastEnd < 1);
            if (joined && !cont) pending = [[...s.tail, ...mine.slice(0, 6)], s.tail.length];
            tail = [...(joined ? s.tail : []), ...mine].slice(-6);
          }
          // the phrase still open after this bar: its tail, or (no break in it) what came before and all of it
          const phraseNotes = empty ? 0 : tk.rests.length ? tk.tail
            : s.lastPitch !== null && !phraseBreak(start + g0 - s.lastEnd, !!N.ps[u.n0]) ? s.phraseNotes + tk.nc : tk.nc;
          let pp: number | null, pon: number, openEnd: boolean;
          if (empty) { pp = s.prevPitch; pon = s.prevOn; openEnd = false; }
          else if (tk.nc > 1) { const k2 = u.n0 + tk.nc - 2; pp = N.pitch[k2] + tr; pon = start + N.p12[k2] / 12; openEnd = !tk.ends; }
          else { pp = s.lastPitch; pon = s.lastOn; openEnd = !tk.ends; }
          next.push({ cost: s.cost + c, parent: s, unit: i, tr, lastPitch: lp, lastEnd: end, lastOn: lon, prevPitch: pp, prevOn: pon, openEnd, tail, pending, run, phraseBeats, full: !tk.cut, phraseNotes });
        }
      }
    }
    if (!next.length) throw new Error(`Bar ${o.target[t].bar + 1}: no real bar fits the range; widen it`);
    next.sort((a, b) => a.cost - b.cost);
    // the seams of the most promising: a known fragment running across the join is real language
    const top = next.slice(0, 4 * beam);
    for (const x of top) {
      if (x.pending) { x.cost -= wSeam * crossStrength(bank, x.pending[0], x.pending[1]); x.pending = null; }
    }
    top.sort((a, b) => a.cost - b.cost);
    const rest = next.slice(4 * beam);
    beams = diverse([...top, ...rest], beam);
  }
  return picksOf(beams[0]);
}

/** Best k states, at most 3 sharing their last two picks. */
function diverse(states: State[], k: number): State[] {
  const out: State[] = [], seen = new Map<string, number>();
  for (const s of states) {
    const key = s.unit + ',' + (s.parent?.unit ?? -1);
    const n = seen.get(key) ?? 0;
    if (n >= 3) continue;
    seen.set(key, n + 1);
    out.push(s);
    if (out.length === k) break;
  }
  return out;
}

// ------------------------------------------------------------------ the solo

/** A note of the stitched line, global beats. */
export interface StitchedNote {
  grid: number; exact: number; pitch: number; dur: number; vel: number; bar: number; pstart: boolean;
  /** How long it was held as played (beats), up to the next note as played: `dur` is cut to the next note's grid spot. */
  held?: number;
  /** A chord tone of the chord its player played it over (what Fit moves into the scale), and on a beat or held. */
  ct?: boolean; strong?: boolean;
  /** Its player's lay-back there (beats, `StitchBank.lag`). */
  lag?: number;
}

/** The picked bars as one monophonic line (`bar`: the cell each note is in). */
export function realize(bank: StitchBank, picks: readonly [number, number][], target: readonly TargetBar[]): StitchedNote[] {
  const N = bank.data.notes;
  const notes: StitchedNote[] = [];
  picks.forEach(([i, tr], t) => {
    const u = bank.units[i], { start, beats: K } = target[t], tk = takeOf(bank, i, K);
    const [fams, rels] = u.key.split('|'), rel = rels ? rels.split(',').map(Number) : [];
    for (let k = u.n0; k < u.n0 + tk.nc; k++) {
      const g = N.p12[k] / 12;
      const dur = tk.cut ? Math.min(N.dur[k] / 96, K - g) : N.dur[k] / 96;
      const b = bank.nb[k], fam = (fams?.[b] ?? fams?.[0]) as Family | undefined;
      const ct = !!fam && !!CHORD_TONES[fam] && CHORD_TONES[fam].includes(mod(bank.pu[k] - (rel[b] ?? 0), 12));
      const lag = bank.lag?.[k];
      notes.push({ grid: start + g, exact: start + g + N.mt[k] / 1000, pitch: N.pitch[k] + tr, dur, vel: N.vel[k], bar: t, pstart: !!N.ps[k], ct, strong: !!bank.strong[k], ...(lag ? { lag } : {}) });
    }
  });
  notes.sort((a, b) => a.grid - b.grid);
  const clean: StitchedNote[] = [];
  for (const n of notes) {
    const last = clean[clean.length - 1];
    if (last && n.grid - last.grid < 1e-6) continue;
    if (last) { last.held = Math.min(last.held ?? last.dur, n.exact - last.exact); last.dur = Math.min(last.dur, n.grid - last.grid); }
    clean.push(n);
  }
  return clean;
}

/** Where a bar came from: "Charlie Parker - Donna Lee, bar 18", and the words heard in it. */
export interface BarSource { performer: string; title: string; bar: number; style: string; rest: boolean; words: Word[] }

export interface Stitched {
  /** The solo's choruses, chart-local beats, as invented-solo notes. */
  choruses: SoloNote[][];
  /** Each cell's source (a cell per bar of up to 4 beats; longer bars in two or three), all choruses, in order. */
  bars: BarSource[];
  /** How each cell joins the one before it, and the pieces the joins make (runs of bars from one source solo). */
  joins: Join[];
  pieces: Piece[];
  /** The cells: where each starts, how long, which bar. */
  cells: TargetBar[];
  /** The bars picked for the cells: [unit, semitones moved]. */
  picks: [number, number][];
  /** Notes moved to fit the chord scale (fit 'fit'): the cell, where (global grid beat), from and to (MIDI). */
  fitted: FitMove[];
}

export interface FitMove { cell: number; at: number; from: number; to: number }

/** The altered tensions over a dominant (♭9, ♯9, ♯11, ♭13): Fit leaves them as played, whatever the scale. */
const ALTERED = [1, 3, 6, 8];

/**
 * Move a line's structural notes that are outside their chord scale to a scale tone: a half step (a whole step if
 * neither half step is in it), the way that keeps the line's shape (up stays up, down stays down) and never onto the
 * note before or after; nearest the next note on a tie. Structural: the player's chord tones (`ct`; a note without it
 * counts as one), except one off the beat leading chromatically into the next note; and any note on the beat or held
 * (`strong`: a 9th, 11th or 13th the scale has otherwise), but an altered tension over a dominant. Passing, chromatic
 * and altered notes stay as played. `scaleAt`: the note's scale mask, the chord's root, whether it's a dominant.
 * In place; returns the moves.
 */
export function fitLine(line: StitchedNote[], scaleAt: (n: StitchedNote) => [mask: number, root: number, dominant?: boolean], lo: number, hi: number): FitMove[] {
  const moves: FitMove[] = [];
  const inScale = (n: StitchedNote, p = n.pitch) => { const [m, r] = scaleAt(n); return ((m >> mod(p - r, 12)) & 1) === 1; };
  const has = (j: number) => j < line.length && line[j].grid - line[j - 1].grid <= 1 + 1e-9;
  for (let k = 0; k < line.length; k++) {
    const n = line[k];
    if (inScale(n)) continue;
    if (n.ct === false) {
      const [, r, dom] = scaleAt(n);
      if (!n.strong || (dom && ALTERED.includes(mod(n.pitch - r, 12)))) continue; // passing, chromatic, altered
    } else if (!n.strong && isApproach(k, has, (j) => line[j].pitch, (j) => inScale(line[j]))) continue;
    const prev = k > 0 && n.grid - line[k - 1].grid <= 2 ? line[k - 1].pitch : null;
    const next = has(k + 1) ? line[k + 1].pitch : null;
    let best: number | null = null, bestCost = Infinity;
    for (const d of [1, -1, 2, -2]) {
      const p = n.pitch + d;
      if (!inScale(n, p) || p === prev || p === next || p < lo - 2 || p > hi + 2) continue;
      if (Math.abs(d) === 2 && (inScale(n, n.pitch + 1) || inScale(n, n.pitch - 1))) continue;
      let c = Math.abs(d);
      if (prev !== null && Math.sign(p - prev) !== Math.sign(n.pitch - prev)) c += 3;
      if (next !== null && Math.sign(next - p) !== Math.sign(next - n.pitch)) c += 3;
      if (next !== null) c += Math.abs(next - p) * 0.01;
      if (c < bestCost) { bestCost = c; best = p; }
    }
    if (best === null) continue;
    moves.push({ cell: n.bar, at: n.grid, from: n.pitch, to: best });
    n.pitch = best;
  }
  return moves;
}

/** A note of a piece as its player played it: beats from the piece's first bar, with the player's own timing. */
export interface PlayedNote { at: number; pitch: number; dur: number; vel: number }

/**
 * A piece as its player played it: its source bars whole (a cut bar too), the player's own timing and dynamics, at
 * the source's tempo, moved into the player's key (as it's heard in the solo). A rest has no notes. With `fit`, the
 * notes Fit moved to fit the chord scale are heard moved, as the solo plays them. `bars`: where each bar starts (beats).
 */
export function pieceAsPlayed(bank: StitchBank, picks: readonly [number, number][], piece: Piece,
  fit?: { cells: readonly TargetBar[]; fitted: readonly FitMove[] }, next?: Piece): { notes: PlayedNote[]; tempo: number; beats: number; bars: number[] } {
  const N = bank.data.notes, S = bank.data.solos;
  // a phrase of a solo split by its phrases: from where its phrase starts (a pickup in the bar before, or a beat into its
  // first bar) to where the next one does; heard from the beat it starts in, so the clicks fall on the beats
  const lo = piece.at ?? 0;
  const nextAt = next && next.first === piece.last + 1 ? next.at : undefined;
  const t0 = lo < 0 && piece.first > 0 ? piece.first - 1 : piece.first;
  const t1 = nextAt !== undefined && nextAt > 0 && next!.first < picks.length ? next!.first : piece.last;
  let off = 0;
  for (let t = t0; t < piece.first; t++) off -= bank.units[picks[t][0]].beats;
  let own = 0;
  for (let t = piece.first; t <= piece.last; t++) own += bank.units[picks[t][0]].beats;
  const hi = nextAt !== undefined ? own + nextAt : Infinity;
  const base = Math.floor(Math.max(lo, off) + 1e-9);
  const notes: PlayedNote[] = [];
  const bars: number[] = [];
  for (let t = t0; t <= t1; t++) {
    const [i, tr] = picks[t], u = bank.units[i];
    if (t >= piece.first && t <= piece.last && off - base >= 0) bars.push(off - base);
    // Adjust's moves in this cell, by where the note sits in the solo: heard as the solo has them
    const moves = fit?.fitted.filter((m) => m.cell === t) ?? [];
    for (let k = u.n0; k < u.n0 + u.nc; k++) {
      const rel = off + N.p12[k] / 12;
      if (rel < lo - 1e-6 || rel >= hi - 1e-6) continue;
      const pitch = N.pitch[k] + tr, grid = fit ? fit.cells[t].start + N.p12[k] / 12 : NaN;
      const m = moves.find((x) => Math.abs(x.at - grid) < 1e-6 && x.from === pitch);
      notes.push({ at: Math.max(0, rel - base + N.mt[k] / 1000), pitch: m ? m.to : pitch, dur: N.dur[k] / 96, vel: N.vel[k] });
    }
    off += u.beats;
  }
  const tempo = S.tempo[bank.units[picks[piece.first][0]].solo];
  return { notes, tempo: tempo > 30 ? tempo : 160, beats: own - base, bars };
}

// ------------------------------------------------------------------ the joins

/**
 * How a bar of the solo follows the one before it:
 * start (the first bar), continues (the source solo's next bar, as it was played), splice (another source, joined
 * inside a phrase: the risky join), breath (another source after a rest), rest (a bar of rest from another source).
 */
export type JoinKind = 'start' | 'continues' | 'splice' | 'breath' | 'rest';

export interface Join {
  kind: JoinKind;
  /** A splice: the last note before it and the first after (MIDI, as played here). */
  from?: number;
  to?: number;
  /** Beats between the last note before and the first after (a splice: under a beat). */
  gap?: number;
  /** A splice: the global grid beat of the first note after it. */
  at?: number;
  /** A splice: the strongest shared lick running across it (how many notes, how many players use it, its strength). */
  lick?: { notes: number; players: number; strength: number };
  /** The source bar led into the same chord as the chart's next bar does. */
  sameNext: boolean;
}

/** A run of bars from one source solo, as played there. Bars are the solo's (all choruses); `src` the source's. */
export interface Piece {
  first: number;
  last: number;
  performer: string;
  title: string;
  style: string;
  src: [number, number];
  /** Semitones it was moved from the player's key. */
  tr: number;
  /** All rest. */
  rest: boolean;
  /** One colour per source solo, numbered in order of first appearance. */
  colour: number;
  /** Its first bar's first beats only: [beats taken, beats in the source bar]. */
  cut?: [number, number];
  /**
   * Played over another chord with the same notes (a chosen player's bar where they have none over this one): the
   * chord it was played over in the source, as it sounds here (its root's pitch class, its family).
   */
  over?: { root: number; fam: Family };
  /**
   * A long run from one solo split at its player's phrases (`stitchSolo`'s `phrases`): which phrase of the run it is
   * (1 the first), and where its phrase starts, in beats from its first cell's start (negative: a pickup in the cell before).
   */
  phrase?: number;
  at?: number;
}

/** The joins of picked bars, read as the search reads them. */
export function joinsOf(bank: StitchBank, picks: readonly [number, number][], target: readonly TargetBar[]): Join[] {
  const { units } = bank, N = bank.data.notes;
  const out: Join[] = [];
  let lastPitch: number | null = null, lastEnd = -99, tail: TailNote[] = [];
  picks.forEach(([i, tr], t) => {
    const u = units[i], { start, beats: K } = target[t], tk = takeOf(bank, i, K);
    const prev = t > 0 ? picks[t - 1] : null;
    const cont = !!prev && !takeOf(bank, prev[0], target[t - 1].beats).cut
      && units[prev[0]].solo === u.solo && units[prev[0]].bar === u.bar - 1 && prev[1] === tr;
    const nx = target[t + 1];
    const sameNext = !nx || u.nxt === mod(nx.root - target[t].root, 12) * 8 + FAMILIES.indexOf(nx.fam[0]);
    const { fam, rel, root: r0 } = target[t];
    if (tk.nc === 0) {
      out.push({ kind: t === 0 ? 'start' : cont ? 'continues' : 'rest', sameNext });
      return;
    }
    const mine: TailNote[] = [];
    for (let j = u.n0; j < u.n0 + tk.nc; j++) {
      const b = Math.min(K - 1, Math.trunc(N.p12[j] / 12));
      mine.push([N.pitch[j] + tr, Math.round((start + N.p12[j] / 12) * 12), FAM_Q[fam[b]], mod(r0 + rel[b], 12)]);
    }
    const g0 = N.p12[u.n0] / 12, gap = start + g0 - lastEnd;
    const joined = tail.length > 0 && gap < 1;
    if (t === 0) out.push({ kind: 'start', sameNext });
    else if (cont) out.push({ kind: 'continues', sameNext });
    else if (gap < 1 && lastPitch !== null) {
      const j: Join = { kind: 'splice', from: lastPitch, to: N.pitch[u.n0] + tr, gap, at: start + g0, sameNext };
      const ns = [...tail, ...mine.slice(0, 6)];
      const best = crossBest(bank, ns, tail.length);
      if (best.fid >= 0) j.lick = { notes: best.notes, players: bank.data.vocab.players?.[best.fid] ?? 0, strength: best.strength };
      out.push(j);
    } else out.push({ kind: 'breath', sameNext });
    tail = [...(joined ? tail : []), ...mine].slice(-6);
    const kl = u.n0 + tk.nc - 1;
    lastEnd = start + N.p12[kl] / 12 + N.dur[kl] / 96;
    if (tk.cut) lastEnd = Math.min(lastEnd, start + K);
    lastPitch = N.pitch[kl] + tr;
  });
  return out;
}

/** The pieces the joins make: a new piece wherever a bar doesn't continue the one before. */
export function piecesOf(bank: StitchBank, picks: readonly [number, number][], joins: readonly Join[], target: readonly TargetBar[], phrases = false): Piece[] {
  const out = runsOf(bank, picks, joins, target);
  return phrases ? out.flatMap((p) => byPhrase(bank, picks, target, p)) : out;
}

/**
 * A run of bars from one source, split where its player starts a phrase (the solo's phrase rule, `phraseBreak`): a
 * phrase starting in the second half of a cell is a pickup, so the split falls at the next cell, and the phrase is
 * heard from its pickup (`Piece.at`). Each split cell starts a piece; a run with no phrase inside it stays whole.
 */
function byPhrase(bank: StitchBank, picks: readonly [number, number][], target: readonly TargetBar[], p: Piece): Piece[] {
  if (p.rest || p.last === p.first) return [p];
  const N = bank.data.notes;
  const splits = new Map<number, number>(); // cell -> where its phrase starts, from the cell's start
  let prevEnd = -Infinity, first = true;
  for (let t = p.first; t <= p.last; t++) {
    const [i] = picks[t], u = bank.units[i], tb = target[t], nc = takeOf(bank, i, tb.beats).nc;
    for (let j = u.n0; j < u.n0 + nc; j++) {
      const g = tb.start + N.p12[j] / 12;
      if (!first && phraseBreak(g - prevEnd, !!N.ps[j])) {
        const into = g - tb.start;
        const s = into >= tb.beats / 2 && t < p.last ? t + 1 : t;
        if (s > p.first && !splits.has(s)) splits.set(s, g - target[s].start);
      }
      first = false;
      prevEnd = Math.max(prevEnd, g + N.dur[j] / 96);
    }
  }
  // a phrase that is only a pickup, its own cells silent, stays with the phrase before: it sits in that phrase's cell
  // (So What, bar 8's D D D D before a bar of rest), so the ribbon there plays it
  const silent = (t: number) => takeOf(bank, picks[t][0], target[t].beats).nc === 0;
  const sorted = [...splits.keys()].sort((a, b) => a - b);
  sorted.forEach((s, k) => {
    const end = k + 1 < sorted.length ? sorted[k + 1] - 1 : p.last;
    let quiet = true;
    for (let t = s; t <= end; t++) quiet &&= silent(t);
    if (quiet && splits.get(s)! < 0) splits.delete(s);
  });
  if (!splits.size) return [p];
  const starts = [p.first, ...[...splits.keys()].sort((a, b) => a - b)];
  return starts.map((s, k): Piece => {
    const last = k + 1 < starts.length ? starts[k + 1] - 1 : p.last;
    const [i, tr] = picks[s], u = bank.units[i];
    let rest = true;
    for (let t = s; t <= last; t++) rest &&= takeOf(bank, picks[t][0], target[t].beats).nc === 0;
    const r = mod(u.root + tr, 12);
    const { cut: _cut, over: _over, ...base } = p;
    return {
      ...base, first: s, last, rest, phrase: k + 1,
      src: [u.bar, bank.units[picks[last][0]].bar],
      ...(k === 0 && p.cut && { cut: p.cut }),
      ...(r !== target[s].root && { over: { root: r, fam: u.key[0] as Family } }),
      ...(k > 0 && { at: splits.get(s)! }),
    };
  });
}

function runsOf(bank: StitchBank, picks: readonly [number, number][], joins: readonly Join[], target: readonly TargetBar[]): Piece[] {
  const S = bank.data.solos;
  const colours = new Map<number, number>();
  const out: Piece[] = [];
  picks.forEach(([i, tr], t) => {
    const u = bank.units[i];
    const p = out[out.length - 1];
    if (p && joins[t].kind === 'continues') {
      p.last = t; p.src[1] = u.bar; p.rest &&= takeOf(bank, i, target[t].beats).nc === 0;
      return;
    }
    if (!colours.has(u.solo)) colours.set(u.solo, colours.size);
    const r = mod(u.root + tr, 12), tf = u.key[0] as Family;
    const over = r !== target[t].root ? { root: r, fam: tf } : undefined;
    out.push({
      first: t, last: t, performer: S.performer[u.solo], title: S.title[u.solo], style: S.style[u.solo],
      src: [u.bar, u.bar], tr, rest: takeOf(bank, i, target[t].beats).nc === 0, colour: colours.get(u.solo)!,
      ...(takeOf(bank, i, target[t].beats).cut && { cut: [target[t].beats, u.beats] as [number, number] }),
      ...(over && { over }),
    });
  });
  return out;
}

/**
 * A stitched solo over a chart: `choruses` choruses stitched as one line (so they join), split back into choruses.
 * Each note's figure is the word it belongs to; grace notes are folded into the note they lead into.
 */
export function stitchSolo(bank: StitchBank, chart: Chart, o: Omit<StitchOptions, 'target' | 'masks'> & {
  choruses: number;
  /** Each chart segment's chord scale, as its notes over the chord's root (the chart's scale choices): the bars are picked to fit these. */
  scales?: readonly (readonly number[])[];
  /** Fit: the scales its notes are moved into, if not `scales` (the chart's picks now, the bars kept as they were picked). */
  fitScales?: readonly (readonly number[])[];
  /** The bars already picked for this chart and these options (another fit of the same solo): no search. */
  picks?: readonly [number, number][];
  /** Split long runs from one source at its player's phrases (a whole real solo: each phrase a piece to hear). */
  phrases?: boolean;
}): Stitched {
  const target = chartTarget(chart, o.choruses);
  const maskOf = (sc: readonly (readonly number[])[] | undefined) => {
    const seg = sc?.map(scaleMask);
    return seg && target.map((tb) => tb.seg.map((i) => seg[i] ?? 0xfff));
  };
  const masks = maskOf(o.scales);
  const picks = o.picks && o.picks.length === target.length ? o.picks.map(([i, tr]): [number, number] => [i, tr]) : stitch(bank, { ...o, target, masks });
  const line = realize(bank, picks, target);
  const fit = o.style?.fit ?? DEFAULT_STITCH_STYLE.fit;
  const fitMasks = maskOf(o.fitScales) ?? masks;
  const fitted = fit === 'fit' && fitMasks ? fitLine(line, (n) => {
    const tb = target[n.bar], b = Math.min(tb.beats - 1, Math.max(0, Math.floor(n.grid - tb.start)));
    return [fitMasks[n.bar][b], tb.root + tb.rel[b], tb.fam[b] === '7'];
  }, o.lo, o.hi) : [];
  const chordOfNote = (n: LineNote): [number, Family] => { const tb = target[n.bar]; const b = Math.min(tb.beats - 1, Math.max(0, Math.floor(n.grid - tb.start))); return [tb.root + tb.rel[b], tb.fam[b]]; };
  const read = readWords(line, chordOfNote);
  // chords spelled in the line (3-5-7-9 over Fm), by note
  const stackAt = new Map<number, NonNullable<SoloNote['stack']>>();
  readStacks(line, chordOfNote).forEach((st, id) => {
    for (let x = st.first; x <= st.last; x++) stackAt.set(x, { id, degs: st.degs.join('-'), rel: st.rel, ...(st.q !== undefined && { q: st.q }) });
  });
  // phrases, as the generator's server marks them
  const phrase: number[] = [];
  let ph = -1;
  line.forEach((n, k) => {
    const prevEnd = k ? line[k - 1].grid + line[k - 1].dur : -99;
    if (k === 0 || n.grid - prevEnd >= 0.75 || (n.pstart && n.grid - prevEnd >= 0.25)) ph++;
    phrase.push(ph);
  });
  const T = chart.totalBeats;
  const choruses: SoloNote[][] = Array.from({ length: o.choruses }, () => []);
  const barWords: Set<Word>[] = target.map(() => new Set());
  let group = 0, lastKey = '', lastAt = -Infinity, lastW = -Infinity;
  const movedAt = new Map(fitted.map((m) => [m.at, m.from]));
  // even runs (sixteenths, triplets) keep WJD's places: the lay-back reading is for eighths
  const runs = line.some((n) => n.lag) ? readRhythm(line.map((n) => ({ grid: n.grid, at: n.exact }))).run : [];
  for (let k = 0; k < line.length; k++) {
    const n = line[k], r = read[k];
    for (const w of r.words) barWords[n.bar].add(w);
    if (stackAt.has(k)) barWords[n.bar].add('arpeggio');
    const nx = line[k + 1];
    // a grace note: a quick note crushed into the next, a step or less away; not a note of a fast run (a note just
    // before it, or the next one crushed into another): those are played, each of them
    const pv = line[k - 1], nn = line[k + 2];
    const crushed = (a: StitchedNote, b: StitchedNote | undefined) => !!b && a.dur < 0.15 && b.grid - a.grid <= 0.26 && Math.abs(b.pitch - a.pitch) <= 2;
    const inRun = (pv && n.grid - pv.grid < 0.3 && phrase[k - 1] === phrase[k]) || (nx && crushed(nx, nn));
    if (nx && crushed(n, nx) && !inRun && phrase[k + 1] === phrase[k]) {
      (line[k + 1] as StitchedNote & { grace?: number }).grace = n.pitch;
      continue;
    }
    const key = r.inst >= 0 ? `i${r.inst}:${r.fig === 'target' ? 't' : ''}` : r.fig + ':' + phrase[k];
    if (key !== lastKey || r.fig === 'target') { group++; lastKey = key; }
    const c = Math.min(o.choruses - 1, Math.floor(n.grid / T + 1e-9));
    const end = !nx || phrase[k + 1] !== phrase[k];
    const grace = (n as StitchedNote & { grace?: number }).grace;
    // where it was played, kept in order (a note played early never before the one before it)
    const at = Math.max(n.exact, lastAt + 0.03);
    lastAt = at;
    // where it's written: a laid-back player's note where it's heard (in order, in its chorus, near WJD's place)
    let w = n.grid;
    if (n.lag && !(runs[k] >= 0)) {
      const x = layBackPlace(n.exact, n.lag);
      if (x > lastW + 1e-6 && Math.abs(x - n.grid) <= 0.5 + 1e-6 && Math.floor(x / T + 1e-9) === Math.floor(n.grid / T + 1e-9) && x >= 0) w = x;
    }
    lastW = w;
    choruses[c].push({
      beat: w - c * T, len: Math.max(0.05, Math.min(n.dur, (c + 1) * T - w)), midi: n.pitch, fig: r.fig, group, vel: n.vel, feel: Math.round((at - w) * 1000) / 1000,
      ...(n.lag && { lag: n.lag }), ...(stackAt.has(k) && { stack: stackAt.get(k) }),
      ...(end && { end: true }), ...(grace !== undefined && { grace }), ...(movedAt.has(n.grid) && { moved: movedAt.get(n.grid) }),
      held: Math.max(0.05, Math.round((n.held ?? n.dur) * 1000) / 1000),
    });
  }
  const S = bank.data.solos;
  const bars = picks.map(([i], t): BarSource => {
    const u = bank.units[i];
    return { performer: S.performer[u.solo], title: S.title[u.solo], bar: u.bar, style: S.style[u.solo], rest: takeOf(bank, i, target[t].beats).nc === 0, words: WORDS.filter((w) => barWords[t].has(w)) };
  });
  const joins = joinsOf(bank, picks, target);
  if (fitted.length) {
    // a splice's notes either side, as they sound now
    for (const j of joins) {
      if (j.kind !== 'splice' || j.at === undefined) continue;
      const k = line.findIndex((n) => Math.abs(n.grid - j.at!) < 1e-6);
      if (k >= 0) { j.to = line[k].pitch; if (k > 0) j.from = line[k - 1].pitch; }
    }
  }
  return { choruses, bars, joins, pieces: piecesOf(bank, picks, joins, target, o.phrases), cells: target, picks, fitted };
}

// ------------------------------------------------------------------ keeping some of it

/** The cells of these pieces (indices into the solo's pieces), in order. */
export function pieceCells(pieces: readonly Piece[], ks: Iterable<number>): number[] {
  const out = new Set<number>();
  for (const k of ks) { const p = pieces[k]; if (p) for (let t = p.first; t <= p.last; t++) out.add(t); }
  return [...out].sort((a, b) => a - b);
}

/** These cells of a stitched solo as picked, as `StitchOptions.fixed` takes them: [cell, unit, transposition]. */
export function keepCells(picks: readonly [number, number][], cells: Iterable<number>): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const t of new Set(cells)) if (picks[t]) out.push([t, picks[t][0], picks[t][1]]);
  return out.sort((a, b) => a[0] - b[0]);
}
