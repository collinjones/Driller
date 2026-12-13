// Invented solos: a bebop-language line over the changes, built from core/licks' vocabulary.
// Target first: the line lands on a chord tone (a guide tone, mostly) at every chord change and bar line, on the beat.
// The time before each target is filled backwards: an approach cell into it (an enclosure, a chromatic approach), and
// before that a flow figure (scale, bebop scale, arpeggio, 1-2-3-5, the dominant's ♭9) chosen so it arrives near
// where the cell starts. Phrases of a few bars, each with a pickup and a held last note, breathe between them; their
// shape follows an arch. Then the rhythm devices reshape each phrase: a beat of triplets, a grace note crushed into a
// note, a quarter note, the last note anticipated on the "and", a breath; and octave displacement moves a note or two
// of a stepwise line up or down an octave, so it leaps and carries on. A style (core/soloStyles) weights all of it.
// A seed makes it repeatable: the same seed, chart and settings give the same solo.
// Beats are straight (x.5 = the "and", x.333 a triplet): whoever plays or grades it swings the eighths.
import type { Chart, Segment } from './chart';
import { ALL_DEVICES, approachesInto, devicesOn, evenMix, FIGURE_DEVICE, flowNotes, flowsFor, strengthCost, type Device, type Figure, type Flow, type Mix } from './licks';
import { mod } from './notes';
import { scaleOffset, scaleStep, type Dir } from './runs';
import { getSoloStyle, type SoloStyle } from './soloStyles';
import type { ScaleChoice } from './scales';

export interface SoloDrill { id: string; name: string; description: string }

export const SOLO_DRILLS: SoloDrill[] = [
  {
    id: 'solo-bebop', name: 'Invented solo',
    description: 'A bebop line made up over the changes, in the manner of a player you pick or from the vocabulary you choose: enclosures, chromatic approaches, bebop scales, arpeggios, 1-2-3-5 cells, blues, triplets, grace notes, space. Listen to it with Auto-play, then play it back note for note. The hints show the next note and what it\'s doing. The dice make another.',
  },
];
const BY_ID: Record<string, SoloDrill> = Object.fromEntries(SOLO_DRILLS.map((d) => [d.id, d]));
export const isSoloDrill = (id: string): boolean => id in BY_ID;
export function getSoloDrill(id: string): SoloDrill {
  const d = BY_ID[id];
  if (!d) throw new Error('Unknown solo drill ' + id);
  return d;
}

/** One note of a solo. */
export interface SoloNote {
  /** Global beat, straight (2.5 = the "and" of 3; 2 + 1/3 a triplet). */
  beat: number;
  /** Beats it lasts (0.5 = an eighth). */
  len: number;
  midi: number;
  fig: Figure;
  /** The notes of one figure (or a target) share a group number, counted through the solo. */
  group: number;
  /** The last note of a phrase (held; a rest follows). */
  end?: boolean;
  /** A grace note crushed into this one just before it (MIDI): played or not, it isn't graded as a note. */
  grace?: number;
  /** Spelled from the chord at this (global) beat, not its own: an approach note, from the chord it leads into (Walking). */
  spell?: number;
  /** Anticipated: the beat of the chord it belongs to (it's played half a beat early, on the "and"). */
  at?: number;
  /** Octave displacement: moved an octave up (1) or down (-1) from where the line had it. */
  leap?: 1 | -1;
  /** The pitch it was played as, when it was moved to fit the chord scale (core/stitch, fit 'fit'). */
  moved?: number;
  /** How hard it was played (MIDI velocity), when it comes from a real solo (core/stitch): Auto-play keeps it. */
  vel?: number;
  /**
   * Where it was really played, in beats from its straight spot (`beat`), when it comes from a real solo: the player's
   * own swing, push and lay-back. Auto-play plays it there (in a swing feel), inside the grader's window.
   */
  feel?: number;
  /** How far behind the beat its player sits there (beats), when it comes from a laid-back real solo (core/rhythm `layBack`). */
  lag?: number;
  /** How long it was held, in beats from where it was played, when it comes from a real solo: Auto-play holds it so. */
  held?: number;
  /**
   * Part of a chord spelled in the line (core/stitch `readStacks`): its notes share `id`; `degs` their degrees over the
   * chord stacked in 3rds ('3-5-7-9'); `rel` and `q` the chord they spell (3, 'maj7': A♭maj7 over Fm).
   */
  stack?: { id: number; degs: string; rel: number; q?: string };
}

