// A solo as notation: the notes of a window of bars, quantized and written the way a lead sheet writes them, ready
// for a renderer (ui/notation draws it with VexFlow). Pure: no DOM.
//
// Each beat is read on one grid: sixteenths, or eighth-note triplets where its notes sit on thirds. A note is cut at
// bar lines, at chord changes (so every chord symbol has a note or rest to stand on) and, inside a beat, at the beat's
// end; the pieces are tied. Whole beats are written as quarters, halves, a dotted half or a whole where the bar allows.
// Notes are spelled from the chord they're played over; accidentals are shown against the key signature and what the
// bar has already said, as in print.
import { readRhythm, unswingEnd } from './rhythm';
import type { Chart } from './chart';
import { spellIn } from './chords';
import type { Figure } from './licks';
import type { Solo } from './solo';

/** VexFlow's duration codes. */
export type Dur = 'w' | 'h' | 'q' | '8' | '16';
/** An accidental as shown: sharp, flat, natural, double sharp, double flat. */
export type Acc = '#' | 'b' | 'n' | '##' | 'bb';

export interface Pitch {
  /** a-g */
  letter: string;
  /** '', '#', 'b', '##', 'bb' */
  acc: string;
  octave: number;
  /** The accidental to print (null: none, the key or the bar already says it). */
  show: Acc | null;
}

export interface Piece {
  rest: boolean;
  dur: Dur;
  dots: number;
  /** In a triplet: an eighth-note triplet beat (its beat number in the bar is `beat`). */
  triplet: boolean;
  /** The beat of the bar it starts in (0-based), and where (bar-local beats) and how long. */
  beat: number;
  at: number;
  len: number;
  pitch?: Pitch;
  /** The other notes struck with it, a chord (`NotateOptions.chords`), lowest first; `pitch` is its lowest. */
  more?: Pitch[];
  /** Tied into the next piece (the same note goes on). */
  tie: boolean;
  /** The solo note it belongs to (its index through the solo); -1 for a rest. */
  idx: number;
  /** A grace note crushed into it (only on a note's first piece). */
  grace?: Pitch;
  /** A chord symbol starting here. */
  chord?: string;
  /** Held over from before the window: a note struck in a bar not shown (its accidental shown again, as a courtesy). */
  carried?: boolean;
}

export interface NotationBar {
  /** The bar counted through the choruses (chorus * bars + bar), and its chart bar. */
  index: number;
  chartBar: number;
  beats: number;
  /** Global beat it starts on. */
  start: number;
  pieces: Piece[];
}

const EPS = 1e-6;
const SHARPS = 'fcgdaeb', FLATS = 'beadgcf';
const SIG: Record<string, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
const REL_MAJOR: Record<string, string> = {
  Am: 'C', Em: 'G', Bm: 'D', 'F#m': 'A', 'C#m': 'E', 'G#m': 'B', 'D#m': 'F#', 'A#m': 'C#',
  Dm: 'F', Gm: 'Bb', Cm: 'Eb', Fm: 'Ab', Bbm: 'Db', Ebm: 'Gb', Abm: 'Cb',
};

/** A key's signature: how many sharps (+) or flats (-). "Bb" -> -2, "Em" -> 1; unknown -> 0. */
export function keySignature(key: string | undefined): number {
  if (!key) return 0;
  return SIG[REL_MAJOR[key] ?? key] ?? 0;
}

/** The accidental a key signature gives each letter: { b: 'b', e: 'b' } for B♭ major. */
export function keyAccidentals(key: string | undefined): Record<string, string> {
  const n = keySignature(key), out: Record<string, string> = {};
  for (let i = 0; i < Math.abs(n); i++) out[(n > 0 ? SHARPS : FLATS)[i]] = n > 0 ? '#' : 'b';
  return out;
}

