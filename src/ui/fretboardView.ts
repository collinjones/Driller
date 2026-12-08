// On-screen fretboard: the neck of a bass or guitar, the notes you play, and a scale's notes in a box or over the
// whole neck. The same face to the app as the piano (InstrumentView); ranges and handles are the piano's alone.
import { allSpots, fretMarker, type Box } from '../core/fretboard';
import type { Instrument } from '../core/instrument';
import { pretty } from './format';
import type { Flash, Hints, InstrumentView, KeyState } from './keyboardView';

type SpotEl = HTMLDivElement & { _t?: ReturnType<typeof setTimeout> };

/** A scale to show: its tonic (pitch class), semitones and degree labels; in a box, or (null) over the whole neck. */
export interface ScaleShow { tonic: number; semis: readonly number[]; labels: readonly string[]; box: Box | null }

/** The open strings' column, in % of the neck's width; the frets share the rest equally (easier to read than to scale). */
const NUT = 3.6;

/** A string ringing after a pluck: its blur (a lens from the stopping fret to the bridge), how hard and how long it rings. */
interface Ring { svg: SVGSVGElement; path: SVGPathElement; midi: number; amp: number; tau: number; t0: number; w: number; damped: number }
const SVGNS = 'http://www.w3.org/2000/svg';

export class FretboardView implements InstrumentView {
  private inst: Instrument | null = null;
  private byMidi = new Map<number, SpotEl[]>();
  private spots: { el: SpotEl; string: number; fret: number; midi: number }[] = [];
  private boxEl: HTMLDivElement | null = null;
  private rings = new Map<number, Ring>(); // by string: a string sounds one note at a time
  private raf = 0;
  private lastFret: number | null = null;

  constructor(private el: HTMLElement) {}

  /** Draw the neck for an instrument (again only if it changed). */
  setInstrument(inst: Instrument): void {
    if (this.inst?.id === inst.id) return;
    this.stopRings();
    this.inst = inst;
    const n = inst.strings.length, frets = inst.frets;
    const fw = (100 - NUT) / frets;
    const x = (f: number) => (f === 0 ? NUT / 2 : NUT + (f - 0.5) * fw);
    const y = (s: number) => ((n - 1 - s + 0.5) / n) * 100; // the lowest string at the bottom, as you look down at it
    this.el.innerHTML = '';
    this.el.style.setProperty('--strings', String(n));
    const neck = document.createElement('div');
    neck.className = 'neck';
    let html = `<div class="nut" style="left:${NUT}%"></div>`;
    for (let f = 1; f <= frets; f++) html += `<div class="wire" style="left:${NUT + f * fw}%"></div>`;
    for (let f = 1; f <= frets; f++) {
      const m = fretMarker(f);
      if (m === 1) html += `<div class="mark" style="left:${x(f)}%;top:50%"></div>`;
      if (m === 2) html += `<div class="mark" style="left:${x(f)}%;top:${n > 4 ? 30 : 25}%"></div><div class="mark" style="left:${x(f)}%;top:${n > 4 ? 70 : 75}%"></div>`;
    }
    inst.strings.forEach((_, s) => { html += `<div class="str" style="top:${y(s)}%;--w:${(1 + (n - 1 - s) * (inst.family === 'bass' ? 0.5 : 0.3)).toFixed(1)}px"></div>`; });
    html += '<div class="fbox" hidden></div>';
    neck.innerHTML = html;
    this.boxEl = neck.querySelector('.fbox');
    this.spots = [];
    this.byMidi.clear();
    for (const sp of allSpots(inst)) {
      const d = document.createElement('div') as SpotEl;
      d.className = 'sp';
      d.dataset.m = String(sp.midi);
      d.dataset.s = String(sp.string);
      d.dataset.f = String(sp.fret);
      Object.assign(d.style, { left: x(sp.fret) + '%', top: y(sp.string) + '%' });
      d.innerHTML = '<span></span>';
      neck.appendChild(d);
      this.spots.push({ el: d, ...sp });
      const list = this.byMidi.get(sp.midi) ?? [];
      list.push(d);
      this.byMidi.set(sp.midi, list);
    }
    const nums = document.createElement('div');
    nums.className = 'fnums';
    nums.innerHTML = Array.from({ length: frets + 1 }, (_, f) => fretMarker(f) || f === 0 ? `<span style="left:${x(f)}%">${f}</span>` : '').join('');
    this.el.append(neck, nums);
  }

  get isDragging(): boolean { return false; }

  /** A note you hold: every place it's played lights (the pitch is all the input knows). */
  set(m: number, state: KeyState, on: boolean): void { for (const d of this.byMidi.get(m) ?? []) d.classList.toggle(state, on); }

  flash(m: number, cls: Flash): void {
    for (const d of this.byMidi.get(m) ?? []) {
      d.classList.remove('good', 'bad', 'warn');
      d.classList.add(cls);
      clearTimeout(d._t);
      d._t = setTimeout(() => d.classList.remove(cls), 350);
    }
  }

  showHints(h: Hints): void {
    this.clearHints();
    this.addHints(h);
  }

