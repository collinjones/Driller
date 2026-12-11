// Note input: Web MIDI devices plus a computer-keyboard fallback.
// Every note carries a performance.now()-based timestamp from the event itself.

export interface NoteInputHandlers {
  noteOn(midi: number, velocity: number, perfTs: number): void;
  noteOff(midi: number): void;
}

export interface MidiDevice { id: string; name: string }
/** `devices` are the inputs; `outputs` what notes can be sent to. */
/** `insecure`: the page isn't on https or this computer (127.0.0.1, localhost), where browsers hide Web MIDI. */
export interface MidiStatus { state: 'ok' | 'none' | 'unsupported' | 'insecure' | 'blocked'; devices: MidiDevice[]; outputs: MidiDevice[] }

export class MidiInput {
  private access: MIDIAccess | null = null;
  /** 'all' or a specific input id. */
  selected = 'all';
  /** The input last played on (null: none yet, or it's gone). */
  active: string | null = null;
  /** Called when a note comes from another input than the last. */
  onActive: ((id: string) => void) | null = null;

  constructor(private handlers: NoteInputHandlers, private onStatus: (s: MidiStatus) => void) {}

  async init(): Promise<void> {
    if (!navigator.requestMIDIAccess) { this.onStatus({ state: window.isSecureContext === false ? 'insecure' : 'unsupported', devices: [], outputs: [] }); return; }
    try {
      this.access = await navigator.requestMIDIAccess();
    } catch {
      this.onStatus({ state: 'blocked', devices: [], outputs: [] });
      return;
    }
    this.access.onstatechange = () => this.refresh();
    this.refresh();
  }

  private refresh(): void {
    if (!this.access) return;
    const devices: MidiDevice[] = [];
    this.access.inputs.forEach((inp) => {
      devices.push({ id: inp.id, name: inp.name ?? inp.id });
      inp.onmidimessage = (e: MIDIMessageEvent) => {
        if (this.selected !== 'all' && this.selected !== inp.id) return;
        if (!e.data) return;
        const [st, d1, d2] = e.data;
        const type = st & 0xf0;
        if (type === 0x90 && d2 > 0) {
          if (this.active !== inp.id) { this.active = inp.id; this.onActive?.(inp.id); }
          this.handlers.noteOn(d1, d2, e.timeStamp);
        }
        else if (type === 0x80 || (type === 0x90 && d2 === 0)) this.handlers.noteOff(d1);
      };
    });
    if (this.active && !devices.some((d) => d.id === this.active)) this.active = null;
    const outputs: MidiDevice[] = [];
    this.access.outputs.forEach((o) => outputs.push({ id: o.id, name: o.name ?? o.id }));
    this.onStatus({ state: devices.length ? 'ok' : 'none', devices, outputs });
  }

  /** A MIDI output by id (null if it isn't connected). */
  output(id: string): MIDIOutput | null {
    return (id && this.access?.outputs.get(id)) || null;
  }
}

/** A W S E D F T G Y H U J K O L P ; ' play C..F a bit over an octave; Z / X shift octaves. */
export class ComputerKeyboard {
  private static KEYS = 'awsedftgyhujkolp;\''.split('');
  private base = 60;
  private down = new Map<string, number>();

  constructor(private handlers: NoteInputHandlers, private shouldIgnore: (e: KeyboardEvent) => boolean) {
    window.addEventListener('keydown', (e) => this.onDown(e));
    window.addEventListener('keyup', (e) => this.onUp(e));
  }

  private onDown(e: KeyboardEvent): void {
    if (this.shouldIgnore(e) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'z') { this.base = Math.max(36, this.base - 12); return; }
    if (k === 'x') { this.base = Math.min(84, this.base + 12); return; }
    const i = ComputerKeyboard.KEYS.indexOf(k);
    if (i < 0) return;
    const midi = this.base + i;
    this.down.set(k, midi);
    this.handlers.noteOn(midi, 90, e.timeStamp);
  }

  private onUp(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    const midi = this.down.get(k);
    if (midi === undefined) return;
    this.down.delete(k);
    this.handlers.noteOff(midi);
  }
}