/** "Eb4" -> { letter: 'e', acc: 'b', octave: 4 }. */
export function parsePitch(name: string): Omit<Pitch, 'show'> {
  const m = /^([A-G])(#{1,2}|b{1,2})?(-?\d+)$/.exec(name);
  if (!m) throw new Error('Not a note: ' + name);
  return { letter: m[1].toLowerCase(), acc: m[2] ?? '', octave: Number(m[3]) };
}

const near = (a: number, b: number) => Math.abs(a - b) < EPS;
const isInt = (x: number) => near(x, Math.round(x));

/** The grid each beat is read on: 4 (sixteenths) or 3 (eighth-note triplets), whichever its onsets sit closer to. */
function beatGrids(onsets: readonly number[]): Map<number, 3 | 4> {
  const by = new Map<number, number[]>();
  for (const o of onsets) {
    const b = Math.floor(o + EPS), f = o - b;
    if (f < EPS) continue;
    const list = by.get(b) ?? [];
    list.push(f);
    by.set(b, list);
  }
  const out = new Map<number, 3 | 4>();
  for (const [b, fs] of by) {
    const err = (den: number) => fs.reduce((a, f) => a + Math.abs(f * den - Math.round(f * den)) / den, 0);
    out.set(b, err(3) + EPS < err(4) ? 3 : 4);
  }
  return out;
}

export interface NotateOptions {
  solo: Solo;
  chart: Chart;
  /** The first bar (counted through the choruses) and how many. */
  fromBar: number;
  bars: number;
  /** Notes in the solo (its choruses' worth); a window past them is rests. */
  total: number;
  /** The key signature's key ("Bb", "Cm"). */
  key?: string;
  /** Notes struck together are written as one chord (a piano's), not the first alone (a line's). */
  chords?: boolean;
}

/** The window's bars as notation. */
export function notateSolo(o: NotateOptions): NotationBar[] {
  const { solo, chart } = o;
  const nBars = chart.bars.length, T = chart.totalBeats;
  const barAt = (g: number) => {
    const c = Math.floor(g / nBars), bar = chart.bars[g - c * nBars];
    return { c, bar, start: c * T + bar.startBeat };
  };
  const first = barAt(o.fromBar), lastB = barAt(o.fromBar + o.bars - 1);
  const b0 = first.start, b1 = lastB.start + lastB.bar.beats;

  // the notes in the window (and the one before it, which may ring into it), quantized
  let s = Math.max(0, solo.indexAt(b0 - EPS));
  while (s > 0 && solo.note(s).beat > b0 - 8) s--;
  const raw: { idx: number; beat: number; len: number; midi: number; grace?: number; feel?: number; spell?: number }[] = [];
  for (; s < o.total; s++) {
    const n = solo.note(s);
    if (n.beat >= b1 - EPS) break;
    raw.push({ idx: s, beat: n.beat, len: n.len, midi: n.midi, grace: n.grace, feel: n.feel, spell: n.spell });
  }
  // the rhythm as it's heard (core/rhythm): even runs from the real onsets, the player's lateness taken out; the rest
  // where the solo puts it, swing written as eighths
  const read = readRhythm(raw.map((n) => ({ grid: n.beat, at: n.beat + (n.feel ?? 0) })));
  raw.forEach((n, k) => {
    const end = unswingEnd(n.beat + n.len, read.swung), on = read.at[k];
    n.len = Math.max(0.05, read.run[k] >= 0 ? n.len : end - on);
    n.beat = on;
  });
  raw.sort((a, b) => a.beat - b.beat); // a run's notes in order with those around it (two on one spot: the first is kept)
  const grids = beatGrids(raw.map((n) => n.beat));
  const gridOf = (b: number) => grids.get(b) ?? 4;
  const quant = (x: number) => { const b = Math.floor(x + EPS), den = gridOf(b); return b + Math.round((x - b) * den) / den; };
  const events: { idx: number; on: number; off: number; midi: number; more: number[]; grace?: number; spell?: number }[] = [];
  for (const n of raw) {
    const on = quant(n.beat);
    const last = events[events.length - 1];
    if (last && near(last.on, on)) { // two notes on one spot: a chord, else the first
      if (o.chords && n.midi !== last.midi && !last.more.includes(n.midi)) {
        if (n.midi < last.midi) { last.more.push(last.midi); last.midi = n.midi; } else last.more.push(n.midi);
        last.more.sort((a, b) => a - b);
      }
      continue;
    }
    events.push({ idx: n.idx, on, off: 0, midi: n.midi, more: [], grace: n.grace, spell: n.spell });
  }
  /** How many written pieces a note (or rest) from `a` to `b` takes: many if it crosses a bar line. */
  const barOf = (x: number) => { const c = Math.floor(x / T + EPS), bar = chart.barAt(x - c * T).bar; return { start: c * T + bar.startBeat, beats: bar.beats }; };
  const piecesFor = (a: number, b: number, rest = false) => {
    const bar = barOf(a);
    if (b > bar.start + bar.beats + EPS) return 3;
    return writeSpan(a - bar.start, b - bar.start, bar.beats, (k) => gridOf(Math.floor(bar.start + k + EPS)), !rest).length;
  };
  events.forEach((e, k) => {
    const next = events[k + 1]?.on ?? Infinity;
    const n = raw.find((r) => r.idx === e.idx)!;
    // written legato, as a lead sheet does: a note lasts to the next one when the gap is short (under half a beat)
    // and that writes as simply; else it ends on the eighth (or the triplet) it's nearest, a rest after it
    const end = quant(n.beat + n.len);
    const b = Math.floor(end + EPS), den = gridOf(b), step = den === 3 ? 1 / 3 : 0.5;
    const clean = Math.min(next, Math.max(e.on + 1 / gridOf(Math.floor(e.on + EPS)), b + Math.round((end - b) / step) * step));
    let off = clean;
    if (next - end < 0.5 - EPS && next !== Infinity && piecesFor(e.on, next) < piecesFor(e.on, clean) + (next > clean + EPS ? piecesFor(clean, next, true) : 0)) off = next;
    if (off <= e.on + EPS) { const den = gridOf(Math.floor(e.on + EPS)); off = Math.min(next, e.on + 1 / den); }
    e.off = off;
  });

  const out: NotationBar[] = [];
  const sigAcc = keyAccidentals(o.key);
  for (let g = o.fromBar; g < o.fromBar + o.bars; g++) {
    const { bar, start } = barAt(g), B = bar.beats, end = start + B;
    // chord changes in the bar (a chord on an "and" where its beat is read in triplets: the nearest third)
    const chords = bar.segments.map((sg) => ({ at: quant(start + sg.startBeat - bar.startBeat), sym: sg.sym, chord: sg.chord }));
    const chordAt = (x: number) => { let c = chords[0]; for (const ch of chords) if (ch.at <= x + EPS) c = ch; return c; };
    const cuts = chords.map((c) => c.at).filter((x) => x > start + EPS);
    // spans: notes and the rests between them
    type Span = { on: number; off: number; ev?: (typeof events)[number]; cont: boolean; tie: boolean };
    const spans: Span[] = [];
    let t = start;
    for (const e of events) {
      if (e.off <= start + EPS || e.on >= end - EPS) continue;
      const on = Math.max(e.on, start), off = Math.min(e.off, end);
      if (on > t + EPS) spans.push({ on: t, off: on, cont: false, tie: false });
      spans.push({ on, off, ev: e, cont: e.on < start - EPS, tie: e.off > end + EPS });
      t = off;
    }
    if (t < end - EPS) spans.push({ on: t, off: end, cont: false, tie: false });
    // cut at chord changes: a note there is tied on
    const cutSpans: Span[] = [];
    for (const sp of spans) {
      let a = sp.on;
      for (const c of cuts) {
        if (c > a + EPS && c < sp.off - EPS) { cutSpans.push({ ...sp, on: a, off: c, tie: !!sp.ev, cont: sp.cont || a > sp.on + EPS }); a = c; }
      }
      cutSpans.push({ ...sp, on: a, cont: sp.cont || a > sp.on + EPS });
    }
    // written as pieces
    const pieces: Piece[] = [];
    const state = new Map<string, string>();
    for (const sp of cutSpans) {
      const ps = writeSpan(sp.on - start, sp.off - start, B, (k) => gridOf(Math.floor(start + k + EPS)), !!sp.ev);
      let pitch: Pitch | undefined, grace: Pitch | undefined, more: Pitch[] | undefined;
      const carried = !!sp.ev && sp.ev.on < b0 - EPS && sp.on < start + EPS; // the window opens on it ringing
      if (sp.ev) {
        const c = sp.ev.spell !== undefined ? chart.segAt(sp.ev.spell).chord : chordAt(sp.ev.on).chord;
        const p = parsePitch(spellIn(sp.ev.midi, c));
        let show: Acc | null = null;
        if (!sp.cont || carried) {
          const key = p.letter + p.octave, cur = state.get(key) ?? sigAcc[p.letter] ?? '';
          if (p.acc !== cur) show = (p.acc || 'n') as Acc;
          state.set(key, p.acc);
        }
        pitch = { ...p, show };
        if (sp.ev.more.length) {
          more = sp.ev.more.map((m) => {
            const q = parsePitch(spellIn(m, c));
            let sh: Acc | null = null;
            if (!sp.cont || carried) {
              const key = q.letter + q.octave, cur = state.get(key) ?? sigAcc[q.letter] ?? '';
              if (q.acc !== cur) sh = (q.acc || 'n') as Acc;
              state.set(key, q.acc);
            }
            return { ...q, show: sh };
          });
        }
        if (sp.ev.grace !== undefined && !sp.cont) {
          const gp = parsePitch(spellIn(sp.ev.grace, c)), key = gp.letter + gp.octave, cur = state.get(key) ?? sigAcc[gp.letter] ?? '';
          grace = { ...gp, show: gp.acc !== cur ? ((gp.acc || 'n') as Acc) : null };
          // a grace note's accidental holds for the bar, as a note's does (then the note after it says its own)
          state.set(key, gp.acc);
          if (key === p.letter + p.octave && gp.acc !== p.acc) { pitch.show = (p.acc || 'n') as Acc; state.set(key, p.acc); }
        }
      }
      ps.forEach((x, k) => {
        const last = k === ps.length - 1;
        pieces.push({
          ...x, rest: !sp.ev, idx: sp.ev ? sp.ev.idx : -1,
          tie: !!sp.ev && (!last || sp.tie),
          ...(pitch && { pitch: k === 0 ? pitch : { ...pitch, show: null } }),
          ...(more && { more: k === 0 ? more : more.map((m) => ({ ...m, show: null })) }),
          ...(grace && k === 0 && { grace }),
          ...(carried && { carried: true }),
        });
      });
    }
    for (const c of chords) {
      const at = c.at - start;
      let p = pieces.find((x) => near(x.at, at));
      if (!p) p = [...pieces].reverse().find((x) => x.at <= at + EPS) ?? pieces[0];
      if (p && !p.chord) p.chord = c.sym;
    }
    out.push({ index: g, chartBar: bar.index, beats: B, start, pieces });
  }
  return out;
}

type Written = Pick<Piece, 'dur' | 'dots' | 'triplet' | 'beat' | 'at' | 'len'>;

/**
 * A bar's beats as they're grouped for reading: 4/4 in halves (2 + 2), 3/4 whole, 5/4 as 3 + 2, 6/4 as 3 + 3, 7/4 as
 * 2 + 2 + 3; the group ends, bar-local. Beams run across a group; a note never hides a group's start, a rest a beat.
 */
export function beatGroups(beats: number): number[] {
  const sizes: Record<number, number[]> = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3], 7: [2, 2, 3], 8: [2, 2, 2, 2], 9: [3, 3, 3], 10: [2, 2, 3, 3], 11: [2, 2, 2, 2, 3], 12: [3, 3, 3, 3] };
  const out: number[] = [];
  let at = 0;
  for (const g of sizes[beats] ?? Array.from({ length: Math.ceil(beats / 2) }, (_, k) => Math.min(2, beats - 2 * k))) out.push((at += g));
  return out;
}