/** A grace note sounds this far (beats) before its note. */
export const GRACE_LEAD = 1 / 12;

/** The chord a note is heard against: its own beat's, or (anticipated) the next one's. */
export const noteChordBeat = (n: SoloNote): number => n.at ?? n.beat;

export interface SoloOptions {
  chart: Chart;
  /** Each segment's scale (core/scales chartScales). */
  scales: ScaleChoice[];
  /** How strongly each device is used (0 = off). Default: `devices` at half strength. */
  mix?: Mix;
  /** The devices on, each at half strength (when there's no `mix`). Default: all. */
  devices?: readonly Device[];
  seed: number;
  /** The line's range (MIDI, inclusive). */
  lo: number;
  hi: number;
  /** A new solo every chorus, rather than the same one again (to learn it). Default false. */
  fresh?: boolean;
  /** Its phrasing: phrase lengths, rests between, how phrases end. Default: Mixed. */
  style?: SoloStyle;
}

/** The options with the mix worked out, and the devices it has on. */
type Resolved = SoloOptions & { mix: Mix; devices: Device[]; style: SoloStyle };
const resolve = (o: SoloOptions): Resolved => {
  const mix = o.mix ?? evenMix(o.devices ?? ALL_DEVICES);
  return { ...o, mix, devices: devicesOn(mix), style: o.style ?? getSoloStyle('mix') };
};

export interface Solo {
  /** One chorus's notes (global beats), in order. */
  chorus(k: number): SoloNote[];
  /** Note `s` counted through the solo (chorus by chorus), and the number of notes before chorus `k`. */
  note(s: number): SoloNote;
  firstOf(k: number): number;
  /** The last note at or before a global grid beat (-1: none). */
  indexAt(beat: number): number;
  readonly totalBeats: number;
}

/** A small seeded random generator (mulberry32): the same seed, the same solo. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where a target may sit (chart-local eighths): every bar line and chord change, and the middle of a 4/4 bar. */
function anchors(chart: Chart): { at: number[]; change: Set<number> } {
  const at = new Set<number>();
  const change = new Set<number>();
  for (const bar of chart.bars) {
    at.add(bar.startBeat * 2);
    change.add(bar.startBeat * 2);
    if (bar.beats === 4) at.add(bar.startBeat * 2 + 4);
    for (const seg of bar.segments) { at.add(Math.round(seg.startBeat * 2)); change.add(Math.round(seg.startBeat * 2)); }
  }
  return { at: [...at].sort((a, b) => a - b), change };
}

/** The fewest notes a flow figure is heard as itself in (fewer: they're scale notes). */
const MIN_NOTES: Record<Flow, number> = { scale: 1, bebop: 3, arpeggio: 3, pivot: 4, digital: 4, dominant: 3, blues: 3, pentatonic: 3, fourths: 3 };

/** A pitch class's notes in [lo, hi]. */
const placements = (pc: number, lo: number, hi: number) => {
  const out: number[] = [];
  for (let m = lo + mod(pc - lo, 12); m <= hi; m += 12) out.push(m);
  return out;
};

