// A stand-in for the native side of the MIDI bridge: ports you plug in and out, notes you play, what was sent.
// Used by the unit tests and, in a browser, by `?midibridge=fake` and the smoke test, so the shim can be tried
// without an iPad. It answers asynchronously, as the real one does, and its clock is skewed from performance.now().
import type { FromNative, MidiBridge, NativePort, ToNative } from './midiBridge';

export interface FakeNativeOptions {
  now?: () => number;
  /** The native clock minus performance.now(), in ms (CoreMIDI's host time has nothing to do with the page's). */
  skew?: number;
  inputs?: NativePort[];
  outputs?: NativePort[];
}

export class FakeNative implements MidiBridge {
  readonly inputs: NativePort[];
  readonly outputs: NativePort[];
  /** Everything the page sent to an output, with the native time it asked for (if any). */
  readonly sent: { port: string; data: number[]; host?: number }[] = [];
  readonly cleared: string[] = [];
  /** Every message the page posted, in order. */
  readonly log: ToNative[] = [];
  private listeners = new Set<(m: FromNative) => void>();
  private now: () => number;
  readonly skew: number;

  constructor(o: FakeNativeOptions = {}) {
    this.now = o.now ?? (() => performance.now());
    this.skew = o.skew ?? 0;
    this.inputs = [...(o.inputs ?? [])];
    this.outputs = [...(o.outputs ?? [])];
  }

  hostNow(): number { return this.now() + this.skew; }
  /** A performance.now() time on the native clock. */
  toHost(perf: number): number { return perf + this.skew; }

  // ---- the bridge, as the page sees it
  post(msg: ToNative): void {
    this.log.push(msg);
    if (msg.t === 'hello') this.emit(this.portList());
    else if (msg.t === 'ping') this.emit({ t: 'pong', id: msg.id, host: this.hostNow() });
    else if (msg.t === 'send') this.sent.push(msg.host === undefined ? { port: msg.port, data: msg.data } : { port: msg.port, data: msg.data, host: msg.host });
    else if (msg.t === 'clear') this.cleared.push(msg.port);
  }

  listen(cb: (m: FromNative) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  // ---- driving it, as a player and their cables would
  plug(kind: 'input' | 'output', port: NativePort): void {
    (kind === 'input' ? this.inputs : this.outputs).push(port);
    this.emit(this.portList());
  }

  unplug(id: string): void {
    for (const list of [this.inputs, this.outputs]) {
      const i = list.findIndex((p) => p.id === id);
      if (i >= 0) list.splice(i, 1);
    }
    this.emit(this.portList());
  }

  /** Bytes arriving on an input, stamped when they were played (performance.now() ms; default now). */
  play(port: string, data: number[], perf = this.now()): void {
    this.emit({ t: 'midi', port, data, host: this.toHost(perf) });
  }

  private portList(): FromNative {
    return { t: 'ports', inputs: this.inputs.map((p) => ({ ...p })), outputs: this.outputs.map((p) => ({ ...p })) };
  }

  /** Delivered on a microtask: the native side is never synchronous. */
  private emit(m: FromNative): void {
    queueMicrotask(() => { for (const cb of this.listeners) cb(m); });
  }
}
