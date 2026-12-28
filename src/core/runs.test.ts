import { describe as suite, expect, it } from 'vitest';
import { getRunDrill, nextRun, runStartNote, scaleOffset, scaleStep, startNote, startRun, type RunState, type Turn } from './runs';

const C_MAJOR = [0, 2, 4, 5, 7, 9, 11];
const D_DORIAN = C_MAJOR;
const G_MIXO = C_MAJOR;
const F_LYDIAN = [5, 7, 9, 11, 0, 2, 4];
const B_LOCRIAN = C_MAJOR;
const A_PHRYG_DOM = [9, 10, 1, 2, 4, 5, 7];

/** Run `n` notes from `first`, one chord per entry of `chords` repeated `per` notes each. */
function line(drill: string, first: number, chords: { sym: string; pcs: number[] }[], per: number, opts: { turn?: Turn; lo?: number; hi?: number; dir?: 1 | -1 } = {}) {
  const group = getRunDrill(drill).group;
  let st: RunState = startRun(first, opts.dir ?? 1, chords[0].sym);
  const out = [first];
  for (let i = 1; i < chords.length * per; i++) {
    const c = chords[Math.floor(i / per)];
    st = nextRun(st, { pcs: c.pcs, sym: c.sym, group, turn: opts.turn ?? 'edges', lo: opts.lo ?? 60, hi: opts.hi ?? 84 });
    out.push(st.note);
  }
  return out;
}

suite('run steps', () => {
  it('steps through a scale', () => {
    expect(scaleStep(64, 1, C_MAJOR)).toBe(65);
    expect(scaleStep(65, -1, C_MAJOR)).toBe(64);
    expect(scaleStep(61, 1, C_MAJOR)).toBe(62); // from outside the scale: the next one up
    expect(scaleOffset(60, 4, C_MAJOR)).toBe(67);
    expect(scaleOffset(67, -4, C_MAJOR)).toBe(60);
    expect(startNote(2, 1, 60, 84)).toBe(62);
    expect(startNote(2, -1, 60, 84)).toBe(74);
  });
});