/** One chorus of a solo, chart-local (beats from 0), from the note the last one ended on. */
function chorusNotes(o: Resolved, random: () => number, from: number | null, groupBase: number): SoloNote[] {
  const { chart } = o;
  const st = o.style;
  const E = Math.round(chart.totalBeats * 2);
  const { at, change } = anchors(chart);
  const centre = Math.round((o.lo + o.hi) / 2);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)];
  const segAt = (e: number): Segment => chart.segAt(e / 2);
  const scaleAt = (e: number) => o.scales[segAt(e).index]?.pcs ?? segAt(e).chord.tonePcs;
  const out: SoloNote[] = [];
  let group = groupBase;
  let cur = from ?? centre;
  let lastFlow: Flow | null = null;
  const push = (e: number, midi: number, fig: Figure, g = group) => out.push({ beat: e / 2, len: 0.5, midi, fig, group: g });
  const outOf = (m: number) => (m < o.lo ? o.lo - m : m > o.hi ? m - o.hi : 0);

  /** A chord tone to land on at eighth `e`: a guide tone mostly, near the last note and the phrase's contour. */
  const target = (e: number, prev: number, goal: number): number => {
    const c = segAt(e).chord;
    const pcs = scaleAt(e);
    const cands: [number, number][] = [
      ...c.guidePcs.map((pc): [number, number] => [pc, 0]),
      [mod(c.root.pc + (c.fifths[0] ?? 7), 12), 1.5],
      ...(pcs.length > 1 && !c.guidePcs.includes(pcs[1]) ? [[pcs[1], 2] as [number, number]] : []),
      [c.root.pc, 3],
    ];
    let best = prev, bestCost = Infinity;
    for (const [pc, w] of cands) {
      for (const m of placements(pc, o.lo + 2, o.hi - 2)) {
        const cost = w + 0.35 * Math.abs(m - prev) + 0.25 * Math.abs(m - goal) + (m === prev ? 1.5 : 0) + random() * 1.5;
        if (cost < bestCost) { bestCost = cost; best = m; }
      }
    }
    return best;
  };

  /** The notes between `prev` (just played) and target `t`, `k` of them, over the chord at eighth `e`. */
  const fill = (e: number, prev: number, t: number, k: number): { notes: number[]; figs: Figure[] } => {
    const x = { chord: segAt(e).chord, pcs: scaleAt(e) };
    const tPcs = scaleAt(e + k + 1);
    const cells: { fig: Figure | null; notes: number[] }[] = [{ fig: null, notes: [] }, ...approachesInto(t, tPcs, o.devices)]
      .filter((c) => c.notes.length <= k);
    let best: { notes: number[]; figs: Figure[] } = { notes: [], figs: [] };
    let bestCost = Infinity;
    let bestFlow: Flow | null = null;
    for (const cell of cells) {
      const n = k - cell.notes.length;
      const dest = cell.notes[0] ?? t;
      const flows: Flow[] = n ? flowsFor(x.chord, o.devices).filter((f) => n >= MIN_NOTES[f]) : ['scale'];
      for (const flow of flows) {
        for (const dir of [1, -1] as Dir[]) {
          for (const turn of n >= 4 && flow !== 'digital' && flow !== 'fourths' && flow !== 'pivot' ? [n, Math.ceil(n / 2)] : [n]) {
            const f = n ? flowNotes(flow, prev, n, dir, turn, x) : [];
            const line = [prev, ...f, ...cell.notes, t];
            const leap = Math.abs(dest - (f.length ? f[f.length - 1] : prev));
            let cost = (leap === 0 ? 3 : Math.abs(leap - 2) * 0.6) + Math.max(0, leap - 5) * 1.5;
            for (let i = 1; i < line.length; i++) {
              if (line[i] === line[i - 1]) cost += 3;
              cost += outOf(line[i]) * 2;
            }
            if (n && flow === 'scale' && flows.length > 1) cost += 1; // the glue: devices first, where they fit
            if (n && flow === lastFlow) cost += 0.8; // variety
            if (cell.fig) cost += -0.6 + 1.6 * strengthCost(o.mix[FIGURE_DEVICE[cell.fig]!]); // lean into the cells, as strongly as asked
            if (n && flow !== 'scale') cost += 1.5 * strengthCost(o.mix[flow]);
            cost += random() * 1.6;
            if (cost < bestCost) {
              bestCost = cost;
              best = { notes: [...f, ...cell.notes], figs: [...f.map((): Figure => flow), ...cell.notes.map((): Figure => cell.fig!)] };
              bestFlow = n ? flow : null;
            }
          }
        }
      }
    }
    if (bestFlow) lastFlow = bestFlow;
    return best;
  };

  let cursor = 0;
  while (cursor < E - 4) {
    const pickup = pick([0, 1, 1, 2, 3]);
    const start = out.length;
    const first = at.find((a) => a >= cursor + pickup && a <= E - 4);
    if (first === undefined) break;
    const want = first + 2 * pick(st.phrase);
    const end = at.find((a) => a >= want && a <= E - 2) ?? [...at].reverse().find((a) => a <= E - 2 && a > first);
    if (end === undefined || end - first < 4) break;
    let last = end;
    // the targets: every chord change and bar line in the phrase, and more so no gap is longer than a bar
    const ts = at.filter((a) => a > first && a < end && change.has(a));
    const points = [first, ...ts, last].filter((a, i, xs) => i === 0 || a > xs[i - 1]);
    for (let i = 1; i < points.length; i++) {
      if (points[i] - points[i - 1] > 8) {
        const mid = at.find((a) => a > points[i - 1] && a < points[i]);
        if (mid !== undefined) points.splice(i, 0, mid);
      }
    }
    last = points[points.length - 1];
    // the phrase's shape: an arch (now and then upside down)
    const amp = 5 + random() * 8;
    const sign = random() < 0.75 ? 1 : -1;
    const base = centre - 2 + Math.round((random() - 0.5) * 10);
    const goal = (e: number) => base + sign * amp * Math.sin((Math.PI * (e - first)) / Math.max(1, last - first));

    // pickup into the first target: an approach cell of that length, or scale steps falling into it
    let t = target(first, cur, goal(first));
    if (pickup > 0) {
      const cell = approachesInto(t, scaleAt(first), o.devices).filter((c) => c.notes.length === pickup);
      const c = cell.length ? pick(cell) : null;
      const notes = c ? c.notes : Array.from({ length: pickup }, (_, i) => scaleOffset(t, pickup - i, scaleAt(first)));
      group++;
      notes.forEach((m, i) => push(first - pickup + i, m, c ? c.fig : 'pickup'));
    }
    group++;
    push(first, t, 'target');
    cur = t;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const next = target(b, cur, goal(b));
      const f = fill(a, cur, next, b - a - 1);
      let prevFig: Figure | null = null;
      f.notes.forEach((m, j) => {
        if (f.figs[j] !== prevFig) group++;
        prevFig = f.figs[j];
        push(a + 1 + j, m, f.figs[j]);
      });
      group++;
      push(b, next, 'target');
      cur = next;
      t = next;
    }
    // hold the last note (or end short and accented: "doo-BOP"), then rest
    const hold = Math.min(random() < st.bop ? 1 : pick([2, 3, 4, 4]), E - last);
    out[out.length - 1].len = hold / 2;
    out[out.length - 1].end = true;
    out.push(...shape(out.splice(start), o, random));
    cursor = last + hold + pick(st.rest);
  }
  return out;
}

