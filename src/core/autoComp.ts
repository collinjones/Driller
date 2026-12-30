// Auto-play: the voicings the app suggests, chained change by change, to be played for the player to hear.
import type { Feel } from './backing';
import type { Chart, Segment } from './chart';
import type { Chord } from './chords';
import { barHits, type Hit, type Rhythm } from './compRhythms';
import { mod } from './notes';
import { ANTICIPATE, chartChanges, type LocalChange, type Suggest } from './voicingGrader';
import { explainVoicing, LOOKAHEAD, plannedVoicing, repeatVoicing, smoothest, startingVoicing, holdsOver, type Range, type VoicingDrill, type VoicingWhy } from './voicings';

/** One strike of a voicing: at `beat` (global), held for `dur` beats. */
export interface AutoVoicing {
  c: number; // global change index
  hit: number; // which strike of the change's rhythm
  beat: number;
  dur: number;
  vel: number;
  notes: number[];
}

export interface AutoComper {
  /** The voicings struck in [from, to) (global beats), in order. */
  between(from: number, to: number): AutoVoicing[];
  /** The voicing sounding at a beat (struck at or before it), if any. */
  at(beat: number): AutoVoicing | null;
}

export interface AutoCompOptions {
  /** The chord to voice for a segment, asked as each change comes up (the band's piano: Think's dial). Default: the chart's. */
  chord?: (seg: Segment) => Chord;
  chart: Chart;
  drill: VoicingDrill;
  range: Range;
  choruses: number; // Infinity = loop
  /** The same choice as the on-screen suggestion: the plan a few changes ahead, or the smoothest move. */
  suggest: Suggest;
  /** The comping rhythm (asked each time, so it can change while playing). Default: one held chord per change. */
  rhythm?: () => Rhythm;
  feel?: Feel;
  /** A rhythm that varies by bar (Mixed) varies chorus by chorus too, rather than repeating each time round (Play's band). */
  vary?: boolean;
}

/** The suggestion for chords[0]: a starting voicing, or the planned (or smoothest) move from `from`. */
function suggestion(from: number[] | null, chords: Chord[], next: Chord | undefined, drill: VoicingDrill, range: Range, suggest: Suggest): number[] {
  return (!from || drill.walk ? startingVoicing(chords[0], drill, range, next, suggest === 'plan' ? chords.slice(1) : [])
    : suggest === 'plan' ? plannedVoicing(from, chords, drill, range)
    : smoothest(from, chords[0], drill, range, next)?.voicings[0]) ?? [];
}

/** The changes a held chord's last bar looks to: the plan's, or with Smoothest only the next. */
const leadInto = (chords: Chord[], suggest: Suggest): Chord[] => chords.slice(1, suggest === 'plan' ? undefined : 2);

/**
 * The suggested voicing for each change of one chorus (in `chartChanges` order), the form looping round. Each leads
 * from the voicing of the change before: the one the player played there, if `played` gives it, else the
 * suggestion. A repeat of the chord before moves between the good voicings near the run's first (`repeatVoicing`),
 * or holds it where there's nothing else. The first change starts fresh unless the last one was played (the form
 * came round).
 */
export function suggestedVoicings(chart: Chart, drill: VoicingDrill, range: Range, suggest: Suggest, played: (i: number) => number[] | undefined = () => undefined): number[][] {
  const local = chartChanges(chart);
  const out: number[][] = [];
  let run = 0; // where this run of one chord began
  for (let k = 0; k < local.length; k++) {
    const c = changeContext(local, k, out, played, drill);
    if (!(k > 0 && local[k].repeat)) run = k;
    if (c.held && k > run) out.push(repeatVoicing(played(run) ?? out[run], c.chords[0], drill, range, c.next, k - run, c.from!, leadInto(c.chords, suggest)));
    else out.push(c.held ? c.from! : suggestion(c.from, c.chords, c.next, drill, range, suggest));
  }
  return out;
}

/**
 * What change `k`'s suggestion is made from: the voicing before it (the player's there, else `out[k - 1]`), the
 * chords it plans through, the chord it's heading to, and whether it simply holds the voicing before.
 */