suite('runs', () => {
  it('scale: up to the top of the range, then back down, without repeating the top', () => {
    const notes = line('run-scale', 77, [{ sym: 'Cmaj7', pcs: C_MAJOR }], 8, { hi: 84 });
    expect(notes).toEqual([77, 79, 81, 83, 84, 83, 81, 79]);
  });

  it('scale: turns at each new chord, going on in the new scale (whichever comes first)', () => {
    // D Dorian up from D4, G7 turns it down, Cmaj7 back up, F lydian down
    const notes = line('run-scale', 62, [{ sym: 'Dm7', pcs: D_DORIAN }, { sym: 'G7', pcs: G_MIXO }, { sym: 'Fmaj7', pcs: F_LYDIAN }], 4, { turn: 'change' });
    expect(notes).toEqual([62, 64, 65, 67, 65, 64, 62, 60, 62, 64, 65, 67]);
    // ...but the bottom of the range turns it first
    const low = line('run-scale', 62, [{ sym: 'Dm7', pcs: D_DORIAN }, { sym: 'G7', pcs: G_MIXO }], 4, { turn: 'change', lo: 60 });
    expect(low).toEqual([62, 64, 65, 67, 65, 64, 62, 60]);
    const low2 = line('run-scale', 64, [{ sym: 'G7', pcs: G_MIXO }, { sym: 'Dm7', pcs: D_DORIAN }], 4, { turn: 'change', lo: 60, dir: -1 });
    // turned at the bottom just before the change: the change doesn't turn it again (no bounce)
    expect(low2).toEqual([64, 62, 60, 62, 64, 65, 67, 69]);
  });

  it('scale: without turning at changes it carries on through the new scale', () => {
    const notes = line('run-scale', 67, [{ sym: 'G7', pcs: G_MIXO }, { sym: 'A7', pcs: A_PHRYG_DOM }], 4);
    expect(notes).toEqual([67, 69, 71, 72, 73, 74, 76, 77]); // C# and D: A phrygian dominant
  });

  it('broken triads: groups by step, turns at a chord change on the next step in the new scale', () => {
    const tri = line('run-triads', 60, [{ sym: 'Cmaj7', pcs: C_MAJOR }], 9, { hi: 96 });
    expect(tri).toEqual([60, 64, 67, 62, 65, 69, 64, 67, 71]);
    const top = line('run-triads', 77, [{ sym: 'Cmaj7', pcs: C_MAJOR }], 9, { hi: 84 });
    // F A C, G B D? D5 is 86 > 84: turn below the C: B G E, A F D
    expect(top).toEqual([77, 81, 84, 83, 79, 76, 81, 77, 74]);
    const turn = line('run-triads', 60, [{ sym: 'Cmaj7', pcs: C_MAJOR }, { sym: 'Bm7b5', pcs: B_LOCRIAN }], 4, { turn: 'change', lo: 48, hi: 96 });
    // C E G D | (new chord, turn) a step below D: C A F, ...
    expect(turn).toEqual([60, 64, 67, 62, 60, 57, 53, 59]);
  });

  it('broken triads from the top: each triad broken downward going up, upward coming down', () => {
    const start = runStartNote(0, 1, 60, 84, getRunDrill('run-triads-top').group, C_MAJOR);
    expect(start).toBe(67); // the C triad's top: G E C, not C A F below the range
    expect(line('run-triads-top', start, [{ sym: 'Cmaj7', pcs: C_MAJOR }], 9)).toEqual([67, 64, 60, 69, 65, 62, 71, 67, 64]);
    const down = runStartNote(0, -1, 60, 84, getRunDrill('run-triads-top').group, C_MAJOR);
    expect(down).toBe(77); // C E G would pass the top: F A C
    expect(line('run-triads-top', down, [{ sym: 'Cmaj7', pcs: C_MAJOR }], 6, { dir: -1 })).toEqual([77, 81, 84, 76, 79, 83]);
    // at the top of the range: G E C, A F D, B G E; C6 would pass 83, so turn a step below the E: D F A
    expect(line('run-triads-top', 79, [{ sym: 'Cmaj7', pcs: C_MAJOR }], 12, { hi: 83 })).toEqual([79, 76, 72, 81, 77, 74, 83, 79, 76, 74, 77, 81]);
    expect(runStartNote(0, 1, 60, 84, getRunDrill('run-triads').group, C_MAJOR)).toBe(60); // groups going up: unchanged
  });

  it('thirds and 7ths mirror coming down', () => {
    expect(line('run-thirds', 72, [{ sym: 'C', pcs: C_MAJOR }], 6, { dir: -1 })).toEqual([72, 69, 71, 67, 69, 65]);
    expect(line('run-sevenths', 60, [{ sym: 'C', pcs: C_MAJOR }], 8, { hi: 96 })).toEqual([60, 64, 67, 71, 62, 65, 69, 72]);
  });
});

suite('pentatonic runs', () => {
  const G_PENTA = [7, 9, 11, 2, 4];
  it('skip the gaps, on through the changes', () => {
    expect(line('run-penta', 62, [{ sym: 'Dm7', pcs: G_PENTA }, { sym: 'G7', pcs: G_PENTA }], 4)).toEqual([62, 64, 67, 69, 71, 74, 76, 79]);
    expect(line('run-penta-fours', 62, [{ sym: 'Dm7', pcs: G_PENTA }], 8)).toEqual([62, 64, 67, 69, 64, 67, 69, 71]);
  });
  it('start inside the scale when it lacks the root', () => {
    expect(runStartNote(0, 1, 60, 84, [0], G_PENTA)).toBe(62);
    expect(runStartNote(0, -1, 60, 84, [0], G_PENTA)).toBe(83);
  });
});
