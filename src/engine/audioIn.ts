// Audio input: a bass or guitar through an audio interface (or a mic), read one note at a time (core/pitch).
// The input runs on the app's AudioContext: a low-pass, then a worklet that hands blocks of samples to the main
// thread, where the tracker reads them. Notes come out as note on/off, like a MIDI keyboard's.

import { HOP, PitchTracker, type PitchFrame } from '../core/pitch';
import type { AudioEngine } from './audio';
import type { NoteInputHandlers } from './input';

export interface AudioInDevice { id: string; name: string }
export type AudioInState = 'off' | 'on' | 'denied' | 'none' | 'insecure' | 'unsupported';

// The worklet: sums the input's channels (an interface's instrument is often on one side only) and posts a hop at a time.
const WORKLET = `
class DrillerTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${HOP}); this.n = 0; }
  process(inputs) {
    const chans = inputs[0];
    if (chans && chans.length) {
      const len = chans[0].length;
      for (let i = 0; i < len; i++) {
        let s = 0;
        for (let c = 0; c < chans.length; c++) s += chans[c][i];
        this.buf[this.n++] = s;
        if (this.n === ${HOP}) { this.port.postMessage(this.buf, [this.buf.buffer]); this.buf = new Float32Array(${HOP}); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('driller-tap', DrillerTap);
`;

export class AudioIn {
  private stream: MediaStream | null = null;
  private nodes: AudioNode[] = [];
  private tracker: PitchTracker | null = null;
  private loaded: Promise<void> | null = null;
  private range = { lo: 23, hi: 67 };
  private gateDb = -48;
  state: AudioInState = 'off';

  constructor(private audio: AudioEngine, private handlers: NoteInputHandlers, private onFrame: (f: PitchFrame) => void) {}

  get on(): boolean { return this.state === 'on'; }

  /** The audio inputs (names only once the player has allowed the microphone). */
  static async devices(): Promise<AudioInDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications')
      .map((d, i) => ({ id: d.deviceId, name: d.label || `Input ${i + 1}` }));
  }

  /** The instrument's notes (MIDI): readings outside them are ignored. */
  setRange(lo: number, hi: number): void {
    this.range = { lo, hi };
    if (this.tracker) this.newTracker();
  }
  /** Below this (dBFS) it's silence. */
  setGate(db: number): void {
    this.gateDb = db;
    if (this.tracker) this.tracker.gate = db;
  }

  /** Opens the input (`deviceId` '' = the default). Call from a user gesture: it starts the audio too. */
  async start(deviceId = ''): Promise<AudioInState> {
    this.stop();
    // every browser hides the microphone (and the worklet) on a page that isn't secure: plain http on a network address
    if (!window.isSecureContext) return this.state = 'insecure';
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') return this.state = 'unsupported';
    const ctx = this.audio.ensure();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          // an instrument, not a voice on a call: nothing may touch the signal
          echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        },
      });
    } catch (e) {
      const name = (e as DOMException)?.name;
      return this.state = name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : 'denied';
    }
    await this.connect(ctx.createMediaStreamSource(this.stream));
    return this.state;
  }

  /** Any node as the input (the smoke test's oscillator). */
  async startFrom(node: AudioNode): Promise<void> {
    this.stop();
    await this.connect(node);
  }

  stop(): void {
    for (const n of this.nodes) n.disconnect();
    this.nodes = [];
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.tracker) for (const e of this.tracker.reset(performance.now())) if (e.type === 'off') this.handlers.noteOff(e.midi);
    this.tracker = null;
    this.state = 'off';
  }

  private newTracker(): void {
    const now = performance.now();
    if (this.tracker) for (const e of this.tracker.reset(now)) if (e.type === 'off') this.handlers.noteOff(e.midi);
    this.tracker = new PitchTracker({ sr: this.audio.ctx.sampleRate, lo: this.range.lo, hi: this.range.hi, gate: this.gateDb });
  }

  private async connect(src: AudioNode): Promise<void> {
    const ctx = this.audio.ctx;
    this.loaded ??= ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' })));
    await this.loaded;
    // two low-passes: what's above the decimated band would fold back into it
    const lp1 = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4000, Q: 0.7 });
    const lp2 = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4000, Q: 0.7 });
    const tap = new AudioWorkletNode(ctx, 'driller-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    // pulled by the destination (a worklet nobody listens to may not run), silently
    const mute = new GainNode(ctx, { gain: 0 });
    src.connect(lp1).connect(lp2).connect(tap).connect(mute).connect(ctx.destination);
    this.nodes = [src, lp1, lp2, tap, mute];
    this.newTracker();
    tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const tr = this.tracker;
      if (!tr) return;
      // the hop just ended: its last sample is (about) now
      for (const f of tr.push(e.data, performance.now())) {
        for (const ev of f.events) {
          if (ev.type === 'on') this.handlers.noteOn(ev.midi, ev.vel, ev.t);
          else this.handlers.noteOff(ev.midi);
        }
        this.onFrame(f);
      }
    };
    this.state = 'on';
  }
}
