// Licks: the Weimar Jazz Database's phrases sorted by the chords under them (Lines · Licks). Each solo's harmony is
// read as a stream of chords (root and family, beat by beat, a chord held across bars counted once); a category is a
// pattern of families and root moves (a ii-V-I: minor, up a 4th to a dominant, up a 4th to a major); every place a
// pattern turns up becomes a lick: the bars it covers, from the bar its first chord is played in (at most a bar of it)
// to the bar the last chord arrives in. Pure; the bars are the stitcher's bank (core/stitch).
import { mod } from './notes';
import type { Family, StitchBank, Word } from './stitch';
import { wjdSolos, type WjdSolo } from './wjdSolos';

/** How the categories are grouped in the picker. */
export type LickGroup = 'One chord' | 'Cadences' | 'Substitutions';
export const LICK_GROUPS: readonly LickGroup[] = ['One chord', 'Cadences', 'Substitutions'];

/** A step of a pattern: the chord's family (any of these), and its root over the chord before (semitones up). */
interface Step { fam: readonly Family[]; up?: number }

export interface LickCategory {
  id: string;
  name: string;
  group: LickGroup;
  /** The pattern in chord symbols, in C or its key (shown on the chip). */
  shows: string;
  tip: string;
  /** Other names it's searched by (2-5-1, tritone sub, rhythm changes…). */
  also?: string;
  /** Chords in a row. A single step: a bar on that one chord (`bars` of them, the same chord, for a vamp). */
  steps: readonly Step[];
  bars?: number;
  /** The last chord is a resolution: the lick ends in the bar it arrives in, and lands on it. Else it runs to the last chord's end. */
  arrives?: boolean;
}

const ANY: readonly Family[] = ['M', 'm', '7', 's', 'h', 'o', '+'];
const one = (id: string, name: string, f: Family, shows: string, tip: string, also: string): LickCategory =>
  ({ id, name, group: 'One chord', shows, tip, also, steps: [{ fam: [f] }] });

