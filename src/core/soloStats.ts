// A solo's shape as a whole, measured the same way on a real Weimar Jazz Database solo and on a stitched one, so the
// stitcher can be compared against real players (see `npm run solo-report`). Features follow the research report
// "What makes a good jazz solo": phrase lengths and their variety, the breaths between phrases, where phrases end,
// how mechanical the rhythm is, chord tones at structural points, repetition inside the solo, the arc and the ending.
// Pure: notes in, numbers out.
import { mod } from './notes';
import type { Family, StitchBank } from './stitch';

/** A note of a solo: global beats from its start. `end`: the last note of a phrase. */
export interface StatNote { beat: number; dur: number; pitch: number; end?: boolean }

/** The chord under a beat (its root's pitch class and family). */
export type ChordAt = (beat: number) => readonly [root: number, fam: Family];

const CHORD_TONES: Record<Family, number[]> = {
  M: [0, 4, 7, 11, 9], m: [0, 3, 7, 10], '7': [0, 4, 7, 10], s: [0, 5, 7, 10], h: [0, 3, 6, 10], o: [0, 3, 6, 9], '+': [0, 4, 8],
};
const isCT = (pitch: number, [root, fam]: readonly [number, Family]) => CHORD_TONES[fam].includes(mod(pitch - root, 12));

/** The features, each a number per solo (NaN where a solo has nothing to measure). */
export const FEATURES = {
  density: 'Notes per beat (whole solo)',
  restBefore: 'Rest before a phrase (beats, median)',
  restShort: 'Share of rests under 1 beat',
  longRests: 'Rests of a bar or more, per 100 bars',
  phraseNotes: 'Phrase length (notes, median)',
  phraseCV: 'Phrase-length variety (CV of notes)',
  shots: 'Share of phrases of 5 notes or fewer',
  andOf4: 'Share of phrases ending on the "and of 4"',
  andOf4Next: '...of those, chord tones of the next chord',
  ctAll: 'Chord tones, all notes',
  ctOnBeat: 'Chord tones, notes on the beat',
  ctEnd: 'Chord tones, phrase-final notes',
  rhythmRepeat: 'Rhythm 4-gram coverage (first 300 notes)',
  intervalRepeat: 'Interval 5-gram coverage (first 300 notes)',
  densityTrend: 'Density trend over the solo (Spearman, 8-bar windows)',
  firstPhrase: 'First phrase (notes)',
  lastPhraseRel: 'Last phrase length / median phrase',
  lastPhrasePitch: 'Last phrase pitch vs solo mean (semitones)',
  lastNoteRoot: 'Last note is the root (share of solos)',
} as const;
export type Feature = keyof typeof FEATURES;

