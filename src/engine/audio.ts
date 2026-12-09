// Web Audio: context, mixer buses, clock mapping and the built-in synth voices.

export type Bus = 'bass' | 'comp' | 'drums' | 'me';

/** Per-session outputs, so Stop can silence everything already scheduled. */
export interface SessionOutput {
  bass: GainNode;
  comp: GainNode;
  drums: GainNode;
  click: GainNode;
  kill(): void;
}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * On an iPhone, Web Audio is "ambient" sound: the silent switch mutes it. The band is the point, so it plays as
 * media does (Safari 16.4+: navigator.audioSession). Older WebKit: a silent <audio> loop, played in the gesture,
 * moves the page's whole audio session to playback. The iPad app's native side already sets its session.
 */
function playThroughSilentSwitch(): void {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) {
    try { if (nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback'; } catch { /* not allowed here */ }
    return;
  }
  if (silentLoop || !/iPhone|iPad|iPod/.test(navigator.userAgent) || document.documentElement.classList.contains('ios-app')) return;
  silentLoop = new Audio(URL.createObjectURL(new Blob([silentWav()], { type: 'audio/wav' })));
  silentLoop.loop = true;
  silentLoop.setAttribute('playsinline', '');
  void silentLoop.play().catch(() => { silentLoop = null; }); // try again on the next gesture
}
let silentLoop: HTMLAudioElement | null = null;

/** Half a second of silence as a WAV file: 8 kHz, mono, 8-bit (128 is silence). */
export function silentWav(samples = 4000): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) v.setUint8(44 + i, 128);
  return buf;
}

/**
 * An output timestamp, if it can be trusted: its performanceTime on performance.now()'s clock (within a second of
 * now) and its contextTime near the context's own. WebKit in the iPad app reports performanceTime on another time
 * base (the page then sat a quarter of an hour in the past: bar -457, nothing moving), so it's checked, not assumed.
 */
export function trustedStamp(ts: AudioTimestamp | undefined, nowMs: number, currentTime: number): { contextTime: number; performanceTime: number } | null {
  if (!ts || !ts.performanceTime || ts.performanceTime <= 0 || ts.contextTime === undefined) return null;
  if (Math.abs(nowMs - ts.performanceTime) > 1000) return null;
  if (ts.contextTime > currentTime + 0.05 || currentTime - ts.contextTime > 1) return null;
  return { contextTime: ts.contextTime, performanceTime: ts.performanceTime };
}

export class AudioEngine {
  private _ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses = {} as Record<Bus, GainNode>;
  private noiseBuf!: AudioBuffer;
  private volumes: Record<Bus, number>;
  private held = new Map<number, { o1: OscillatorNode; o2: OscillatorNode; g: GainNode }>();

  constructor(volumes: Record<Bus, number>) {
    this.volumes = { ...volumes };
  }

  get ready(): boolean { return this._ctx !== null; }
  get ctx(): AudioContext {
    if (!this._ctx) throw new Error('Audio not started');
    return this._ctx;
  }

  /** True once the context runs: its clock moves and what's scheduled is heard. */
  get running(): boolean { return this._ctx?.state === 'running'; }

  /**
   * Create or resume the AudioContext. Call from a user gesture. Anything not running is resumed, not only
   * 'suspended': iOS WebKit also leaves a context 'interrupted' (a call, another app's audio, a context made
   * outside a gesture it counts), where its clock stands still and the band never moves.
   */
  ensure(): AudioContext {
    const ctx = this._ctx ?? this.create();
    playThroughSilentSwitch();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    if (!this.primed) {
      // WebKit opens the output only once a sound is started inside the gesture: one silent sample
      this.primed = true;
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      src.connect(ctx.destination);
      src.start(0);
    }
    return ctx;
  }
  private primed = false;

  private create(): AudioContext {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    let ctx: AudioContext;
    try { ctx = new Ctx({ latencyHint: 'interactive' }); } catch { ctx = new Ctx(); } // older WebKit takes no options
    this._ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp).connect(ctx.destination);
    for (const b of ['bass', 'comp', 'drums', 'me'] as Bus[]) {
      const g = ctx.createGain();
      g.gain.value = this.volumes[b];
      g.connect(this.master);
      this.buses[b] = g;
    }
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  setVolume(bus: Bus, v: number): void {
    this.volumes[bus] = v;
    if (this._ctx) this.buses[bus].gain.setTargetAtTime(v, this._ctx.currentTime, 0.02);
  }

