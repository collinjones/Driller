// Web Audio: context, mixer buses, clock mapping and the built-in synth voices.

export type Bus = 'bass' | 'comp' | 'drums' | 'me' | 'lead';

/** The melody's sound (Auto-play's line, a generated or real solo): the piano, or a horn. */
export type LeadVoice = 'piano' | 'tenor' | 'trumpet' | 'flute';
export const LEAD_VOICES: { id: LeadVoice; name: string; tip: string }[] = [
  { id: 'piano', name: 'Piano', tip: 'The melody on the electric piano' },
  { id: 'tenor', name: 'Tenor', tip: 'Tenor sax: breathy, a scoop into each note, vibrato on the long ones' },
  { id: 'trumpet', name: 'Trumpet', tip: 'Trumpet: a real one, recorded (Bell & Bone by Libre Wave, CC BY-NC-SA 4.0)' },
  { id: 'flute', name: 'Flute', tip: 'Flute: airy and pure' },
];

/** A horn, synthesized: its source, how it speaks (scoop, attack, filter opening), its body (formants), breath, vibrato. */
interface HornShape {
  wave: OscillatorType; wave2: OscillatorType; mix2: number; detune2: number;
  scoop: number; scoopTime: number; // cents below, and how long it takes to reach the note
  attack: number; sustain: number; release: number; level: number;
  cutLo: number; cutHi: number; cutSus: number; q: number; // the low-pass, as multiples of the note's frequency
  formants: [number, number, number][]; // [Hz, gain dB, Q]
  breath: number; breathSus: number; breathHz: number;
  vibRate: number; vibDepth: number; vibAfter: number; // Hz, fraction of the pitch, seconds into the note
}
const HORNS: Record<Exclude<LeadVoice, 'piano'>, HornShape> = {
  tenor: { wave: 'sawtooth', wave2: 'square', mix2: 0.35, detune2: 5, scoop: -45, scoopTime: 0.06, attack: 0.035, sustain: 0.78, release: 0.09, level: 0.2,
    cutLo: 1.4, cutHi: 7, cutSus: 4, q: 1.1, formants: [[480, 6, 1.3], [1500, 4, 1.6], [2900, -3, 1]], breath: 0.06, breathSus: 0.018, breathHz: 1700,
    vibRate: 5.1, vibDepth: 0.0045, vibAfter: 0.22 },
  trumpet: { wave: 'sawtooth', wave2: 'sawtooth', mix2: 0.5, detune2: -4, scoop: -25, scoopTime: 0.035, attack: 0.018, sustain: 0.84, release: 0.07, level: 0.16,
    cutLo: 2, cutHi: 11, cutSus: 6.5, q: 2.2, formants: [[1150, 6, 1.4], [2500, 3, 2], [350, -4, 1]], breath: 0.035, breathSus: 0.008, breathHz: 3000,
    vibRate: 5.6, vibDepth: 0.003, vibAfter: 0.3 },
  flute: { wave: 'triangle', wave2: 'sine', mix2: 0.6, detune2: 3, scoop: -12, scoopTime: 0.05, attack: 0.05, sustain: 0.85, release: 0.11, level: 0.26,
    cutLo: 3, cutHi: 6, cutSus: 5, q: 0.7, formants: [[2000, 2, 1]], breath: 0.09, breathSus: 0.03, breathHz: 2600,
    vibRate: 5, vibDepth: 0.006, vibAfter: 0.18 },
};

/** Per-session outputs, so Stop can silence everything already scheduled. */
export interface SessionOutput {
  bass: GainNode;
  comp: GainNode;
  drums: GainNode;
  lead: GainNode;
  click: GainNode;
  kill(): void;
}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * A horn's dynamics, 0 (softest) to 1 (loudest), from a note's velocity (0–1): played velocities sit mostly between
 * 56 and 98 of 127, so 44 is the floor and 108 the top, and that middle spreads over most of the range.
 */
export const hornDyn = (vel: number): number => Math.max(0, Math.min(1, (vel - 0.35) / 0.5));
/** Its level over the horn's own: 16 dB from softest to loudest, a median note (velocity 82) as loud as before. */
export const hornGain = (d: number): number => 0.8 * Math.pow(10, (d - 0.59) * 0.8);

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

/** The reverb send for a 0–1 amount: eased, so the first part of the slider is the useful "a bit". */
const verbGain = (v: number): number => 1.1 * v * v + 0.5 * v;

/**
 * A room's impulse response, made rather than recorded: stereo noise under an exponential decay (to -60 dB by
 * `secs`), a short gap before it (pre-delay), the two sides different so the tail spreads wide.
 */
function roomImpulse(ctx: BaseAudioContext, secs: number): AudioBuffer {
  const rate = ctx.sampleRate, pre = Math.round(0.018 * rate), len = Math.round(secs * rate);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0; // a gentle lowpass that closes as the tail goes on
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / rate;
      const k = 0.55 + 0.4 * Math.min(1, t / secs);
      lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
      d[i] = lp * Math.exp(-6.9 * t / secs) * 2.2;
    }
  }
  return buf;
}

