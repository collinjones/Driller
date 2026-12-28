// On-screen piano: pressed keys, verdict flashes, target hints, split point; zones and draggable handles for setting ranges.
import type { Handle, Zone } from './handsZones';
import { pointerPlay, type PointerPlayer } from './pointerPlay';

const BLACK = new Set([1, 3, 6, 8, 10]);
/** Target dots reach this far (semitones) either side of the suggestion. */
const NEAR = 7;
/** Keys you hold: right hand (or one hand) and left hand. */
export type KeyState = 'down' | 'lh';
export type Flash = 'good' | 'bad' | 'warn';

export interface Hints {
  /** Pitch classes allowed now. */
  targets: number[];
  /** The suggested keys. */
  notes: number[];
  label?: (midi: number) => string;
  range?: { lo: number; hi: number };
  hand?: string;
  /** The suggestion is for the next chord: the current one is voiced already. */
  ahead?: boolean;
}

/** What the app asks of the instrument on screen: the piano (KeyboardView) or a neck (FretboardView). */
export interface InstrumentView {
  readonly isDragging: boolean;
  set(m: number, state: KeyState, on: boolean): void;
  flash(m: number, cls: Flash): void;
  showHints(h: Hints): void;
  addHints(h: Hints): void;
  clearHints(): void;
  markSplit(split: number): void;
  markRange(range: { lo: number; hi: number } | null): void;
  showZones(zones: Zone[] | null): void;
  setHandles(handles: Handle[] | null, cb?: { move: (id: Handle['id'], m: number) => void; end?: () => void } | null): void;
  /** Where a key or fret pressed on screen sounds (null: pressing plays nothing). */
  setPlayer(p: PointerPlayer | null): void;
}

/**
 * On a narrow screen the piano and the neck keep keys and frets wide enough to read, and their strip scrolls
 * (`#instScroll`) rather than squeezing them. This brings the span from `a` to `b` (% of `el`'s width) into view,
 * centred, if it isn't already; nothing when the strip isn't cropped (a wide window).
 */
export function revealSpan(el: HTMLElement, a: number, b: number, smooth = false): void {
  const sc = el.parentElement;
  if (!sc || sc.scrollWidth <= sc.clientWidth + 1) return;
  const w = el.offsetWidth, x0 = (a / 100) * w, x1 = (b / 100) * w, view = sc.clientWidth;
  if (x0 >= sc.scrollLeft - 1 && x1 <= sc.scrollLeft + view + 1) return;
  sc.scrollTo({ left: (x0 + x1) / 2 - view / 2, behavior: smooth ? 'smooth' : 'auto' });
}

export class KeyboardView implements InstrumentView {
  private keys = new Map<number, HTMLDivElement & { _t?: ReturnType<typeof setTimeout> }>();
  private lastStrong = '';
  private zoneLayer: HTMLDivElement;
  private handles: Handle[] = [];
  private grips = new Map<string, HTMLDivElement>();
  private onMove: (id: Handle['id'], m: number) => void = () => {};
  private onEnd: () => void = () => {};
  private dragging: Handle['id'] | null = null;
  private player: PointerPlayer | null = null;

  constructor(private el: HTMLElement, readonly lo = 36, readonly hi = 96) {
    el.innerHTML = '';
    const whites: number[] = [];
    for (let m = lo; m <= hi; m++) if (!BLACK.has(m % 12)) whites.push(m);
    el.style.setProperty('--whites', String(whites.length)); // its width: a fixed width a white key (#kbd's --kw)
    const ww = 100 / whites.length;
    for (let m = lo; m <= hi; m++) {
      const black = BLACK.has(m % 12);
      const k = document.createElement('div');
      k.className = 'k ' + (black ? 'b' : 'w');
      k.dataset.m = String(m);
      if (black) {
        const wi = whites.indexOf(m - 1);
        Object.assign(k.style, { left: (wi + 1) * ww - ww * 0.3 + '%', width: ww * 0.6 + '%' });
      } else {
        const wi = whites.indexOf(m);
        Object.assign(k.style, { left: wi * ww + '%', width: ww + '%' });
        if (m % 12 === 0) {
          const l = document.createElement('div');
          l.className = 'lab';
          l.textContent = 'C' + (m / 12 - 1);
          k.appendChild(l);
        }
      }
      el.appendChild(k);
      this.keys.set(m, k);
    }
    this.zoneLayer = document.createElement('div');
    this.zoneLayer.className = 'zones';
    el.appendChild(this.zoneLayer);
    this.initDrag();
    // a key pressed plays it, unless the range's handles are up (a press there moves a handle)
    pointerPlay(el, (x, y) => {
      const k = document.elementFromPoint(x, y)?.closest<HTMLElement>('.k');
      return k && el.contains(k) ? +k.dataset.m! : null;
    }, () => this.player, () => this.handles.length > 0);
    // cropped (a phone): open on the middle two octaves, and again when the strip's width changes (turned)
    const sc = el.parentElement;
    if (sc) new ResizeObserver(() => this.reveal(48, 72)).observe(sc);
  }