/** An approach cell's note, or a pivot's: kept whole by the rhythm devices and octave leaps, or it wouldn't be heard as one. */
const isCell = (n: SoloNote) => /^(enc|chr|dbl)-/.test(n.fig) || n.fig === 'pivot';
/** A note a rhythm device may take out or move: a flow figure's, not a target, an approach cell or a pivot. */
const isFlow = (n: SoloNote) => n.fig !== 'target' && !isCell(n);

/**
 * The rhythm devices on one phrase of straight eighths (its last note held), each as often as its strength asks. Space: the last note anticipated on the
 * "and" before it (taking the flow note there), a breath of a beat after a target in a long line, a target held as a
 * quarter note. Triplets: a beat of two eighths becomes three, the middle note a turn around the first or a passing
 * note to the second. Grace notes: a half step below, crushed into a note on the beat. Approach cells are left alone,
 * so every one still leads straight into its target.
 */
function shape(ph: SoloNote[], o: Resolved, random: () => number): SoloNote[] {
  const on = (d: Device) => o.mix[d] > 0;
  const mx = o.mix;
  const chance = (p: number) => p > 0 && random() < p;
  const whole = (b: number) => Math.abs(b - Math.round(b)) < 1e-9;
  if (on('space')) {
    // the last note anticipated on the "and": it (with any approach cell into it) comes half a beat early, in place of
    // the flow note before
    const last = ph[ph.length - 1];
    let c = ph.length - 2;
    while (c > 0 && isCell(ph[c])) c--;
    const run = ph.slice(c + 1);
    const contiguous = run.every((n, k) => k === 0 ? n.beat === ph[c].beat + 0.5 : n.beat === run[k - 1].beat + 0.5);
    if (ph.length > 5 && c > 0 && whole(last.beat) && isFlow(ph[c]) && ph[c].len === 0.5 && contiguous && chance(0.7 * mx.space)) {
      ph.splice(c, 1);
      last.at = last.beat;
      for (const n of run) n.beat -= 0.5;
      last.len += 0.5;
    }
    // a breath: a beat's rest after a target in the middle of a long line
    if (ph.length >= 12 && chance(0.4 * mx.space)) {
      const i = ph.findIndex((n, k) => k >= 4 && k < ph.length - 6 && n.fig === 'target' && whole(n.beat)
        && isFlow(ph[k + 1]) && isFlow(ph[k + 2]) && ph[k + 1].beat === n.beat + 0.5 && ph[k + 2].beat === n.beat + 1);
      if (i >= 0) ph.splice(i + 1, 2);
    }
    // quarter notes: a target held through its beat
    for (let k = 1; k < ph.length - 2; k++) {
      const n = ph[k], m = ph[k + 1];
      if (n.fig === 'target' && whole(n.beat) && n.len === 0.5 && isFlow(m) && m.beat === n.beat + 0.5 && ph[k + 2].beat === n.beat + 1 && chance(0.25 * mx.space)) {
        ph.splice(k + 1, 1);
        n.len = 1;
      }
    }
  }
  if (on('syncopation')) syncopate(ph, o, random);
  if (on('triplets')) {
    let group = Math.max(...ph.map((n) => n.group)) * 1000 + 1; // its own figure (counts on from this phrase's groups)
    for (let k = 0; k < ph.length - 2; k++) {
      const n = ph[k], m = ph[k + 1];
      if (!whole(n.beat) || n.len !== 0.5 || m.beat !== n.beat + 0.5 || m.len !== 0.5 || isCell(n) || !isFlow(m) || m.midi === n.midi) continue;
      if (ph[k + 2].beat !== n.beat + 1 || !chance(0.35 * mx.triplets)) continue;
      const pcs = o.scales[o.chart.segAt(n.beat).index]?.pcs ?? o.chart.segAt(n.beat).chord.tonePcs;
      const dir: Dir = m.midi > n.midi ? 1 : -1;
      let x: number;
      if (Math.abs(m.midi - n.midi) >= 3) {
        x = scaleStep(n.midi, dir, pcs); // a passing note on the way
        if ((x - m.midi) * dir >= 0) x = n.midi + dir;
      } else {
        x = scaleStep(n.midi, -dir as Dir, pcs); // a turn: away, then on
      }
      n.len = 1 / 3;
      m.beat = n.beat + 2 / 3;
      m.len = 1 / 3;
      ph.splice(k + 1, 0, { beat: n.beat + 1 / 3, len: 1 / 3, midi: x, fig: 'triplet', group: group++ });
      k += 2;
    }
  }
  if (on('displace')) displace(ph, o, rng(o.seed * 3301 + Math.round(ph[0].beat * 6) * 61 + 7)); // its own dice: the line stays the same
  if (on('grace')) {
    for (let k = 1; k < ph.length; k++) {
      const n = ph[k], p = ph[k - 1];
      const g = n.midi - 1;
      if (!whole(n.beat) || isCell(n) || n.len < 0.5 || p.beat > n.beat - 0.5 || p.midi === g || p.midi === n.midi) continue;
      if (g < o.lo - 2 || !chance(0.4 * mx.grace)) continue;
      n.grace = g;
    }
  }
  return ph;
}