/**
 * The soft clipper's curve: unity up to `knee` of full scale, then a smooth tanh shoulder that reaches full scale
 * only far past it, so nothing in range is touched and a peak over it is rounded, never cut square.
 */
export function softClipCurve(knee = 0.8, n = 4097): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n);
  const room = 1 - knee;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= knee ? a : knee + room * Math.tanh((a - knee) / room));
  }
  return c;
}

/** Stop a param's automation where it stands now, holding the value it has reached (cancelAndHold where there is one). */
function holdAt(p: AudioParam, t: number): void {
  if (typeof p.cancelAndHoldAtTime === 'function') { p.cancelAndHoldAtTime(t); return; }
  const v = p.value; // Chrome and Safari report the automated value
  p.cancelScheduledValues(t);
  p.setValueAtTime(v, t);
}

/** The ride's recordings, soft, medium and loud: VCSL's Suspended Cymbal 1, struck with a stick (CC0), stereo, trimmed. FLAC: AAC's encoder delay put every stroke ~50 ms late. */
export const RIDE_SAMPLES = ['audio/ride-pp.flac', 'audio/ride-mp.flac', 'audio/ride-f.flac'];
/** The ride's level at full velocity (the recordings are normalized), and what a stroke leaves of the one ringing. */
const RIDE_GAIN = 0.2; // under the band: the hi-hat foot is the pulse
/** How much a stroke damps what's ringing: a full stroke leaves ~55%, a quarter ~75%, a light skip ~90%. */
const RIDE_DAMP = 0.45;
/** What a stroke of this velocity leaves of the cymbal's ring (its every stroke still sounding). Pure. */
export const rideKeep = (vel: number): number => 1 - RIDE_DAMP * Math.pow(Math.max(0, Math.min(1, vel)), 1.8);
/** Which recording a velocity strikes: soft under 0.45, loud from 0.85. Pure. */
export const ridePick = (vel: number): 0 | 1 | 2 => (vel < 0.45 ? 0 : vel < 0.85 ? 1 : 2);

/** The ride's recordings, decoded; null if any can't be had (the synthesized ride plays on). */
async function loadRide(ctx: BaseAudioContext): Promise<AudioBuffer[] | null> {
  try {
    return await Promise.all(RIDE_SAMPLES.map(async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url);
      return ctx.decodeAudioData(await r.arrayBuffer());
    }));
  } catch { return null; }
}

/**
 * The sampled trumpet: Libre Wave's Bell & Bone (CC BY-NC-SA 4.0, a jazz trumpet), rendered note by note through its
 * Rhapsody player, every other note E3–C6, soft, medium and loud (its mod wheel), mono, each trimmed to speak at the
 * same moment (`public/audio/trumpet/`, listed in its `trumpet.json`, `LICENSE.txt`). Long notes: a held note, 2 s
 * with a fade, struck gently (`sus`, velocity 60) or hard (`bite`, velocity 127: Bell & Bone's velocity is the tongue's
 * attack), the hard one from `TRUMPET_BITE` up, let go at the note's end. Short notes (under `TRUMPET_SHORT`): a note
 * played that short (`short`, an eighth's and a quarter's length at once), as a player ends it, Rhapsody's release
 * recording and all, played whole: the start of a long note cut off sounds like a long note chopped. Loaded the first
 * time the trumpet is wanted (`preloadLead`); the synthesized trumpet plays until then.
 */
export const TRUMPET_DIR = 'audio/trumpet/';
export type TrumpetArt = 'sus' | 'bite' | 'short';
/** A recording: [root MIDI, dynamic layer (1 soft … 3 loud), take, file]. */
export type TrumpetEntry = [number, number, number, string];
/** Short notes held `len` seconds; `of[layer - 1]`: the long recordings played as they were, whose level they share. */
export interface TrumpetShort { len: number; of: ('sus' | 'bite')[]; notes: TrumpetEntry[] }
export interface TrumpetMap { credit: string; sus: TrumpetEntry[]; bite?: TrumpetEntry[]; short?: TrumpetShort[] }
/** A note shorter than this (seconds) plays a short recording, the one nearest its length. */
export const TRUMPET_SHORT = 0.4;
/** From this dynamics (`hornDyn`) up, a long note is struck hard: its `bite` recording. */
export const TRUMPET_BITE = 0.45;
/** A median note's level (RMS of its body, `TRUMPET_BODY` seconds in, past the attack), matched to the synthesized horns'. */
const TRUMPET_LEVEL = 0.1;
const TRUMPET_BODY: [number, number] = [0.3, 0.75];