export const LICK_CATEGORIES: readonly LickCategory[] = [
  one('dom', 'Dominant', '7', 'C7', 'A bar on a dominant 7th chord', 'dominant 7 seventh 7th mixolydian'),
  one('min', 'Minor', 'm', 'Cm7', 'A bar on a minor chord (m7, m6 or m(maj7): the database files them together)', 'minor m7 m6 dorian'),
  one('maj', 'Major', 'M', 'Cmaj7', 'A bar on a major 7th or 6th chord', 'major maj7 maj 6 ionian'),
  one('sus', 'Sus', 's', 'C7sus4', 'A bar on a sus chord', 'sus4 suspended'),
  one('half', 'Half-diminished', 'h', 'Cm7♭5', 'A bar on a half-diminished chord', 'half diminished m7b5 locrian'),
  one('dim', 'Diminished', 'o', 'C°7', 'A bar on a diminished 7th chord', 'diminished dim dim7 °'),
  { id: 'vamp', also: 'modal static so what impressions one chord', name: 'Modal vamp', group: 'One chord', shows: 'Dm7 · 2 bars', tip: 'Two bars or more on one minor, sus or dominant chord, as in So What or Impressions: the line has to move on its own', steps: [{ fam: ['m', 's', '7'] }], bars: 2 },
  { id: '251', also: '251 2-5-1 two five one major cadence', name: 'ii-V-I', group: 'Cadences', shows: 'Dm7 G7 Cmaj7', tip: 'The major ii-V-I: minor, dominant, major, each a 4th up', steps: [{ fam: ['m'] }, { fam: ['7'], up: 5 }, { fam: ['M'], up: 5 }], arrives: true },
  { id: 'm251', also: 'minor 251 2-5-1 two five one minor cadence', name: 'Minor ii-V-i', group: 'Cadences', shows: 'Dm7♭5 G7 Cm', tip: 'The minor ii-V-i: half-diminished, dominant, minor, each a 4th up', steps: [{ fam: ['h'] }, { fam: ['7'], up: 5 }, { fam: ['m'], up: 5 }], arrives: true },
  { id: '25', also: '25 2-5 two five', name: 'ii-V', group: 'Cadences', shows: 'Dm7 G7', tip: 'A ii-V, wherever it goes next', steps: [{ fam: ['m'] }, { fam: ['7'], up: 5 }] },
  { id: 'h5', also: 'minor 25 2-5 two five half diminished', name: 'iiø-V', group: 'Cadences', shows: 'Dm7♭5 G7', tip: 'A minor ii-V, wherever it goes next', steps: [{ fam: ['h'] }, { fam: ['7'], up: 5 }] },
  { id: '51', also: '51 5-1 five one resolution cadence', name: 'V-I', group: 'Cadences', shows: 'G7 Cmaj7', tip: 'A dominant resolving a 4th up to a major chord', steps: [{ fam: ['7'] }, { fam: ['M'], up: 5 }], arrives: true },
  { id: '5i', also: 'minor 51 5-1 five one resolution cadence', name: 'V-i', group: 'Cadences', shows: 'G7 Cm', tip: 'A dominant resolving a 4th up to a minor chord', steps: [{ fam: ['7'] }, { fam: ['m'], up: 5 }], arrives: true },
  { id: '25m', also: '25 two five iii vi ii secondary', name: 'ii-V to minor', group: 'Cadences', shows: 'Dm7 G7 Cm7', tip: 'A major ii-V landing on a minor chord: often a ii-V into the next ii (iii-VI-ii)', steps: [{ fam: ['m'] }, { fam: ['7'], up: 5 }, { fam: ['m'], up: 5 }], arrives: true },
  { id: '25on', also: '25 two five cycle secondary', name: 'ii-V that moves on', group: 'Cadences', shows: 'Dm7 G7 C7', tip: 'A ii-V whose I is a dominant too: the line keeps going round the cycle', steps: [{ fam: ['m'] }, { fam: ['7'], up: 5 }, { fam: ['7'], up: 5 }], arrives: true },
  { id: 'turn', also: 'turnaround 1-6-2-5 i vi ii v rhythm changes', name: 'Turnaround', group: 'Cadences', shows: 'C A7 Dm7 G7', tip: 'I-vi-ii-V (or I-VI7-ii-V): back to the top', steps: [{ fam: ['M'] }, { fam: ['m', '7'], up: 9 }, { fam: ['m'], up: 5 }, { fam: ['7'], up: 5 }] },
  { id: 'trit', also: 'tritone substitution sub b2 flat two', name: 'Tritone sub', group: 'Substitutions', shows: 'D♭7 C', tip: 'A dominant falling a half step: the tritone substitute for the V', steps: [{ fam: ['7'] }, { fam: ANY, up: 11 }], arrives: true },
  { id: 'chain', also: 'dominant chain cycle rhythm changes bridge secondary dominants', name: 'Dominant chain', group: 'Substitutions', shows: 'E7 A7 D7 G7', tip: 'Dominants round the cycle of 4ths, as in the bridge of Rhythm changes', steps: [{ fam: ['7'] }, { fam: ['7'], up: 5 }, { fam: ['7'], up: 5 }] },
  { id: 'back', also: 'backdoor bvii7 flat seven modal interchange', name: 'Backdoor', group: 'Substitutions', shows: 'B♭7 C', tip: 'The backdoor dominant, ♭VII7 going up a whole step to I', steps: [{ fam: ['7'] }, { fam: ['M'], up: 2 }], arrives: true },
  { id: 'pdim', also: 'passing diminished dim chromatic', name: 'Passing diminished', group: 'Substitutions', shows: 'C♯°7 Dm7', tip: 'A diminished chord a half step under the next chord', steps: [{ fam: ['o'] }, { fam: ANY, up: 1 }], arrives: true },
  { id: 'par', also: 'parallel modal interchange iv minor iv', name: 'Major to minor', group: 'Substitutions', shows: 'Cmaj7 Cm7', tip: 'A major chord turning minor on the same root (I to i, IV to iv)', steps: [{ fam: ['M'] }, { fam: ['m'], up: 0 }], arrives: true },
  { id: 'sus7', also: 'sus resolution suspended', name: 'Sus to 7', group: 'Substitutions', shows: 'G7sus4 G7', tip: 'A sus chord resolving to its dominant', steps: [{ fam: ['s'] }, { fam: ['7'], up: 0 }], arrives: true },
];