function changeContext(local: LocalChange[], k: number, out: number[][], played: (i: number) => number[] | undefined, drill: VoicingDrill) {
  const per = local.length;
  const chordOf = (j: number): Chord => local[mod(j, per)].seg.chord;
  const before = k > 0 ? played(k - 1) ?? out[k - 1] : played(per - 1) ?? null;
  const from = before?.length ? before : null;
  const repeat = k > 0 ? local[k].repeat : !drill.walk && local[per - 1].seg.sym === local[0].seg.sym;
  const held = !!(repeat && from && holdsOver(from, chordOf(k), drill));
  const chords = [chordOf(k)];
  for (let j = k + 1; j <= k + LOOKAHEAD; j++) chords.push(chordOf(j));
  let next: Chord | undefined;
  for (let j = k + 1; !next && j <= k + 32; j++) if (chordOf(j).sym !== chords[0].sym) next = chordOf(j);
  return { from, held, chords, next };
}

/**
 * Why change `k` gets its voicing: `explainVoicing` in the suggestion's own context. `voicings`: `suggestedVoicings`'
 * answer. A repeated chord: `held` when it carries the voicing over, `varied` when it moves to another near it.
 */
export function explainSuggestion(chart: Chart, drill: VoicingDrill, range: Range, suggest: Suggest, k: number, voicings: number[][], played: (i: number) => number[] | undefined = () => undefined): { why: VoicingWhy; from: number[] | null; held: boolean; varied: boolean } {
  const c = changeContext(chartChanges(chart), k, voicings, played, drill);
  const same = !!c.from && voicings[k]?.join() === c.from.join();
  return { why: explainVoicing(c.from, c.chords, c.next, drill, range, suggest), from: c.from, held: c.held && same, varied: c.held && !same };
}

/** Let go of a voicing this long before the next strike, so the next one is a fresh attack. */
export const AUTO_GAP = 0.1;
/** A strike this close before a change is an anticipation of it: it gets that chord (as the grader hears it). */
export const AUTO_LEAD = ANTICIPATE + 0.05;

/**
 * Each change gets the voicing the hints would suggest if the player had played every suggestion before it:
 * a starting voicing, then the planned (or smoothest) move from the last one. A chord held over a bar line
 * keeps its voicing. The rhythm runs over the bars: each strike plays the chord it sits in, or the next one if it
 * lands just before that change; a chord the rhythm misses is struck on its first beat.
 */
