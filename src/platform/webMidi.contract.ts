// The Web MIDI contract: what the app relies on from navigator.requestMIDIAccess, whoever provides it.
// Each provider (the shim over a fake native side, over a packet-merging one, later the iPad's recorded bridge)
// runs the same checks through a harness that can plug ports, play bytes and read what was sent.
import { describe, expect, it } from 'vitest';

export interface MidiHarness {
  request(o?: MIDIOptions): Promise<MIDIAccess>;
  /** The page's clock (performance.now() ms), set by the harness. */
  setNow(ms: number): void;
  plug(kind: 'input' | 'output', id: string, name: string): void;
  unplug(id: string): void;
  /** Bytes arriving on an input, played at the given page time. */
  play(id: string, bytes: number[], atMs: number): void;
  /** What reached an output: bytes and the page time it was meant to sound (undefined = at once). */
  sent(id: string): { data: number[]; at?: number }[];
  /** Lets the provider's async delivery settle. */
  settle(): Promise<void>;
}

const inputsOf = (a: MIDIAccess) => [...a.inputs.values()];
const outputsOf = (a: MIDIAccess) => [...a.outputs.values()];

export function webMidiContract(name: string, make: () => MidiHarness): void {
  describe(`Web MIDI contract: ${name}`, () => {
    const open = async () => {
      const h = make();
      h.setNow(1000);
      h.plug('input', 'in1', 'Keys');
      h.plug('output', 'out1', 'Module');
      const access = await h.request();
      await h.settle();
      return { h, access };
    };
    const recv = (input: MIDIInput) => {
      const got: { data: number[]; ts: number }[] = [];
      input.onmidimessage = (e) => got.push({ data: [...e.data!], ts: e.timeStamp });
      return got;
    };

    it('lists ports by id, with names and types', async () => {
      const { access } = await open();
      expect(inputsOf(access).map((p) => [p.id, p.name, p.type, p.state])).toEqual([['in1', 'Keys', 'input', 'connected']]);
      expect(outputsOf(access).map((p) => [p.id, p.name, p.type])).toEqual([['out1', 'Module', 'output']]);
      expect(access.inputs.get('in1')?.name).toBe('Keys');
    });

    it('resolves the same access on every call', async () => {
      const { h, access } = await open();
      expect(await h.request()).toBe(access);
    });

    it('turns down sysex', async () => {
      const h = make();
      h.plug('input', 'in1', 'Keys');
      await expect(h.request({ sysex: true })).rejects.toThrow();
    });

    it('delivers one message per event, with the time it was played', async () => {
      const { h, access } = await open();
      const got = recv(access.inputs.get('in1')!);
      h.setNow(1500);
      h.play('in1', [0x90, 60, 100], 1490);
      await h.settle();
      expect(got.map((g) => g.data)).toEqual([[0x90, 60, 100]]);
      expect(got[0].ts).toBeCloseTo(1490, 0);
    });

    it('splits packets and fills in running status; note-on velocity 0 comes through as sent', async () => {
      const { h, access } = await open();
      const got = recv(access.inputs.get('in1')!);
      h.setNow(2000);
      h.play('in1', [0x90, 60, 100, 64, 90, 60, 0, 0xc0, 5, 0x80, 64, 0], 2000);
      await h.settle();
      expect(got.map((g) => g.data)).toEqual([[0x90, 60, 100], [0x90, 64, 90], [0x90, 60, 0], [0xc0, 5], [0x80, 64, 0]]);
    });

    it('passes real-time bytes on their own and drops sysex', async () => {
      const { h, access } = await open();
      const got = recv(access.inputs.get('in1')!);
      h.play('in1', [0x90, 0xf8, 61, 70, 0xf0, 1, 2, 3, 0xf7, 0xfe], 1000);
      await h.settle();
      expect(got.map((g) => g.data)).toEqual([[0xf8], [0x90, 61, 70], [0xfe]]);
    });

    it('never stamps an event later than now', async () => {
      const { h, access } = await open();
      const got = recv(access.inputs.get('in1')!);
      h.setNow(3000);
      h.play('in1', [0x90, 62, 80], 3050); // a native clock running a little ahead
      await h.settle();
      expect(got[0].ts).toBeLessThanOrEqual(3000);
    });

    it('also delivers to addEventListener listeners', async () => {
      const { h, access } = await open();
      const got: number[][] = [];
      access.inputs.get('in1')!.addEventListener('midimessage', (e) => got.push([...(e as MIDIMessageEvent).data!]));
      h.play('in1', [0x80, 60, 0], 1000);
      await h.settle();
      expect(got).toEqual([[0x80, 60, 0]]);
    });

    it('fires statechange when a port comes or goes, and keeps handlers on ports that stay', async () => {
      const { h, access } = await open();
      const got = recv(access.inputs.get('in1')!);
      const changes: string[] = [];
      access.onstatechange = (e) => changes.push(`${e.port!.id}:${e.port!.state}`);
      h.plug('input', 'in2', 'Pads');
      await h.settle();
      h.unplug('out1');
      await h.settle();
      expect(changes).toEqual(['in2:connected', 'out1:disconnected']);
      expect(inputsOf(access).map((p) => p.id)).toEqual(['in1', 'in2']);
      expect(outputsOf(access)).toEqual([]);
      h.play('in1', [0x90, 60, 1], 1000);
      await h.settle();
      expect(got.length).toBe(1);
    });

    it('sends to an output at once, or at a page time', async () => {
      const { h, access } = await open();
      const out = access.outputs.get('out1')!;
      h.setNow(4000);
      out.send([0x90, 60, 100]);
      out.send([0x80, 60, 0], 4250);
      out.send([0xb0, 123, 0], 3990); // in the past: at once
      await h.settle();
      const sent = h.sent('out1');
      expect(sent.map((s) => s.data)).toEqual([[0x90, 60, 100], [0x80, 60, 0], [0xb0, 123, 0]]);
      expect(sent[0].at).toBeUndefined();
      expect(sent[1].at).toBeCloseTo(4250, 0);
      expect(sent[2].at).toBeUndefined();
    });

    it('rejects bytes that are not MIDI', async () => {
      const { access } = await open();
      const out = access.outputs.get('out1')!;
      expect(() => out.send([300, 1, 2])).toThrow(TypeError);
      expect(() => out.send([60, 100])).toThrow(TypeError);
    });
  });
}