  /** Audio-clock time (as heard at the speakers) of a performance.now() timestamp. */
  perfToHeard(perfMs: number): number {
    const ctx = this.ctx;
    const ts = trustedStamp(ctx.getOutputTimestamp?.(), performance.now(), ctx.currentTime);
    if (ts) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) + (perfMs - performance.now()) / 1000;
  }
  heardNow(): number { return this.perfToHeard(performance.now()); }
  /** The performance.now() time (ms) at which audio-clock time t is heard: the inverse of perfToHeard. */
  heardToPerf(t: number): number {
    const ctx = this.ctx;
    const ts = trustedStamp(ctx.getOutputTimestamp?.(), performance.now(), ctx.currentTime);
    if (ts) return ts.performanceTime + (t - ts.contextTime) * 1000;
    return performance.now() + (t - ctx.currentTime + (ctx.outputLatency || ctx.baseLatency || 0)) * 1000;
  }

  createSessionOutput(): SessionOutput {
    const ctx = this.ctx;
    const mk = (dest: AudioNode) => { const g = ctx.createGain(); g.connect(dest); return g; };
    const out = { bass: mk(this.buses.bass), comp: mk(this.buses.comp), drums: mk(this.buses.drums), click: mk(this.master) };
    let dead = false;
    return {
      ...out,
      kill: () => {
        if (dead) return;
        dead = true;
        for (const g of Object.values(out)) {
          g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
          setTimeout(() => g.disconnect(), 300);
        }
      },
    };
  }

  // ---------------------------------------------------------------- voices
  private env(g: GainNode, t: number, peak: number, attack: number, decayTo: number, decayTime: number, end: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(Math.max(decayTo, 0.0001), Math.min(t + attack + decayTime, Math.max(end, t + attack + 0.01)));
    g.gain.setTargetAtTime(0.0001, end, 0.04);
  }

  bass(t: number, midi: number, dur: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o1.type = 'triangle'; o1.frequency.value = hz(midi);
    o2.type = 'sine'; o2.frequency.value = hz(midi);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(400, t + 0.25);
    this.env(g, t, 0.55, 0.006, 0.12, Math.max(dur, 0.2), t + dur * 0.92);
    o1.connect(f); o2.connect(f); f.connect(g).connect(dest);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.3); o2.stop(t + dur + 0.3);
  }

  /** Soft electric-piano-ish voice: sine fundamental plus a fast-decaying bell partial. */
  ep(t: number, midi: number, dur: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const f0 = hz(midi);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g1 = ctx.createGain(), g2 = ctx.createGain();
    o1.type = 'sine'; o1.frequency.value = f0;
    o2.type = 'sine'; o2.frequency.value = f0 * 4;
    this.env(g1, t, 0.16 * vel, 0.004, 0.06 * vel, 0.8, t + dur);
    g2.gain.setValueAtTime(0.05 * vel, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o1.connect(g1).connect(dest); o2.connect(g2).connect(dest);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.3); o2.stop(t + 0.2);
  }

  private noise(t: number, o: { hp: number; bp?: number; peak: number; decay: number; dest: AudioNode }) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.decay);
    let node: AudioNode = s.connect(f);
    if (o.bp) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = o.bp; b.Q.value = 1.2; node = node.connect(b); }
    node.connect(g).connect(o.dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + o.decay + 0.05);
  }
  ride(t: number, vel: number, dest: AudioNode): void { this.noise(t, { hp: 5000, peak: 0.13 * vel, decay: 0.35, dest }); }
  hat(t: number, dest: AudioNode, vel = 1): void { this.noise(t, { hp: 7000, bp: 9000, peak: 0.18 * vel, decay: 0.05, dest }); }

  /** Kick: a sine swept down from 140 Hz, soft enough to sit under a light Latin groove. */
  kick(t: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    g.gain.setValueAtTime(0.55 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + 0.32);
  }

  /** Cross-stick: a woody click (short tone plus a burst of band-passed noise). */
  rim(t: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1750, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.03);
    g.gain.setValueAtTime(0.16 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + 0.05);
    this.noise(t, { hp: 1200, bp: 2600, peak: 0.22 * vel, decay: 0.03, dest });
  }

  click(t: number, accent: boolean, dest: AudioNode): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 1760 : 1180;
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + 0.06);
  }

  // ---------------------------------------------------------------- monitor (the player's own notes)
  monitorOn(midi: number, vel: number): void {
    if (!this._ctx || this.volumes.me <= 0) return;
    this.monitorOff(midi);
    const ctx = this._ctx, t = ctx.currentTime;
    const hzN = hz(midi);
    // Pitch-aware voicing: low notes get a tighter filter (harmonics don't pile up in the mud range),
    // a shorter ring, a little less level (chords stack), and a high-passed rumble cut; highs stay bright.
    const low = Math.min(1, Math.max(0, (60 - midi) / 30)); // 0 at middle C and up, 1 at C1-ish
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    const f = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter();
    o1.type = 'triangle'; o1.frequency.value = hzN;
    o2.type = 'sine'; o2.frequency.value = hzN * 2;
    const g2 = ctx.createGain(); g2.gain.value = 1 + 0.8 * low; // low notes lean on the octave so the pitch reads on small speakers
    const g1 = ctx.createGain(); g1.gain.value = 1 - 0.45 * low; // ...and ease off the fundamental
    f.type = 'lowpass';
    const vb = vel / 127;
    const open = Math.min(7000, Math.max(1500, hzN * (6 + 6 * vb)));
    const settle = Math.max(500, Math.min(2400, hzN * 3.5));
    f.frequency.setValueAtTime(open, t);
    f.frequency.exponentialRampToValueAtTime(settle, t + 0.5);
    hp.type = 'highpass'; hp.frequency.value = Math.max(30, hzN * 0.6);
    const v = (0.12 + 0.25 * vb) * (1 - 0.3 * low);
    const ring = 2.5 - 1.1 * low;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(v * 0.05, t + ring);
    o1.connect(g1).connect(f); o2.connect(g2).connect(f); f.connect(hp).connect(g).connect(this.buses.me);
    o1.start(t); o2.start(t);
    this.held.set(midi, { o1, o2, g });
  }
  monitorOff(midi: number): void {
    const h = this.held.get(midi);
    if (!h || !this._ctx) return;
    this.held.delete(midi);
    const t = this._ctx.currentTime;
    h.g.gain.cancelScheduledValues(t);
    h.g.gain.setTargetAtTime(0.0001, t, 0.05);
    h.o1.stop(t + 0.3); h.o2.stop(t + 0.3);
  }
}
