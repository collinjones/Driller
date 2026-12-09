// The input and tuner (bass and guitar): a card of its own beside the Monitor's Notes card, with the big tuner, the
// input, its sensitivity and a level meter. The pitch reading is core/pitch's.

import type { Instrument } from '../core/instrument';
import { midiName, simpleName } from '../core/notes';
import type { PitchFrame } from '../core/pitch';
import { AudioIn, type AudioInState } from '../engine/audioIn';
import { pretty } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Within this many cents a note reads as in tune. */
export const IN_TUNE = 5;

/** The open string a note is (its name, low string first: "E", "low B"), if any. Pure. */
export function openString(inst: Pick<Instrument, 'strings'>, midi: number): string | null {
  const i = inst.strings.indexOf(midi);
  if (i < 0) return null;
  const name = simpleName(midi);
  const same = inst.strings.filter((m) => m % 12 === midi % 12);
  return same.length > 1 ? (i === inst.strings.indexOf(same[0]) ? 'low ' : 'high ') + name : name;
}

/** What the tuner says of a reading: the note, its octave or string, and how far off. Pure. */
export function tunerWords(inst: Pick<Instrument, 'strings'>, note: number | null, cents: number): { note: string; sub: string; state: 'none' | 'flat' | 'sharp' | 'ok' } {
  if (note === null) return { note: '–', sub: '', state: 'none' };
  const str = openString(inst, note);
  return {
    note: pretty(simpleName(note)),
    sub: str ? `${pretty(str)} string` : midiName(note).replace(/^[A-G]b?/, ''),
    state: Math.abs(cents) <= IN_TUNE ? 'ok' : cents < 0 ? 'flat' : 'sharp',
  };
}

const MSG: Record<AudioInState, string> = {
  off: '',
  on: '',
  denied: 'The browser was refused the microphone: allow it in the site settings, then Listen again.',
  none: 'No audio input found. Plug in the interface and Listen again.',
  insecure: `The browser allows audio input only on a secure page: open the app at http://localhost:${location.port || '8765'} on this computer (or over https), not at ${location.hostname}.`,
  unsupported: 'Audio input doesn’t work in this browser.',
};

export interface TunerHost {
  instrument(): Instrument;
  settings: { audioIn: boolean; audioDevice: string; audioGate: number };
  save(): void;
}

/** Drives the Input & tuner card over an AudioIn. */
export class Tuner {
  private shownAt = 0;
  private lastNote: number | null = null;
  private heldUntil = 0;

  constructor(readonly input: AudioIn, private host: TunerHost) {
    const s = host.settings;
    const gate = $<HTMLInputElement>('audioGate');
    gate.value = String(-s.audioGate);
    gate.addEventListener('input', () => {
      s.audioGate = -+gate.value;
      input.setGate(s.audioGate);
      host.save();
      this.showGate();
    });
    input.setGate(s.audioGate);
    this.showGate();
    $('audioOn').addEventListener('click', () => void (input.on ? this.turnOff() : this.turnOn()));
    $<HTMLSelectElement>('audioDevice').addEventListener('change', (e) => {
      s.audioDevice = (e.target as HTMLSelectElement).value;
      host.save();
      if (input.on) void this.turnOn();
    });
    // it was on last time: the browser needs a gesture to start audio, so the first one does
    if (s.audioIn) {
      const resume = () => { document.removeEventListener('pointerdown', resume, true); if (this.wanted() && !input.on) void this.turnOn(); };
      document.addEventListener('pointerdown', resume, true);
    }
    this.initPopover();
    this.show(null);
  }