/**
 * Octave displacement, as often as its strength asks: a note (or two in a row) inside a stepwise stretch of a flow
 * figure moves an octave, so the line leaps a 7th or 9th out and back. It's aimed: the note that leaps is a chord tone
 * or the 9th, so the leap lands on the harmony, and it goes towards the middle of the range. Targets, approach cells,
 * triplets and the phrase's last note stay put, so the line still lands where it was going.
 */
function displace(ph: SoloNote[], o: Resolved, random: () => number): void {
  const p = 0.3 * o.mix.displace;
  const centre = (o.lo + o.hi) / 2;
  const free = (n: SoloNote | undefined) => !!n && isFlow(n) && n.fig !== 'triplet' && !n.end && n.leap === undefined;
  const near = (a: number, b: number) => Math.abs(a - b) <= 4;
  const harmonic = (n: SoloNote) => {
    const seg = o.chart.segAt(noteChordBeat(n));
    const pcs = o.scales[seg.index]?.pcs ?? seg.chord.tonePcs;
    return [...seg.chord.tonePcs, ...(pcs.length > 1 ? [pcs[1]] : [])].includes(mod(n.midi, 12));
  };
  for (let k = 1; k < ph.length - 1; k++) {
    const a = ph[k - 1], n = ph[k];
    if (!free(n) || a.leap !== undefined || ph[k - 2]?.leap !== undefined || !harmonic(n) || !near(a.midi, n.midi)) continue;
    if (ph[k + 1].fig === 'triplet' || a.fig === 'triplet' || random() >= p) continue;
    // one note, or two in a row (a fragment of the line an octave away), if the next is also free and a step on
    const two = free(ph[k + 1]) && near(n.midi, ph[k + 1].midi) && ph[k + 2] !== undefined && ph[k + 2].fig !== 'triplet' && random() < 0.4;
    const span = two ? [n, ph[k + 1]] : [n];
    const after = ph[k + span.length];
    if (!near(span[span.length - 1].midi, after.midi)) continue; // it must carry on by step from where it was
    const dirs: (1 | -1)[] = n.midi < centre ? [1, -1] : [-1, 1];
    const d = dirs.find((x) => span.every((m) => m.midi + 12 * x >= o.lo && m.midi + 12 * x <= o.hi)
      && a.midi !== span[0].midi + 12 * x && after.midi !== span[span.length - 1].midi + 12 * x);
    if (d === undefined) continue;
    for (const m of span) {
      m.midi += 12 * d;
      m.leap = d;
      if (m.grace !== undefined) m.grace += 12 * d;
    }
    k += span.length;
  }
}

