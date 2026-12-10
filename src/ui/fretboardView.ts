// On-screen fretboard: the neck of a bass or guitar, the notes you play, and a scale's notes in a box or over the
// whole neck. The same face to the app as the piano (InstrumentView); ranges and handles are the piano's alone.
import { allSpots, fretMarker, handStep, placeNote, type Box, type Hand, type Spot } from '../core/fretboard';
import type { Instrument } from '../core/instrument';
import { pretty } from './format';
import { pointerPlay, type PointerPlayer } from './pointerPlay';
import { revealSpan, type Flash, type Hints, type InstrumentView, type KeyState } from './keyboardView';

type SpotEl = HTMLDivElement & { _t?: ReturnType<typeof setTimeout>; _fade?: ReturnType<typeof setTimeout> };

/** A released note fades out over this long (ms; the CSS's `.sp.fading`). */
export const FADE_MS = 700;
/** As heard: how much of each new reading the position takes (about 90 readings a second: settles in ~50 ms). */
const GLIDE_EASE = 0.2;
/** The box sliding to the hand's next position (ms), and how far toward it it stretches first (of the way). */
const BOX_SLIDE_MS = 160;
const REACH = 0.4;

/**
 * A scale to show: its tonic (pitch class), semitones and degree labels; in a box, or (null) over the whole neck.
 * `only`: just these pitch classes of it; `outside`: notes off the scale shown too (marked apart), each with its label;
 * `at`: only at these places (`string:fret`); `loose`: the box is drawn but hides nothing outside it.
 */
export interface ScaleShow { tonic: number; semis: readonly number[]; labels: readonly string[]; box: Box | null; only?: ReadonlySet<number>; outside?: ReadonlyMap<number, string>; at?: ReadonlySet<string>; loose?: boolean }

/** The open strings' column, in % of the neck's width; the frets share the rest equally (easier to read than to scale). */
const NUT = 3.6;

/** A string ringing after a pluck: its blur (a lens from the stopping fret to the bridge), how hard and how long it rings. */
interface Ring { svg: SVGSVGElement; path: SVGPathElement; midi: number; amp: number; tau: number; t0: number; w: number; damped: number }
const SVGNS = 'http://www.w3.org/2000/svg';
/** A note played is looked for this far ahead in the line being followed (past a slip or a missed note). */
const PLAN_AHEAD = 6;

export class FretboardView implements InstrumentView {
  private inst: Instrument | null = null;
  private byMidi = new Map<number, SpotEl[]>();
  private spots: { el: SpotEl; string: number; fret: number; midi: number }[] = [];
  private boxEl: HTMLDivElement | null = null;
  /** The box shown (frets), and the one it is reaching toward (`lo:hi`), if any. */
  private boxAt: Box | null = null;
  private reaching: string | null = null;
  private rings = new Map<number, Ring>(); // by string: a string sounds one note at a time
  private raf = 0;
  /** Where the fretting hand is, from the notes played (`core/fretboard` `Hand`): the next note goes where it moves least. */
  private hand: Hand | null = null;
  /** The line being played, fingered over the whole of it (Walking: the tab's), and how far through it the player is. */
  private plan: (Spot | null)[] | null = null;
  private planAt = 0;
  private planHit = false;
  /** The last note played (to place the next where it's heard: in its octave), and whether it was the plan's. */
  private lastMidi: number | null = null;
  private onPlan = false;
  /** A spot's left edge, in % of the neck, for a (fractional) fret. */
  private xAt: (f: number) => number = () => 0;
  private glideOn = false;
  private heard: { midi: number; cents: number } | null = null;
  private glided = new Set<SpotEl>();
  /** One spot per note played (the one a hand would likely use), not every place it can be played. */
  private oneSpot = false;
  /** With one spot: the same note's other places ringed (the Monitor), or not shown at all (Walking). */
  private altRing = true;
  /** No targets drawn (Walking: the neck shows only the notes played). */
  private quiet = false;
  private chosen = new Map<number, SpotEl>();
  private player: PointerPlayer | null = null;
  /** The place just pressed on screen: the note it plays lights there, not where a hand would likely play it. */
  private tapped: { string: number; fret: number; midi: number } | null = null;