  /**
   * The header's Tuner button: opens the Input & tuner card under it, from any tab (the card itself, moved there
   * while open and back to the Monitor after). Closed by the button again, Escape or a click elsewhere.
   */
  private initPopover(): void {
    const btn = $('tunerBtn'), pop = $('tunerPop'), panel = $('tunerPanel');
    const home = panel.parentElement!, after = panel.nextSibling;
    const close = () => {
      if (pop.hidden) return;
      pop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      home.insertBefore(panel, after);
    };
    btn.addEventListener('click', () => {
      if (!pop.hidden) { close(); return; }
      pop.appendChild(panel);
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      btn.blur();
    });
    // pressing the button (or inside the card) mustn't count as a click elsewhere
    for (const el of [btn, pop]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', close);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    this.closePopover = close;
  }
  /** Close the header's tuner (a piano has none). */
  closePopover = (): void => {};

  /** The instrument has a tuner (bass and guitar), and the player left it on. */
  private wanted(): boolean { return this.host.settings.audioIn && this.host.instrument().family !== 'piano'; }

  /** The instrument changed: its range, and the input off on a piano (back on for a bass, on that click). */
  instrumentChanged(): void {
    const inst = this.host.instrument();
    this.input.setRange(inst.lo, inst.hi);
    if (inst.family === 'piano') { this.closePopover(); if (this.input.on) this.input.stop(); this.show(null); return; }
    void this.listDevices();
    // (only after a gesture: on load, the first click starts it)
    if (this.wanted() && !this.input.on && (navigator.userActivation?.hasBeenActive ?? false)) void this.turnOn();
  }

  async turnOn(): Promise<void> {
    const inst = this.host.instrument();
    this.input.setRange(inst.lo, inst.hi);
    const st = await this.input.start(this.host.settings.audioDevice);
    this.host.settings.audioIn = st === 'on';
    this.host.save();
    $('audioMsg').textContent = MSG[st];
    this.show(null);
    if (st === 'on') void this.listDevices();
  }

  turnOff(): void {
    this.input.stop();
    this.host.settings.audioIn = false;
    this.host.save();
    this.show(null);
  }

  private async listDevices(): Promise<void> {
    const sel = $<HTMLSelectElement>('audioDevice');
    const list = await AudioIn.devices();
    const cur = this.host.settings.audioDevice;
    sel.innerHTML = '<option value="">Default input</option>' + '<option></option>'.repeat(list.length);
    list.forEach((d, i) => { const o = sel.options[i + 1]; o.value = d.id; o.textContent = d.name; });
    sel.value = list.some((d) => d.id === cur) ? cur : '';
  }

  private showGate(): void {
    $('tbGate').style.left = `${((this.host.settings.audioGate + 72) / 72) * 100}%`;
  }

  /** A reading from the input (about 90 a second): drawn at most once a frame. */
  frame(f: PitchFrame): void {
    const now = performance.now();
    // a note lingers a moment after the reading goes, so the needle doesn't flicker out between readings
    if (f.note !== null) { this.lastNote = f.note; this.heldUntil = now + 250; }
    if (now - this.shownAt < 16) return;
    this.shownAt = now;
    $('tbLevel').style.width = `${Math.max(0, Math.min(1, (f.level + 72) / 72)) * 100}%`;
    $('tbLevel').classList.toggle('over', f.level > this.host.settings.audioGate);
    if (f.note !== null) this.show(f);
    else if (now > this.heldUntil && this.lastNote !== null) { this.lastNote = null; this.show(null); }
  }

  private show(f: PitchFrame | null): void {
    const on = this.input.on;
    const w = tunerWords(this.host.instrument(), f?.note ?? null, f?.cents ?? 0);
    $('audioOn').textContent = on ? 'Stop listening' : 'Listen';
    $('audioOn').classList.toggle('primary', !on);
    const panel = $('tunerPanel');
    panel.classList.toggle('on', on);
    $('tunerBtn').classList.toggle('on', on); // the red dot: listening, seen from every tab
    panel.dataset.state = w.state;
    $('tbNote').textContent = w.note;
    $('tbSub').textContent = w.sub;
    $('tbCents').textContent = f ? (f.cents > 0 ? '+' : f.cents < 0 ? '−' : '±') + Math.abs(f.cents) + ' ¢' : on ? 'Play a note' : 'Listen to hear your instrument';
    $('tbNeedle').style.left = `${50 + (f ? Math.max(-50, Math.min(50, f.cents)) : 0)}%`;
    $('tbNeedle').hidden = !f;
    $('tbHz').textContent = f?.hz ? f.hz.toFixed(1) + ' Hz' : '';
  }
}
