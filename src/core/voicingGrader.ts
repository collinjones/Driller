// Real-time grading of comping voicings. Rhythm is free: each change wants one voicing, struck anywhere in
// the change (or anticipated by up to an eighth note). Every bar is a change of its own: a chord that lasts two
// bars may be held through (graded "held") or re-voiced (any valid voicing is fine on the same chord). Notes struck together are captured as
// one voicing; keys still held from the last voicing count too, so holding a common tone is rewarded.
// Times are seconds on the TempoMap's clock, as in grader.ts.
import type { Chart, Segment } from './chart';
import type { Chord } from './chords';
import { mod } from './notes';
import type { TempoMap } from './tempoMap';
import {
  checkVoicing, getVoicingDrill, holdsOver, isPassingDim, isWalkHome, isWalkStep, walkSteps, lookahead, LOOKAHEAD, movement, plannedVoicing, repeatVoicing, smoothest, startingVoicing,
  type Bend, type Range, type VoicingCheck, type VoicingDrill,
} from './voicings';

/** An attack this close before a change (in beats) belongs to the next chord: an anticipation. */
export const ANTICIPATE = 0.6;
/** A voicing is complete once no new key goes down for this long (seconds)… */
export const CHORD_GAP = 0.07;
/** …or this long after its first key, however slowly it is rolled. */
export const MAX_ROLL = 0.3;
/**
 * Legato: the old voicing's keys often come up just after the new ones go down. When a chord has more notes
 * than the drill wants because keys from before are still held, wait this long (after its first key) for them.
 */
export const LEGATO_WAIT = 0.35;

/** Most changes kept in the session history (a long loop drops its oldest). */
export const MAX_TIMELINE = 2000;

/** One chord change: a run of segments with the same chord, in one chorus. */
export interface Change {
  c: number; // global index
  chorus: number;
  startBeat: number; // global beats
  endBeat: number;
  chartBeat: number; // chart-local start beat
  seg: Segment; // first segment of the run
  chord: Chord;
  /** Same chord as the change before (the next bar of a held chord): holding it through is fine. */
  repeat: boolean;
  /** On a chart with passing diminisheds: whether this is one (true) or the chord itself (false). */
  passing?: boolean;
}

export interface VoiceMove {
  prev: number[];
  /** The chord `prev` was played over, for spelling it. */
  prevChord: Chord;
  moved: number;
  /** Movement of the smoothest valid voicing. */
  best: number;
  bestVoicing: number[];
  common: number;
  ok: boolean;
  /** Re-voicing a chord that hasn't changed: any move is fine, and it isn't counted in the voice-leading stats. */
  sameChord: boolean;
  /**
   * A bigger move than the closest one, but it sets up the next changes: within the leeway of the least
   * total movement over the next few changes (the closest move would have forced a jump later).
   */
  planned: boolean;
  /**
   * A walking drill: within a chord, `ok` when it's one step along, up (1) or down (-1); 0 for a new chord, `ok` in
   * its home shape (any octave).
   */
  step?: 1 | 0 | -1;
  /** By turns: the chord played where its passing diminished goes, or the other way round. */
  otherKind?: true;
}

export type VoicingVerdict = 'good' | 'wrong' | 'vl' | 'range';

/**
 * A voicing that bends a preference rule (a drill at a looser strictness). `ok`: it saved enough (`saved` ≥ `need`
 * semitones against the smoothest voicing keeping the rules), or the plan ahead picks it; then it's graded right.
 * Otherwise it's graded as the drill as written grades it. `saved` is null with nothing to move from.
 */
export interface BendVerdict { bends: Bend[]; saved: number | null; need: number; ok: boolean; planned: boolean }

export type VoicingEvent =
  | {
    kind: 'voicing';
    notes: number[]; // low to high
    time: number;
    beat: number; // global beat of the first key
    change: Change;
    /** The chord after this change, if any. */
    next?: Chord;
    /** False when this re-voices a change that already had a voicing. */
    first: boolean;
    verdict: VoicingVerdict;
    check: VoicingCheck;
    /** The rules it bent, and whether that paid (null: it kept them all). */
    bend: BendVerdict | null;
    move: VoiceMove | null;
    top: { from: number; to: number } | null;
  }
  | { kind: 'voicingMissed'; change: Change }
  /** A repeated chord with no new voicing: the last one was held (or re-struck) through it. */
  | { kind: 'voicingHeld'; change: Change; notes: number[] };