/** VexFlow's code for a length in beats that's written as one note: [dur, dots] (null: none). */
const DUR_OF: Record<string, [Dur, number]> = { '0.25': ['16', 0], '0.5': ['8', 0], '0.75': ['8', 1], '1': ['q', 0], '1.5': ['q', 1], '2': ['h', 0], '3': ['h', 1], '4': ['w', 0] };

/**
 * A note or rest from bar-local beat `l` to `r` as written pieces, by the conventions of a jazz lead sheet:
 * - whole beats as a quarter, a half or a dotted half where they don't cross a group (4/4: the middle of the bar),
 *   a whole for a whole 4/4 bar;
 * - a note on an eighth may cross a beat inside its group: the "8 q 8" syncopation, a dotted quarter on the beat or
 *   the "and" (rests never do: every beat a rest covers is shown);
 * - otherwise cut at each beat, inside it sixteenths or triplet eighths by `grid(beat)`.
 */
export function writeSpan(l: number, r: number, beats: number, grid: (beat: number) => number, note = false): Written[] {
  const out: Written[] = [];
  const groups = beatGroups(beats);
  const groupEnd = (x: number) => groups.find((g) => g > x + EPS) ?? beats;
  const duple = (a: number, b: number) => { for (let k = Math.floor(a + EPS); k < b - EPS; k++) if (grid(k) === 3) return false; return true; };
  while (l < r - EPS) {
    const ge = groupEnd(l);
    if (isInt(l) && r - l >= 1 - EPS) {
      l = Math.round(l);
      const n = Math.floor(r - l + EPS);
      const fits = (len: number) => n >= len && (len === 1 || l + len <= ge + EPS || (len === 4 && l === 0 && beats === 4) || (len === 3 && l === 0 && beats === 4));
      // a dotted quarter on the beat (a note, its "and" on the eighth grid)
      if (note && n >= 1 && !isInt(r - l) && r - l >= 1.5 - EPS && l + 1.5 <= ge + EPS && duple(l, l + 1.5) && !fits(2)) {
        out.push({ dur: 'q', dots: 1, triplet: false, beat: l, at: l, len: 1.5 });
        l += 1.5;
        continue;
      }
      const len = fits(4) ? 4 : fits(3) ? 3 : fits(2) ? 2 : 1;
      out.push({ dur: len === 4 ? 'w' : len >= 2 ? 'h' : 'q', dots: len === 3 ? 1 : 0, triplet: false, beat: l, at: l, len });
      l += len;
      continue;
    }
    // a note on the "and", across the next beat but not past its group: an eighth, a quarter, a dotted quarter
    if (note && isInt(l * 2) && !isInt(l)) {
      const len = [1.5, 1, 0.5].find((x) => l + x <= Math.min(r, ge) + EPS && isInt((l + x) * 2) && duple(l, l + x));
      if (len !== undefined && len > 0.5) {
        const [dur, dots] = DUR_OF[String(len)];
        out.push({ dur, dots, triplet: false, beat: Math.floor(l + EPS), at: l, len });
        l += len;
        continue;
      }
    }
    const k = Math.floor(l + EPS), den = grid(k);
    const a = Math.round((l - k) * den), b = Math.max(a + 1, Math.round((Math.min(r, k + 1) - k) * den));
    const n = b - a;
    if (den === 3) out.push(n === 3 ? { dur: 'q', dots: 0, triplet: false, beat: k, at: l, len: 1 } : { dur: n === 2 ? 'q' : '8', dots: 0, triplet: true, beat: k, at: l, len: n / 3 });
    else out.push({ dur: n === 4 ? 'q' : n >= 2 ? '8' : '16', dots: n === 3 ? 1 : 0, triplet: false, beat: k, at: l, len: n / 4 });
    l = k + b / den;
  }
  return out;
}

