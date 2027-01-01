// Grades a two-handed exercise (core/etudes) hit by hit: both hands' two notes, together, on the beat. The two hands
// never share a note name within a hit, so a name says whose note it is. Each hand may sit in any octave, as long as its
// pair keeps its shape and the right hand stays above the left.
import type { Chart } from './chart';
import type { Chord } from './chords';
import type { EtudeHit } from './etudes';
import { mod } from './notes';
import type { TempoMap } from './tempoMap';

export interface EtudeSlot { s: number; beat: number; chartBeat: number; chord: Chord; hit: EtudeHit }
/** Why a full hit isn't right: the hands the wrong way round, or a hand's pair spread over the wrong octaves. */
export type EtudeSlip = 'swapped' | 'shape';
export type EtudeEvent =
  | { kind: 'etude'; midi: number; dev: number; slot: EtudeSlot; verdict: 'good' | 'wrong'; done: boolean; slip?: EtudeSlip }
  | { kind: 'etudeMissed'; slot: EtudeSlot; missing: number[] }
  | { kind: 'etudeOffbeat'; midi: number; dev: number; slot: EtudeSlot };

export interface EtudeStats {
  /** Hits closed, and of them played with every note right (`correct`), with a slip (`played` - `correct`), or not all played. */
  slots: number; played: number; correct: number; missed: number;
  wrong: number; swapped: number; offbeat: number; timing: number[];
  byChord: Record<string, { attempts: number; errors: number }>;
}
export interface EtudeOptions {
  chart: Chart; hits: readonly EtudeHit[]; tempoMap: TempoMap;
  /** Where an off-beat eighth falls in its beat: 0.5 straight, 2/3 swung. */
  swing: number;
  tolerance: number; // seconds
  choruses?: number;
  startBeat?: number;
}
export interface EtudeGrader {
  noteOn(midi: number, time: number): EtudeEvent | null;
  tick(now: number): EtudeEvent[];
  done(): boolean;
  /** The hit to play now: the one under way, or the next once it's been played. */
  hintFor(time: number): EtudeSlot;
  readonly stats: EtudeStats;
}

export const swungAt = (beat: number, swing: number): number => (beat % 1 ? Math.floor(beat) + swing : beat);

export function createEtudeGrader(o: EtudeOptions): EtudeGrader {
  const { chart, hits, tempoMap: map } = o;
  const per = hits.length, total = per * (o.choruses ?? 1);
  const beatOf = (s: number) => Math.floor(s / per) * chart.totalBeats + hits[mod(s, per)].beat;
  const timeOf = (s: number) => map.beatToTime(swungAt(beatOf(s), o.swing));
  const from = hits.findIndex((h) => h.beat >= (o.startBeat ?? 0) - 1e-9);
  const first = from < 0 ? 0 : from;
  const inRange = (s: number) => s >= first && s < total;
  const tolAt = (s: number) => Math.min(o.tolerance, 0.45 * Math.min(timeOf(s + 1) - timeOf(s), s > 0 ? timeOf(s) - timeOf(s - 1) : Infinity));
  const stats: EtudeStats = { slots: 0, played: 0, correct: 0, missed: 0, wrong: 0, swapped: 0, offbeat: 0, timing: [], byChord: {} };
  /** What has been played of each open hit. */
  const open = new Map<number, { notes: number[]; wrong: boolean; done: boolean; slip?: EtudeSlip }>();
  const stateOf = (s: number) => { let x = open.get(s); if (!x) open.set(s, x = { notes: [], wrong: false, done: false }); return x; };
  let next = first; // the first hit not closed
  const slotOf = (s: number): EtudeSlot => {
    const beat = beatOf(s);
    return { s, beat, chartBeat: mod(beat, chart.totalBeats), chord: chart.segAt(beat).chord, hit: hits[mod(s, per)] };
  };
  const pcs = (ns: readonly number[]) => ns.map((n) => mod(n, 12));

  function nearest(time: number): number {
    const beat = map.timeToBeat(time), c = Math.floor(beat / chart.totalBeats);
    let best = c * per, d = Infinity;
    for (let s = c * per - 1; s <= (c + 1) * per; s++) {
      const x = Math.abs(timeOf(s) - time);
      if (x < d) { d = x; best = s; }
    }
    return best;
  }

  /** All four notes are down: are the hands the right way round, and each pair in its shape? */
  function slipOf(hit: EtudeHit, notes: readonly number[]): EtudeSlip | undefined {
    const pair = (want: number[]) => notes.filter((n) => pcs(want).includes(mod(n, 12))).sort((a, b) => a - b);
    const l = pair(hit.lh), r = pair(hit.rh);
    if (r[0] + r[1] <= l[0] + l[1]) return 'swapped';
    return r[1] - r[0] !== hit.rh[1] - hit.rh[0] || l[1] - l[0] !== hit.lh[1] - hit.lh[0] ? 'shape' : undefined;
  }

  function noteOn(midi: number, time: number): EtudeEvent | null {
    const s = nearest(time);
    if (!inRange(s)) return null;
    const dev = time - timeOf(s), slot = slotOf(s);
    if (Math.abs(dev) > tolAt(s) || s < next) { stats.offbeat++; return { kind: 'etudeOffbeat', midi, dev, slot }; }
    const st = stateOf(s), pc = mod(midi, 12), want = [...slot.hit.lh, ...slot.hit.rh];
    if (!pcs(want).includes(pc) || pcs(st.notes).includes(pc)) { // not in the hit, or doubled by the other hand
      st.wrong = true; stats.wrong++;
      return { kind: 'etude', midi, dev, slot, verdict: 'wrong', done: false };
    }
    st.notes.push(midi);
    stats.timing.push(dev);
    if (st.notes.length < want.length) return { kind: 'etude', midi, dev, slot, verdict: 'good', done: false };
    st.done = true;
    st.slip = slipOf(slot.hit, st.notes);
    if (st.slip === 'swapped') stats.swapped++;
    return { kind: 'etude', midi, dev, slot, verdict: st.slip ? 'wrong' : 'good', done: true, ...(st.slip && { slip: st.slip }) };
  }

  function tick(now: number): EtudeEvent[] {
    const out: EtudeEvent[] = [];
    while (inRange(next) && timeOf(next) + tolAt(next) + 0.03 < now) {
      const slot = slotOf(next), st = stateOf(next), cs = (stats.byChord[slot.chord.sym] ??= { attempts: 0, errors: 0 });
      const right = st.done && !st.wrong && !st.slip;
      stats.slots++; cs.attempts++;
      if (st.done) stats.played++; else {
        stats.missed++;
        out.push({ kind: 'etudeMissed', slot, missing: [...slot.hit.lh, ...slot.hit.rh].filter((m) => !pcs(st.notes).includes(mod(m, 12))) });
      }
      if (right) stats.correct++; else cs.errors++;
      open.delete(next++);
    }
    return out;
  }

  function hintFor(time: number): EtudeSlot {
    let s = Math.max(next, nearest(time));
    if (open.get(s)?.done) s++;
    return slotOf(Math.min(Math.max(s, first), total - 1));
  }

  return { noteOn, tick, hintFor, stats, done: () => next >= total };
}
