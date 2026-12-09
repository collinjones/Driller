import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOOKAHEAD, Metronome } from './metronome';

function host(bpm = 120) {
  const h = { t: 10, bpm, clicks: [] as [number, boolean][] };
  const m = new Metronome({ now: () => h.t, click: (t, a) => h.clicks.push([t, a]), bpm: () => h.bpm });
  return { h, m };
}

describe('Metronome', () => {
  afterEach(() => vi.useRealTimers());

  it('books a click a beat at the tempo, the bar of 4 accented on its first', () => {
    const { h, m } = host(120);
    m.start(); m.stop();
    for (let s = 0; s < 40; s++) { h.t += 0.05; m.tick(); } // 2 s
    const times = h.clicks.map(([t]) => t);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeCloseTo(0.5, 9);
    expect(h.clicks.map(([, a]) => a).slice(0, 5)).toEqual([true, false, false, false, true]);
    expect(times.at(-1)!).toBeLessThan(h.t + LOOKAHEAD);
  });

  it('never books a click twice', () => {
    const { h, m } = host(200);
    m.start(); m.stop();
    for (let s = 0; s < 100; s++) { m.tick(); m.tick(); h.t += 0.013; }
    const times = h.clicks.map(([t]) => t);
    expect(new Set(times).size).toBe(times.length);
  });

  it('a new tempo is heard from the next beat', () => {
    const { h, m } = host(60);
    m.start(); m.stop();
    h.bpm = 120;
    for (let s = 0; s < 60; s++) { h.t += 0.05; m.tick(); }
    const gaps = h.clicks.slice(1).map(([t], i) => t - h.clicks[i][0]);
    expect(gaps.length).toBeGreaterThan(4);
    expect(gaps.every((g) => Math.abs(g - 0.5) < 1e-9)).toBe(true);
  });

  it('after a stall it skips on rather than catching up in a burst', () => {
    const { h, m } = host(120);
    m.start(); m.stop();
    const n = h.clicks.length;
    h.t += 5; m.tick();
    expect(h.clicks.length - n).toBeLessThanOrEqual(1);
  });

  it('start and stop run its timer', () => {
    vi.useFakeTimers();
    const { h, m } = host(120);
    m.start();
    expect(m.running).toBe(true);
    const n = h.clicks.length;
    h.t += 1; vi.advanceTimersByTime(30);
    expect(h.clicks.length).toBeGreaterThan(n);
    m.stop();
    expect(m.running).toBe(false);
    const k = h.clicks.length;
    h.t += 1; vi.advanceTimersByTime(100);
    expect(h.clicks.length).toBe(k);
  });
});