/** A word of jazz language heard in the solo, as the score labels it: from note `first` to `last` (solo indices). */
export interface WordSpan {
  word: string; label: string; first: number; last: number;
  /** It leads into its last note (that note red); unset: an enclosure's or a chromatic's does. */
  target?: boolean;
}

/** Each figure's word on the score (none: plain line, a target, a pickup; triplets and grace notes show themselves). */
const FIG_WORD: Partial<Record<Figure, [word: string, label: string]>> = {
  'enc-above-below': ['enclosure', 'enclosure'], 'enc-chromatic': ['enclosure', 'enclosure'], 'enc-below-above': ['enclosure', 'enclosure'],
  'enc-three': ['enclosure', 'enclosure'], 'chr-below': ['chromatic', 'chromatic'], 'chr-above': ['chromatic', 'chromatic'],
  'dbl-chr-below': ['chromatic', 'chromatic'], 'dbl-chr-above': ['chromatic', 'chromatic'], arpeggio: ['arpeggio', 'arpeggio'], pivot: ['pivot', 'pivot'],
  digital: ['digital', '1-2-3-5'], dominant: ['dominant', '♭9'], bebop: ['bebop', 'bebop'], blues: ['blues', 'blues'],
  pentatonic: ['pentatonic', 'pentatonic'], fourths: ['fourths', '4ths'],
};

