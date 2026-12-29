// The solo on a staff: bars of core/notation drawn with VexFlow (its Bravura build: the music font is inside, so it
// works offline), loaded the first time a score is wanted. Lines of bars on a paper panel, chord symbols above, beams
// per beat, triplets bracketed, ties (across a line break too), grace notes slashed. Each note's SVG carries its solo
// index (`n<index>`), so the note being played and the ones played can be lit.
import { beatGroups, type NotationBar, type Pitch, type WordSpan } from '../core/notation';
import type { GrandStaff, StaffPart } from '../core/grandStaff';
import { pretty } from './format';
import { wordInk } from './wordInk';

type VF = typeof import('vexflow/bravura');
let vfLoad: Promise<VF> | null = null;
/** VexFlow and its fonts, loaded once. */
export function loadVexFlow(): Promise<VF> {
  vfLoad ??= import('vexflow/bravura').then(async (m) => {
    try { await Promise.race([document.fonts.load('30px Bravura'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* drawn anyway */ }
    return m;
  });
  return vfLoad;
}

const keyOf = (p: Pick<Pitch, 'letter' | 'acc' | 'octave'>) => `${p.letter}${p.acc}/${p.octave}`;

export interface ScoreLayout {
  /** Bars per line. */
  perLine: number;
  /** The key signature ("Bb", "Cm"; undefined: none). */
  key?: string;
  /** The jazz words to bracket under the staff (none: no room kept for them). */
  words?: readonly WordSpan[];
  /** Each word's full name, for its hover. */
  wordName?: (word: string) => string;
  /** The width to draw at (none: the element's own). */
  width?: number;
  /** The clef (default treble; a bass line: bass). */
  clef?: 'treble' | 'bass';
  /** Tab instead of the staff: a line per string (open strings lowest first, sounding MIDI), each note's string and
   *  fret by its solo index (none: not on the neck, left out). Same rhythm, stems down under it; no key signature. */
  tab?: { strings: readonly number[]; at: (idx: number) => { string: number; fret: number } | null | undefined };
  /** A grand staff: these bars (bar for bar with the main ones) on a bass-clef staff under the treble, braced, aligned. */
  lower?: readonly NotationBar[];
  /** Drawn a line at a time beside another score (a staff over its tab): the room before the first bar's notes, so both
   *  line up (none: the clef's and key's own); no chord symbols (the other has them); the meter of the bar before (none:
   *  the first bar shows its time signature). */
  head?: number;
  noChords?: boolean;
  meterBefore?: number;
}

/** The room from a grand staff's treble staff to its bass staff (top line to top line). */
const GRAND_GAP = 100;
/** The room a grand staff's brace takes left of its staves. */
const BRACE = 14;

/** Room each bar's notes need, roughly (the first bar and a change of meter keep room for the time signature). */
function barNeeds(bars: readonly NotationBar[]): number[] {
  return bars.map((bar, b) => (b === 0 || bar.beats !== bars[b - 1].beats ? 24 : 0) + 16 + bar.pieces.reduce((a, p) =>
    a + ({ w: 30, h: 26, q: 22, '8': 17, '16': 14 } as const)[p.dur] + (p.pitch?.show ? 8 : 0) + (p.grace ? 14 : 0) + (p.dots ? 4 : 0), 0));
}

export const headRoom = (key?: string) => 34 + (key ? 9 * keyAccCount(key) : 0);

/** The width `bars` read well at, `perLine` to a line: the busiest line's notes with room to breathe. */
export function scoreWidth(bars: readonly NotationBar[], perLine: number, key?: string, lower?: readonly NotationBar[]): number {
  const need = barNeeds(bars);
  if (lower) barNeeds(lower).forEach((w, b) => { need[b] = Math.max(need[b] ?? 0, w); });
  let most = 0;
  for (let i = 0; i < bars.length; i += perLine) most = Math.max(most, need.slice(i, i + perLine).reduce((a, w) => a + w, 0));
  return Math.ceil(headRoom(key || undefined) + most * 1.45 + 12);
}

/** Draw `bars` into `el` (emptied first), `perLine` to a line. Returns the height used. */
export function drawScore(vf: VF, el: HTMLElement, bars: readonly NotationBar[], o: ScoreLayout): number {
  const { Renderer, Stave, StaveNote, Voice, Formatter, Beam, Tuplet, StaveTie, Accidental, GraceNote, GraceNoteGroup, Dot, TabStave, TabNote, GhostNote, StaveConnector } = vf;
  const tab = o.tab;
  el.innerHTML = '';
  const width = Math.max(240, o.width ?? el.clientWidth);
  const lines = Math.ceil(bars.length / o.perLine);
  // each line: a lane for the chord symbols, then the staff with its own room above for high notes, beams and triplets
  // tab: stems hang under the strings, so a line keeps room below them
  const lower = tab ? undefined : o.lower;
  const CHORD_LANE = 30, LINE_H = (o.words ? 136 : 120) + CHORD_LANE + (tab ? 26 : 0) + (lower ? GRAND_GAP : 0), TOP = 8;
  const height = TOP + lines * LINE_H;
  const renderer = new Renderer(el as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(width, height);
  if (o.width === undefined) el.style.removeProperty('width'); // VexFlow sizes the container too: without a set width it's the card's, so it can shrink
  const ctx = renderer.getContext();
  const vfKey = tab ? undefined : o.key || undefined;
  if (tab) ctx.setBackgroundFillStyle('#f7f4ec'); // a fret number clears the string line under it in the paper's colour
  const clef = o.clef ?? 'treble';

  type AnyNote = InstanceType<typeof StaveNote> | InstanceType<typeof TabNote> | InstanceType<typeof GhostNote>;
  type Drawn = { note: AnyNote; tie: boolean; line: number; keys: number };
  let prev: Drawn | null = null, prevLow: Drawn | null = null;
  let lastMeter = o.meterBefore ? `${o.meterBefore}/4` : '';
  const ties: InstanceType<typeof StaveTie>[] = [];
  const chordMarks: { x: number; y: number; sym: string; line: number }[] = [];
  /** Each solo note's drawn pieces, and each line's staff ends. */
  const drawnOf = new Map<number, { note: AnyNote; line: number }[]>();
  const lineEnds = new Map<number, [number, number, number]>(); // [first note x, last x, the staff's bottom line y]
  // each bar as wide as its notes need, the line filled; the first bar of a line wider by its clef and key, a bar
  // that changes the meter by its time signature
  const head = o.head ?? headRoom(vfKey);
  const need = barNeeds(bars);
  if (o.lower) barNeeds(o.lower).forEach((w, b) => { need[b] = Math.max(need[b] ?? 0, w); });
  const xs: number[] = [], ws: number[] = [];
  for (let l = 0; l * o.perLine < bars.length; l++) {
    const ks = bars.map((_, b) => b).filter((b) => Math.floor(b / o.perLine) === l);
    const total = ks.reduce((a, b) => a + need[b], 0), room = width - 2 - head - (lower ? BRACE : 0);
    // as needed, but never less than half an even share
    const even = room / o.perLine;
    const raw = ks.map((b) => Math.max(even * 0.5, (need[b] / total) * room * (ks.length / o.perLine)));
    const scale = (room * (ks.length / o.perLine)) / raw.reduce((a, w) => a + w, 0);
    let x = lower ? 1 + BRACE : 1; // a grand staff's brace before its first bar
    ks.forEach((b, j) => { const w = raw[j] * scale + (j === 0 ? head : 0); xs[b] = x; ws[b] = w; x += w; });
  }
  bars.forEach((bar, b) => {
    const line = Math.floor(b / o.perLine), col = b % o.perLine;
    const meter = `${bar.beats}/4`;
    const lead = col === 0;
    const stave = tab ? new TabStave(xs[b], TOP + line * LINE_H + CHORD_LANE, ws[b], { numLines: tab.strings.length })
      : new Stave(xs[b], TOP + line * LINE_H + CHORD_LANE, ws[b]);
    if (lead && tab) (stave as InstanceType<typeof TabStave>).addTabGlyph();
    else if (lead) { stave.addClef(clef); if (vfKey) stave.addKeySignature(vfKey); }
    // (tab: no time signature; the stems give the rhythm, and a staff's numerals don't fit four strings)
    const newMeter = meter !== lastMeter;
    if (newMeter) { if (!tab) stave.addTimeSignature(meter); lastMeter = meter; }
    const low = lower?.[b];
    const lowStave = low ? new Stave(xs[b], TOP + line * LINE_H + CHORD_LANE + GRAND_GAP, ws[b]) : null;
    if (lowStave) {
      if (lead) { lowStave.addClef('bass'); if (vfKey) lowStave.addKeySignature(vfKey); }
      if (newMeter) lowStave.addTimeSignature(meter);
      const sx = Math.max(stave.getNoteStartX(), lowStave.getNoteStartX()); // both staves' notes start together
      stave.setNoteStartX(sx); lowStave.setNoteStartX(sx);
      lowStave.setContext(ctx).draw();
      const join = (type: Parameters<InstanceType<typeof StaveConnector>['setType']>[0]) => new StaveConnector(stave, lowStave).setType(type).setContext(ctx).draw();
      if (lead) { join(StaveConnector.type.BRACE); join(StaveConnector.type.SINGLE_LEFT); }
      join(StaveConnector.type.SINGLE_RIGHT);
    }
    stave.setContext(ctx).draw();
    // a bar opening with a grace note (and its accidentals) needs room before its first note
    const p0 = bar.pieces[0];
    if (p0?.grace && !tab) stave.setNoteStartX(stave.getNoteStartX() + 10 + (p0.grace.show ? 8 : 0) + (p0.pitch?.show ? 4 : 0));

    const makeNotes = (bar: NotationBar, clef: 'treble' | 'bass') => bar.pieces.map((p, k): AnyNote => {
      if (tab) {
        // a fret number on its string; a tied-on piece in brackets; a rest (or a note off the neck) takes its time unseen
        const at = p.rest ? null : tab.at(p.idx);
        if (!at) return new GhostNote({ duration: p.dur, dots: p.dots });
        const held = k > 0 ? bar.pieces[k - 1] : undefined;
        const fret = held && !held.rest && held.tie && held.idx === p.idx ? `(${at.fret})` : String(at.fret);
        const n = new TabNote({ positions: [{ str: tab.strings.length - at.string, fret }], duration: p.dur, dots: p.dots, stemDirection: -1 }, true);
        if (p.dots) Dot.buildAndAttach([n], { all: true });
        if (p.idx >= 0) n.addClass(`n${p.idx}`);
        return n;
      }
      const n = new StaveNote({
        keys: p.rest ? [clef === 'bass' ? 'd/3' : 'b/4'] : [p.pitch!, ...(p.more ?? [])].map(keyOf), // a chord: lowest first
        duration: p.dur + (p.rest ? 'r' : ''), clef,
        dots: p.dots,
        ...(p.rest && p.dur === 'w' && { alignCenter: true }),
      });
      if (p.dots) Dot.buildAndAttach([n], { all: true });
      if (p.pitch?.show) n.addModifier(new Accidental(p.pitch.show), 0);
      p.more?.forEach((m, j) => { if (m.show) n.addModifier(new Accidental(m.show), j + 1); });
      if (p.grace) {
        const g = new GraceNote({ keys: [keyOf(p.grace)], duration: '8', slash: true, clef });
        if (p.grace.show) g.addModifier(new Accidental(p.grace.show), 0);
        n.addModifier(new GraceNoteGroup([g], false).beamNotes(), 0);
      }
      if (p.idx >= 0) n.addClass(`n${p.idx}`);
      if (p.carried) n.addClass('carried');
      return n;
    });
    const notes = makeNotes(bar, clef);
    const voice = new Voice({ numBeats: bar.beats, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables(notes);
    const lowNotes = low ? makeNotes(low, 'bass') : null;
    const lowVoice = lowNotes ? new Voice({ numBeats: low!.beats, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables(lowNotes) : null;
    // tuplets: each triplet beat; beams: eighths across a group (4/4: four to a half bar), or beat by beat in a group
    // with sixteenths or triplets; a rest or a longer note breaks a beam
    const beams: InstanceType<typeof Beam>[] = [];
    const tuplets: InstanceType<typeof Tuplet>[] = [];
    const decorate = (bar: NotationBar, notes: AnyNote[]) => {
    const byBeat = new Map<number, number[]>();
    bar.pieces.forEach((p, k) => { const l = byBeat.get(p.beat) ?? []; l.push(k); byBeat.set(p.beat, l); });
    for (const ks of byBeat.values()) {
      const trip = ks.filter((k) => bar.pieces[k].triplet);
      if (trip.length) tuplets.push(new Tuplet(trip.map((k) => notes[k]), { numNotes: 3, notesOccupied: 2, bracketed: trip.some((k) => bar.pieces[k].rest || bar.pieces[k].dur === 'q') }));
    }
    const beam = (ks: number[]) => {
      let run: number[] = [];
      const flush = () => { if (run.length >= 2) beams.push(new Beam(run.map((k) => notes[k]))); run = []; };
      for (const k of ks) {
        const p = bar.pieces[k];
        if (!p.rest && (p.dur === '8' || p.dur === '16') && !(notes[k] instanceof GhostNote)) run.push(k); else flush();
      }
      flush();
    };
    let g0 = 0;
    for (const g1 of beatGroups(bar.beats)) {
      const ks = bar.pieces.map((_, k) => k).filter((k) => bar.pieces[k].at >= g0 - 1e-6 && bar.pieces[k].at < g1 - 1e-6);
      const plain = ks.every((k) => !bar.pieces[k].triplet && bar.pieces[k].dur !== '16' && !(bar.pieces[k].dur === '8' && bar.pieces[k].dots));
      if (plain) beam(ks);
      else for (let b = g0; b < g1; b++) beam(ks.filter((k) => bar.pieces[k].beat === b));
      g0 = g1;
    }
    };
    decorate(bar, notes);
    if (low && lowNotes) decorate(low, lowNotes);
    if (lowVoice && lowStave) {
      voice.setStave(stave); lowVoice.setStave(lowStave);
      new Formatter().joinVoices([voice]).joinVoices([lowVoice]).formatToStave([voice, lowVoice], stave);
      lowVoice.draw(ctx, lowStave);
    } else new Formatter().joinVoices([voice]).formatToStave([voice], stave);
    voice.draw(ctx, stave);
    for (const bm of beams) bm.setContext(ctx).draw();
    for (const t of tuplets) t.setContext(ctx).draw();
    bar.pieces.forEach((p, k) => { if (p.idx >= 0) { const l = drawnOf.get(p.idx) ?? []; l.push({ note: notes[k], line }); drawnOf.set(p.idx, l); } });
    // chord symbols: a row of their own above the staff, at the note (or rest) the chord starts on
    if (!o.noChords) bar.pieces.forEach((p, k) => { if (p.chord) chordMarks.push({ x: headX(notes[k])[0], y: stave.getYForLine(0) - CHORD_RISE, sym: pretty(p.chord), line }); });
    const ends = lineEnds.get(line);
    lineEnds.set(line, [ends ? ends[0] : stave.getNoteStartX(), stave.getX() + stave.getWidth() - 4, tab ? stave.getYForLine(tab.strings.length - 1) + 30 : stave.getYForLine(4)]);
    // ties: into the next note, across a bar line or a line break
    const tie = (bar: NotationBar, notes: AnyNote[], prev: Drawn | null): Drawn | null => {
      bar.pieces.forEach((p, k) => {
        if (p.rest || tab) { prev = null; return; } // tab: a tied-on piece's fret in brackets, no arc
        const cur: Drawn = { note: notes[k] as InstanceType<typeof StaveNote>, tie: p.tie, line, keys: 1 + (p.more?.length ?? 0) };
        const pv = prev as Drawn | null;
        if (pv && pv.tie) {
          const ix = [...Array(Math.min(pv.keys, cur.keys)).keys()]; // a chord: every note tied
          if (pv.line === line) ties.push(new StaveTie({ firstNote: pv.note, lastNote: cur.note, firstIndexes: ix, lastIndexes: ix }));
          else {
            ties.push(new StaveTie({ firstNote: pv.note, lastNote: null, firstIndexes: ix, lastIndexes: ix }));
            ties.push(new StaveTie({ firstNote: null, lastNote: cur.note, firstIndexes: ix, lastIndexes: ix }));
          }
        }
        prev = cur;
      });
      return prev;
    };
    prev = tie(bar, notes, prev);
    if (low && lowNotes) prevLow = tie(low, lowNotes, prevLow);
  });
  for (const t of ties) t.setContext(ctx).draw();
  drawChords(el, chordMarks, (l) => TOP + l * LINE_H, LINE_H);
  if (o.words) drawWords(el, o.words, drawnOf, lineEnds, o.wordName);
  return height;
}

/** How far above the staff's top line the chord symbols sit (their baseline): clear of notes and triplet brackets. */
const CHORD_RISE = 30;

/**
 * The chord symbols as a lead sheet has them: one row above the staff, bold, each at the note its chord starts on; one
 * that would run into the one before moves right. A paper-coloured halo keeps them clear of anything under them.
 */
function drawChords(el: HTMLElement, marks: readonly { x: number; y: number; sym: string; line: number }[], lineTop: (l: number) => number, lineH: number): void {
  const svg = el.querySelector('svg');
  if (!svg) return;
  const NS = 'http://www.w3.org/2000/svg';
  // each line's row sits above the highest note, stem, beam or triplet bracket on it (never above the line's own space)
  const top = new Map<number, number>();
  for (const g of svg.querySelectorAll<SVGGraphicsElement>('.vf-stavenote, .vf-tabnote, .vf-beam, .vf-tuplet, .vf-stavetie')) {
    let b: DOMRect;
    try { b = g.getBBox(); } catch { continue; }
    if (!b.width && !b.height) continue; // not laid out (hidden): the fixed row
    const l = Math.floor((b.y + b.height / 2 - lineTop(0)) / lineH);
    top.set(l, Math.min(top.get(l) ?? Infinity, b.y));
  }
  const rowOf = (m: { y: number; line: number }) => Math.max(lineTop(m.line) + 16, Math.min(m.y, (top.get(m.line) ?? Infinity) - 6));
  let lastLine = -1, right = -Infinity;
  for (const m of marks) {
    if (m.line !== lastLine) { lastLine = m.line; right = -Infinity; }
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('class', 'chord-sym');
    t.setAttribute('x', String(Math.max(m.x - 2, right + 8)));
    t.setAttribute('y', String(rowOf(m)));
    t.textContent = m.sym;
    svg.appendChild(t);
    let w = m.sym.length * 8.5;
    try { w = t.getComputedTextLength() || w; } catch { /* not laid out (hidden): the estimate */ }
    right = Number(t.getAttribute('x')) + w;
  }
}

/** Somewhere a word's notes were drawn: VexFlow's note, and the line it's on. */
type DrawnNote = { note: HeadNote & { getYs(): number[] }; line: number };
type HeadNote = { getNoteHeadBeginX?(): number; getNoteHeadEndX?(): number; getAbsoluteX(): number };
/** Where a note's head (or a tab note's fret number, centred on its x) starts and ends. */
const headX = (n: HeadNote): [number, number] => n.getNoteHeadBeginX && n.getNoteHeadEndX
  ? [n.getNoteHeadBeginX(), n.getNoteHeadEndX()] : [n.getAbsoluteX() - 5, n.getAbsoluteX() + 5];

/**
 * The words on the score: each a band of its colour behind its notes (from the first head to the last, as high and
 * low as they go), so the notes it names read as one; an approach's target red; and a labelled tag of the same
 * colour under the staff, tied to its band by a dotted line. A word over a line break: a band on each line, open at
 * the break, the tag on the first. Drawn straight into the SVG, a hover naming the word.
 */
function drawWords(el: HTMLElement, words: readonly WordSpan[], drawnOf: Map<number, DrawnNote[]>,
  lineEnds: Map<number, [number, number, number]>, wordName?: (w: string) => string): void {
  const svg = el.querySelector('svg');
  if (!svg) return;
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag: string, at: Record<string, string | number>) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v));
    return e;
  };
  const titled = (e: SVGElement, text: string) => { const t = make('title', {}); t.textContent = text; e.appendChild(t); return e; };
  const width = Number(svg.getAttribute('width')) || el.clientWidth;
  // the bands go behind everything (the staff lines and notes draw over them, as a highlighter would)
  const back = make('g', { class: 'word-bands' });
  svg.insertBefore(back, svg.firstChild);
  const rows = new Map<number, number[]>(); // per line: each tag row's right edge
  for (const w of words) {
    const ink = wordInk(w.word), name = wordName?.(w.word) ?? w.label;
    const approach = w.target ?? (w.word === 'enclosure' || w.word === 'chromatic');
    const byLine = new Map<number, DrawnNote[]>();
    for (let i = w.first; i <= w.last; i++) for (const d of drawnOf.get(i) ?? []) { const l = byLine.get(d.line) ?? []; l.push(d); byLine.set(d.line, l); }
    const lines = [...byLine.keys()].sort((x, y) => x - y);
    lines.forEach((line, j) => {
      const ds = byLine.get(line)!;
      const ends = lineEnds.get(line)!;
      const openL = j > 0, openR = j < lines.length - 1;
      const x0 = openL ? ends[0] - 6 : headX(ds[0].note)[0] - 5;
      const x1 = openR ? ends[1] + 2 : headX(ds[ds.length - 1].note)[1] + 5;
      const ys = ds.flatMap((d) => d.note.getYs());
      const y0 = Math.min(...ys) - 8, y1 = Math.max(...ys) + 8;
      back.appendChild(titled(make('rect', {
        class: `word-band w-${w.word}`, x: x0, y: y0, width: Math.max(10, x1 - x0), height: y1 - y0, rx: 8,
        fill: ink, 'fill-opacity': 0.13, stroke: ink, 'stroke-opacity': 0.45, 'stroke-width': 1,
        ...((openL || openR) && { 'stroke-dasharray': '3 2' }),
      }), name));
      // an approach leads into its target: the target note red (every piece of it, tied over a bar line too)
      if (approach && !openR) for (const n of svg.querySelectorAll(`:is(.vf-stavenote, .vf-tabnote).n${w.last}`)) n.classList.add('word-target');
      if (j > 0) return;
      // the tag: under the staff, centred under the band where it can be, rows stacking where tags would touch
      const g = titled(make('g', { class: `word w-${w.word}` }), name);
      const text = make('text', { y: 0, fill: '#fff', stroke: 'none', 'font-size': 10, 'font-weight': 700, 'font-family': 'system-ui, sans-serif', 'text-anchor': 'middle' });
      text.textContent = pretty(w.label);
      const pill = make('rect', { height: 14, rx: 7, fill: ink, stroke: 'none', width: 0 });
      const link = make('line', { stroke: ink, 'stroke-opacity': 0.55, 'stroke-width': 1, 'stroke-dasharray': '1.5 2' });
      g.append(link, pill, text);
      svg.appendChild(g);
      let tw = 6 * w.label.length;
      try { tw = (text as SVGTextElement).getComputedTextLength() || tw; } catch { /* not laid out (hidden): the estimate */ }
      const pw = tw + 12, mid = (x0 + x1) / 2;
      const px = Math.max(2, Math.min(width - pw - 2, mid - pw / 2));
      const rs = rows.get(line) ?? [];
      let r = rs.findIndex((edge) => edge < px - 4);
      if (r < 0) { r = rs.length; rs.push(0); }
      rs[r] = px + pw;
      rows.set(line, rs);
      const py = ends[2] + 14 + r * 17;
      for (const [k, v] of Object.entries({ x: px, y: py, width: pw })) pill.setAttribute(k, String(v));
      for (const [k, v] of Object.entries({ x: px + pw / 2, y: py + 10.5 })) text.setAttribute(k, String(v));
      // the dotted line from the band down to its tag (none when the band already sits on it)
      const lx = Math.max(px + 7, Math.min(px + pw - 7, mid));
      if (y1 < py - 2) for (const [k, v] of Object.entries({ x1: lx, y1, x2: lx, y2: py })) link.setAttribute(k, String(v));
      else link.remove();
    });
  }
}

/** How many sharps (+) or flats (-) a VexFlow key name has, for spacing. */
function keyAccCount(k: string): number {
  const SIG: Record<string, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: 1, Bb: 2, Eb: 3, Ab: 4, Db: 5, Gb: 6, Cb: 7,
    Am: 0, Em: 1, Bm: 2, 'F#m': 3, 'C#m': 4, 'G#m': 5, 'D#m': 6, Dm: 1, Gm: 2, Cm: 3, Fm: 4, Bbm: 5, Ebm: 6 };
  return SIG[k] ?? 0;
}

/** How tall a held chord's grand staff is drawn. */
const CHORD_STAFF_H = 236;

/** The notes held as one chord on a grand staff (core/grandStaff), no meter or rests, the chord in the middle of the open staff; each staff's chord carries its notes as classes (`m<midi>`). */
export function drawChordStaff(vf: VF, el: HTMLElement, g: GrandStaff, width: number): void {
  const { Renderer, Stave, StaveNote, Voice, Formatter, Accidental, GhostNote, StaveConnector } = vf;
  el.innerHTML = '';
  const renderer = new Renderer(el as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(width, CHORD_STAFF_H);
  el.style.removeProperty('width'); // VexFlow sizes the container too: it stays the card's, so it can shrink
  const ctx = renderer.getContext();
  const w = width - BRACE - 8;
  const staves = [new Stave(BRACE, 6, w).addClef('treble'), new Stave(BRACE, 6 + GRAND_GAP, w).addClef('bass')];
  if (g.key) for (const s of staves) s.addKeySignature(g.key);
  const x0 = Math.max(...staves.map((s) => s.getNoteStartX())), x = x0 + Math.max(0, (BRACE + w - x0) / 2 - 30);
  for (const s of staves) { s.setNoteStartX(x); s.setContext(ctx).draw(); }
  for (const type of [StaveConnector.type.BRACE, StaveConnector.type.SINGLE_LEFT, StaveConnector.type.SINGLE_RIGHT])
    new StaveConnector(staves[0], staves[1]).setType(type).setContext(ctx).draw();
  const make = (p: StaffPart, clef: 'treble' | 'bass') => {
    if (!p.notes.length) return new GhostNote({ duration: 'w' });
    const n = new StaveNote({ keys: p.notes.map(keyOf), duration: 'w', clef });
    p.notes.forEach((t, i) => { if (t.show) n.addModifier(new Accidental(t.show), i); });
    for (const t of p.notes) n.addClass(`m${t.midi}`);
    return n;
  };
  const notes = [make(g.treble, 'treble'), make(g.bass, 'bass')];
  const voices = notes.map((n, i) => new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables([n]).setStave(staves[i]));
  const f = new Formatter();
  for (const v of voices) f.joinVoices([v]);
  f.format(voices, 40);
  voices.forEach((v, i) => v.draw(ctx, staves[i]));
  // 8va over the treble, 8vb under the bass (15 for two octaves)
  const svg = el.querySelector('svg')!;
  const mark = (p: StaffPart, i: number) => {
    if (!p.shift) return;
    const ys = (notes[i] as InstanceType<typeof StaveNote>).getYs();
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('class', 'ottava');
    t.setAttribute('x', String(notes[i].getAbsoluteX()));
    t.setAttribute('y', String(p.shift > 0 ? Math.min(...ys, staves[i].getYForLine(0)) - 10 : Math.max(...ys, staves[i].getYForLine(4)) + 20));
    t.textContent = `${Math.abs(p.shift) === 1 ? '8' : '15'}${p.shift > 0 ? 'va' : 'vb'}`.replace('15va', '15ma').replace('15vb', '15mb');
    svg.appendChild(t);
  };
  mark(g.treble, 0);
  mark(g.bass, 1);
}
