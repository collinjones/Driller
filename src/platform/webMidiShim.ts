// Web MIDI on top of a native bridge: navigator.requestMIDIAccess for a browser that has none (iPad).
// Only the parts the app uses, behaving as Chrome does: ports in maps by id, one message per event with a
// performance.now() timeStamp, statechange when a port comes or goes, output.send() with an optional timestamp.
import type { FromNative, MidiBridge, NativePort } from './midiBridge';

/** How many bytes a message with this status byte takes, status included (0 = not a message start we keep). */
function messageLength(status: number): number {
  if (status < 0xf0) return (status & 0xe0) === 0xc0 ? 2 : 3; // program change, channel pressure: 2
  if (status === 0xf1 || status === 0xf3) return 2;
  if (status === 0xf2) return 3;
  if (status === 0xf6 || status >= 0xf8) return 1;
  return 0; // sysex (dropped: sysex isn't enabled), undefined statuses
}

/**
 * Bytes from one input as separate messages, as Web MIDI delivers them: running status filled in, real-time bytes
 * (clock, active sensing) as their own messages even mid-message, sysex and stray data dropped. It keeps its place
 * between packets, so a message cut across two of them still comes out whole.
 */
export class MidiParser {
  private running = 0; // the channel status in force
  private cur: number[] | null = null;
  private want = 0;
  private inSysex = false;

  feed(bytes: ArrayLike<number>): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i] & 0xff;
      if (b >= 0xf8) { out.push([b]); continue; } // real-time: anywhere, on its own
      if (b >= 0x80) {
        this.cur = null;
        if (b === 0xf0) { this.inSysex = true; this.running = 0; continue; }
        this.inSysex = false;
        if (b === 0xf7) continue;
        const n = messageLength(b);
        this.running = b < 0xf0 ? b : 0; // system common cancels running status
        if (n === 0) continue;
        this.cur = [b]; this.want = n;
      } else {
        if (this.inSysex) continue;
        if (!this.cur) {
          if (!this.running) continue; // a stray data byte
          this.cur = [this.running]; this.want = messageLength(this.running);
        }
        this.cur.push(b);
      }
      if (this.cur && this.cur.length === this.want) { out.push(this.cur); this.cur = null; }
    }
    return out;
  }
}

/** One packet's messages, from a fresh start (no running status carried in). */
export function splitMidi(bytes: ArrayLike<number>): number[][] {
  return new MidiParser().feed(bytes);
}

/** Lines the native clock up with performance.now(): the ping with the shortest round trip wins. */
export class ClockSync {
  private samples: { offset: number; rtt: number }[] = [];
  private sent = new Map<number, number>();
  private nextId = 1;
  constructor(private now: () => number, private keep = 8) {}

  /** A ping to send; its pong goes to pong(). */
  ping(): { t: 'ping'; id: number } {
    const id = this.nextId++;
    this.sent.set(id, this.now());
    return { t: 'ping', id };
  }

  pong(id: number, host: number): void {
    const p0 = this.sent.get(id);
    if (p0 === undefined) return;
    this.sent.delete(id);
    const p1 = this.now();
    this.samples.push({ offset: (p0 + p1) / 2 - host, rtt: p1 - p0 });
    if (this.samples.length > this.keep) this.samples.shift();
  }

  get synced(): boolean { return this.samples.length > 0; }

  private get offset(): number {
    let best = this.samples[0];
    for (const s of this.samples) if (s.rtt < best.rtt) best = s;
    return best.offset;
  }

  /** A native time as performance.now() ms; never later than now (an event can't arrive from the future). */
  toPerf(host: number): number {
    if (!this.synced) return this.now();
    return Math.min(host + this.offset, this.now());
  }

  /** A performance.now() time on the native clock (null before the first pong). */
  toHost(perf: number): number | null {
    return this.synced ? perf - this.offset : null;
  }
}

type Handler<E> = ((e: E) => void) | null;

/** A tiny EventTarget: `on<type>` plus addEventListener, which is all the Web MIDI objects need. */
class Emitter<E> {
  private ls = new Map<string, Set<(e: E) => void>>();
  addEventListener(type: string, fn: (e: E) => void): void {
    if (!this.ls.has(type)) this.ls.set(type, new Set());
    this.ls.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: (e: E) => void): void { this.ls.get(type)?.delete(fn); }
  protected emit(type: string, on: Handler<E>, e: E): void {
    on?.call(this, e);
    for (const fn of this.ls.get(type) ?? []) fn.call(this, e);
  }
}

export interface ShimMessageEvent { type: 'midimessage'; data: Uint8Array; timeStamp: number; target: ShimInput }
export interface ShimStateEvent { type: 'statechange'; port: ShimInput | ShimOutput }

abstract class ShimPort<E> extends Emitter<E> {
  state: 'connected' | 'disconnected' = 'connected';
  connection: 'open' | 'closed' | 'pending' = 'open';
  readonly version = '';
  name: string;
  manufacturer: string;
  constructor(readonly id: string, p: NativePort) {
    super();
    this.name = p.name;
    this.manufacturer = p.manufacturer ?? '';
  }
  open(): Promise<this> { this.connection = 'open'; return Promise.resolve(this); }
  close(): Promise<this> { this.connection = 'closed'; return Promise.resolve(this); }
}