  /** Bring keys lo–hi into view when the piano is cropped (`revealSpan`). */
  reveal(lo: number, hi: number, smooth = false): void { revealSpan(this.el, this.pct(lo, false), this.pct(hi, true), smooth); }
  private followAt = 0;

  get isDragging(): boolean { return this.dragging !== null; }

  setPlayer(p: PointerPlayer | null): void { this.player = p; this.el.classList.toggle('playable', !!p); }

  set(m: number, state: KeyState, on: boolean): void {
    this.keys.get(m)?.classList.toggle(state, on);
    // a key lit off the cropped strip: it scrolls there, at most every 600 ms (both hands lit far apart don't fight)
    if (on && (state === 'down' || state === 'lh') && performance.now() - this.followAt > 600) {
      this.followAt = performance.now();
      this.reveal(m, m, true);
    }
  }

  flash(m: number, cls: Flash): void {
    const k = this.keys.get(m);
    if (!k) return;
    k.classList.remove('good', 'bad', 'warn');
    k.classList.add(cls);
    clearTimeout(k._t);
    k._t = setTimeout(() => k.classList.remove(cls), 350);
  }

  /**
   * Hints, three looks kept apart from the keys you play (filled blue):
   * - `targets`: keys with an allowed pitch class get a small dot: within `range`, if given, and within a 5th of the
   *   suggestion, if there is one (the other choices near the hand, not every octave);
   * - `notes`, the suggestion: filled rose and labelled (e.g. with its function, "b7"), pulsing once when new;
   * - with `ahead`, the suggestion is for the chord after the one you hold: outlined (dashed), not filled.
   */
  showHints(h: Hints): void {
    this.clearHints();
    this.addHints(h);
  }

  /** As showHints, without clearing: for two hands' hints at once (each with its own range and `hand`, 'L:' or 'R:'). */
  addHints({ targets, notes, label = () => '', range, hand = '', ahead = false }: Hints): void {
    // a suggestion pulses when it's new: each hand's is remembered apart
    const key = hand + (ahead ? '>' : '') + notes.join();
    const fresh = !this.lastStrong.split('|').includes(key);
    this.lastStrong = hand ? [...this.lastStrong.split('|').filter((k) => !k.startsWith(hand)), key].join('|') : key;
    const lo = Math.max(range?.lo ?? -Infinity, notes.length ? Math.min(...notes) - NEAR : -Infinity);
    const hi = Math.min(range?.hi ?? Infinity, notes.length ? Math.max(...notes) + NEAR : Infinity);
    for (const [m, k] of this.keys) {
      if (notes.includes(m)) {
        k.classList.add(ahead ? 'ahead' : 'sug');
        const tag = document.createElement('span');
        tag.className = 'hl';
        tag.textContent = label(m);
        k.appendChild(tag);
        if (fresh) { void k.offsetWidth; k.classList.add('fresh'); } // reflow restarts the pulse
      } else if (targets.includes(m % 12) && m >= lo && m <= hi) k.classList.add('tgt');
    }
  }
  clearHints(): void {
    for (const k of this.keys.values()) {
      k.classList.remove('tgt', 'sug', 'ahead', 'fresh');
      k.querySelector('.hl')?.remove();
    }
  }

  /** The current chord's root: a strip along the front of every key with it (null: none). Kept apart from the hints, which come and go. */
  markRoot(pc: number | null): void {
    for (const [m, k] of this.keys) k.classList.toggle('root', pc !== null && m % 12 === pc);
  }

  /** Lines: a marker at the split point (0 = none). */
  markSplit(split: number): void {
    for (const [m, k] of this.keys) k.classList.toggle('split', m === split);
  }

  /** Comping: dim the keys outside the left-hand range and mark its ends (null = no range). */
  markRange(range: { lo: number; hi: number } | null): void {
    for (const [m, k] of this.keys) {
      k.classList.toggle('out', !!range && (m < range.lo || m > range.hi));
      k.classList.toggle('edge-lo', !!range && m === range.lo);
      k.classList.toggle('edge-hi', !!range && m === range.hi);
    }
    if (range) this.reveal(range.lo, range.hi);
  }

  /**
   * A preview of where each hand plays, while a setting is hovered: a labelled band over each zone's keys (`cls`
   * styles it), the keys outside every zone dimmed. null clears it.
   */
  showZones(zones: Zone[] | null): void {
    const inZone = (m: number) => !!zones?.some((z) => m >= z.lo && m <= z.hi);
    for (const [m, k] of this.keys) k.classList.toggle('zone-out', !!zones && !inZone(m));
    this.el.classList.toggle('zoned', !!zones);
    const pct = (m: number, end: boolean) => this.pct(m, end);
    const html = (zones ?? []).filter((z) => z.hi >= this.lo && z.lo <= this.hi).map((z) => {
      const a = pct(z.lo, false), b = pct(z.hi, true);
      return `<div class="zone ${z.cls}" style="left:${a}%;width:${b - a}%"><span>${z.label}</span></div>`;
    }).join('');
    if (this.zoneLayer.innerHTML !== html) this.zoneLayer.innerHTML = html;
    if (zones?.length) this.reveal(Math.min(...zones.map((z) => z.lo)), Math.max(...zones.map((z) => z.hi)), true);
  }

