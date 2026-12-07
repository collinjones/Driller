import { afterEach, describe, expect, it, vi } from 'vitest';
import { MidiInput, type MidiStatus } from '../engine/input';
import { capacitorBridge } from './capacitorBridge';
import { FakeNative } from './fakeNative';
import type { FromNative, MidiBridge, ToNative } from './midiBridge';
import { webMidiContract, type MidiHarness } from './webMidi.contract';
import { ClockSync, createRequestMIDIAccess, MidiParser, splitMidi } from './webMidiShim';

/** Lets every async hop finish: microtasks and the plugin transport's chained posts. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

/** The shim over a fake native side; `wrap` can change how the native side behaves. */
function shimHarness(skew: number, wrap: (f: FakeNative) => MidiBridge = (f) => f): () => MidiHarness {
  return () => {
    let now = 0;
    const fake = new FakeNative({ now: () => now, skew });
    const request = createRequestMIDIAccess(wrap(fake), { now: () => now, every: () => {} });
    return {
      request,
      setNow: (ms) => { now = ms; },
      plug: (kind, id, name) => fake.plug(kind, { id, name }),
      unplug: (id) => fake.unplug(id),
      play: (id, bytes, at) => fake.play(id, bytes, at),
      sent: (id) => fake.sent.filter((s) => s.port === id).map((s) => (s.host === undefined ? { data: s.data } : { data: s.data, at: s.host - fake.skew })),
      settle,
    };
  };
}

/** A native side that splits each packet in two and sends the halves as separate messages (CoreMIDI may do so). */
const chopping = (f: FakeNative): MidiBridge => ({
  post: (m: ToNative) => f.post(m),
  listen: (cb: (m: FromNative) => void) => f.listen((m) => {
    if (m.t !== 'midi' || m.data.length < 6) { cb(m); return; }
    const cut = 3 * Math.floor(m.data.length / 6);
    cb({ ...m, data: m.data.slice(0, cut) });
    cb({ ...m, data: m.data.slice(cut) });
  }),
});

webMidiContract('shim over a native side on the page clock', shimHarness(0));
webMidiContract('shim over a native side with its own clock', shimHarness(-987_654_321));
webMidiContract('shim over a native side that splits packets', shimHarness(42_000, chopping));

/** As in the iPad app: the Capacitor plugin's JSON messages, its listener registered asynchronously. */
const viaPlugin = (f: FakeNative): MidiBridge => capacitorBridge({
  post: async ({ json }) => f.post(JSON.parse(json) as ToNative),
  addListener: async (_event, fn) => {
    await Promise.resolve();
    const stop = f.listen((m) => fn({ json: JSON.stringify(m) }));
    return { remove: stop };
  },
});
webMidiContract('shim over the Capacitor plugin transport', shimHarness(-12_345, viaPlugin));

describe('splitMidi', () => {
  it('keeps running status through real-time bytes and drops stray data', () => {
    expect(splitMidi([61, 0x90, 60, 0xf8, 100, 62])).toEqual([[0xf8], [0x90, 60, 100]]);
    expect(splitMidi([0xe0, 0, 64, 1, 64])).toEqual([[0xe0, 0, 64], [0xe0, 1, 64]]);
  });
  it('system common messages cancel running status', () => {
    expect(splitMidi([0x90, 60, 100, 0xf3, 2, 61, 100])).toEqual([[0x90, 60, 100], [0xf3, 2]]);
  });
  it('drops an incomplete message', () => {
    expect(splitMidi([0x90, 60])).toEqual([]);
  });
  it('a parser finishes a message cut across packets, running status included', () => {
    const p = new MidiParser();
    expect(p.feed([0x90, 60])).toEqual([]);
    expect(p.feed([100, 62])).toEqual([[0x90, 60, 100]]);
    expect(p.feed([0])).toEqual([[0x90, 62, 0]]);
  });
});

describe('ClockSync', () => {
  it('trusts the ping with the shortest round trip', () => {
    let now = 0;
    const c = new ClockSync(() => now);
    const slow = c.ping(); now = 40; c.pong(slow.id, 1_000_030); // 40 ms round trip, answered late
    const fast = c.ping(); now = 42; c.pong(fast.id, 1_000_041); // 2 ms round trip
    expect(c.toHost(100)).toBe(1_000_100);
    now = 500;
    expect(c.toPerf(1_000_400)).toBe(400);
  });
  it('before any pong: events are now, sends are immediate', () => {
    let now = 7;
    const c = new ClockSync(() => now);
    expect(c.toPerf(123456)).toBe(7);
    expect(c.toHost(10)).toBeNull();
    now = 8;
    expect(c.synced).toBe(false);
  });
});

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('the bridge before it answers', () => {
  it('gives up after the timeout, and the app reports MIDI as blocked', async () => {
    vi.useFakeTimers();
    const silent: MidiBridge = { post: () => {}, listen: () => () => {} };
    vi.stubGlobal('navigator', { requestMIDIAccess: createRequestMIDIAccess(silent, { timeoutMs: 100, every: () => {} }) });
    const statuses: MidiStatus[] = [];
    const init = new MidiInput({ noteOn: () => {}, noteOff: () => {} }, (s) => statuses.push(s)).init();
    await vi.advanceTimersByTimeAsync(150);
    await init;
    expect(statuses.map((s) => s.state)).toEqual(['blocked']);
  });
});

describe("the app's MidiInput over the shim", () => {

  it('lists devices, plays notes with their times, follows the chosen input and hot-plugging', async () => {
    let now = 10_000;
    const fake = new FakeNative({ now: () => now, skew: 3_000_000, inputs: [{ id: 'a', name: 'Keys' }], outputs: [{ id: 'o', name: 'Module' }] });
    vi.stubGlobal('navigator', { requestMIDIAccess: createRequestMIDIAccess(fake, { now: () => now, every: () => {} }) });
    const notes: string[] = [];
    const statuses: MidiStatus[] = [];
    const midi = new MidiInput({
      noteOn: (m, v, ts) => notes.push(`on ${m} ${v} @${ts}`),
      noteOff: (m) => notes.push(`off ${m}`),
    }, (s) => statuses.push(s));
    await midi.init();
    await settle();
    expect(statuses.at(-1)).toEqual({ state: 'ok', devices: [{ id: 'a', name: 'Keys' }], outputs: [{ id: 'o', name: 'Module' }] });

    now = 10_100;
    fake.play('a', [0x90, 60, 100, 60, 0], 10_095); // note on, then note off by running status
    await settle();
    expect(notes).toEqual(['on 60 100 @10095', 'off 60']);

    fake.plug('input', { id: 'b', name: 'Pads' });
    await settle();
    expect(statuses.at(-1)!.devices.map((d) => d.name)).toEqual(['Keys', 'Pads']);
    midi.selected = 'b';
    fake.play('a', [0x90, 62, 90]);
    fake.play('b', [0x90, 64, 90]);
    await settle();
    expect(notes.slice(2)).toEqual(['on 64 90 @10100']);

    fake.unplug('a'); fake.unplug('b');
    await settle();
    expect(statuses.at(-1)!.state).toBe('none');

    // MIDI out: the app's MidiOut sends through the output it's given
    const port = midi.output('o')!;
    port.send([0x90, 67, 80], now + 250);
    await settle();
    expect(fake.sent.at(-1)).toEqual({ port: 'o', data: [0x90, 67, 80], host: now + 250 + 3_000_000 });
  });
});
