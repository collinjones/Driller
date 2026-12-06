import { describe as suite, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { createRunGrader, type RunEvent, type RunOptions } from './runGrader';
import { chartScales } from './scales';
import { ConstantTempoMap } from './tempoMap';

const C251 = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
const map = new ConstantTempoMap(0, 120); // a beat is 0.5 s

function grader(o: Partial<RunOptions> = {}, chart = C251) {
  return createRunGrader({
    chart, drillId: 'run-scale', tempoMap: map, scales: chartScales(chart), lo: 60, hi: 84, turn: 'change', start: 1,
    step: 1, swing: 2 / 3, tolerance: 0.1, ...o,
  });
}
/** Play notes (null = rest) on consecutive slots `step` beats apart; swung off-beats with `swing`. */
function play(g: ReturnType<typeof grader>, notes: (number | null)[], step = 1, swing = 0.5) {
  const out: RunEvent[] = [];
  notes.forEach((n, i) => {
    const b = i * step;
    const at = b % 1 ? Math.floor(b) + swing : b;
    if (n !== null) { const r = g.noteOn(n, map.beatToTime(at)); if (r) out.push(r); }
    out.push(...g.tick(map.beatToTime(at) + 0.01));
  });
  out.push(...g.tick(1e9));
  // one event per slot played (misses are reported a tick later): in slot order, none past the last note
  return out.filter((e) => e.slot.s < notes.length).sort((a, b) => a.slot.s - b.slot.s);
}
const verdicts = (evs: RunEvent[]) => evs.map((e) => (e.kind === 'run' ? e.verdict : e.kind));

suite('run grader', () => {
  it('starts on the first scale tone and follows the run, turning at each chord', () => {
    const g = grader();
    // Dm7 (Dorian) up from D4 | G7 turns down | Cmaj7 up | Cmaj7 (same chord) carries on up
    const evs = play(g, [62, 64, 65, 67, 65, 64, 62, 60, 62, 64, 65, 67, 69, 71, 72, 74]);
    expect(verdicts(evs).every((v) => v === 'good')).toBe(true);
    expect(g.stats.correct).toBe(16);
    expect(g.done()).toBe(true);
  });

  it('a slip within the scale carries the run on from it; a note outside the scale is wrong', () => {
    const g = grader();
    const evs = play(g, [62, 64, 67, 69, 70, 69]);
    // D E, then G skips F: off, and the run goes on from G: A. G7 turns it down (G expected): Bb is outside
    // G mixolydian, wrong, and the run goes on as if G had been played: A is off the pattern (F expected)
    expect(verdicts(evs)).toEqual(['good', 'good', 'off', 'good', 'wrong', 'off']);
    const wrong = evs[4];
    expect(wrong.kind === 'run' && wrong.expected).toBe(67);
  });

  it('misses keep the run on its course', () => {
    const g = grader();
    const evs = play(g, [62, null, 65, 67]);
    expect(verdicts(evs)).toEqual(['good', 'runMissed', 'good', 'good']);
    const missed = evs[1];
    expect(missed.kind === 'runMissed' && missed.expected).toBe(64);
  });

  it('nothing counts before the run starts but a scale tone; hints show where to start, then the next note', () => {
    const g = grader();
    expect(g.hintFor(map.beatToTime(0))).toMatchObject({ next: [62], started: false });
    expect(g.hintFor(map.beatToTime(0)).scale.scale.id).toBe('dorian');
    const r = g.noteOn(61, map.beatToTime(0));
    expect(r?.kind === 'run' && r.verdict).toBe('wrong');
    g.noteOn(64, map.beatToTime(1));
    expect(g.hintFor(map.beatToTime(1.6))).toMatchObject({ next: [65], started: true });
  });

  it('swung eighths are graded on the swung beat; straight ones are off it', () => {
    const notes = [62, 64, 65, 67, 69, 71, 72, 74];
    const swung = play(grader({ step: 0.5 }), notes, 0.5, 2 / 3);
    expect(verdicts(swung).every((v) => v === 'good')).toBe(true);
    const straight = play(grader({ step: 0.5, swing: 2 / 3 }), notes, 0.5, 0.5);
    expect(verdicts(straight).filter((v) => v === 'runOffbeat').length).toBe(4);
  });

  it('a note just after its slot was closed takes the miss back', () => {
    const g = grader();
    g.noteOn(62, map.beatToTime(0));
    // the slot closes 30 ms after its window; the note (stamped inside it) arrives after that
    expect(verdicts(g.tick(map.beatToTime(1) + 0.14))).toEqual(['runMissed']);
    const r = g.noteOn(64, map.beatToTime(1) + 0.09);
    expect(r?.kind === 'run' && r.verdict).toBe('good');
    expect(g.stats.missed).toBe(0);
  });
});