export interface VoicingStats {
  changes: number; played: number; valid: number; correct: number; wrong: number; outOfRange: number;
  vlChecked: number; vlOk: number; vlBest: number;
  extraMoved: number; // semitones moved beyond the smoothest, summed
  /** Voicings that bent a rule and counted (saved enough), and that bent one without saving enough. */
  bent: number; bentShort: number;
  common: number; // common tones held, summed over checked moves
  topMoves: number[];
  /** The first voicing (or miss) of every change, in order: the session's history for the report. */
  timeline: VoicingEvent[];
  missed: number; held: number; revoiced: number; revoicedWrong: number;
  byChord: Record<string, { attempts: number; errors: number }>;
}

export interface VoicingSummary extends VoicingStats {
  worst: { sym: string; attempts: number; errors: number }[];
  range: Range;
  leeway: number;
}

/** What the on-screen suggestion shows. */
export type Suggest = 'smoothest' | 'plan';

export interface VoicingHint {
  chord: Chord;
  /** The chord after it, which some drills colour by (an altered dominant resolving). */
  next?: Chord;
  /** Pitch classes the voicing may use. */
  targets: number[];
  /** The suggested voicing: a smooth move from your last one that also sets up the next changes, or a starting voicing. */
  best: number[];
  /** True when `best` leads from your last voicing; false for a starting suggestion. */
  fromPrev: boolean;
  /** True when this is the next chord's hint: the chord sounding now is voiced already. */
  ahead?: boolean;
  /** `upcomingFor`: the chord sounding now is the last; this is its own hint. */
  last?: boolean;
}

export interface VoicingGraderOptions {
  chart: Chart;
  drillId: string;
  tempoMap: TempoMap;
  range: Range;
  choruses?: number;
  /**
   * Stop & go: the clock waits at each new chord until it gets a valid voicing. Hints then stay on a chord until
   * it has one (a wrong voicing doesn't move them on).
   */
  stopGo?: boolean;
  /** Chart-local beat the session starts at: nothing before it is graded. Default 0. */
  startBeat?: number;
}

export interface VoicingGrader {
  noteOn(midi: number, time: number): VoicingEvent[];
  noteOff(midi: number): void;
  /** Close a finished voicing and every change whose time has passed; returns what was graded. */
  tick(now: number): VoicingEvent[];
  done(): boolean;
  /** 'smoothest' suggests exactly the voicing moves are graded against; 'plan' looks a few changes ahead. */
  hintFor(time: number, suggest?: Suggest): VoicingHint;
  /**
   * The chord after the one sounding now and its voicing, led from yours on the chord now (or, not played yet, from
   * the suggestion for it): it changes once per change, never as you play. The count-in: the first chord's hint.
   */
  upcomingFor(time: number, suggest?: Suggest): VoicingHint;
  summary(): VoicingSummary;
  /**
   * Stop & go: the next change after change `c` (from the first, if null) where the chord changes: where the clock
   * waits for a voicing. Null when there is none before the end.
   */
  nextStop(c: number | null): Change | null;
  /** A voicing that releases a stop: valid and in range. */
  releases(ev: VoicingEvent): boolean;
  /** Chart-local beats where a change starts. */
  readonly changeBeats: number[];
  readonly drill: VoicingDrill;
  readonly stats: VoicingStats;
  readonly endBeat: number;
}

export interface LocalChange {
  start: number; end: number; seg: Segment; repeat: boolean;
  /** On a chart with passing diminisheds: whether this is one (true) or the chord itself (false). */
  passing?: boolean;
}

/**
 * The chart's changes: a new one wherever the chord symbol changes, and at every bar line (so a chord held for
 * two bars is two changes, the second a repeat). A passing diminished is a repeat too, the next step of the chord it
 * passes between: its `seg.chord` is that chord under the diminished's name.
 */
