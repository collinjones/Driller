import { describe, expect, it } from 'vitest';
import { ConstantTempoMap, PausableTempoMap, StopGoTempoMap } from './tempoMap';

/** 60 bpm (1 beat = 1 s) from t=0, a clock moved by hand, no lead. */
function setup() {
  const clock = { t: 0 };
  const map = new PausableTempoMap(new ConstantTempoMap(0, 60), () => clock.t, 0);
  return { clock, map };
}

describe('PausableTempoMap', () => {
  it('runs out the beat it is in, holds on the next, and goes on after the resume delay', () => {
    const { clock, map } = setup();
    clock.t = 5.4;
    expect(map.pause(5.4)).toBe(6);
    expect(map.paused).toBe(true);
    expect(map.timeToBeat(5.7)).toBeCloseTo(5.7);
    expect(map.timeToBeat(30)).toBe(6);
    clock.t = 20;
    expect(map.beatToTime(7)).toBe(21); // provisional: as if resumed now
    expect(map.resume(4)).toBe(24); // a bar of count-in
    expect(map.paused).toBe(false);
    expect(map.beatToTime(6)).toBe(24);
    expect(map.beatToTime(8)).toBe(26);
    expect(map.beatToTime(3)).toBe(3); // before the pause: unchanged
    expect(map.timeToBeat(22)).toBe(6);
    expect(map.timeToBeat(25.5)).toBeCloseTo(7.5);
    expect(map.untilResumed(21)).toBe(3);
    expect(map.untilResumed(25)).toBeNull();
  });

  it('pauses on a whole beat right there, and in the count-in holds at beat 0', () => {
    const { clock, map } = setup();
    expect(map.pause(-2.5)).toBe(0);
    clock.t = 1; map.resume(4);
    expect(map.beatToTime(0)).toBe(5);
    clock.t = 8;
    expect(map.pause(8)).toBe(3);
    clock.t = 10; map.resume(4);
    expect(map.beatToTime(3)).toBe(14);
    expect(map.beatToTime(1)).toBe(6);
  });

  it('paused again during the count-in holds the same beat', () => {
    const { clock, map } = setup();
    clock.t = 3; map.pause(3);
    clock.t = 5; map.resume(4); // beat 3 at 9
    clock.t = 7;
    expect(map.pause(7)).toBe(3);
    clock.t = 12; map.resume(4);
    expect(map.beatToTime(3)).toBe(16);
    expect(map.timeToBeat(14)).toBe(3);
  });

  it('stands the inner clock still through a pause (Stop & go keeps waiting)', () => {
    const clock = { t: 0 };
    let map: PausableTempoMap;
    const sg = new StopGoTempoMap(0, 60, () => map.toInner(clock.t), 0);
    map = new PausableTempoMap(sg, () => clock.t, 0);
    sg.hold(4);
    clock.t = 6; // waiting at 4 since t=4
    expect(map.pause(6)).toBe(4);
    expect(map.toInner(8)).toBe(4);
    clock.t = 10; map.resume(4); // beat 4 at 14
    expect(map.toInner(15)).toBe(5);
    expect(sg.stoppedAt(map.toInner(15))).toBe(true); // still waiting for the chord after the count-in
    clock.t = 16; sg.release(); // inner now = 6
    expect(map.beatToTime(4)).toBe(16);
    expect(map.beatToTime(5)).toBe(17);
  });
});
