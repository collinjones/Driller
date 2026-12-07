// Which platform the page runs on, and what it fills in before the app starts. On the web nothing: Chrome has
// Web MIDI. In the iPad app (Capacitor) the native MidiBridge plugin stands behind a Web MIDI shim.
// `?midibridge=fake` puts the shim over a fake native side in any browser, to try it out.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { capacitorBridge, type MidiBridgePlugin } from './capacitorBridge';
import { FakeNative } from './fakeNative';
import type { MidiBridge } from './midiBridge';
import { createRequestMIDIAccess, type ShimOptions } from './webMidiShim';

export type Platform = 'web' | 'ios';

/** Makes navigator.requestMIDIAccess the given one (an own property, over the browser's own, if any). */
export function installWebMidi(request: (o?: MIDIOptions) => Promise<MIDIAccess>): () => void {
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: request, configurable: true, writable: true });
  return () => { delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess; }; // back to the browser's
}

/** Web MIDI over a bridge; returns a function that puts the browser's own back. */
export function installBridge(bridge: MidiBridge, opts?: ShimOptions): () => void {
  return installWebMidi(createRequestMIDIAccess(bridge, opts));
}

/** A fake native side with one keyboard in and one out, behind the shim. */
export function installFakeBridge(): { fake: FakeNative; restore: () => void } {
  const fake = new FakeNative({
    skew: 5_000_000, // the native clock is nowhere near the page's
    inputs: [{ id: 'fake-in', name: 'Bridge keyboard' }],
    outputs: [{ id: 'fake-out', name: 'Bridge sound module' }],
  });
  return { fake, restore: installBridge(fake) };
}

/** Called once, before the app starts. */
export function bootPlatform(): Platform {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
    installBridge(capacitorBridge(registerPlugin<MidiBridgePlugin>('MidiBridge')));
    document.documentElement.classList.add('ios-app');
    return 'ios';
  }
  if (new URLSearchParams(location.search).get('midibridge') === 'fake') {
    (window as unknown as { __fakeMidi: FakeNative }).__fakeMidi = installFakeBridge().fake;
  }
  return 'web';
}