export function createAutoComper(o: AutoCompOptions): AutoComper {
  const { chart, drill, range } = o;
  const local = chartChanges(chart);
  const per = local.length;
  const total = per * o.choruses;
  const inRange = (c: number) => c >= 0 && c < total;
  const chordOf = (c: number): Chord => { const { seg } = local[mod(c, per)]; return o.chord?.(seg) ?? seg.chord; };
  const repeat = (c: number): boolean =>
    c > 0 && (local[mod(c, per)].repeat || (mod(c, per) === 0 && !drill.walk && local[per - 1].seg.sym === local[0].seg.sym));

  const cache = new Map<number, number[]>();
  let done = -1; // every change up to here has its voicing
  let run = 0; // where the run of one chord being played began
  function voicingOf(c: number): number[] {
    while (done < c) {
      const k = ++done;
      const prev = k > 0 ? cache.get(k - 1) ?? [] : [];
      // where this chord goes, past bars that repeat it (a dominant's colours depend on it)
      let next: Chord | undefined;
      for (let j = k + 1; !next && inRange(j) && j <= k + 32; j++) if (chordOf(j).sym !== chordOf(k).sym) next = chordOf(j);
      let v: number[];
      if (!repeat(k) || mod(k, per) === 0) run = k; // each chorus waves as the chart's shapes show it
      // a repeated chord moves between the good voicings near the run's first, as the chart's shapes show
      const chords = [chordOf(k)];
      for (let j = k + 1; j <= k + LOOKAHEAD && inRange(j); j++) chords.push(chordOf(j));
      if (repeat(k) && prev.length && holdsOver(prev, chordOf(k), drill)) v = repeatVoicing(cache.get(run) ?? prev, chordOf(k), drill, range, next, k - run, prev, leadInto(Array.from({ length: LOOKAHEAD + 1 }, (_, j) => chordOf(k + j)), o.suggest)); // round the form, as the shapes do, on the last chorus too
      else {
        const from = prev.length ? prev : null;
        v = suggestion(from, chords, next, drill, range, o.suggest);
      }
      cache.set(k, v);
      cache.delete(k - 64); // an endless loop: keep only the recent ones
    }
    return cache.get(c) ?? [];
  }

  const startOf = (c: number) => Math.floor(c / per) * chart.totalBeats + local[mod(c, per)].start;
  const lengthOf = (c: number) => local[mod(c, per)].end - local[mod(c, per)].start;

  /** The rhythm's strikes that play change c (global beats), from the bars around it; its first beat if none. */
  function hitsOf(c: number): (Hit & { beat: number })[] {
    const start = startOf(c);
    const end = start + lengthOf(c);
    const rhythm = o.rhythm?.() ?? 'held';
    const out: (Hit & { beat: number })[] = [];
    // the bars from just before the change (its anticipation) to its end
    for (let b = Math.max(0, start - AUTO_LEAD); b < end;) {
      const { bar, beatInBar } = chart.barAt(b);
      const barStart = Math.floor(b) - beatInBar;
      const n = bar.index + (o.vary ? Math.floor(barStart / chart.totalBeats) * chart.bars.length : 0);
      for (const h of barHits(rhythm, n, bar.beats, o.feel)) {
        const beat = barStart + h.at;
        if (beat >= start - AUTO_LEAD && beat < end - AUTO_LEAD && changeAt(beat + AUTO_LEAD) === c) out.push({ ...h, beat });
      }
      b = barStart + bar.beats;
    }
    if (c === 0 && !out.some((h) => h.beat <= 0)) {
      // the very start: an anticipation from the bar before (in the count-in) lands on beat 1 instead,
      // unless the rhythm strikes beat 1 itself
      const last = chart.bars[chart.bars.length - 1];
      const push = barHits(rhythm, last.index, last.beats, o.feel).find((h) => h.at >= last.beats - AUTO_LEAD);
      if (push) out.unshift({ ...push, beat: 0 });
    }
    return out.length ? out : [{ at: 0, beat: start, dur: Infinity, vel: 0.85 }];
  }

  /** The strikes of change c, each held until the next strike (its own, or the next change's first). */
  function strikes(c: number): AutoVoicing[] {
    const hits = hitsOf(c);
    const end = startOf(c) + lengthOf(c);
    const nextFirst = inRange(c + 1) ? hitsOf(c + 1)[0].beat : end;
    const notes = voicingOf(c);
    return hits.map((h, i) => {
      const stop = Math.min(i + 1 < hits.length ? hits[i + 1].beat : Infinity, nextFirst, end);
      return { c, hit: i, beat: h.beat, dur: Math.max(0.15, Math.min(h.dur, stop - h.beat - AUTO_GAP)), vel: h.vel, notes };
    });
  }

  /** Global change index sounding at a global beat. */
  function changeAt(beat: number): number {
    const chorus = Math.floor(beat / chart.totalBeats);
    const b = beat - chorus * chart.totalBeats;
    let i = 0;
    while (i + 1 < per && local[i + 1].start <= b) i++;
    return chorus * per + i;
  }

  return {
    between(from, to) {
      const out: AutoVoicing[] = [];
      // an anticipation sounds up to a beat before its change
      for (let c = Math.max(0, changeAt(Math.max(0, from))); inRange(c) && startOf(c) - 1 < to; c++) {
        for (const v of strikes(c)) if (v.beat >= from && v.beat < to && v.notes.length) out.push(v);
      }
      return out;
    },
    at(beat) {
      if (beat < 0) return null;
      const c = changeAt(beat);
      for (const k of [c, c + 1]) {
        if (!inRange(k)) continue;
        const v = strikes(k).find((x) => x.beat <= beat && beat < x.beat + x.dur);
        if (v?.notes.length) return v;
      }
      return null;
    },
  };
}
