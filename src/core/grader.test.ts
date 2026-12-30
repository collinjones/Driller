import { describe as suite, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { createGrader, type GradeEvent } from './grader';
import { AnchoredTempoMap, ConstantTempoMap, type TempoMap } from './tempoMap';
import { backingEvents } from './backing';

const C251 = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');

/** Play `notes` (null = rest) on consecutive targets, with optional per-note offsets in seconds. */
function play(map: TempoMap, exerciseId: string, notes: (number | null)[], offsets: number[] = [], chart = C251) {
  const g = createGrader({ chart, exerciseId, tempoMap: map, tolerance: 0.1 });
  const step = exerciseId === 'guide-half' ? 2 : 1;
  const events: GradeEvent[] = [];
  notes.forEach((n, i) => {
    if (n === null) return;
    const r = g.noteOn(n, map.beatToTime(i * step) + (offsets[i] ?? 0));
    if (r) events.push(r);
  });
  events.push(...g.tick(1e9));
  return { g, events };
}
const verdicts = (evs: GradeEvent[]) => evs.map((e) => (e.kind === 'note' ? e.verdict : e.kind));

suite('tempo maps', () => {
  it('constant tempo round-trips', () => {
    const m = new ConstantTempoMap(10, 120);
    expect(m.beatToTime(4)).toBe(12);
    expect(m.timeToBeat(12.25)).toBeCloseTo(4.5);
    expect(m.beatToTime(-4)).toBe(8); // count-in
  });
  it('anchored tempo interpolates and extrapolates', () => {
    const m = new AnchoredTempoMap([{ beat: 0, time: 0 }, { beat: 4, time: 2 }, { beat: 8, time: 5 }]);
    expect(m.beatToTime(2)).toBe(1);
    expect(m.beatToTime(6)).toBe(3.5);
    expect(m.timeToBeat(3.5)).toBe(6);
    expect(m.beatToTime(-2)).toBe(-1); // first segment's tempo
    expect(m.beatToTime(12)).toBe(8); // last segment's tempo
    expect(m.secondsPerBeatAt(5)).toBe(0.75);
    expect(() => new AnchoredTempoMap([{ beat: 0, time: 1 }, { beat: 4, time: 0 }])).toThrow();
  });
});

suite('grader: guide tones in half notes', () => {
  const map = new ConstantTempoMap(10, 120);

  it('accepts a correct line with common tones and nearest moves', () => {
    // Dm7: F4 C5 | G7: B4 F4 | Cmaj7: E4 E4 | E4 E4
    const { g, events } = play(map, 'guide-half', [65, 72, 71, 65, 64, 64, 64, 64]);
    expect(verdicts(events)).toEqual(Array(8).fill('good'));
    expect(g.summary()).toMatchObject({ correct: 8, vlChecked: 2, vlOk: 2, missed: 0 });
  });

  it('flags wrong notes, non-nearest moves and misses', () => {
    // ... G7 F4 | Cmaj7: B4 (not nearest from F4: E4 is) | D4 (9th, wrong) | B4 | rest
    const { g, events } = play(map, 'guide-half', [65, 72, 71, 65, 71, 62, 71, null]);
    expect(verdicts(events)).toEqual(['good', 'good', 'good', 'good', 'vl', 'wrong', 'good', 'missed']);
    const vl = events[4];
    expect(vl.kind === 'note' && vl.vl).toMatchObject({ prev: 65, nearest: [64], distance: 1, moved: 6 });
    expect(g.summary().worst[0]).toMatchObject({ sym: 'Cmaj7', errors: 3, attempts: 4 });
  });

  it('classifies timing: off-beat vs extra notes', () => {
    const g = createGrader({ chart: C251, exerciseId: 'guide-half', tempoMap: map, tolerance: 0.1 });
    expect(g.noteOn(65, 10.05)?.kind).toBe('note'); // 50 ms late is inside the window
    expect(g.noteOn(65, 10.07)?.kind).toBe('extra'); // second note for the same target
    expect(g.noteOn(65, 10.5)?.kind).toBe('offbeat'); // beat 2: not a target in half notes
    expect(g.noteOn(65, 9.0)).toBeNull(); // during the count-in
  });

  it('undoes a miss when the note arrives just after the slot closed', () => {
    const g = createGrader({ chart: C251, exerciseId: 'guide-half', tempoMap: map, tolerance: 0.1 });
    expect(g.tick(10.2).map((e) => e.kind)).toEqual(['missed']);
    expect(g.noteOn(65, 10.09)?.kind).toBe('note');
    expect(g.stats.missed).toBe(0);
  });

  it('is done after the last chorus', () => {
    const g = createGrader({ chart: C251, exerciseId: 'guide-half', tempoMap: map, tolerance: 0.1, choruses: 2 });
    g.tick(map.beatToTime(30)); // last target (beat 30) is still open
    expect(g.done()).toBe(false);
    g.tick(map.beatToTime(31));
    expect(g.done()).toBe(true);
    expect(g.stats.slots).toBe(16);
  });
});

suite('grader with a changing tempo', () => {
  it('places targets by the tempo map, not a fixed beat length', () => {
    // speeds up: bar 1 at 60 bpm (1 s/beat), then 120 bpm
    const map = new AnchoredTempoMap([{ beat: 0, time: 0 }, { beat: 4, time: 4 }, { beat: 16, time: 10 }]);
    const { events } = play(map, 'guide-half', [65, 72, 71, 65, 64, 64, 64, 64], [0.02, -0.03, 0.01, 0, 0, 0.04, 0, 0]);
    expect(verdicts(events)).toEqual(Array(8).fill('good'));
    // target for bar 3 beat 1 is at 6 s under this map (it would be 8 s at a constant 60 bpm)
    const third = events[4];
    expect(third.kind === 'note' && third.slot.beat).toBe(8);
    expect(map.beatToTime(8)).toBe(6);
  });
});

suite('grader in 3/4', () => {
  it('targets every beat in quarter-note drills and wraps choruses', () => {
    const waltz = parseChartText('3/4 | Dm7 | G7 |');
    const map = new ConstantTempoMap(0, 120);
    const g = createGrader({ chart: waltz, exerciseId: 'chord-quarter', tempoMap: map, tolerance: 0.08, choruses: 2 });
    const line = [62, 65, 69, 67, 71, 74, 62, 65, 69, 67, 71, 74];
    const r = line.map((n, i) => g.noteOn(n, map.beatToTime(i)));
    expect(r.every((e) => e?.kind === 'note' && e.verdict === 'good')).toBe(true);
    expect(r[7]?.slot.chorus).toBe(1);
  });
  it('half-note targets fall on beats 1 and 3 of each 3/4 bar', () => {
    const waltz = parseChartText('3/4 | Dm7 | G7 |');
    const g = createGrader({ chart: waltz, exerciseId: 'guide-half', tempoMap: new ConstantTempoMap(0, 60), tolerance: 0.1 });
    const beats = [0, 2, 3, 5].map((b) => g.noteOn(65, b)?.slot.beat);
    expect(beats).toEqual([0, 2, 3, 5]);
  });
});

suite('backing', () => {
  it('generates a count-in, drums every beat and one bass+comp set per chord', () => {
    const ev = backingEvents(C251, -4, 16, { walking: false, countInBeats: 4, endBeat: 16 });
    expect(ev.filter((e) => e.instrument === 'click').map((e) => [e.beat, !!e.accent])).toEqual([[-4, true], [-3, false], [-2, false], [-1, false]]);
    expect(ev.filter((e) => e.instrument === 'ride' && Number.isInteger(e.beat))).toHaveLength(16);
    expect(ev.filter((e) => e.instrument === 'bass')).toHaveLength(8); // two-feel: 2 per bar
  });
  it('walks into the next root by a half step', () => {
    const ev = backingEvents(C251, 0, 4, { walking: true, countInBeats: 0, endBeat: 16 });
    const bass = ev.filter((e) => e.instrument === 'bass').map((e) => e.midi!);
    expect(bass).toHaveLength(4);
    expect(bass[0] % 12).toBe(2); // D
    expect(Math.abs(bass[3] - 43)).toBe(1); // half step into G2
  });
  it('leaves the comping out when the player comps', () => {
    const ev = backingEvents(C251, 0, 16, { walking: false, countInBeats: 4, endBeat: 16, comp: false });
    expect(ev.some((e) => e.instrument === 'comp')).toBe(false);
    expect(ev.filter((e) => e.instrument === 'bass')).toHaveLength(8);
  });
  it('plays a straight-eighth Brazilian groove on a two-bar clave', () => {
    const ev = backingEvents(C251, 0, 8, { walking: true, countInBeats: 0, endBeat: 16, feel: 'brazilian' });
    const at = (inst: string) => ev.filter((e) => e.instrument === inst).map((e) => e.beat);
    expect(at('ride')).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5]); // straight, not swung
    expect(at('rim')).toEqual([0, 1.5, 3, 5, 6.5]); // 1, 2&, 4 | 2, 3&
    expect(at('kick')).toEqual([0, 1.5, 2, 3.5, 4, 5.5, 6, 7.5]);
    expect(at('bass')).toEqual([0, 1.5, 2, 3.5, 4, 5.5, 6, 7.5]); // two-feel with pickups: walking is ignored
    expect(ev.filter((e) => e.instrument === 'comp' && e.beat % 1 === 0.5).length).toBeGreaterThan(0); // straight anticipations
  });
  it('takes the Brazilian bass to the fifth above or below, whichever leads to the next root', () => {
    const line = (text: string, beats: number) => backingEvents(parseChartText(text), 0, beats, { walking: false, countInBeats: 0, endBeat: beats, feel: 'brazilian' })
      .filter((e) => e.instrument === 'bass' && e.beat % 2 === 0).map((e) => e.midi!);
    // D up to A (G is higher), G down to D (C is lower), C held: up, then (D is higher) up
    expect(line('| Dm7 | G7 | Cmaj7 | Cmaj7 |', 16)).toEqual([38, 45, 43, 38, 36, 43, 36, 43]);
    expect(line('| Cm7 |', 16)).toEqual([36, 43, 36, 31, 36, 43, 36, 31]); // one chord: up and down by turns
    expect(line('| Am7b5 | Am7b5 |', 8)).toEqual([33, 39, 33, 39]); // E flat below A is under the low E string: stays up
  });
  it('keeps the clave going across a bar of 3', () => {
    const waltz = parseChartText('3/4 | Dm7 | G7 |');
    const ev = backingEvents(waltz, 0, 6, { walking: false, countInBeats: 0, endBeat: 6, feel: 'brazilian' });
    expect(ev.filter((e) => e.instrument === 'rim').map((e) => e.beat)).toEqual([0, 1.5, 4, 5.5]);
  });
  it('only emits events in the requested window', () => {
    const a = backingEvents(C251, 0, 2, { walking: false, countInBeats: 4, endBeat: 16 });
    const b = backingEvents(C251, 2, 4, { walking: false, countInBeats: 4, endBeat: 16 });
    const all = backingEvents(C251, 0, 4, { walking: false, countInBeats: 4, endBeat: 16 });
    expect(a.length + b.length).toBe(all.length);
  });
});
