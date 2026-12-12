import { describe, expect, it } from 'vitest';
import type { SoloNote } from './solo';
import { maxSwing, swingSolo } from './soloSwing';

const note = (beat: number, feel?: number): SoloNote => ({ beat, len: 0.5, midi: 60, fig: 'scale', group: 0, ...(feel !== undefined && { feel }) });
/** Where each note is played. */
const at = (ns: SoloNote[]) => ns.map((n) => +(n.beat + (n.feel ?? 0)).toFixed(3));

describe('turning a real solo\'s swing up or down', () => {
  // eighths, the player 0.05 behind the beat, the "and"s at 0.6 of their beat
  const line = [note(0, 0.05), note(0.5, 0.15), note(1, 0.05), note(1.5, 0.15)];

  it('leaves it as played at 0', () => {
    expect(at(swingSolo([line], 0, 140)[0])).toEqual(at(line));
  });

  it('straightens the "and"s from the player\'s own beat, keeping the lay-back', () => {
    expect(at(swingSolo([line], -1, 140)[0])).toEqual([0.05, 0.55, 1.05, 1.55]);
    expect(at(swingSolo([line], -0.5, 140)[0])).toEqual([0.05, 0.6, 1.05, 1.6]);
  });

  it('swings them up to the most a player would at the tempo, never straighter', () => {
    const top = maxSwing(140);
    expect(top).toBeGreaterThan(0.66);
    expect(at(swingSolo([line], 1, 140)[0])).toEqual([0.05, +(0.05 + top).toFixed(3), 1.05, +(1.05 + top).toFixed(3)]);
    const late = [note(0, 0), note(0.5, 0.25)]; // an "and" at 0.75 already
    expect(at(swingSolo([late], 1, 140)[0])).toEqual([0, 0.75]);
    expect(maxSwing(280)).toBeLessThan(0.6); // fast: straighter
  });

  it('takes the beat from the notes near it when nothing is on it', () => {
    const ns = [note(0, 0.1), note(1.5, 0.2), note(2, 0.1)];
    expect(at(swingSolo([ns], -1, 140)[0])).toEqual([0.1, 1.6, 2.1]);
  });

  it('leaves triplets, sixteenths, misread places and invented notes as they are', () => {
    const trip = [note(0, 0), note(1 / 3, 0.02), note(2 / 3, 0.02)];
    expect(at(swingSolo([trip], 1, 140)[0])).toEqual(at(trip));
    const misread = [note(1, 0), note(1.5, -0.21)]; // played at 1.29: not an "and"
    expect(at(swingSolo([misread], -1, 140)[0])).toEqual(at(misread));
    const invented = [note(0), note(0.5)];
    expect(swingSolo([invented], 1, 140)[0].every((n) => n.feel === undefined)).toBe(true);
  });

  it('tightens the timing onto the band\'s, each "and" keeping its swing', () => {
    expect(at(swingSolo([line], 0, 140, 1)[0])).toEqual([0, 0.6, 1, 1.6]); // the 0.05 lay-back gone, "and"s at 0.6
    expect(at(swingSolo([line], 0, 140, 0.5)[0])).toEqual([0.025, 0.625, 1.025, 1.625]);
    expect(at(swingSolo([line], -1, 140, 1)[0])).toEqual([0, 0.5, 1, 1.5]); // tight and straight: on the grid
    const trip = [note(0, 0.04), note(1 / 3, 0.06), note(2 / 3, 0.02)];
    expect(at(swingSolo([trip], 0, 140, 1)[0])).toEqual(at([note(0), note(1 / 3), note(2 / 3)]));
  });

  it('never changes the solo it was given', () => {
    const copy = JSON.stringify(line);
    swingSolo([line], 1, 140);
    expect(JSON.stringify(line)).toBe(copy);
  });

  it('keeps a legato note legato as the notes move (tight, more swing), a detached one as played', () => {
    // laid back 0.2, each held right into the next; the last one detached
    const n = (beat: number, feel: number, held: number): SoloNote => ({ beat, feel, held, midi: 60, len: 0.5 } as SoloNote);
    const line = [n(0, 0.2, 0.62), n(0.667, 0.2, 0.3), n(1, 0.2, 0.2), n(1.667, 0.2, 0.3)];
    for (const [amount, tight] of [[0, 1], [1, 1], [1, 0], [1, 0.5]]) {
      const out = swingSolo([line], amount, 140, tight)[0];
      const end = (i: number) => out[i].beat + out[i].feel! + out[i].held!, start = (i: number) => out[i].beat + out[i].feel!;
      expect(start(1) - end(0)).toBeCloseTo(0.867 - 0.82, 2); // the same small gap
      expect(start(2) - end(1)).toBeCloseTo(1.2 - 1.167, 2);
      expect(out[2].held).toBe(0.2); // a gap of 0.467 to the next: detached, its length as played
    }
  });
});