/** Of some recordings, the layer for dynamics `d` (the layers share 0–1 evenly), the nearest root (a tie pitched down), the takes in turn. */
function pickFrom(all: TrumpetEntry[], midi: number, d: number, turn: number): TrumpetEntry | null {
  if (!all.length) return null;
  const layers = [...new Set(all.map((e) => e[1]))].sort((a, b) => a - b);
  const layer = layers[Math.min(layers.length - 1, Math.floor(Math.max(0, Math.min(1, d)) * layers.length))];
  const inLayer = all.filter((e) => e[1] === layer);
  let root = inLayer[0][0];
  for (const e of inLayer) {
    const by = Math.abs(midi - e[0]) - Math.abs(midi - root);
    if (by < 0 || (by === 0 && e[0] > root)) root = e[0];
  }
  const takes = inLayer.filter((e) => e[0] === root).sort((a, b) => a[2] - b[2]);
  return takes[((turn % takes.length) + takes.length) % takes.length];
}

/**
 * Which recording plays a note, and how: a short note the short recording nearest its length (by ratio), a long one
 * held, struck hard from `TRUMPET_BITE`; `level`: whose level evens it out (`${art}${layer}`). Pure.
 */
export function trumpetPick(map: Omit<TrumpetMap, 'credit'>, midi: number, dur: number, d: number, turn: number):
  { art: TrumpetArt; entry: TrumpetEntry; rate: number; level: string } | null {
  let art: TrumpetArt, entry: TrumpetEntry | null, level: (e: TrumpetEntry) => string;
  if (dur < TRUMPET_SHORT && map.short?.length) {
    const set = map.short.reduce((a, b) => (Math.abs(Math.log(b.len / dur)) < Math.abs(Math.log(a.len / dur)) ? b : a));
    art = 'short'; entry = pickFrom(set.notes, midi, d, turn);
    level = (e) => `${set.of[e[1] - 1] ?? 'sus'}${e[1]}`;
  } else {
    art = d >= TRUMPET_BITE && map.bite?.length ? 'bite' : 'sus';
    entry = pickFrom(map[art] ?? [], midi, d, turn);
    level = (e) => `${art}${e[1]}`;
  }
  if (!entry) return null;
  return { art, entry, rate: Math.pow(2, (midi - entry[0]) / 12), level: level(entry) };
}

// The grand: Salamander Grand Piano by Alexander Holm (CC BY 3.0), public/audio/piano, a recording every minor 3rd, A0 to C8.
const PIANO_DIR = 'audio/piano/';
const PIANO_LO = 21, PIANO_HI = 108;
/** Seconds of each recording kept (a held bar at a slow tempo), one channel: all 30 whole would take 150 MB. */
const PIANO_KEEP = 7;
/** Each recording's level over its first half second, so they match each other (and the electric piano). */
const PIANO_RMS = 0.05;
/** The recording nearest a note. */
export const pianoSample = (midi: number): number => Math.max(PIANO_LO, Math.min(PIANO_HI, PIANO_LO + 3 * Math.round((midi - PIANO_LO) / 3)));
export const pianoFile = (midi: number): string => `${({ 0: 'C', 3: 'Ds', 6: 'Fs', 9: 'A' } as Record<number, string>)[midi % 12]}${Math.floor(midi / 12) - 1}.mp3`;
/** Where a recording's strike starts: the first sample over a fiftieth of its peak, less a millisecond or so. */
export function strikeAt(x: Float32Array, rate: number): number {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const i = peak ? x.findIndex((v) => Math.abs(v) > peak / 50) : 0;
  return Math.max(0, i - Math.round(rate * 0.0015));
}

/** The grand, each recording mixed to one channel, cut to its strike (an MP3 opens on silence) and levelled; null if any can't be had. */
async function loadPiano(ctx: BaseAudioContext): Promise<Map<number, AudioBuffer> | null> {
  try {
    const out = new Map<number, AudioBuffer>();
    await Promise.all(Array.from({ length: (PIANO_HI - PIANO_LO) / 3 + 1 }, async (_, k) => {
      const midi = PIANO_LO + 3 * k, f = await fetch(PIANO_DIR + pianoFile(midi));
      if (!f.ok) throw new Error(pianoFile(midi));
      const b = await ctx.decodeAudioData(await f.arrayBuffer()), chans = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
      const mix = new Float32Array(b.length);
      for (const c of chans) for (let i = 0; i < mix.length; i++) mix[i] += c[i] / chans.length;
      const from = strikeAt(mix, b.sampleRate), x = mix.slice(from, from + Math.round(b.sampleRate * PIANO_KEEP));
      const n = Math.min(x.length, Math.round(b.sampleRate * 0.5));
      let sum = 0;
      for (let i = 0; i < n; i++) sum += x[i] * x[i];
      const level = PIANO_RMS / (Math.sqrt(sum / n) || 1), fade = Math.min(x.length, Math.round(b.sampleRate * 0.3));
      for (let i = 0; i < x.length; i++) x[i] *= level * Math.min(1, (x.length - i) / fade);
      const cut = ctx.createBuffer(1, x.length, b.sampleRate);
      cut.copyToChannel(x, 0);
      out.set(midi, cut);
    }));
    return out;
  } catch { return null; }
}