  /** Targets: a small dot on every spot of an allowed pitch class (in `range`); the suggestion filled and labelled. */
  addHints({ targets, notes, label = () => '', range }: Hints): void {
    for (const { el, midi } of this.spots) {
      if (notes.includes(midi)) { el.classList.add('sug'); el.firstElementChild!.textContent = label(midi); }
      else if (targets.includes(midi % 12) && (!range || (midi >= range.lo && midi <= range.hi))) el.classList.add('tgt');
    }
  }

  clearHints(): void {
    for (const { el } of this.spots) { el.classList.remove('tgt', 'sug'); if (!el.classList.contains('sc')) el.firstElementChild!.textContent = ''; }
  }

  /** A scale over the neck, each note labelled with its degree: the tonic filled, its 3rd, 5th and 7th ringed; null clears it. */
  showScale(sc: ScaleShow | null): void {
    const deg = new Map(sc ? sc.semis.map((s, i) => [(sc.tonic + s) % 12, i]) : []);
    const seven = sc?.semis.length === 7;
    for (const { el, fret, midi } of this.spots) {
      const d = deg.get(midi % 12);
      const out = !!sc?.box && (fret < sc.box.lo || fret > sc.box.hi);
      const on = d !== undefined && !out;
      el.classList.toggle('sc', on);
      el.classList.toggle('root', on && d === 0);
      el.classList.toggle('ct', on && seven && (d === 2 || d === 4 || d === 6));
      el.classList.toggle('out', out);
      el.firstElementChild!.textContent = on ? pretty(sc!.labels[d!]) : '';
    }
    const box = this.boxEl;
    if (!box || !this.inst) return;
    box.hidden = !sc?.box;
    if (sc?.box) {
      const fw = (100 - NUT) / this.inst.frets;
      const a = sc.box.lo === 0 ? 0 : NUT + (sc.box.lo - 1) * fw, b = NUT + sc.box.hi * fw;
      Object.assign(box.style, { left: a + '%', width: b - a + '%' });
    }
  }

  /** A note played on the neck: one string rings, the one a hand would likely use (in the box shown, else nearest the last
   *  note's fret), as a faint blur from its fret to the bridge that dies away, longer on a bass; `damp` stops it. */
  pluck(m: number, vel: number): void {
    const inst = this.inst, neck = this.boxEl?.parentElement;
    if (!inst || !neck || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cands = this.spots.filter((sp) => sp.midi === m);
    const inBox = cands.filter((sp) => !this.boxEl!.hidden && !sp.el.classList.contains('out'));
    if (inBox.length) cands = inBox;
    if (!cands.length) return;
    const ref = this.lastFret ?? 0;
    const sp = cands.reduce((a, b) => (Math.abs(b.fret - ref) < Math.abs(a.fret - ref) ? b : a));
    this.lastFret = sp.fret;
    const n = inst.strings.length, bass = inst.family === 'bass';
    const old = this.rings.get(sp.string);
    old?.svg.remove();
    const fw = (100 - NUT) / inst.frets;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'ring');
    svg.setAttribute('viewBox', '0 -10 100 20');
    svg.setAttribute('preserveAspectRatio', 'none');
    const x0 = NUT + sp.fret * fw;
    Object.assign(svg.style, { left: x0 + '%', width: 100 - x0 + '%', top: ((n - 1 - sp.string + 0.5) / n) * 100 + '%' });
    const path = document.createElementNS(SVGNS, 'path');
    svg.appendChild(path);
    neck.insertBefore(svg, this.boxEl);
    const v = Math.max(0.25, Math.min(1, vel / 110));
    this.rings.set(sp.string, {
      svg, path, midi: m, t0: performance.now(), damped: 0,
      amp: (bass ? 2.6 : 1.8) * v, tau: bass ? 900 : 600, w: 1 + (n - 1 - sp.string) * (bass ? 0.5 : 0.3),
    });
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  /** The note let go: its string stops ringing (quickly, as a finger lifts off it). */
  damp(m: number): void {
    const now = performance.now();
    for (const r of this.rings.values()) if (r.midi === m && !r.damped) r.damped = now;
  }

  private tick = (now: number): void => {
    this.raf = 0;
    for (const [s, r] of this.rings) {
      const t = now - r.t0;
      let a = r.amp * Math.exp(-t / r.tau) * Math.min(1, t / 25); // a few ms to be pulled and let go
      if (r.damped) a *= Math.exp(-(now - r.damped) / 70);
      if (a < 0.12 && t > 25) { r.svg.remove(); this.rings.delete(s); continue; }
      // the blur shimmers a little, as two near partials beat; a lens with its widest point a third of the way to the bridge
      const h = r.w / 2 + a * (0.9 + 0.1 * Math.sin(t / 45));
      const hw = r.w / 2;
      r.path.setAttribute('d', `M0,${-hw} C30,${-h * 1.3} 55,${-h * 1.1} 100,${-hw} L100,${hw} C55,${h * 1.1} 30,${h * 1.3} 0,${hw}Z`);
      r.svg.style.opacity = String(Math.min(1, 0.35 + a / r.amp * 0.5));
    }
    if (this.rings.size) this.raf = requestAnimationFrame(this.tick);
  };

  private stopRings(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const r of this.rings.values()) r.svg.remove();
    this.rings.clear();
    this.lastFret = null;
  }

  // the piano's alone: no split, range or handles on the neck (yet)
  markSplit(): void {}
  markRange(): void {}
  showZones(): void {}
  setHandles(): void {}
}