export class ShimInput extends ShimPort<ShimMessageEvent> {
  readonly type = 'input';
  onmidimessage: Handler<ShimMessageEvent> = null;
  private parser = new MidiParser();
  /** @internal A packet's bytes, all stamped with the time it arrived. */
  receive(bytes: ArrayLike<number>, timeStamp: number): void {
    const msgs = this.parser.feed(bytes);
    if (this.state !== 'connected' || this.connection === 'closed') return;
    for (const data of msgs) this.emit('midimessage', this.onmidimessage, { type: 'midimessage', data: Uint8Array.from(data), timeStamp, target: this });
  }
}

export class ShimOutput extends ShimPort<never> {
  readonly type = 'output';
  constructor(id: string, p: NativePort, private bridge: MidiBridge, private clock: ClockSync, private now: () => number) {
    super(id, p);
  }

  /** As Web MIDI: bytes 0–255, starting with a status byte; timestamp in performance.now() ms, absent or past = now. */
  send(data: ArrayLike<number>, timestamp?: number): void {
    const bytes = Array.from(data);
    if (!bytes.length || bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) throw new TypeError('MIDI bytes must be 0-255');
    if (bytes[0] < 0x80) throw new TypeError('MIDI message must start with a status byte');
    if (this.state !== 'connected') throw new Error('MIDI output is disconnected');
    const host = timestamp !== undefined && timestamp > this.now() ? this.clock.toHost(timestamp) : null;
    this.bridge.post(host === null ? { t: 'send', port: this.id, data: bytes } : { t: 'send', port: this.id, data: bytes, host });
  }

  clear(): void { this.bridge.post({ t: 'clear', port: this.id }); }
}

export class ShimAccess extends Emitter<ShimStateEvent> {
  readonly inputs = new Map<string, ShimInput>();
  readonly outputs = new Map<string, ShimOutput>();
  readonly sysexEnabled = false;
  onstatechange: Handler<ShimStateEvent> = null;

  /** @internal */
  changed(port: ShimInput | ShimOutput): void {
    this.emit('statechange', this.onstatechange, { type: 'statechange', port });
  }
}

export interface ShimOptions {
  now?: () => number;
  /** Runs fn every ms (the clock resync); tests pass a no-op. */
  every?: (fn: () => void, ms: number) => void;
  /** How long to wait for the native side's first port list. */
  timeoutMs?: number;
}

/** A requestMIDIAccess() over the bridge. Every call resolves to the same access object once the native side answers. */
export function createRequestMIDIAccess(bridge: MidiBridge, opts: ShimOptions = {}): (options?: MIDIOptions) => Promise<MIDIAccess> {
  const now = opts.now ?? (() => performance.now());
  const every = opts.every ?? ((fn, ms) => { setInterval(fn, ms); });
  const clock = new ClockSync(now);
  const access = new ShimAccess();
  let ready: Promise<ShimAccess> | null = null;

  const sync = (pings: number) => { for (let i = 0; i < pings; i++) bridge.post(clock.ping()); };

  const ports = (inputs: NativePort[], outputs: NativePort[]) => {
    const update = <P extends ShimInput | ShimOutput>(map: Map<string, P>, list: NativePort[], make: (p: NativePort) => P) => {
      const ids = new Set(list.map((p) => p.id));
      for (const [id, port] of map) {
        if (ids.has(id)) continue;
        map.delete(id);
        port.state = 'disconnected';
        access.changed(port);
      }
      for (const p of list) {
        const had = map.get(p.id);
        if (had) { had.name = p.name; had.manufacturer = p.manufacturer ?? ''; continue; }
        const port = make(p);
        map.set(p.id, port);
        access.changed(port);
      }
    };
    update(access.inputs, inputs, (p) => new ShimInput(p.id, p));
    update(access.outputs, outputs, (p) => new ShimOutput(p.id, p, bridge, clock, now));
  };

  return (options) => {
    if (options?.sysex) return Promise.reject(new DOMException('System exclusive messages are not supported', 'NotSupportedError'));
    ready ??= new Promise<ShimAccess>((resolve, reject) => {
      let answered = false;
      const timer = setTimeout(() => { if (!answered) { ready = null; stop(); reject(new Error('The MIDI bridge did not answer')); } }, opts.timeoutMs ?? 3000);
      const stop = bridge.listen((msg: FromNative) => {
        if (msg.t === 'pong') clock.pong(msg.id, msg.host);
        else if (msg.t === 'midi') {
          const input = access.inputs.get(msg.port);
          if (!input) return;
          input.receive(msg.data, clock.toPerf(msg.host));
        } else if (msg.t === 'ports') {
          ports(msg.inputs, msg.outputs);
          if (!answered) {
            answered = true;
            clearTimeout(timer);
            every(() => sync(2), 15000); // clocks drift apart: keep lining them up
            resolve(access);
          }
        }
      });
      sync(4); // pings first: the port list answers hello, by which time the clock is usually lined up
      bridge.post({ t: 'hello' });
    });
    return ready as unknown as Promise<MIDIAccess>;
  };
}