/**
 * The words in notes `from`..`to` of a solo: each run of notes of one figure (one group), an approach figure
 * (enclosure, chromatic) with the target it leads into. Pure.
 */
export function wordSpans(solo: Pick<Solo, 'note'>, from: number, to: number): WordSpan[] {
  const out: WordSpan[] = [];
  for (let k = Math.max(0, from); k <= to; k++) {
    const n = solo.note(k);
    // a chord spelled in the line: named by its degrees (3-5-7-9), over whatever figure its notes are part of
    if (n.stack) {
      let last = k;
      while (last + 1 <= to && solo.note(last + 1).stack?.id === n.stack.id) last++;
      out.push({ word: 'arpeggio', label: n.stack.degs, first: k, last });
      k = last;
      continue;
    }
    const w = FIG_WORD[n.fig];
    if (!w) continue;
    let last = k;
    while (last + 1 <= to && !solo.note(last + 1).stack && solo.note(last + 1).group === n.group && solo.note(last + 1).fig === n.fig) last++;
    // an approach ends on its target
    if ((w[0] === 'enclosure' || w[0] === 'chromatic') && last + 1 <= to && solo.note(last + 1).fig === 'target' && !solo.note(last + 1).stack) last++;
    const prev = out[out.length - 1];
    if (prev && prev.word === w[0] && prev.last >= k - 1 && w[0] !== 'enclosure' && w[0] !== 'chromatic') prev.last = last; // one run of a word
    else out.push({ word: w[0], label: w[1], first: k, last });
    k = last;
  }
  return out;
}

/** The score's width each bar wants at least to read well (sixteenths and their beams), in pixels. */
export const BAR_MIN_PX = 280;

/** Bars to a line of a score `width` pixels wide: as many as hold `BAR_MIN_PX` each, 1 to 4. Pure. */
export function scorePerLine(width: number): number {
  return Math.max(1, Math.min(4, Math.floor(width / BAR_MIN_PX)));
}