  constructor(private el: HTMLElement) {
    pointerPlay(el, (x, y) => {
      const sp = this.spotAt(x, y);
      this.tapped = sp ?? null;
      return sp ? sp.midi : null;
    }, () => this.player);
    el.addEventListener('pointerup', () => { this.tapped = null; }); // a slide along one pitch (no new note) leaves none behind
  }

  setPlayer(p: PointerPlayer | null): void { this.player = p; this.el.classList.toggle('playable', !!p); }

  /** The string and fret under a point on screen (the open strings' column: fret 0), if it's on the neck. */
  private spotAt(x: number, y: number): FretboardView['spots'][number] | undefined {
    const neck = this.boxEl?.parentElement, inst = this.inst;
    if (!neck || !inst) return undefined;
    const r = neck.getBoundingClientRect();
    const px = ((x - r.left) / r.width) * 100, py = (y - r.top) / r.height;
    if (px < 0 || px > 100 || py < 0 || py >= 1) return undefined;
    const n = inst.strings.length, string = n - 1 - Math.floor(py * n);
    const fret = px < NUT ? 0 : Math.min(inst.frets, Math.max(1, Math.ceil((px - NUT) / ((100 - NUT) / inst.frets))));
    return this.spots.find((sp) => sp.string === string && sp.fret === fret);
  }