interface TrumpetBank { map: TrumpetMap; bufs: Map<string, AudioBuffer>; level: Map<string, number> }
/** The trumpet's recordings, decoded, with each layer's median level; null if any can't be had. */
async function loadTrumpet(ctx: BaseAudioContext): Promise<TrumpetBank | null> {
  try {
    const r = await fetch(TRUMPET_DIR + 'trumpet.json');
    if (!r.ok) return null;
    const map = await r.json() as TrumpetMap;
    const bufs = new Map<string, AudioBuffer>(), rms = new Map<string, number[]>();
    const all: [string, TrumpetEntry][] = [...(['sus', 'bite'] as const).flatMap((art) => (map[art] ?? []).map((e) => [art, e] as [string, TrumpetEntry])),
      ...(map.short ?? []).flatMap((s) => s.notes.map((e) => ['short', e] as [string, TrumpetEntry]))];
    await Promise.all(all.map(async ([art, [, layer, , file]]) => {
      const f = await fetch(TRUMPET_DIR + file);
      if (!f.ok) throw new Error(file);
      const b = await ctx.decodeAudioData(await f.arrayBuffer());
      bufs.set(file, b);
      if (art === 'short') return; // levelled as the long recordings they were played as
      // the body's level, not the attack's: evening out the attack would take the bite back off
      const x = b.getChannelData(0), from = Math.round(b.sampleRate * TRUMPET_BODY[0]);
      const n = Math.max(0, Math.min(x.length, Math.round(b.sampleRate * TRUMPET_BODY[1])) - from);
      let sum = 0;
      for (let i = from; i < from + n; i++) sum += x[i] * x[i];
      const k = `${art}${layer}`;
      rms.set(k, [...(rms.get(k) ?? []), Math.sqrt(sum / Math.max(1, n))]);
    }));
    const level = new Map<string, number>();
    for (const [k, v] of rms) { v.sort((a, b) => a - b); level.set(k, v[v.length >> 1] || 1); }
    return { map, bufs, level };
  } catch { return null; }
}

/**
 * A horn plays one note at a time: a note still sounding (or ringing out) when the next starts hands over to it, fading
 * out over this from the moment it starts, as the new note speaks (~20 ms), so the line stays joined. Fading it out
 * before the new note (as at first) left a hole at every note: a run hiccupped. Too short to hear as two notes.
 */
export const MONO_FADE = 0.025;
/**
 * One note at a time on one output: where a new note from `at` (sounding until `until`) cuts the notes already
 * scheduled (`notes`, each sounding from `at` until `until`): every one started by `at` and still sounding stops at
 * `at`; the new one stops where the first note scheduled after it starts. Pure.
 */
export function monoCuts(notes: readonly { at: number; until: number }[], at: number, until: number): { cuts: [number, number][]; until: number } {
  const cuts: [number, number][] = [];
  notes.forEach((n, i) => { if (n.at <= at && n.until > at) cuts.push([i, at]); });
  for (const n of notes) if (n.at > at && n.at < until) until = n.at;
  return { cuts, until };
}

/** A brush sweep's level through it: [share of the sweep, share of its peak] points, from the brush landing. */
const BRUSH_SHAPES: readonly (readonly [number, number])[][] = [
  [[0.08, 1], [0.45, 0.55], [0.8, 0.75], [1, 0.5]], // a circle: lands, eases, swells into the turn
  [[0.2, 0.8], [0.6, 0.85], [1, 0.6]], // a long even swish
  [[0.1, 0.55], [0.5, 0.7], [0.92, 1], [1, 0.7]], // a push, swelling into the next beat
  [[0.12, 0.6], [0.5, 0.4], [1, 0.3]], // a light pass, barely there
];

export class AudioEngine {
  private _ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses = {} as Record<Bus, GainNode>;
  private noiseBuf!: AudioBuffer;
  /** The last stage before the speakers (what's heard, for a meter). */
  /** The output's safety net (a soft clipper), last before the speakers. */
  limiter!: WaveShaperNode;
  private leadVerb!: GainNode; // the melody's send into the reverb
  private leadVerbAmt: number;
  private volumes: Record<Bus, number>;
  private held = new Map<number, { o1: OscillatorNode; o2: OscillatorNode; g: GainNode }>();
  /** The ride's recordings, soft to loud, once loaded; the last stroke per output, to damp when the next comes. */
  private rideBufs: AudioBuffer[] | null = null;
  private rideRinging = new WeakMap<AudioNode, { g: GainNode; at: number; end: number; level: number }[]>();
  /** The sampled trumpet, once loaded (`preloadLead`), and the staccato takes' turn. */
  private trumpet: TrumpetBank | null = null;
  private trumpetLoad: Promise<boolean> | null = null;
  private trumpetTurn = 0;
  /** The horn notes scheduled on each output, so a new one cuts what's sounding (`mono`). */
  private monoNotes = new WeakMap<AudioNode, { at: number; until: number; cut: GainNode }[]>();