/**
 * Bars of rhythm (4/4, eighths 0-7 that are struck): long notes on the "and", a dotted quarter, the beat skipped. A
 * note that isn't struck is let go into the one before (held over), unless it's a target, part of an approach cell,
 * or the phrase's last: those keep their place, whatever the rhythm.
 */
export const RHYTHM_CELLS: number[][] = [
  [0, 3, 4, 5, 6, 7], // dotted quarter, then eighths
  [0, 1, 3, 5, 6, 7], // the "and" of 1 held over 2, the "and" of 2 over 3
  [0, 2, 3, 5, 7], // Charleston-like: the "and" of 2 and of 3 long
  [0, 1, 2, 3, 5], // run, then the "and" of 3 held into the next bar
  [1, 3, 5, 7], // every "and": each held over the beat
  [0, 3, 5, 6], // sparse: dotted quarter, the "and" of 2, 4
  [0, 1, 2, 4, 5, 7], // a quarter on 2, the "and" of 4 pushed
];

/** Syncopation: some of a phrase's bars take a rhythm cell (and often the next bar the same one, as a motif). */
function syncopate(ph: SoloNote[], o: Resolved, random: () => number): void {
  const s = o.mix.syncopation;
  const bars = new Map<number, number>(); // bar start -> cell
  let prev: number | null = null;
  const firstBar = o.chart.barAt(ph[0].beat);
  const lastBeat = ph[ph.length - 1].beat;
  for (let b = ph[0].beat - firstBar.beatInBar; b <= lastBeat; ) {
    const { bar } = o.chart.barAt(b);
    if (bar.beats === 4) {
      if (prev !== null && random() < 0.5) bars.set(b, prev); // the motif again
      else if (random() < 0.6 * s) { prev = Math.floor(random() * RHYTHM_CELLS.length); bars.set(b, prev); } else prev = null;
    }
    b += bar.beats;
  }
  for (const [start, cell] of bars) {
    const inBar = ph.filter((n) => n.beat >= start - 1e-9 && n.beat < start + 4 - 1e-9);
    if (inBar.some((n) => Math.abs(n.beat * 2 - Math.round(n.beat * 2)) > 1e-6)) continue; // triplets already: leave it
    for (const n of inBar) {
      const e = Math.round((n.beat - start) * 2);
      if (RHYTHM_CELLS[cell].includes(e) || !isFlow(n) || n.end || n === ph[0]) continue;
      const i = ph.indexOf(n);
      const before = ph[i - 1];
      if (ph[i + 1]?.midi === before.midi) continue; // it would leave the same note twice
      if (Math.abs(before.beat + before.len - n.beat) < 1e-9) before.len += n.len; // held over
      ph.splice(i, 1);
    }
  }
}