export const lickCategory = (id: string): LickCategory | undefined => LICK_CATEGORIES.find((c) => c.id === id);

/** Where a lick lands: the degree of its first note on the last chord, grouped. */
export type Landing = 'R' | '3' | '5' | '7' | '9' | 'other';
export const LANDINGS: readonly Landing[] = ['R', '3', '5', '7', '9', 'other'];

export interface Lick {
  cat: string;
  /** The solo (its index in the bank's solos) and its first unit (bar) in the bank. */
  solo: number;
  unit: number;
  /** The solo's bar it starts on (0 = the solo's first) and how many bars. */
  from: number;
  bars: number;
  notes: number;
  words: Word[];
  /** The note it lands on over the last chord, as a degree (♭9, 3, 5…), and its group; null if it doesn't land. */
  lands: string | null;
  landing: Landing | null;
  /** The language strength: how many players share its fragments (the stitcher's `lang`, averaged). */
  lang: number;
}

/** A chord of a solo's stream: held from beat `start` (counted from the solo's first beat) for `len` beats. */
interface Run { root: number; fam: Family; start: number; len: number }

/** One unit's chords per beat: [root, family]. */
function beatsOf(bank: StitchBank, i: number): [number, Family][] {
  const u = bank.units[i];
  const [fams, rels] = u.key.split('|');
  const rel = rels ? rels.split(',').map(Number) : [];
  return [...fams].map((f, b) => [mod(u.root + (rel[b] ?? 0), 12), f as Family]);
}

const DEGREES: Record<string, readonly string[]> = {
  //       0    1    2    3     4    5    6     7    8     9    10    11
  major: ['R', '♭9', '9', '♯9', '3', '11', '♯11', '5', '♭13', '13', '♭7', '7'],
  minor: ['R', '♭9', '9', '♭3', '3', '11', '♭5', '5', '♭13', '6', '♭7', '7'],
};
/** A note's degree over a chord, named as a player would: the ♭3 on a minor chord, the ♯9 on a dominant. */
export function degreeName(semis: number, fam: Family): string {
  return (fam === 'm' || fam === 'h' || fam === 'o' ? DEGREES.minor : DEGREES.major)[mod(semis, 12)];
}

/** The degree's group, for the Lands on filter. */
export function landingOf(semis: number, fam: Family): Landing {
  const d = mod(semis, 12);
  const minorish = fam === 'm' || fam === 'h' || fam === 'o';
  if (d === 0) return 'R';
  if (d === 4 || (d === 3 && minorish)) return '3';
  if (d === 7 || (d === 6 && (fam === 'h' || fam === 'o')) || (d === 8 && fam === '+')) return '5';
  if (d === 10 || d === 11 || (d === 9 && fam === 'o')) return '7';
  if (d === 1 || d === 2 || (d === 3 && !minorish)) return '9';
  return 'other';
}

/** Licks need a few notes to be worth learning. */
export const MIN_NOTES = 4;
/** The longest lick, in bars. */
export const MAX_BARS = 4;

