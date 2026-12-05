// Latency calibration: the player taps along to clicks; the median offset is their system latency.
import { ConstantTempoMap } from '../core/tempoMap';
import type { AudioEngine } from './audio';

/** Median deviation (s) of taps from the nearest click, ignoring the first `skip` clicks. Null if too few. */
export function medianTapOffset(taps: number[], clickTimes: number[], skip = 2, window = 0.25, minTaps = 5): number | null {
  const devs: number[] = [];
  for (const tap of taps) {
    let best = Infinity, k = -1;
    clickTimes.forEach((c, i) => { if (Math.abs(tap - c) < Math.abs(best)) { best = tap - c; k = i; } });
    if (k >= skip && Math.abs(best) < window) devs.push(best);
  }
  if (devs.length < minTaps) return null;
  devs.sort((a, b) => a - b);
  return devs[Math.floor(devs.length / 2)];
}

export class Calibration {
  private taps: number[] = [];
  readonly clickTimes: number[];
  readonly durationMs: number;

  constructor(private audio: AudioEngine, bpm = 90, clicks = 12) {
    const ctx = audio.ensure();
    const map = new ConstantTempoMap(ctx.currentTime + 0.3, bpm);
    const out = audio.createSessionOutput();
    this.clickTimes = Array.from({ length: clicks }, (_, i) => map.beatToTime(i));
    this.clickTimes.forEach((t, i) => audio.click(t, i % 4 === 0, out.click));
    this.durationMs = (map.beatToTime(clicks) - ctx.currentTime + 0.4) * 1000;
    setTimeout(() => out.kill(), this.durationMs + 500);
  }

  tap(perfTs: number): void { this.taps.push(this.audio.perfToHeard(perfTs)); }

  /** Offset in ms, or null if not enough taps landed near clicks. */
  result(): { offsetMs: number; taps: number } | null {
    const med = medianTapOffset(this.taps, this.clickTimes);
    return med === null ? null : { offsetMs: Math.round(med * 1000), taps: this.taps.length };
  }
}
