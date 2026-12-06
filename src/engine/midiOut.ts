// MIDI out: sends notes to a connected keyboard or sound module instead of sounding them on the built-in synth.
import type { AudioEngine } from './audio';

/** The part of a Web MIDI output used here (a stand-in can be swapped in for tests). */
export interface MidiSendPort { send(data: number[], timestamp?: number): void }

/** Plays a note at an audio-clock time (as the session schedules it). */
export interface PianoOut {
  play(t: number, midi: number, dur: number, vel: number): void;
  /** Let go of everything sounding or scheduled (stop, pause). */
  silence(): void;
}

export class MidiOut {
  /** Where notes go; null = no MIDI out (the built-in synth plays). */
  port: MidiSendPort | null = null;
  /** Per note, the latest performance.now() time something is scheduled on it, so silence() can catch it. */
  private last = new Map<number, number>();

  get active(): boolean { return this.port !== null; }

  noteOn(midi: number, vel: number, atMs?: number): void {
    this.send([0x90, midi, Math.max(1, Math.min(127, Math.round(vel)))], midi, atMs);
  }
  noteOff(midi: number, atMs?: number): void { this.send([0x80, midi, 0], midi, atMs); }

  silence(): void {
    const port = this.port;
    if (!port) { this.last.clear(); return; }
    const now = performance.now();
    for (const [m, t] of this.last) {
      port.send([0x80, m, 0]);
      if (t >= now) port.send([0x80, m, 0], t + 1); // a strike already queued on the device: let it go too
    }
    this.last.clear();
    port.send([0xb0, 123, 0]); // all notes off
  }

  private send(data: number[], midi: number, atMs?: number): void {
    if (!this.port) return;
    this.port.send(data, atMs);
    const t = atMs ?? performance.now();
    this.last.set(midi, Math.max(this.last.get(midi) ?? 0, t));
  }
}

/** Auto-play through MIDI out: audio-clock times become timestamps as heard, so the keyboard plays in time with the band. */
export function midiPiano(out: MidiOut, audio: AudioEngine, velocity: () => number = () => 127): PianoOut {
  return {
    play(t, midi, dur, vel) {
      const on = audio.heardToPerf(t);
      out.noteOn(midi, vel * velocity(), on); // vel: the strike's strength (0-1); velocity(): full strength, asked live
      out.noteOff(midi, on + dur * 1000);
    },
    silence: () => out.silence(),
  };
}