export const median = (xs: readonly number[]) => {
  const s = xs.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const share = (xs: readonly boolean[]) => (xs.length ? xs.filter(Boolean).length / xs.length : NaN);

/** Ranks, ties averaged. */
function ranks(xs: readonly number[]): number[] {
  const idx = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2;
    i = j + 1;
  }
  return r;
}
/** Spearman's rank correlation of ys with their order. */
export function spearman(ys: readonly number[]): number {
  if (ys.length < 3) return NaN;
  const a = ranks(ys.map((_, i) => i)), b = ranks(ys);
  const ma = mean(a), mb = mean(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ys.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/** The share of positions covered by an n-gram of `syms` that occurs at least twice. */
export function selfCoverage(syms: readonly (number | string)[], n: number): number {
  if (syms.length < n) return NaN;
  const count = new Map<string, number>();
  const keys: string[] = [];
  for (let i = 0; i + n <= syms.length; i++) { const k = syms.slice(i, i + n).join(','); keys.push(k); count.set(k, (count.get(k) ?? 0) + 1); }
  const covered = new Array<boolean>(syms.length).fill(false);
  keys.forEach((k, i) => { if (count.get(k)! >= 2) for (let j = i; j < i + n; j++) covered[j] = true; });
  return share(covered);
}

/**
 * Phrases by the stitcher's rule (`stitchSolo`): a new phrase after a gap of 3/4 of a beat, or of 1/4 where the note
 * starts a phrase in its source (`ps`). Durations are cut at the next note, as the stitched line has them.
 */
export function phrasesByGap(notes: readonly (StatNote & { ps?: boolean })[]): StatNote[] {
  const out = notes.map((n, k) => ({ beat: n.beat, pitch: n.pitch, dur: k + 1 < notes.length ? Math.min(n.dur, notes[k + 1].beat - n.beat) : n.dur, end: false }));
  for (let k = 1; k < out.length; k++) {
    const gap = out[k].beat - (out[k - 1].beat + out[k - 1].dur);
    if (gap >= 0.75 || (notes[k].ps && gap >= 0.25)) out[k - 1].end = true;
  }
  if (out.length) out[out.length - 1].end = true;
  return out;
}

/** A solo's features. `barBeats`: beats per bar (4). */
export function soloFeatures(notes: readonly StatNote[], chordAt: ChordAt, barBeats = 4): Record<Feature, number> {
  const phrases: StatNote[][] = [];
  let cur: StatNote[] = [];
  for (const n of notes) { cur.push(n); if (n.end) { phrases.push(cur); cur = []; } }
  if (cur.length) phrases.push(cur);
  const lens = phrases.map((p) => p.length);
  const rests: number[] = [];
  for (let k = 1; k < phrases.length; k++) { const a = phrases[k - 1].at(-1)!; rests.push(phrases[k][0].beat - (a.beat + a.dur)); }
  const span = notes.length ? notes.at(-1)!.beat + notes.at(-1)!.dur - notes[0].beat : 0;
  const ends = phrases.map((p) => p.at(-1)!);
  const inBar = (b: number) => mod(b, barBeats);
  const onBeat = (b: number) => Math.abs(b - Math.round(b)) < 1e-3;
  const a4 = ends.filter((n) => inBar(n.beat) >= barBeats - 0.5 - 1e-3 && !onBeat(n.beat));
  const first = notes.slice(0, 300);
  const ioi = first.slice(1).map((n, k) => Math.round((n.beat - first[k].beat) * 12));
  const iv = first.slice(1).map((n, k) => n.pitch - first[k].pitch);
  // notes per 8-bar window
  const win = 8 * barBeats, dens: number[] = [];
  // whole windows only: a short last one would read as the solo thinning out
  if (notes.length) for (let w = notes[0].beat; w + win <= notes[0].beat + span + 1e-6; w += win) dens.push(notes.filter((n) => n.beat >= w && n.beat < w + win).length);
  const lastP = phrases.at(-1) ?? [], last = notes.at(-1);
  const meanPitch = mean(notes.map((n) => n.pitch));
  const sd = Math.sqrt(mean(lens.map((l) => (l - mean(lens)) ** 2)));
  return {
    density: span ? notes.length / span : NaN,
    restBefore: median(rests),
    restShort: share(rests.map((r) => r < 1)),
    longRests: span ? (100 * rests.filter((r) => r >= barBeats).length) / (span / barBeats) : NaN,
    phraseNotes: median(lens),
    phraseCV: lens.length > 1 ? sd / mean(lens) : NaN,
    shots: share(lens.map((l) => l <= 5)),
    andOf4: share(ends.map((n) => a4.includes(n))),
    andOf4Next: share(a4.map((n) => isCT(n.pitch, chordAt(Math.floor(n.beat) + 1)))),
    ctAll: share(notes.map((n) => isCT(n.pitch, chordAt(n.beat)))),
    ctOnBeat: share(notes.filter((n) => onBeat(n.beat)).map((n) => isCT(n.pitch, chordAt(n.beat)))),
    ctEnd: share(ends.map((n) => isCT(n.pitch, chordAt(n.beat)))),
    rhythmRepeat: selfCoverage(ioi, 4),
    intervalRepeat: selfCoverage(iv, 5),
    densityTrend: dens.length >= 3 ? spearman(dens) : NaN,
    firstPhrase: lens[0] ?? NaN,
    lastPhraseRel: lens.length ? lastP.length / median(lens) : NaN,
    lastPhrasePitch: lastP.length ? mean(lastP.map((n) => n.pitch)) - meanPitch : NaN,
    lastNoteRoot: last ? (mod(last.pitch - chordAt(last.beat)[0], 12) === 0 ? 1 : 0) : NaN,
  };
}

/** The real solos of the bank as lines (phrased by the stitcher's rule) with their chords: 4/4 solos only. */
export function wjdSolos(bank: StitchBank): { title: string; performer: string; style: string; tempo: number; notes: StatNote[]; chordAt: ChordAt }[] {
  const N = bank.data.notes, S = bank.data.solos;
  const bySolo = new Map<number, number[]>();
  bank.units.forEach((u, i) => { const l = bySolo.get(u.solo) ?? []; l.push(i); bySolo.set(u.solo, l); });
  const out = [];
  for (const [s, us] of bySolo) {
    const units = us.map((i) => bank.units[i]);
    if (units.some((u) => u.key.split('|')[0].length !== 4)) continue;
    const raw: (StatNote & { ps: boolean })[] = [];
    const chords: (readonly [number, Family])[] = [];
    units.forEach((u, b) => {
      const [fams, rels] = u.key.split('|'), rel = rels.split(',').map(Number);
      for (let k = 0; k < 4; k++) chords.push([mod(u.root + rel[k], 12), fams[k] as Family]);
      for (let k = u.n0; k < u.n0 + u.nc; k++) raw.push({ beat: 4 * b + N.p12[k] / 12, dur: N.dur[k] / 96, pitch: N.pitch[k], ps: !!N.ps[k] });
    });
    raw.sort((a, b) => a.beat - b.beat);
    const notes = phrasesByGap(raw.filter((n, k) => !k || n.beat - raw[k - 1].beat > 1e-6));
    if (notes.length < 20) continue;
    out.push({
      title: S.title[s], performer: S.performer[s], style: S.style[s], tempo: S.tempo[s], notes,
      chordAt: (b: number) => chords[Math.max(0, Math.min(chords.length - 1, Math.floor(b)))],
    });
  }
  return out;
}

/** Cliff's delta of b against a: P(b > a) - P(b < a). */
export function cliffsDelta(a: readonly number[], b: readonly number[]): number {
  const A = a.filter((x) => !Number.isNaN(x)), B = b.filter((x) => !Number.isNaN(x));
  if (!A.length || !B.length) return NaN;
  let gt = 0, lt = 0;
  for (const y of B) for (const x of A) { if (y > x) gt++; else if (y < x) lt++; }
  return (gt - lt) / (A.length * B.length);
}

/** Median and quartiles. */
export function quartiles(xs: readonly number[]): [number, number, number] {
  const s = xs.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!s.length) return [NaN, NaN, NaN];
  const q = (p: number) => { const i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
  return [q(0.25), q(0.5), q(0.75)];
}
