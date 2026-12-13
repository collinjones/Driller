import { describe, expect, it } from 'vitest';
import { backingEvents, type BackingEvent, type Instrument } from './backing';
import { parseChartText } from './chart';
import { DRUM_STYLES, drumStyleFor, hash01, swingDrumEvents } from './drums';

const chart = parseChartText('Dm7 | G7 | Cmaj7 | Cmaj7');
const waltz = parseChartText('3/4 Dm7 | G7 | Cmaj7 | Cmaj7');
const at = (ev: BackingEvent[], i: Instrument) => ev.filter((e) => e.instrument === i).map((e) => +e.beat.toFixed(3));

describe('drum styles', () => {
  it('each feel has styles, and a style of another feel falls back to the feel\'s first', () => {
    expect(DRUM_STYLES.filter((d) => d.feel === 'swing').length).toBeGreaterThan(1);
    expect(drumStyleFor('brazilian', 'brushes')).toBe('bossa');
    expect(drumStyleFor('swing', 'bossa')).toBe('sticks');
    expect(drumStyleFor('swing', 'rideBrush')).toBe('rideBrush');
  });

  it('sticks: spang-a-lang on the ride, the hi-hat foot on 2 and 4', () => {
    const ev = backingEvents(chart, 0, 4, { walking: false, countInBeats: 0, endBeat: 16, comp: false, bass: false });
    expect(at(ev, 'ride')).toEqual([0, 1, 1.667, 2, 3, 3.667]);
    expect(at(ev, 'hatFoot')).toEqual([1, 3]); // the chink on 2 and 4: the pulse
    expect(at(ev, 'hat')).toEqual([]);
  });

  it('ride & brush (So What): ride quarters, hi-hat foot on 2 and 4, a sweep each half bar, taps on 2 and 4', () => {
    const ev = backingEvents(chart, 0, 16, { walking: false, countInBeats: 0, endBeat: 16, comp: false, bass: false, drums: 'rideBrush' });
    expect(at(ev, 'ride')).toEqual([...Array(16).keys()]);
    expect(at(ev, 'hatFoot')).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    expect(at(ev, 'brushSweep')).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(ev.filter((e) => e.instrument === 'brushSweep').every((e) => e.dur === 2)).toBe(true);
    for (const b of [1, 3, 5, 7]) expect(at(ev, 'brushTap')).toContain(b);
    expect(at(ev, 'kick')).toEqual([...Array(16).keys()]); // feathered
    expect(ev.filter((e) => e.instrument === 'kick').every((e) => e.vel < 0.3)).toBe(true);
    expect(at(ev, 'hat')).toEqual([]);
  });

  it('the swing setting moves the swung notes', () => {
    const hard = backingEvents(chart, 0, 4, { walking: false, countInBeats: 0, endBeat: 16, comp: false, bass: false, drums: 'brushes', swing: 0.75 });
    expect(at(hard, 'brushTap')).toEqual([0, 1, 1.75, 2, 3, 3.75]);
    const sticks = backingEvents(chart, 0, 2, { walking: false, countInBeats: 0, endBeat: 16, comp: false, bass: false, swing: 0.5 });
    expect(at(sticks, 'ride')).toEqual([0, 1, 1.5]);
  });

  it('in 3/4 the sweep spans the bar and the foot falls on 2 and 3', () => {
    const ev = backingEvents(waltz, 0, 6, { walking: false, countInBeats: 0, endBeat: 12, comp: false, bass: false, drums: 'rideBrush' });
    expect(at(ev, 'brushSweep')).toEqual([0, 3]);
    expect(ev.find((e) => e.instrument === 'brushSweep')!.dur).toBe(3);
    expect(at(ev, 'hatFoot')).toEqual([1, 2, 4, 5]);
  });

  it('is the same every time a beat is generated (windows overlap), and varies bar to bar', () => {
    const a = swingDrumEvents(37, 1, 4, 'bebop'), b = swingDrumEvents(37, 1, 4, 'bebop');
    expect(a).toEqual(b);
    const snares = new Set(Array.from({ length: 64 }, (_, g) => at(swingDrumEvents(g, g % 4, 4, 'bebop'), 'snare').map((x) => x - g).join()));
    expect(snares.size).toBeGreaterThan(1);
    expect(hash01(5)).toBeGreaterThanOrEqual(0);
    expect(hash01(5)).toBeLessThan(1);
  });

  it('bossa on a closed hi-hat swaps the cymbal for the hat, the clave and kick as before', () => {
    const ev = backingEvents(chart, 0, 8, { walking: false, countInBeats: 0, endBeat: 16, comp: false, bass: false, feel: 'brazilian', drums: 'bossaHat' });
    expect(at(ev, 'ride')).toEqual([]);
    expect(at(ev, 'hat')).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5]);
    expect(at(ev, 'rim')).toEqual([0, 1.5, 3, 5, 6.5]);
  });

  it('every style keeps its events inside the beat it belongs to (plus sweeps\' length)', () => {
    for (const d of DRUM_STYLES.filter((x) => x.feel === 'swing')) {
      for (let g = 0; g < 16; g++) for (const e of swingDrumEvents(g, g % 4, 4, d.id, 0.7)) {
        expect(e.beat).toBeGreaterThanOrEqual(g);
        expect(e.beat).toBeLessThan(g + 1);
        expect(e.vel).toBeGreaterThan(0);
        expect(e.vel).toBeLessThanOrEqual(1);
      }
    }
  });
});