export function chartChanges(chart: Chart): LocalChange[] {
  const out: LocalChange[] = [];
  const byTurns = chart.segments.some((s) => s.over);
  chart.segments.forEach((seg, i) => {
    const prev = chart.segments[i - 1];
    if (byTurns) {
      const repeat = seg.over ? !!prev : !!prev?.over && prev.over.sym === seg.sym; // the chord twice with none between starts again
      out.push({ start: seg.startBeat, end: 0, seg: seg.over ? { ...seg, chord: { ...seg.over, sym: seg.sym } } : seg, repeat, passing: !!seg.over });
      return;
    }
    if (!prev || seg.sym !== prev.sym || seg.bar !== prev.bar) out.push({ start: seg.startBeat, end: 0, seg, repeat: !!prev && seg.sym === prev.sym });
  });
  out.forEach((ch, i) => { ch.end = i + 1 < out.length ? out[i + 1].start : chart.totalBeats; });
  return out;
}

/** The next different chord after change `i` of one chorus (past repeats of it), the form coming round. */
export function nextChordOf(changes: LocalChange[], i: number): Chord | undefined {
  const sym = changes[i]?.seg.sym;
  for (let k = 1; k < changes.length; k++) {
    const ch = changes[(i + k) % changes.length];
    if (ch.seg.sym !== sym) return ch.seg.chord;
  }
  return undefined;
}