/** Every lick of every category in the bank: category id → its licks, in the bank's order. */
export function findLicks(bank: StitchBank, solos: readonly WjdSolo[] = wjdSolos(bank)): Map<string, Lick[]> {
  const out = new Map<string, Lick[]>(LICK_CATEGORIES.map((c) => [c.id, []]));
  const N = bank.data.notes;
  for (const solo of solos) {
    if (!solo.playable) continue;
    // the solo's chords, beat by beat, and where each unit starts
    const runs: Run[] = [];
    const unitStart: number[] = [];
    const unitAt: number[] = [];
    let t = 0;
    for (let b = 0; b < solo.bars; b++) {
      const i = solo.first + b;
      unitStart.push(t);
      for (const [root, fam] of beatsOf(bank, i)) {
        const last = runs[runs.length - 1];
        if (last && last.root === root && last.fam === fam) last.len++;
        else runs.push({ root, fam, start: t, len: 1 });
        unitAt.push(b);
        t++;
      }
    }
    const lick = (cat: LickCategory, b0: number, b1: number, arrive?: Run): Lick | null => {
      const bars = b1 - b0 + 1;
      if (bars < 1 || bars > MAX_BARS) return null;
      let notes = 0, lang = 0;
      const words = new Set<Word>();
      for (let b = b0; b <= b1; b++) {
        const u = bank.units[solo.first + b];
        notes += u.nc;
        lang += u.lang;
        for (const w of u.words) words.add(w);
      }
      if (notes < MIN_NOTES) return null;
      let lands: string | null = null, landing: Landing | null = null;
      if (arrive) {
        // the first note from an eighth before the chord arrives (an anticipation) to two beats into it
        for (let b = unitAt[Math.max(0, arrive.start - 1)]; b <= b1 && lands === null; b++) {
          const u = bank.units[solo.first + b];
          for (let k = u.n0; k < u.n0 + u.nc; k++) {
            const at = unitStart[b] + N.p12[k] / 12;
            if (at < arrive.start - 0.5) continue;
            if (at >= arrive.start + 2) break;
            const semis = N.pitch[k] - arrive.root;
            lands = degreeName(semis, arrive.fam);
            landing = landingOf(semis, arrive.fam);
            break;
          }
        }
      }
      return {
        cat: cat.id, solo: solo.id, unit: solo.first + b0, from: b0, bars, notes, words: [...words],
        lands, landing, lang: lang / bars,
      };
    };
    for (const cat of LICK_CATEGORIES) {
      const list = out.get(cat.id)!;
      const seen = new Set<string>();
      const push = (l: Lick | null) => {
        if (!l) return;
        const k = `${l.unit}:${l.bars}`;
        if (seen.has(k)) return;
        seen.add(k);
        list.push(l);
      };
      if (cat.steps.length === 1) {
        // a bar (or `bars` bars) on one chord, from the bar's first beat to its last
        const want = cat.bars ?? 1;
        for (const r of runs) {
          if (!cat.steps[0].fam.includes(r.fam)) continue;
          for (let b = unitAt[r.start]; b < solo.bars; b++) {
            if (unitStart[b] < r.start) continue;
            const end = (b + want < solo.bars ? unitStart[b + want] : t) - 1;
            if (end >= r.start + r.len || b + want > solo.bars) break;
            push(lick(cat, b, b + want - 1));
            if (want > 1) break; // a vamp: one lick from its first whole bar
          }
        }
        continue;
      }
      const n = cat.steps.length;
      for (let k = 0; k + n <= runs.length; k++) {
        let ok = true;
        for (let j = 0; j < n && ok; j++) {
          const r = runs[k + j], st = cat.steps[j];
          ok = st.fam.includes(r.fam) && (j === 0 || mod(r.root - runs[k + j - 1].root, 12) === st.up)
            && (j === 0 || j === n - 1 || r.len <= 8); // a chord in the middle held longer is another tune's form
        }
        if (!ok) continue;
        const first = runs[k], second = runs[k + 1], last = runs[k + n - 1];
        // at most a bar of the first chord, from the bar it's in
        const b0 = unitAt[Math.max(first.start, second.start - 4)];
        const b1 = cat.arrives ? unitAt[last.start] : unitAt[last.start + last.len - 1];
        push(lick(cat, b0, b1, cat.arrives ? last : undefined));
      }
    }
  }
  return out;
}

/** What the licks list can be narrowed to: words it must all have, where it lands, era, tempo band, a search. */
/**
 * What the licks list can be narrowed to: a player, a tune, an instrument, an era, a tempo band, a length (3: 3 bars or
 * more), where it lands, words it must all have, and free text (player or tune).
 */
export interface LickFilter {
  performer?: string; title?: string; instrument?: string; era?: string; tempo?: number; bars?: number;
  landing?: Landing; words?: readonly Word[]; search?: string;
}

export type LickSort = 'shared' | 'tempo' | 'tempo-desc' | 'player' | 'short';
export const LICK_SORTS: readonly (readonly [LickSort, string])[] = [
  ['shared', 'Most shared first'], ['tempo', 'Slowest first'], ['tempo-desc', 'Fastest first'], ['player', 'Player'], ['short', 'Shortest first'],
];