/** A solo over a chart, made chorus by chorus as it's asked for (each chorus leads on from the last). */
export function createSolo(opts: SoloOptions): Solo {
  const o = resolve(opts);
  const T = o.chart.totalBeats;
  const made: SoloNote[][] = []; // chart-local
  const starts: number[] = [0];
  const ensure = (k: number) => {
    while (made.length <= k) {
      const j = made.length;
      let notes: SoloNote[];
      if (j > 0 && !o.fresh) notes = made[0];
      else {
        const prev = j > 0 ? made[j - 1][made[j - 1].length - 1]?.midi ?? null : null;
        const groupBase = j > 0 ? (made[j - 1][made[j - 1].length - 1]?.group ?? 0) + 1 : 0;
        notes = chorusNotes(o, rng(o.seed * 7919 + j * 104729 + 1), prev, groupBase);
      }
      made.push(notes);
      starts.push(starts[j] + notes.length);
    }
  };
  const at = (k: number, n: SoloNote): SoloNote => ({ ...n, beat: n.beat + k * T });
  const firstOf = (k: number) => { ensure(k); return starts[k]; };
  let lastK = 0; // notes are mostly asked for in order: start looking where the last one was
  return {
    chorus: (k) => { ensure(k); return made[k].map((n) => at(k, n)); },
    firstOf,
    note(s) {
      ensure(0);
      if (!made[0].length) throw new Error('This chart is too short for a solo');
      let k = s >= starts[lastK] ? lastK : 0;
      while (firstOf(k + 1) <= s) k++;
      lastK = k;
      return at(k, made[k][s - starts[k]]);
    },
    indexAt(beat) {
      const k = Math.max(0, Math.floor(beat / T));
      ensure(k);
      const local = made[k];
      let i = -1;
      for (let j = 0; j < local.length; j++) if (local[j].beat + k * T <= beat + 1e-9) i = j;
      if (i >= 0) return starts[k] + i;
      // before this chorus's first note: the last note of an earlier chorus
      for (let j = k - 1; j >= 0; j--) if (made[j].length) return starts[j] + made[j].length - 1;
      return -1;
    },
    totalBeats: T,
  };
}

/** A `Solo` over ready-made choruses (chart-local notes); past the last chorus it starts again from the first. */
export function soloFromChoruses(made: readonly SoloNote[][], totalBeats: number): Solo {
  if (!made.length) throw new Error('A ready-made solo needs at least one chorus');
  const T = totalBeats;
  const local = (k: number) => made[k % made.length];
  const starts: number[] = [0];
  const firstOf = (k: number) => {
    while (starts.length <= k) starts.push(starts[starts.length - 1] + local(starts.length - 1).length);
    return starts[k];
  };
  const at = (k: number, n: SoloNote): SoloNote => ({ ...n, beat: n.beat + k * T });
  return {
    chorus: (k) => local(k).map((n) => at(k, n)),
    firstOf,
    note(s) {
      if (!made.some((c) => c.length)) throw new Error('This solo has no notes');
      let k = 0;
      while (firstOf(k + 1) <= s) k++;
      return at(k, local(k)[s - firstOf(k)]);
    },
    indexAt(beat) {
      const k = Math.max(0, Math.floor(beat / T));
      const notes = local(k);
      let i = -1;
      for (let j = 0; j < notes.length; j++) if (notes[j].beat + k * T <= beat + 1e-9) i = j;
      if (i >= 0) return firstOf(k) + i;
      for (let j = k - 1; j >= 0; j--) if (local(j).length) return firstOf(j) + local(j).length - 1;
      return -1;
    },
    totalBeats: T,
  };
}
