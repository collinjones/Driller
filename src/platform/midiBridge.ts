// The MIDI bridge: the messages between the page and a native shell (the iPad app) that owns the MIDI ports.
// The native side speaks CoreMIDI; the page sees plain Web MIDI through the shim (webMidiShim.ts), so the app
// itself never knows which platform it runs on.
//
// Times: the native side stamps everything on its own clock ("host" ms, e.g. CoreMIDI host time). The shim keeps
// the two clocks lined up with ping/pong and hands the app performance.now() times, as Web MIDI does.

export interface NativePort { id: string; name: string; manufacturer?: string }

/** Native → page. */
export type FromNative =
  /** Every port connected right now: sent on hello and whenever one comes or goes. */
  | { t: 'ports'; inputs: NativePort[]; outputs: NativePort[] }
  /** Bytes from an input, as received: one packet may hold several messages, running status included. */
  | { t: 'midi'; port: string; data: number[]; host: number }
  /** Answer to a ping: the native clock when it was answered. */
  | { t: 'pong'; id: number; host: number };

/** Page → native. */
export type ToNative =
  | { t: 'hello' }
  /** Bytes to an output, now (no host) or at a time on the native clock. */
  | { t: 'send'; port: string; data: number[]; host?: number }
  /** Drop whatever is queued on an output. */
  | { t: 'clear'; port: string }
  | { t: 'ping'; id: number };

/** A transport to the native side (a WKWebView message handler, a Capacitor plugin, or a fake in tests). */
export interface MidiBridge {
  post(msg: ToNative): void;
  /** Starts listening; returns a function that stops. */
  listen(cb: (msg: FromNative) => void): () => void;
}