  /** Where key m starts (or ends), in % of the keyboard's width. */
  private pct(m: number, end: boolean): number {
    const k = this.keys.get(Math.min(this.hi, Math.max(this.lo, m)))!;
    return parseFloat(k.style.left) + (end ? parseFloat(k.style.width) : 0);
  }

  private edgePct(h: Pick<Handle, 'edge'>, m: number): number { return this.pct(m, h.edge === 'right'); }

  /**
   * Handles on the piano that set a range: drag one, or press anywhere on the keys to bring the nearer one there.
   * Each snaps to its `allowed` keys; arrow keys move a focused one. `move` reports a new key (the caller stores it
   * and calls this again); `end` when a drag is let go. null removes them.
   */
  setHandles(handles: Handle[] | null, cb: { move: (id: Handle['id'], m: number) => void; end?: () => void } | null = null): void {
    this.handles = handles ?? [];
    if (cb) { this.onMove = cb.move; this.onEnd = cb.end ?? (() => {}); }
    this.el.classList.toggle('editable', this.handles.length > 0);
    if (!this.handles.length) this.dragging = null;
    // off the map before leaving the page: removing a focused grip fires focusout, whose handler may call back in here
    const gone = [...this.grips].filter(([id]) => !this.handles.some((h) => h.id === id));
    for (const [id] of gone) this.grips.delete(id);
    for (const [, g] of gone) g.remove();
    for (const h of this.handles) {
      let g = this.grips.get(h.id);
      if (!g) {
        g = document.createElement('div');
        g.className = 'grip ' + h.edge;
        g.tabIndex = 0;
        g.setAttribute('role', 'slider');
        g.dataset.id = h.id;
        g.innerHTML = '<span class="knob"></span>';
        g.addEventListener('keydown', (e) => this.gripKey(e, g!.dataset.id as Handle['id']));
        this.el.appendChild(g);
        this.grips.set(h.id, g);
      }
      g.style.left = this.edgePct(h, h.at) + '%';
      g.querySelector('.knob')!.textContent = h.label;
      g.setAttribute('aria-label', h.aria);
      g.setAttribute('aria-valuetext', h.label);
      g.setAttribute('aria-valuenow', String(h.at));
      g.setAttribute('aria-valuemin', String(h.allowed[0]));
      g.setAttribute('aria-valuemax', String(h.allowed[h.allowed.length - 1]));
      g.classList.toggle('active', this.dragging === h.id);
    }
  }

  private gripKey(e: KeyboardEvent, id: Handle['id']): void {
    const h = this.handles.find((x) => x.id === id);
    if (!h) return;
    const i = h.allowed.indexOf(h.at);
    const k = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? i - 1
      : e.key === 'Home' ? 0 : e.key === 'End' ? h.allowed.length - 1 : -2;
    if (k === -2) return;
    e.preventDefault();
    e.stopPropagation();
    const m = h.allowed[Math.max(0, Math.min(h.allowed.length - 1, k))];
    if (m !== h.at) this.onMove(id, m);
  }

  private initDrag(): void {
    const xPct = (e: PointerEvent) => { const r = this.el.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * 100; };
    const follow = (e: PointerEvent) => {
      const h = this.handles.find((x) => x.id === this.dragging);
      if (!h) return;
      const x = xPct(e);
      let best = h.at, bestD = Infinity;
      for (const m of h.allowed) { const d = Math.abs(this.edgePct(h, m) - x); if (d < bestD) { best = m; bestD = d; } }
      if (best !== h.at) this.onMove(h.id, best);
    };
    this.el.addEventListener('pointerdown', (e) => {
      if (!this.handles.length || e.button !== 0) return;
      const onGrip = (e.target as HTMLElement).closest<HTMLElement>('.grip')?.dataset.id;
      const x = xPct(e);
      const h = this.handles.find((x) => x.id === onGrip)
        ?? [...this.handles].sort((a, b) => Math.abs(this.edgePct(a, a.at) - x) - Math.abs(this.edgePct(b, b.at) - x))[0];
      e.preventDefault();
      this.dragging = h.id;
      this.el.classList.add('dragging');
      this.grips.get(h.id)?.classList.add('active');
      this.grips.get(h.id)?.focus({ preventScroll: true });
      try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic events have no live pointer */ }
      follow(e);
    });
    this.el.addEventListener('pointermove', (e) => { if (this.dragging) follow(e); });
    const stop = () => {
      if (!this.dragging) return;
      this.grips.get(this.dragging)?.classList.remove('active');
      this.dragging = null;
      this.el.classList.remove('dragging');
      this.onEnd();
    };
    this.el.addEventListener('pointerup', stop);
    this.el.addEventListener('pointercancel', stop);
  }
}