  /** Draw the neck for an instrument (again only if it changed). */
  setInstrument(inst: Instrument): void {
    if (this.inst?.id === inst.id) return;
    this.stopRings();
    this.inst = inst;
    const n = inst.strings.length, frets = inst.frets;
    const fw = (100 - NUT) / frets;
    const x = (f: number) => (f === 0 ? NUT / 2 : NUT + (f - 0.5) * fw);
    this.xAt = x;
    this.glided.clear();
    const y = (s: number) => ((n - 1 - s + 0.5) / n) * 100; // the lowest string at the bottom, as you look down at it
    this.el.innerHTML = '';
    this.el.style.setProperty('--strings', String(n));
    this.el.style.setProperty('--frets', String(frets)); // its least width, when the window is narrow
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
  set(m: number, state: KeyState, on: boolean): void {
    const played = state === 'down' || state === 'lh';
    if (played) for (const d of this.byMidi.get(m) ?? []) {
      // let go: the spot fades from lit to what it was; played again, it lights at once
      if (on) { clearTimeout(d._fade); d.classList.remove('fading'); }
      else if (d.classList.contains(state) || d.classList.contains('alt')) {
        d.classList.add('fading');
        clearTimeout(d._fade);
        d._fade = setTimeout(() => {
          d.classList.remove('fading');
          // As heard: it faded where it was heard; back on its fret now, unless played again
          if (!d.classList.contains('down') && !d.classList.contains('lh')) { d.style.left = this.xAt(+d.dataset.f!) + '%'; d.classList.remove('bent'); }
        }, FADE_MS);
      }
    }
    if (this.oneSpot && played && on) {
      const d = this.chosen.get(m) ?? this.play(m)?.el;
      if (d) { this.chosen.set(m, d); d.classList.add(state); }
      // the same note's other places: shown apart, not lit
      if (this.altRing) for (const o of this.byMidi.get(m) ?? []) if (o !== d) o.classList.add('alt');
    } else {
      // All: every place lights; the likeliest is remembered, so the others can step back and its string rings
      if (played && on && !this.chosen.has(m)) { const d = this.play(m)?.el; if (d) this.chosen.set(m, d); }
      for (const d of this.byMidi.get(m) ?? []) { d.classList.toggle(state, on); if (played && !on) d.classList.remove('alt'); }
      if (played && !on) this.chosen.delete(m);
    }
    if (played) this.aside(m);
    if (state === 'down' && this.glideOn) this.place();
  }

  /** A note lit at several places: all but the likeliest (`pick`: in the box shown, else nearest the last note) step
   *  back. A note with one place shows in full, wherever it is. */
  private aside(m: number): void {
    const best = this.chosen.get(m);
    for (const d of this.byMidi.get(m) ?? []) d.classList.toggle('aside', !!best && d !== best && (d.classList.contains('down') || d.classList.contains('lh')));
  }

  /** Pitch as heard (an audio input): on, a lit note sits where its pitch falls, a sharp one part way to the next fret,
   *  a flat one to the fret below, following bends and vibrato; off, every note sits on its fret. */
  setGlide(on: boolean): void {
    this.glideOn = on;
    this.el.classList.toggle('glide', on);
    if (!on) this.heard = null;
    this.place();
  }

  /**
   * Show a played note at one spot (the one a hand would likely use) or at every place it can be played; with one
   * spot, `altRing` rings its other places (else they show nothing).
   */
  setOneSpot(on: boolean, altRing = true): void {
    this.oneSpot = on;
    this.altRing = altRing;
    for (const sp of this.spots) sp.el.classList.remove('alt');
    this.chosen.clear();
  }

  /** A pitch reading: the nearest note and how far off it is, in cents (null: nothing heard). */
  glide(midi: number | null, cents: number): void {
    if (!this.glideOn) return;
    // eased toward each reading (a new note starts where it's read): the spot glides instead of twitching
    const c = Math.max(-50, Math.min(50, cents)), was = this.heard;
    this.heard = midi === null ? null : { midi, cents: was && was.midi === midi ? was.cents + (c - was.cents) * GLIDE_EASE : c };
    this.place();
  }

  /** Where a fret's spot sits for a pitch `cents` off it: that far toward the next fret up (or down). */
  private xOff(f: number, cents: number): number {
    const x = this.xAt, frac = Math.abs(cents) / 100;
    if (!frac) return x(f);
    const to = cents > 0 ? x(f + 1) : f > 0 ? x(f - 1) : x(0) - (x(1) - x(0));
    return Math.max(0, Math.min(100, x(f) + (to - x(f)) * frac));
  }

  private place(): void {
    const h = this.heard;
    const now = new Set<SpotEl>();
    if (h) for (const d of this.byMidi.get(h.midi) ?? []) if (d.classList.contains('down')) now.add(d);
    for (const d of this.glided) if (!now.has(d) && !d.classList.contains('fading')) { d.style.left = this.xAt(+d.dataset.f!) + '%'; d.classList.remove('bent'); }
    for (const d of now) { d.style.left = this.xOff(+d.dataset.f!, h!.cents) + '%'; d.classList.toggle('bent', h!.cents !== 0); }
    this.glided = now;
  }

  /** A graded note's verdict, briefly: at every place it's played, or (One) only where it was played. */
  flash(m: number, cls: Flash): void {
    const one = this.oneSpot ? this.chosen.get(m) ?? this.pick(m)?.el : null;
    for (const d of one ? [one] : this.byMidi.get(m) ?? []) {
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

  /** Quiet: no targets on the neck, only the notes played (hints asked for are dropped). */
  setQuiet(on: boolean): void {
    this.quiet = on;
    if (on) this.clearHints();
  }

  /** Targets: a small dot on every spot of an allowed pitch class (in `range`); the suggestion filled and labelled. */
  addHints({ targets, notes, label = () => '', range }: Hints): void {
    if (this.quiet) return;
    for (const { el, midi } of this.spots) {
      if (notes.includes(midi)) { el.classList.add('sug'); el.firstElementChild!.textContent = label(midi); }
      else if (targets.includes(midi % 12) && (!range || (midi >= range.lo && midi <= range.hi))) el.classList.add('tgt');
    }
  }

  clearHints(): void {
    for (const { el } of this.spots) { el.classList.remove('tgt', 'sug'); if (!el.classList.contains('sc')) el.firstElementChild!.textContent = ''; }
  }

  /** The next note to play (Walking's Next note): a dotted outline at one spot; null clears it. */
  showAhead(at: { string: number; fret: number } | null): void {
    const now = at ? this.spots.find((sp) => sp.string === at.string && sp.fret === at.fret) : undefined;
    for (const sp of this.spots) if (sp !== now) sp.el.classList.remove('ahead');
    now?.el.classList.add('ahead');
  }

  /** A scale over the neck, each note labelled with its degree: the tonic filled, its 3rd, 5th and 7th ringed; null clears it. */
  showScale(sc: ScaleShow | null): void {
    const deg = new Map(sc ? sc.semis.map((s, i) => [(sc.tonic + s) % 12, i]) : []);
    for (const { el, string, fret, midi } of this.spots) {
      const there = !sc?.at || sc.at.has(string + ':' + fret);
      const pc = midi % 12, d = !there || (sc?.only && !sc.only.has(pc)) ? undefined : deg.get(pc);
      const xo = there ? sc?.outside?.get(pc) : undefined;
      const out = !!sc?.box && !sc.loose && (fret < sc.box.lo || fret > sc.box.hi);
      const on = (d !== undefined || xo !== undefined) && !out;
      el.classList.toggle('sc', on);
      el.classList.toggle('xo', on && d === undefined);
      el.classList.toggle('root', on && d === 0);
      // the chord's 3rd, 5th and 7th, in any scale: by the degree's number (b3, #5, bb7…)
      el.classList.toggle('ct', on && d !== undefined && d > 0 && /^[b#]*[357]$/.test(sc!.labels[d]));
      el.classList.toggle('out', out);
      el.firstElementChild!.textContent = !on ? '' : pretty(d !== undefined ? sc!.labels[d] : xo!);
    }
    // the box moved under notes held: which of their places step back may have changed
    for (const m of new Set(this.spots.filter((sp) => sp.el.classList.contains('down') || sp.el.classList.contains('lh')).map((sp) => sp.midi))) this.aside(m);
    const box = this.boxEl;
    if (!box || !this.inst) return;
    const was = box.hidden ? null : this.boxAt;
    box.hidden = !sc?.box;
    this.boxAt = sc?.box ?? null;
    // the same box again (another redraw) while it reaches: it keeps reaching
    if (was && sc?.box && was.lo === sc.box.lo && was.hi === sc.box.hi && this.reaching) return;
    this.reaching = null;
    // shown afresh: in place at once; moved: it slides there (and from a reach, settles back to its frets)
    if (sc?.box) this.drawBox(sc.box.lo, sc.box.hi, was ? BOX_SLIDE_MS : 0, 'ease-out');
  }

  /**
   * The hand getting ready to shift: just before the next note, which the hand plays in box `next`, the box shown
   * stretches part way toward it over `ms` (then `showScale` slides it there). Nothing if it stays put.
   */
  reachBox(next: Box, ms: number): void {
    const cur = this.boxAt, box = this.boxEl;
    if (!cur || !box || box.hidden) return;
    const key = next.lo + ':' + next.hi;
    if (this.reaching === key || (next.lo === cur.lo && next.hi === cur.hi)) return;
    this.reaching = key;
    let { lo, hi } = cur;
    if (next.hi > cur.hi) hi += Math.max(0.6, (next.hi - cur.hi) * REACH);
    if (next.lo < cur.lo) lo -= Math.max(0.6, (cur.lo - next.lo) * REACH);
    this.drawBox(Math.max(0, lo), Math.min(this.inst!.frets, hi), ms, 'ease-in');
  }

  /** The box from fret `lo` to `hi` (fractional: a reach), moving there over `ms`. */
  private drawBox(lo: number, hi: number, ms: number, ease: string): void {
    const box = this.boxEl!, fw = (100 - NUT) / this.inst!.frets;
    const a = lo >= 1 ? NUT + (lo - 1) * fw : Math.max(0, lo) * NUT, b = NUT + hi * fw; // below fret 1: into the open strings' column
    box.style.transition = ms > 0 ? `left ${ms}ms ${ease}, width ${ms}ms ${ease}` : 'none';
    Object.assign(box.style, { left: a + '%', width: b - a + '%' });
    revealSpan(this.el, a, b, ms > 0); // a cropped neck (a phone) follows the box
  }

  /** A note played on the neck: one string rings, the one a hand would likely use (`pick`; the spot lit, with One), as a faint blur from its fret to the bridge that dies away, longer on a bass; `damp` stops it. */
  pluck(m: number, vel: number): void {
    const inst = this.inst, neck = this.boxEl?.parentElement;
    if (!inst || !neck || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const lit = this.chosen.get(m);
    const sp = (lit && this.spots.find((x) => x.el === lit)) || this.pick(m);
    if (!sp) return;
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

  /** Where a hand would likely play a note: in the box shown, else nearest the last note's fret. */
  /**
   * Where a note would be played now: in the box shown if it's there, else anywhere; of those, the place that moves
   * the hand least (`placeNote`: a 4-fret reach, open strings free, a shift costing by how far). Doesn't move the hand.
   */
  private pick(m: number): { el: SpotEl; string: number; fret: number; midi: number } | undefined {
    let cands = this.spots.filter((sp) => sp.midi === m);
    const inBox = cands.filter((sp) => !this.boxEl!.hidden && !sp.el.classList.contains('out'));
    if (inBox.length) cands = inBox;
    const at = this.inst && placeNote(this.inst, m, this.hand, cands);
    return at ? cands.find((c) => c.string === at.spot.string && c.fret === at.spot.fret) : undefined;
  }

  /**
   * The line the player is following, fingered over the whole of it (null: none). A note played is its next note
   * with that pitch (a few ahead, past a slip or a miss) is played where the plan has it; anything else, by the hand.
   */
  setPlan(spots: (Spot | null)[] | null): void {
    this.plan = spots;
    this.restartPlan();
  }

  /** From the plan's start again, as if nothing had been played (notes before the line starts: a count-in's). */
  restartPlan(): void {
    this.planAt = 0;
    this.planHit = false;
    this.lastMidi = null;
    this.onPlan = false;
  }

  /**
   * Where the plan's note `i` will likely be played: on the plan while the player follows it (nothing played yet,
   * or the last note played was one of the plan's: so also in the moment between a beat and its note); off it, the same note in the octave nearest the last note
   * played, where the hand is now (as `play` would place it).
   */
  aheadOf(i: number): { string: number; fret: number } | null {
    const p = this.plan?.[i], inst = this.inst;
    if (!p || !inst) return null;
    if (this.lastMidi === null || this.onPlan) return p;
    let m = p.midi;
    while (m - this.lastMidi > 6 && m - 12 >= inst.lo) m -= 12;
    while (this.lastMidi - m > 6 && m + 12 <= inst.hi) m += 12;
    return this.pick(m) ?? p;
  }

  private planned(m: number): ReturnType<FretboardView['pick']> {
    const plan = this.plan;
    if (!plan) return undefined;
    const end = this.planHit ? Math.min(plan.length, this.planAt + PLAN_AHEAD) : plan.length; // the first note: anywhere (a start part way in)
    for (let k = this.planAt; k < end; k++) {
      const p = plan[k];
      if (p?.midi !== m) continue;
      const sp = this.spots.find((x) => x.string === p.string && x.fret === p.fret);
      if (!sp) return undefined;
      this.planAt = k + 1;
      this.planHit = true;
      return sp;
    }
    return undefined;
  }

  /** A note played: where the plan has it, else its place by the hand (`pick`); the hand moves there. */
  private play(m: number): ReturnType<FretboardView['pick']> {
    const on = this.planned(m);
    const tap = this.tapped?.midi === m ? this.spots.find((x) => x.string === this.tapped!.string && x.fret === this.tapped!.fret) : undefined;
    this.tapped = null;
    const sp = tap ?? on ?? this.pick(m);
    if (sp && this.inst) this.hand = handStep(this.hand, sp).hand;
    this.lastMidi = m;
    this.onPlan = !!on;
    return sp;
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
    this.hand = null;
  }

  // the piano's alone: no split, range or handles on the neck (yet)
  markSplit(): void {}
  markRange(): void {}
  showZones(): void {}
  setHandles(): void {}
}