export function createVoicingGrader(opts: VoicingGraderOptions): VoicingGrader {
  const { chart, tempoMap: map, range } = opts;
  const drill = getVoicingDrill(opts.drillId);
  /** The drill as written: strict voicings are graded against it alone, so a looser strictness never rejects what Strict accepts. */
  const strict = drill.strict ?? drill;
  const choruses = opts.choruses ?? 1;
  const endBeat = chart.totalBeats * choruses;
  const local = chartChanges(chart);
  const perChorus = local.length;
  const total = perChorus * choruses;

  const stats: VoicingStats = {
    changes: 0, played: 0, valid: 0, correct: 0, wrong: 0, outOfRange: 0, vlChecked: 0, vlOk: 0, vlBest: 0,
    extraMoved: 0, bent: 0, bentShort: 0, common: 0, topMoves: [], timeline: [], missed: 0, held: 0, revoiced: 0, revoicedWrong: 0, byChord: {},
  };
  const held = new Set<number>();
  let group: { start: number; last: number; attacked: Set<number> } | null = null;
  /** Last voicing played in each change (only recent ones are kept). */
  const played = new Map<number, number[]>();
  /** Changes that have had a valid, in-range voicing (stop & go only needs the recent ones). */
  const voicedOk = new Set<number>();
  /** Last valid voicing, and the change it was played in. */
  let ref: { notes: number[]; c: number } | null = null;
  /** The first change graded: the first starting at or after the start beat. */
  const firstC = Math.max(0, local.findIndex((l) => l.start >= (opts.startBeat ?? 0) - 1e-9));
  let nextToFinalize = firstC;

  const inRange = (c: number) => c >= firstC && c < total;
  function change(c: number): Change {
    const chorus = Math.floor(c / perChorus);
    const lc = local[mod(c, perChorus)];
    const off = chorus * chart.totalBeats;
    // the first change of a later chorus repeats the last one if the form loops onto the same chord
    const repeat = lc.repeat || (!drill.walk && c > 0 && mod(c, perChorus) === 0 && local[perChorus - 1].seg.sym === lc.seg.sym);
    return { c, chorus, startBeat: off + lc.start, endBeat: off + lc.end, chartBeat: lc.start, seg: lc.seg, chord: lc.seg.chord, repeat, ...(lc.passing !== undefined && { passing: lc.passing }) };
  }
  /** Global change index sounding at a global beat. */
  function changeAt(beat: number): number {
    const chorus = Math.floor(beat / chart.totalBeats);
    const b = beat - chorus * chart.totalBeats;
    let i = 0;
    while (i + 1 < perChorus && local[i + 1].start <= b) i++;
    return chorus * perChorus + i;
  }
  /** Keep the history, bounded for endless loops. */
  const record = (ev: VoicingEvent) => { stats.timeline.push(ev); if (stats.timeline.length > MAX_TIMELINE) stats.timeline.shift(); };
  const chordStat = (sym: string) => (stats.byChord[sym] ??= { attempts: 0, errors: 0 });
  /** The chords of the changes after c that a plan looks at. */
  const aheadOf = (c: number): Chord[] => {
    const out: Chord[] = [];
    for (let k = c + 1; k <= c + LOOKAHEAD && k < total; k++) out.push(change(k).chord);
    return out;
  };
  /** The next different chord after change c, if any (past repeats of this one): the colours of c depend on where it goes. */
  const nextOf = (c: number): Chord | undefined => {
    for (let k = c + 1; k < total && k <= c + 32; k++) if (!change(k).repeat) return change(k).chord;
    return undefined;
  };
  /** For a repeat change with nothing new played: the voicing played on this chord earlier (right or wrong). */
  const heldFrom = (c: number): number[] | null => {
    for (let k = c - 1; k >= 0 && c - k <= 32; k--) {
      const v = played.get(k);
      if (v) return v;
      if (!change(k).repeat) return null;
    }
    return null;
  };
  /**
   * Reference voicing for change c: the last valid voicing, if it came from the change just before, or from
   * further back with only held repeats of the same chord in between.
   */
  const refFor = (c: number): number[] | null => {
    if (!ref || ref.c >= c || c - ref.c > 32) return null;
    for (let k = ref.c + 1; k < c; k++) if (!change(k).repeat || played.has(k)) return null;
    return ref.notes;
  };

  /** Pitch classes a voicing of `chord` may use in this drill. */
  const targetsOf = (chord: Chord, next?: Chord): number[] =>
    [...drill.required(chord, next), ...drill.colors(chord, next)].map((r) => mod(chord.root.pc + r, 12));

  function closeGroup(now: number): VoicingEvent[] {
    if (!group || (now <= group.last + CHORD_GAP && now <= group.start + MAX_ROLL)) return [];
    const union = new Set([...group.attacked, ...held]);
    const heldOver = [...held].some((n) => !group!.attacked.has(n));
    if (union.size > drill.size && heldOver && now <= group.start + LEGATO_WAIT) return [];
    const g = group;
    group = null;
    const notes = [...union].sort((a, b) => a - b);
    const beat = map.timeToBeat(g.start);
    const c = changeAt(beat + ANTICIPATE);
    if (!inRange(c) || c < nextToFinalize) return [];
    const ch = change(c);
    const before = played.get(c);
    const first = !before;
    if (before && before.join() === notes.join()) return []; // same voicing again: that's comping rhythm
    played.set(c, notes);
    played.delete(c - 40);

    let check = checkVoicing(notes, ch.chord, drill, range, nextOf(c));
    const prev = first ? refFor(c) : null;
    let bend: BendVerdict | null = null;
    let move: VoiceMove | null = null;
    if (check.ok && check.bends.length) {
      // a bend counts when it pays: a move at least `need` smaller than the smoothest that keeps the rules, or the plan's pick
      const need = drill.bendAt ?? 0;
      const m = prev ? movement(prev, notes) : null;
      const kept = prev ? smoothest(prev, ch.chord, strict, range, nextOf(c)) : null;
      const saved = m && kept ? kept.moved - m.moved : null;
      let planned = false;
      if (prev && m && !ch.repeat && (saved === null || saved < need)) {
        const plan = lookahead(prev, ch.chord, aheadOf(c), drill, range);
        planned = plan.suggestion?.join() === notes.join() || plan.scoreOf(notes) <= plan.bestScore + 1e-9;
      }
      const ok = !ch.repeat && ((saved !== null && saved >= need) || planned);
      bend = { bends: check.bends, saved, need, ok, planned: ok && planned && (saved === null || saved < need) };
      if (ok && m && kept) {
        move = { prev: prev!, prevChord: change(c - 1).chord, moved: m.moved, best: kept.moved, bestVoicing: kept.voicings[0], common: m.common, ok: true, planned: bend.planned, sameChord: false };
      } else if (!ok) {
        check = checkVoicing(notes, ch.chord, strict, range, nextOf(c)); // didn't pay: as the drill as written sees it
      }
    }
    if (drill.passing && ch.passing !== undefined && ch.repeat) {
      // by turns: the chord on its beat, its diminished on the other, each on from the last one played (past any missed)
      if (check.ok) {
        const to = repeatAt(c, 'plan') ?? notes, kind = isPassingDim(notes, ch.chord) === ch.passing;
        const steps = prev && ref ? walkSteps(prev, notes, ch.chord, drill, range) : null;
        const slack = prev && ref ? c - ref.c + (isPassingDim(prev, ch.chord) === !!change(ref.c).passing ? 0 : 1) : 0;
        move = {
          prev: prev ?? notes, prevChord: ch.chord, moved: prev ? movement(prev, notes)?.moved ?? 0 : 0, best: prev ? movement(prev, to)?.moved ?? 0 : 0, bestVoicing: to,
          common: prev ? movement(prev, notes)?.common ?? 0 : 0, ok: kind && (!prev || (steps !== null && steps >= 1 && steps <= slack)), planned: false, sameChord: false,
          step: !prev || notes[0]! >= prev[0]! ? 1 : -1, ...(!kind && { otherKind: true }),
        };
      }
    } else if (drill.walk) {
      // a walk: a new chord starts on its home shape, each bar after is one step from the last
      const m = prev && check.ok && ch.repeat ? movement(prev, notes) : null;
      if (m) {
        const to = repeatAt(c, 'plan') ?? notes;
        move = { prev: prev!, prevChord: ch.chord, moved: m.moved, best: movement(prev!, to)?.moved ?? 0, bestVoicing: to, common: m.common, ok: isWalkStep(prev!, notes, ch.chord, drill, range), planned: false, sameChord: false, step: notes[0]! >= prev![0]! ? 1 : -1 };
      } else if (check.ok && !ch.repeat) {
        const home = startingVoicing(ch.chord, drill, range) ?? notes, ok = isWalkHome(notes, ch.chord, drill);
        move = { prev: notes, prevChord: ch.chord, moved: ok ? 0 : movement(notes, home)?.moved ?? 1, best: 0, bestVoicing: home, common: 0, ok, planned: false, sameChord: false, step: 0 };
      }
    } else if (prev && check.ok && !bend?.ok) {
      const m = movement(prev, notes);
      const best = smoothest(prev, ch.chord, strict, range, nextOf(c));
      if (m && best && ch.repeat) {
        // same chord as before: keep it or re-voice it, either is fine
        move = { prev, prevChord: change(c - 1).chord, moved: m.moved, best: best.moved, bestVoicing: best.voicings[0], common: m.common, ok: true, planned: false, sameChord: true };
      } else if (m && best) {
        // a voicing outside our candidate set (wider than a hand, say) can beat the "best"
        const bestMoved = Math.min(best.moved, m.moved);
        const close = m.moved <= bestMoved + drill.leeway;
        const plan = m.moved > bestMoved ? lookahead(prev, ch.chord, aheadOf(c), strict, range) : null;
        // A bigger move than the closest counts as planning ahead when it's the plan-ahead suggestion or no worse
        // than the best plan; beyond the leeway, anything within the leeway of the best plan does.
        const onPlan = !!plan && (plan.suggestion?.join() === notes.join() || plan.scoreOf(notes) <= plan.bestScore);
        const planOk = !!plan && plan.scoreOf(notes) <= plan.bestScore + drill.leeway;
        const planned = close ? onPlan : planOk;
        move = { prev, prevChord: change(c - 1).chord, moved: m.moved, best: bestMoved, bestVoicing: best.voicings[0], common: m.common, ok: close || planOk, planned, sameChord: false };
      }
    }
    const top = prev ? { from: prev[prev.length - 1], to: notes[notes.length - 1] } : null;
    const verdict: VoicingVerdict = !check.ok ? 'wrong' : !check.inRange ? 'range' : move && !move.ok ? 'vl' : 'good';
    if (check.ok) ref = { notes, c };
    if (check.ok && check.inRange) { voicedOk.add(c); voicedOk.delete(c - 40); }

    if (first) {
      stats.played++;
      if (check.ok) stats.valid++;
      if (bend?.ok) stats.bent++;
      if (bend && !bend.ok) stats.bentShort++;
      if (verdict === 'good') stats.correct++;
      if (verdict === 'wrong') stats.wrong++;
      if (verdict === 'range') stats.outOfRange++;
      if (move && !move.sameChord) {
        stats.vlChecked++;
        if (move.ok) stats.vlOk++;
        if (move.moved <= move.best) stats.vlBest++;
        stats.extraMoved += move.moved - move.best;
        stats.common += move.common;
      }
      if (top && !move?.sameChord) stats.topMoves.push(Math.abs(top.to - top.from));
      const cs = chordStat(ch.chord.sym);
      cs.attempts++;
      if (verdict !== 'good') cs.errors++;
    } else {
      stats.revoiced++;
      if (!check.ok) stats.revoicedWrong++;
    }
    const ev: VoicingEvent = { kind: 'voicing', notes, time: g.start, beat, change: ch, next: nextOf(c), first, verdict, check, bend, move, top };
    if (first) record(ev);
    return [ev];
  }

  function noteOn(midi: number, t: number): VoicingEvent[] {
    const out = closeGroup(t);
    held.add(midi);
    if (group) { group.attacked.add(midi); group.last = t; }
    else group = { start: t, last: t, attacked: new Set([midi]) };
    return out;
  }

  function tick(now: number): VoicingEvent[] {
    const out = closeGroup(now);
    // a change is over once an attack could no longer belong to it, and nothing is still being captured
    while (!group && inRange(nextToFinalize) && map.beatToTime(change(nextToFinalize).endBeat - ANTICIPATE) + 0.02 < now) {
      const c = nextToFinalize++;
      stats.changes++;
      if (!played.has(c)) {
        const ch = change(c);
        const heldNotes = ch.repeat && !drill.walk ? heldFrom(c) : null;
        if (heldNotes && holdsOver(heldNotes, ch.chord, drill)) { // a bar picked in the other form must be re-voiced
          stats.held++;
          const ev: VoicingEvent = { kind: 'voicingHeld', change: ch, notes: heldNotes };
          record(ev);
          out.push(ev);
          continue;
        }
        stats.missed++;
        const cs = chordStat(ch.chord.sym); cs.attempts++; cs.errors++;
        const ev: VoicingEvent = { kind: 'voicingMissed', change: ch };
        record(ev);
        out.push(ev);
      }
    }
    return out;
  }

  function hintFor(t: number, suggest: Suggest = 'smoothest'): VoicingHint {
    let c = Math.max(firstC, changeAt(map.timeToBeat(t) + ANTICIPATE));
    // Once this chord is voiced (played here, or held from its first bar), look ahead to the next chord:
    // past the rest of a chord held for several bars, which needs nothing new.
    const voiced = (opts.stopGo && !voicedOk.has(c) ? undefined : played.get(c)) ?? (change(c).repeat && !drill.walk ? heldFrom(c) : null);
    let ahead = false;
    if (voiced) {
      let k = c + 1;
      while (inRange(k) && change(k).repeat && !drill.walk) k++; // (a walk moves on every bar)
      if (!inRange(k)) { // nothing after it: keep what you played
        const ch = change(c);
        return { chord: ch.chord, targets: targetsOf(ch.chord), best: voiced, fromPrev: true };
      }
      c = k;
      ahead = true;
    }
    const ch = change(c);
    const next = nextOf(c);
    const targets = targetsOf(ch.chord, next);
    const prev = refFor(c);
    return { chord: ch.chord, next, targets, best: (c === firstC && !prev ? suggestedAt(c, suggest) : drill.walk && ch.repeat ? repeatAt(c, suggest) : null) ?? bestFor(c, prev, suggest), fromPrev: !!prev, ahead };
  }

  /** The voicing suggested for change c from `prev` (none: a starting voicing). */
  function bestFor(c: number, prev: number[] | null, suggest: Suggest): number[] {
    const ch = change(c);
    return (!prev || drill.walk ? startingVoicing(ch.chord, drill, range, nextOf(c), suggest === 'plan' ? aheadOf(c) : [])
      : suggest === 'plan' ? plannedVoicing(prev, [ch.chord, ...aheadOf(c)], drill, range)
      : smoothest(prev, ch.chord, drill, range, nextOf(c))?.voicings[0]) ?? [];
  }

  /**
   * Change c's voicing as the chart's shapes give it (`autoComp.suggestedVoicings`): what you played there, else its
   * suggestion led from the change before's (followed back at most `depth` changes, then a fresh start).
   */
  function suggestedAt(c: number, suggest: Suggest, depth = 16): number[] {
    const mine = played.get(c);
    if (mine) return mine;
    if (c <= firstC) return leadIn(suggest)[c] ?? [];
    if (change(c).repeat) { const v = repeatAt(c, suggest, depth); if (v) return v; }
    const before = depth > 0 ? suggestedAt(c - 1, suggest, depth - 1) : [];
    return bestFor(c, before.length ? before : null, suggest);
  }

  /**
   * The suggestions up to the first change graded, from the top of the chart as its shapes have them: started partway
   * through, the first hint is the voicing the chart shows there, not a fresh start (or a walk back at its home).
   */
  const leadIns = new Map<Suggest, number[][]>();
  function leadIn(suggest: Suggest): number[][] {
    let out = leadIns.get(suggest);
    if (out) return out;
    leadIns.set(suggest, (out = [])); // read back by `repeatAt` as it fills
    for (let k = 0; k <= firstC; k++) out.push((change(k).repeat ? repeatAt(k, suggest) : null) ?? bestFor(k, out[k - 1]?.length ? out[k - 1]! : null, suggest));
    return out;
  }

  /**
   * A repeat change's voicing as `autoComp` waves it (`repeatVoicing`, from the run's first voicing: yours there, else
   * its suggestion); null when the voicing before can't carry into it (an A/B pick), so it needs a fresh one.
   */
  function repeatAt(c: number, suggest: Suggest, depth = 16): number[] | null {
    let run = c;
    while (run > 0 && c - run < 32 && change(run).repeat) run--;
    const home = suggestedAt(run, suggest, depth - 1);
    if (!home.length || !holdsOver(home, change(c).chord, drill)) return null;
    // a walk goes on from the voicing before, wherever that got to
    const before = drill.walk && depth > 0 ? suggestedAt(c - 1, suggest, depth - 1) : undefined;
    return repeatVoicing(home, change(c).chord, drill, range, nextOf(c), c - run, before, Array.from({ length: suggest === 'plan' ? LOOKAHEAD : 1 }, (_, j) => change(c + 1 + j).chord)); // round the form, as the shapes do
  }

  function upcomingFor(t: number, suggest: Suggest = 'smoothest'): VoicingHint {
    // the count-in (a session's hint time waits at the first downbeat till then): the first chord
    if (map.timeToBeat(t) <= change(firstC).startBeat + 1e-6) return hintFor(t, suggest);
    const beat = map.timeToBeat(t) + ANTICIPATE;
    const c = Math.max(firstC, changeAt(beat));
    // from your voicing on the chord now, else from what it suggests there
    const now = played.get(c) ?? (change(c).repeat && !drill.walk ? heldFrom(c) : null) ?? suggestedAt(c, suggest);
    // a chord repeated over bars moves between nearby voicings (as the chart's shapes and Auto-play do): the next bar
    // that re-voices it is next; bars that would only hold the voicing are passed over, on to the next chord
    let k = c + 1;
    for (; inRange(k) && change(k).repeat; k++) {
      const v = repeatAt(k, suggest);
      if (v && v.join() !== now.join()) {
        const ch = change(k);
        const next = nextOf(k);
        return { chord: ch.chord, next, targets: targetsOf(ch.chord, next), best: v, fromPrev: true, ahead: true };
      }
    }
    if (!inRange(k)) return { ...hintFor(t, suggest), last: true };
    const prev = refFor(k) ?? (now.length ? now : null);
    const ch = change(k);
    const next = nextOf(k);
    return { chord: ch.chord, next, targets: targetsOf(ch.chord, next), best: bestFor(k, prev, suggest), fromPrev: !!prev, ahead: true };
  }

  function summary(): VoicingSummary {
    const worst = Object.entries(stats.byChord)
      .filter(([, v]) => v.errors > 0)
      .sort((a, b) => b[1].errors / b[1].attempts - a[1].errors / a[1].attempts || b[1].errors - a[1].errors)
      .slice(0, 5)
      .map(([sym, v]) => ({ sym, ...v }));
    const timeline = [...stats.timeline].sort((a, b) => a.change.c - b.change.c); // misses are found late
    return { ...stats, topMoves: [...stats.topMoves], timeline, worst, range, leeway: drill.leeway };
  }

  function nextStop(c: number | null): Change | null {
    const from = c === null ? firstC : c + 1;
    // a chart of one chord, looping, never changes: look no further than a chorus ahead
    for (let k = from; inRange(k) && k <= from + perChorus; k++) if (!change(k).repeat || drill.walk) return change(k);
    return null;
  }

  return {
    noteOn, nextStop,
    releases: (ev) => ev.kind === 'voicing' && ev.check.ok && ev.check.inRange,
    noteOff: (midi) => { held.delete(midi); },
    tick, hintFor, upcomingFor, summary,
    done: () => nextToFinalize >= total,
    changeBeats: local.map((l) => l.start),
    drill, stats, endBeat,
  };
}