/** Words a search for players and tunes passes over. */
const SEARCH_FILLER = new Set(['the', 'a', 'an', 'of', 'by', 'licks', 'lick']);

/** The licks the filter keeps, in the order asked. `bands`: the tempo bands ([label, lowest bpm, below this]). */
export function filterLicks(
  licks: readonly Lick[], solos: readonly WjdSolo[], f: LickFilter, sort: LickSort,
  bands: readonly (readonly [string, number, number])[],
): Lick[] {
  const band = f.tempo !== undefined ? bands[f.tempo] : undefined;
  const words = f.search?.toLowerCase().replace(/['’]/g, '').split(/\s+/).filter((w) => w && !SEARCH_FILLER.has(w)) ?? [];
  const kept = licks.filter((l) => {
    const s = solos[l.solo];
    if (f.words?.some((w) => !l.words.includes(w))) return false;
    if (f.landing && l.landing !== f.landing) return false;
    if (f.era && s.style !== f.era) return false;
    if (f.performer && s.performer !== f.performer) return false;
    if (f.title && s.title !== f.title) return false;
    if (f.instrument && s.instrument !== f.instrument) return false;
    if (f.bars && (f.bars >= 3 ? l.bars < 3 : l.bars !== f.bars)) return false;
    if (band) { const bpm = Math.round(s.tempo); if (bpm < band[1] || bpm >= band[2]) return false; }
    if (words.length) { const hay = `${s.performer} ${s.title}`.toLowerCase().replace(/['’]/g, ''); if (!words.every((w) => hay.includes(w))) return false; }
    return true;
  });
  const by: Record<LickSort, (a: Lick, b: Lick) => number> = {
    shared: (a, b) => b.lang - a.lang,
    tempo: (a, b) => solos[a.solo].tempo - solos[b.solo].tempo,
    'tempo-desc': (a, b) => solos[b.solo].tempo - solos[a.solo].tempo,
    player: (a, b) => solos[a.solo].performer.localeCompare(solos[b.solo].performer),
    short: (a, b) => a.bars - b.bars || a.notes - b.notes,
  };
  const cmp = by[sort] ?? by.shared;
  return kept.sort((a, b) => cmp(a, b) || a.unit - b.unit);
}

/** Every lick once, whatever pattern found it (the first that did, in the patterns' order): every pattern at once. */
export function everyLick(m: ReadonlyMap<string, readonly Lick[]>): Lick[] {
  const seen = new Set<string>(), out: Lick[] = [];
  for (const c of LICK_CATEGORIES) {
    for (const l of m.get(c.id) ?? []) {
      const k = `${l.unit}:${l.bars}`;
      if (!seen.has(k)) { seen.add(k); out.push(l); }
    }
  }
  return out.sort((a, b) => a.unit - b.unit);
}

/** A lick's id, to find it again: its category, first unit and length. */
export const lickId = (l: Lick): string => `${l.cat}:${l.unit}:${l.bars}`;

/**
 * A lick's notes as its player played them, to hear: beats from its first bar's first beat (each note's own timing,
 * `mt`), length and velocity; `beats` the bars' length, `bars` the beats a bar starts on (for the click's accent).
 */
export function lickNotes(bank: StitchBank, l: Lick): { notes: { at: number; pitch: number; dur: number; vel: number }[]; beats: number; bars: number[] } {
  const N = bank.data.notes;
  const notes: { at: number; pitch: number; dur: number; vel: number }[] = [];
  const bars: number[] = [];
  let t = 0;
  for (let i = l.unit; i < l.unit + l.bars; i++) {
    const u = bank.units[i];
    bars.push(t);
    for (let k = u.n0; k < u.n0 + u.nc; k++) notes.push({ at: Math.max(0, t + N.p12[k] / 12 + N.mt[k] / 1000), pitch: N.pitch[k], dur: N.dur[k] / 96, vel: N.vel[k] });
    t += u.beats;
  }
  return { notes, beats: t, bars };
}