  constructor(volumes: Record<Bus, number>, leadReverb = 0) {
    this.volumes = { ...volumes };
    this.leadVerbAmt = leadReverb;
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
    // Glue: a gentle compressor, a soft knee and a slow attack, so it evens the band out without grabbing each
    // transient. (A hard limiter here, 20:1 with a 1 ms attack, clamped inside single bass cycles on busy bars and
    // after the count-in's clicks: pops, and the bars after pumping.)
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 2.5;
    comp.attack.value = 0.01; comp.release.value = 0.25;
    // last, a soft clipper as the safety net: straight up to most of full scale, rounding only the peaks that would
    // clip at the output. No time constants: it can't pump or duck a bar.
    const clip = ctx.createWaveShaper();
    clip.curve = softClipCurve();
    clip.oversample = '4x';
    this.limiter = clip;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp).connect(clip).connect(ctx.destination);
    for (const b of ['bass', 'comp', 'drums', 'me', 'lead'] as Bus[]) {
      const g = ctx.createGain();
      g.gain.value = this.volumes[b];
      g.connect(this.master);
      this.buses[b] = g;
    }
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    void loadRide(ctx).then((b) => { this.rideBufs = b; });
    // The melody's reverb: a send after its volume (so it follows the fader) into a room made here, no samples
    const verb = ctx.createConvolver();
    verb.buffer = roomImpulse(ctx, 2.2);
    const tone = ctx.createBiquadFilter(); // a darker tail, as a room's walls take the highs first
    tone.type = 'lowpass';
    tone.frequency.value = 5200;
    this.leadVerb = ctx.createGain();
    this.leadVerb.gain.value = verbGain(this.leadVerbAmt);
    this.buses.lead.connect(this.leadVerb).connect(verb).connect(tone).connect(this.master);
    return ctx;
  }

  setVolume(bus: Bus, v: number): void {
    this.volumes[bus] = v;
    if (this._ctx) this.buses[bus].gain.setTargetAtTime(v, this._ctx.currentTime, 0.02);
  }

  /** How much reverb the melody has, 0 (dry) to 1. */
  setLeadReverb(v: number): void {
    this.leadVerbAmt = v;
    if (this._ctx) this.leadVerb.gain.setTargetAtTime(verbGain(v), this._ctx.currentTime, 0.02);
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
    const out = { bass: mk(this.buses.bass), comp: mk(this.buses.comp), drums: mk(this.buses.drums), lead: mk(this.buses.lead), click: mk(this.master) };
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
    end = Math.max(end, t + attack + 0.01); // a very short note still rises and falls in order, never letting go mid-ramp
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

  /**
   * Electric piano (a Rhodes, by FM). A sine carrier, frequency-modulated by a sine at the same pitch: the tine's
   * "bark", brighter the harder it's struck, mellowing as the note rings. A short high modulator adds the metallic
   * tine strike on the attack. The level drops quickly from the strike to a body that rings on, longer
   * in the bass, and the damper ends it quickly but not abruptly. (A plain sine with a 4x partial was a vibraphone.)
   */
  ep(t: number, midi: number, dur: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const f0 = hz(midi);
    const v = Math.max(0.05, Math.min(1, vel));
    const end = t + Math.max(dur, 0.03);
    const stop = end + 0.5;
    const hi = Math.max(0, (midi - 60) / 24); // above middle C: less bark and a shorter ring, like the real thing
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), tine = ctx.createOscillator();
    const modG = ctx.createGain(), tineG = ctx.createGain(), amp = ctx.createGain(), lp = ctx.createBiquadFilter();
    car.type = 'sine'; car.frequency.value = f0;
    mod.type = 'sine'; mod.frequency.value = f0;
    tine.type = 'sine'; tine.frequency.value = Math.min(f0 * 14, 9000);
    // bark: the modulation index (in Hz of deviation), up with velocity, settling to a soft core
    const idx = (0.5 + 2.4 * v * v) / (1 + hi);
    modG.gain.setValueAtTime(idx * f0, t);
    modG.gain.setTargetAtTime(idx * 0.22 * f0, t + 0.005, 0.22 + 0.25 * (1 - v));
    // tine strike: a few ms of metallic shimmer
    tineG.gain.setValueAtTime(f0 * (0.6 + 1.6 * v), t);
    tineG.gain.setTargetAtTime(0, t, 0.012);
    mod.connect(modG).connect(car.frequency);
    tine.connect(tineG).connect(car.frequency);
    // tame the top (and FM's aliasing up high), a little darker when played softly
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(11000, f0 * (5 + 9 * v));
    lp.Q.value = 0.5;
    // level: a quick strike, a fast drop to the body, a long ring (longer low), then the damper
    const peak = 0.15 * (0.35 + 0.65 * v);
    const ring = 2.2 * Math.pow(2, -(midi - 48) / 24);
    const g = amp.gain;
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + 0.003);
    g.setTargetAtTime(peak * 0.5, t + 0.003, 0.09);
    g.setTargetAtTime(0.0001, Math.min(t + 0.25, end), ring);
    g.setTargetAtTime(0.0001, end, 0.06); // each target carries on from where the last left it
    car.connect(lp).connect(amp).connect(dest);
    for (const o of [car, mod, tine]) { o.start(t); o.stop(stop); }
  }

  /**
   * Load a voice's recordings (the trumpet's), once; resolves true when they're ready. Needs the context (`ensure`);
   * before it, does nothing and resolves false. A failed load is tried again next time.
   */
  preloadLead(voice: LeadVoice): Promise<boolean> {
    if (voice !== 'trumpet' || !this._ctx) return Promise.resolve(false);
    if (this.trumpet) return Promise.resolve(true);
    return this.trumpetLoad ??= loadTrumpet(this._ctx).then((b) => {
      this.trumpet = b;
      if (!b) this.trumpetLoad = null;
      return !!b;
    });
  }
  /** The trumpet's credit, once its recordings are loaded. */
  get leadCredit(): string { return this.trumpet?.map.credit ?? ''; }

  /** The recorded grand, once loaded: a buffer every minor 3rd, by its MIDI note. */
  private grand: Map<number, AudioBuffer> | null = null;
  private grandLoad: Promise<boolean> | null = null;
  /** Load the grand, once; resolves true when it's ready. A failed load is tried again next time. */
  preloadPiano(): Promise<boolean> {
    if (!this._ctx) return Promise.resolve(false);
    return this.grandLoad ??= loadPiano(this._ctx).then((b) => {
      this.grand = b;
      if (!b) this.grandLoad = null;
      return !!b;
    });
  }

  /** A recorded grand piano (Comping · Exercises): the nearest recording, a semitone off at most; the electric piano till it's loaded. */
  piano(t: number, midi: number, dur: number, vel: number, dest: AudioNode): void {
    const at = pianoSample(midi), buf = this.grand?.get(at);
    if (!buf) { void this.preloadPiano(); this.ep(t, midi, dur, vel, dest); return; }
    const ctx = this.ctx, src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    const v = Math.max(0.05, Math.min(1, vel)), end = t + Math.max(dur, 0.05), stop = end + 0.7;
    src.buffer = buf;
    src.playbackRate.value = Math.pow(2, (midi - at) / 12);
    lp.type = 'lowpass'; lp.Q.value = 0.3; lp.frequency.value = 2500 + 11000 * v * v; // one loudness recorded: softer is darker
    g.gain.setValueAtTime(0.35 + 0.65 * v, t);
    g.gain.setTargetAtTime(0.0001, end, 0.1); // the damper
    src.connect(lp).connect(g).connect(dest);
    src.start(t); src.stop(stop);
    src.onended = () => g.disconnect();
  }

  /** The melody: the electric piano, a recorded trumpet (`trumpetPick`), or a synthesized horn (`HORNS`). vel 0..1. */
  lead(voice: LeadVoice, t: number, midi: number, dur: number, vel: number, dest: AudioNode): void {
    if (voice === 'piano') { this.ep(t, midi, dur, vel, dest); return; }
    if (voice === 'trumpet') {
      if (this.trumpet && this.sampledTrumpet(t, midi, dur, vel, dest)) return;
      void this.preloadLead(voice); // the synth meanwhile
    }
    const h = HORNS[voice], ctx = this.ctx, f0 = hz(midi), d = hornDyn(vel);
    const len = Math.max(dur, 0.06), end = t + len, stop = end + h.release + 0.1;
    const out = this.mono(dest, t, stop); // one note at a time
    const attack = Math.min(h.attack * (1.3 - 0.6 * d), len * 0.45); // pushed harder, it speaks quicker
    // the source: two oscillators, scooped up into the note; vibrato only on a note long enough to sing
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), m2 = ctx.createGain();
    o1.type = h.wave; o2.type = h.wave2; o2.detune.value = h.detune2; m2.gain.value = h.mix2;
    const from = f0 * Math.pow(2, h.scoop / 1200);
    for (const o of [o1, o2]) {
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(f0, t + Math.min(h.scoopTime, len * 0.5));
    }
    if (len > h.vibAfter + 0.15) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = h.vibRate;
      depth.gain.setValueAtTime(0, t);
      depth.gain.setValueAtTime(0, t + h.vibAfter);
      depth.gain.linearRampToValueAtTime(f0 * h.vibDepth, Math.min(end, t + h.vibAfter + 0.35));
      lfo.connect(depth); depth.connect(o1.frequency); depth.connect(o2.frequency);
      lfo.start(t); lfo.stop(stop);
    }
    // it speaks: the low-pass opens with the attack (harder: wider), then settles
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = h.q;
    const cap = (x: number) => Math.min(14000, Math.max(200, x));
    lp.frequency.setValueAtTime(cap(f0 * h.cutLo), t);
    lp.frequency.exponentialRampToValueAtTime(cap(f0 * h.cutHi * (0.35 + 0.9 * d)), t + attack * 1.4); // soft: dark; hard: brassy
    lp.frequency.exponentialRampToValueAtTime(cap(f0 * h.cutSus * (0.45 + 0.75 * d)), t + attack * 1.4 + 0.22);
    // the body: its resonances, and no rumble under the note
    let body: AudioNode = lp;
    for (const [fq, db, q] of h.formants) {
      const pk = ctx.createBiquadFilter();
      pk.type = 'peaking'; pk.frequency.value = fq; pk.gain.value = db; pk.Q.value = q;
      body.connect(pk); body = pk;
    }
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = Math.max(40, f0 * 0.6);
    body.connect(hp);
    // the level: up with the attack, easing to the held level, let go at the end
    const g = ctx.createGain(), peak = h.level * hornGain(d);
    const edge = 1 + 0.3 * Math.max(0, d - 0.55) / 0.45; // an accent's front edge: a little over, then it settles
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak * edge, t + attack);
    g.gain.setTargetAtTime(peak * h.sustain, t + attack, 0.08);
    // let go from wherever it has eased to: a target after a target carries on from the level reached (setting the
    // held level here instead would jump on a short note, still easing down from its edge: a click)
    g.gain.setTargetAtTime(0.0001, end, h.release / 3);
    o1.connect(lp); o2.connect(m2).connect(lp);
    hp.connect(g).connect(out);
    // breath: a puff of band-passed noise on the attack, a little air under the held note
    const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = this.noiseBuf; n.loop = true;
    bp.type = 'bandpass'; bp.frequency.value = h.breathHz; bp.Q.value = 0.9;
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(h.breath * (0.3 + d), t + attack * 0.6); // a harder puff on a harder note
    ng.gain.setTargetAtTime(h.breathSus * (1.3 - 0.6 * d), t + attack, 0.05); // more air under a soft one
    ng.gain.setTargetAtTime(0.0001, end, h.release / 3);
    n.connect(bp).connect(ng).connect(out);
    o1.start(t); o2.start(t); n.start(t, Math.random() * 0.5);
    o1.stop(stop); o2.stop(stop); n.stop(stop);
  }

  /** A trumpet note from its recordings: level by `hornGain`, each layer's own level evened out. False if none fits. */
  private sampledTrumpet(t: number, midi: number, dur: number, vel: number, dest: AudioNode): boolean {
    const bank = this.trumpet!, d = hornDyn(vel);
    const pick = trumpetPick(bank.map, midi, dur, d, this.trumpetTurn++);
    if (!pick) return false;
    const buf = bank.bufs.get(pick.entry[3]);
    if (!buf) return false;
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = pick.rate;
    const level = TRUMPET_LEVEL * hornGain(d) / (bank.level.get(pick.level) ?? 1);
    const len = Math.max(dur, 0.06), ring = buf.duration / pick.rate;
    // a held note is let go at its end; a short one is played whole, its own ending; either way the next note cuts it (`mono`)
    const end = pick.art === 'short' ? t + ring : t + len;
    const stop = Math.min(t + ring, end + 0.25);
    g.gain.setValueAtTime(level, t);
    g.gain.setTargetAtTime(0.0001, end, 0.03);
    src.connect(g).connect(this.mono(dest, t, stop));
    src.start(t);
    src.stop(stop);
    src.onended = () => g.disconnect();
    return true;
  }

  /**
   * A horn's note goes out through here: a gain of its own into `dest`, which fades it out (`MONO_FADE`) as another
   * note starts on the same output (`monoCuts`), so a horn never holds two notes at once, its release tail included.
   */
  private mono(dest: AudioNode, at: number, until: number): GainNode {
    const ctx = this.ctx, cut = ctx.createGain();
    cut.connect(dest);
    const list = (this.monoNotes.get(dest) ?? []).filter((n) => n.until > ctx.currentTime - 0.1);
    const stop = (n: { at: number; until: number; cut: GainNode }, c: number) => {
      if (c >= n.until) return;
      const from = Math.max(n.at, c);
      n.cut.gain.cancelScheduledValues(from);
      n.cut.gain.setValueAtTime(1, from);
      n.cut.gain.linearRampToValueAtTime(0, from + MONO_FADE);
      n.until = c;
    };
    const plan = monoCuts(list, at, until);
    for (const [i, c] of plan.cuts) stop(list[i], c);
    const me = { at, until, cut };
    stop(me, plan.until);
    list.push(me);
    this.monoNotes.set(dest, list);
    return cut;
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
  /**
   * Metal: six square waves at inharmonic ratios (the classic cymbal recipe), band- then high-passed, so a cymbal
   * pings like a bronze plate rather than hissing like plain noise.
   */
  private metal(t: number, o: { base: number; bp: number; hp: number; peak: number; decay: number; dest: AudioNode }) {
    const ctx = this.ctx;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = o.bp; bp.Q.value = 0.8;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = o.hp;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.decay);
    bp.connect(hp).connect(g).connect(o.dest);
    for (const r of [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523]) {
      const osc = ctx.createOscillator();
      osc.type = 'square'; osc.frequency.value = o.base * r;
      osc.connect(bp);
      osc.start(t); osc.stop(t + o.decay + 0.05);
    }
  }

  /**
   * Ride: a real cymbal, recorded (`RIDE_SAMPLES`: VCSL's suspended cymbal struck with a stick, CC0), soft, medium or
   * loud by the stroke's velocity, heard steeply (a ghost note is a whisper). A stroke damps the one still ringing to
   * what's ringing by how hard it strikes (`rideKeep`), never to nothing, so strokes blend as on a real ride. Until the recordings load (or if
   * they can't), the synthesized ride below.
   */
  ride(t: number, vel: number, dest: AudioNode): void {
    const v = Math.pow(Math.max(0, Math.min(1, vel)), 1.8);
    const bufs = this.rideBufs;
    if (bufs) {
      const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = bufs[ridePick(vel)];
      src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.01; // no two strokes quite alike
      g.gain.value = RIDE_GAIN * v;
      src.connect(g).connect(dest);
      src.start(t);
      src.onended = () => g.disconnect();
      // the stick on the bow damps the whole cymbal, every stroke still ringing, by how hard it strikes: a light skip
      // barely, so the ring carries across it and over the bar line; never to nothing
      const keep = rideKeep(vel);
      const ringing = (this.rideRinging.get(dest) ?? []).filter((r) => r.end > t);
      for (const r of ringing) if (r.at < t) { r.level *= keep; r.g.gain.setTargetAtTime(r.level, t, 0.015); }
      ringing.push({ g, at: t, end: t + src.buffer!.duration / src.playbackRate.value, level: RIDE_GAIN * v });
      this.rideRinging.set(dest, ringing);
      return;
    }
    // the synthesized ride
    this.metal(t, { base: 340, bp: 7200, hp: 4200, peak: 0.05 * v, decay: 0.18, dest });
    this.noise(t, { hp: 5000, peak: 0.07 * v, decay: 0.32, dest });
    this.noise(t, { hp: 6500, bp: 8500, peak: 0.025 * v, decay: 1.1, dest });
  }
  hat(t: number, dest: AudioNode, vel = 1): void { this.noise(t, { hp: 7000, bp: 9000, peak: 0.18 * vel, decay: 0.05, dest }); }

  /** Hi-hat foot: the cymbals clapped shut and held, a "chink" with no ring: on 2 and 4, the band's pulse. */
  hatFoot(t: number, vel: number, dest: AudioNode): void {
    this.noise(t, { hp: 900, bp: 2600, peak: 0.24 * vel, decay: 0.045, dest });
    this.metal(t, { base: 420, bp: 8000, hp: 6000, peak: 0.07 * vel, decay: 0.04, dest });
  }

  /** Snare with a stick: a crack of wires over the drum's tone. */
  snare(t: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(210, t);
    o.frequency.exponentialRampToValueAtTime(165, t + 0.06);
    g.gain.setValueAtTime(0.22 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + 0.1);
    this.noise(t, { hp: 1400, bp: 4000, peak: 0.22 * vel, decay: 0.14, dest });
  }

  /** A brush tapping the snare: a soft splat of wires, a breath of the drum under it. */
  brushTap(t: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = 190;
    g.gain.setValueAtTime(0.05 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + 0.06);
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1100;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3600; bp.Q.value = 0.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(0.2 * vel, t + 0.004); // bristles land a hair apart: not a click
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    s.connect(hp).connect(bp).connect(ng).connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + 0.16);
  }

  /**
   * A brush swept across the snare for `dur` seconds: a swish that rides round the head (its colour drifting as the
   * brush circles) and fades into the next sweep. No two alike, as a player's circles never are: each draws its shape
   * (`BRUSH_SHAPES`: a circle, a long even swish, a push swelling into the next beat, a light pass), where its colour
   * peaks and when, and its level.
   */
  brushSweep(t: number, dur: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx, rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const shape = BRUSH_SHAPES[Math.floor(Math.random() * BRUSH_SHAPES.length)];
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = rnd(800, 1100);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = rnd(0.5, 0.9);
    const lo = rnd(2000, 2800), hi = rnd(3400, 4800), turn = rnd(0.35, 0.65);
    bp.frequency.setValueAtTime(lo, t);
    bp.frequency.linearRampToValueAtTime(hi, t + dur * turn);
    bp.frequency.linearRampToValueAtTime(rnd(2200, 3000), t + dur);
    const g = ctx.createGain(), peak = 0.05 * vel * rnd(0.85, 1.15);
    g.gain.setValueAtTime(0.0001, t);
    for (const [at, lvl] of shape) g.gain.linearRampToValueAtTime(Math.max(0.0001, peak * lvl), t + at * dur);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.04);
    s.connect(hp).connect(bp).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.08);
  }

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
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.001); // a crisp edge, not a step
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
    holdAt(h.g.gain, t); // from the level it has decayed to: a cancel alone jumps back to the attack's peak, a pop
    h.g.gain.setTargetAtTime(0.0001, t, 0.05);
    h.o1.stop(t + 0.3); h.o2.stop(t + 0.3);
  }
}
