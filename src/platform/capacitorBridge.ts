// The MIDI bridge's transport in the iPad app: the native MidiBridge plugin (ios/App/App/MidiBridgePlugin.swift).
// Messages go as JSON strings: post({ json }) to native, a "message" event { json } back.
import type { FromNative, MidiBridge, ToNative } from './midiBridge';

/** The part of the Capacitor plugin used here (a stand-in in tests). */
export interface MidiBridgePlugin {
  post(o: { json: string }): Promise<void> | void;
  addListener(event: 'message', fn: (e: { json: string }) => void): Promise<{ remove(): Promise<void> | void }>;
}

/**
 * Native events sent before the page's listener is registered would be lost (registering is a round trip), so
 * posts wait until it is: hello's port list always finds someone listening.
 */
export function capacitorBridge(plugin: MidiBridgePlugin): MidiBridge {
  let listening: Promise<unknown> = Promise.resolve();
  return {
    post(msg: ToNative) {
      const json = JSON.stringify(msg);
      listening = listening.then(() => plugin.post({ json }));
    },
    listen(cb) {
      let stopped = false;
      let handle: { remove(): Promise<void> | void } | null = null;
      const added = plugin.addListener('message', (e) => {
        if (stopped) return;
        try { cb(JSON.parse(e.json) as FromNative); } catch { /* a message we can't read: drop it */ }
      }).then((h) => { handle = h; if (stopped) void h.remove(); });
      listening = listening.then(() => added);
      return () => { stopped = true; void handle?.remove(); };
    },
  };
}
