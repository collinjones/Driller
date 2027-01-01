// The chart grid: bars, chord names, one mark per graded beat, current-position highlight.
import type { KeyRun } from '../core/think';
import { moveText, shortBand } from './think';
import { barGroups, pageBars, pageBeat, type Bar, type Chart } from '../core/chart';
import { noteLbl, pretty } from './format';
import { fillIcons } from './icons';
import { WORD_SHORT, wordInk } from './wordInk';

/** Bars per row of the chart grid (see .chart in styles.css). */
const PER_ROW = 4;

export type MarkClass = 'good' | 'bad' | 'warn' | 'miss';

/** How long a finger rests on a chord before its card shows (ms), and how far it may stray first (px). */
const LONG_PRESS_MS = 400;
const TOUCH_SLOP = 10;
/** A finger or a pencil: no hover, so a press stands in for it. */
const byFinger = (e: PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';

/** A bar's piece of a stitched solo, as the chart's ribbon draws it. */
export interface StitchCell {
  colour: number;
  kind: 'start' | 'continues' | 'splice' | 'breath' | 'rest';
  rest: boolean;
  piece: number;
  /** Beats of the bar it fills. */
  beats: number;
  /** Where the piece starts: its player and tune. */
  label: string;
  head: string;
  body: string;
  /** The piece being played. */
  now?: boolean;
  /** Notes in it were moved to fit the chord scale (Fit). */
  adjusted?: boolean;
  /** The jazz words heard in it (core/stitch `Word`s), shown as chips under the ribbon. */
  words?: readonly string[];
  /** The cell locked (the dice keeps it), picked to reroll (the dice rerolls only the picked). */
  locked?: boolean;
  picked?: boolean;
  /** Its own colour (a walking line's phrase: its technique's), in place of the source's. */
  ink?: string;
  /** The cell's index in the solo (what its lock and dice act on), and whether they're shown. */
  cell?: number;
  buttons?: boolean;
  /** Being made anew (a new solo is stitching): scrambling in place, no buttons, nothing to hear or read. */
  scramble?: boolean;
}

export class ChartView {
  /** Bars to a row, as the page lays them out (four; two on a phone with the bars larger): set before render. */
  perRow = PER_ROW;
  private chart: Chart | null = null;
  private curBar: HTMLElement | null = null;
  private curMark: HTMLElement | null = null;
  /** The tile each bar is drawn in (joined bars share one; with repeats, every time through shares its bar's). */
  private barEls = new Map<number, HTMLElement>();
  /** With repeats: the tile per written bar, and the played bar highlighted last. */
  private pageEls = new Map<number, HTMLElement>();
  /** A joined tile's bars (page bars), so a click or the bar being played finds its bar inside the tile. */
  private tileBars = new Map<HTMLElement, Bar[]>();
  private lastPlayed = -1;
  /** With repeats: the played bar in view (-1: none), and a call when it moves on (the time through may have changed). */
  get playedBar(): number { return this.lastPlayed; }
  onPass: (() => void) | null = null;

  /** Called with the chart-local start beat of the chord under the pointer (null when it leaves), and its label. */
  onHover: ((chartBeat: number | null, label: HTMLElement | null) => void) | null = null;
  private hovered: HTMLElement | null = null;
  private hoveredBeat: number | null = null;
  /** The chord a finger was on when it lifted: a tap's click starts there, though the card is already put away. */
  private touchPick: HTMLElement | null = null;
  /** Hands together: a chord's scale name was clicked (its segment index, and the name). */
  onScale: ((segIndex: number, el: HTMLElement) => void) | null = null;
  /** A chord's Think tag clicked. */
  onThink: ((segIndex: number, el: HTMLElement) => void) | null = null;
  /** The A/B badge on a chord's shape was clicked: the chord's chart-local beat. */
  onForm: ((chartBeat: number, el: HTMLElement) => void) | null = null;
  /**
   * The chord's card (the app fills it in `onHover`). The mouse may travel from the chord into it and stay there;
   * a long press leaves it up after the finger lifts (`pinned`), till a tap outside it or `closeCard()`.
   */
  card: HTMLElement | null = null;
  private pinned = false;
  /** The next click on the chart is the end of a long press, or the tap that put a pinned card away: it starts nothing. */
  private swallowClick = false;
  /** A touch outside a pinned card: if it lifts without moving (a tap), the card goes; if it moves (a scroll), it stays. */
  private offTap: { id: number; x: number; y: number } | null = null;
  /** A chord was clicked: start there (its chart-local start beat). */
  onPick: ((chartBeat: number) => void) | null = null;
  /** A stitched piece's ribbon clicked (its index in the solo's pieces). */
  onStitch: ((piece: number) => void) | null = null;
  /** A ribbon cell's lock clicked; its dice clicked (pick it to reroll, or not): the cell's index in the solo. */
  onStitchLock: ((cell: number) => void) | null = null;
  onStitchPick: ((cell: number) => void) | null = null;
  /** A bar was shift-clicked (its index): picking a section to loop. */
  onBarShift: ((bar: number) => void) | null = null;

  constructor(private el: HTMLElement) {
    let width = 0;
    new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; this.fitBands(); } }).observe(el);
    // the whole tile answers for the chord label above the pointer
    // (found from the point, not the event's target: a finger's events all go to where it first touched)
    const labelAt = (x: number, y: number): HTMLElement | null => {
      const at = document.elementFromPoint(x, y), tile = at?.closest('.bar');
      if (at?.closest('.keyrun i.on')) return null; // Think's band shows its notes, and starts nothing
      if (!tile || !el.contains(tile)) return null;
      return [...tile.querySelectorAll<HTMLElement>('.chords span')].find((s) => {
        const r = s.getBoundingClientRect();
        return x >= r.left && x < r.right;
      }) ?? null;
    };
    // the mouse: the chord under it, unless it's in the card or on its way there (`toCard`)
    const mouse = (e: PointerEvent) => {
      if (byFinger(e) || this.pinned) return;
      if (this.inCard(e.target) || this.toCard(e.clientX, e.clientY)) return;
      this.hover(labelAt(e.clientX, e.clientY), e.clientX);
      this.hoverBar(e.clientX);
    };
    el.addEventListener('pointermove', mouse);
    document.addEventListener('pointermove', (e) => { if (this.hovered && !el.contains(e.target as Node)) mouse(e); });
    el.addEventListener('pointerleave', (e) => {
      if (byFinger(e) || this.pinned) return;
      if (this.inCard(e.relatedTarget) || this.toCard(e.clientX, e.clientY)) return;
      this.hover(null);
    });
    // a pinned card: a tap anywhere outside it puts it away (and starts nothing); a scroll leaves it up, so the
    // page can move under it (it's fixed to the screen)
    document.addEventListener('pointerdown', (e) => {
      this.offTap = this.pinned && !this.inCard(e.target) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    }, true);
    document.addEventListener('pointermove', (e) => {
      if (this.offTap?.id === e.pointerId && Math.hypot(e.clientX - this.offTap.x, e.clientY - this.offTap.y) > TOUCH_SLOP) this.offTap = null;
    }, true);
    document.addEventListener('pointercancel', (e) => { if (this.offTap?.id === e.pointerId) this.offTap = null; }, true); // the browser took it: a scroll
    document.addEventListener('pointerup', (e) => {
      if (this.offTap?.id !== e.pointerId) return;
      this.offTap = null;
      if (!this.pinned) return;
      this.pinned = false;
      if (el.contains(e.target as Node)) this.swallowClick = true;
      this.hover(null);
    }, true);

    // A finger has no hover. A quick tap starts the band on the chord; a long press shows its card instead
    // (lifting puts it away, no start), and while held the finger can slide from chord to chord. A slight
    // wobble keeps the card; moving off before the press is long is a scroll, and does nothing.
    let press: { id: number; x: number; y: number; label: HTMLElement | null; timer: number; long: boolean } | null = null;
    const endPress = () => { if (press) clearTimeout(press.timer); press = null; };
    el.addEventListener('pointerdown', (e) => {
      this.touchPick = null;
      if (!byFinger(e)) return;
      endPress();
      const label = labelAt(e.clientX, e.clientY);
      const p = { id: e.pointerId, x: e.clientX, y: e.clientY, label, long: false, timer: 0 };
      if (label) p.timer = window.setTimeout(() => { p.long = true; this.offTap = null; this.hover(p.label); }, LONG_PRESS_MS);
      press = p;
    });
    el.addEventListener('pointermove', (e) => {
      if (!press || e.pointerId !== press.id) return;
      if (!press.long) { // not long yet: a real move is a scroll or a drag, not a tap
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > TOUCH_SLOP) { clearTimeout(press.timer); press.label = null; }
        return;
      }
      const l = labelAt(e.clientX, e.clientY);
      if (l) this.hover(l, e.clientX); // onto another chord: its card; between chords or just off the tile: keep this one
    });
    // while the card is up, the page mustn't scroll away under the finger (iOS would cancel the touch)
    el.addEventListener('touchmove', (e) => { if (press?.long) e.preventDefault(); }, { passive: false });
    el.addEventListener('pointerup', (e) => {
      if (!press || e.pointerId !== press.id) return;
      this.touchPick = press.long ? null : press.label; // a tap: the click that follows starts there
      if (press.long && this.hovered) { this.pinned = true; this.swallowClick = true; } // the card stays up
      endPress();
    });
    el.addEventListener('pointercancel', (e) => {
      if (!press || e.pointerId !== press.id) return;
      if (press.long) this.hover(null);
      endPress();
    });
    el.addEventListener('contextmenu', (e) => { if (press) e.preventDefault(); }); // a long press isn't a right-click
    // the ribbon piece under the mouse lights, every cell of it (a phrase runs across bars): what a click will play
    el.addEventListener('pointerover', (e) => {
      if (byFinger(e)) return;
      const rib = (e.target as HTMLElement).closest<HTMLElement>('.stitches .st[data-piece], .stwords .sw[data-piece]');
      this.hoverStitch(rib && !rib.classList.contains('rest') ? Number(rib.dataset.piece) : -1);
    });
    el.addEventListener('pointerleave', () => this.hoverStitch(-1));
    el.addEventListener('click', (e) => {
      if (this.swallowClick) { this.swallowClick = false; this.touchPick = null; return; }
      const lk = (e.target as HTMLElement).closest<HTMLElement>('.stitches button.lk[data-lock]');
      if (lk) { this.touchPick = null; lk.blur(); this.onStitchLock?.(Number(lk.dataset.lock)); return; }
      const rr = (e.target as HTMLElement).closest<HTMLElement>('.stitches button.rr[data-reroll]');
      if (rr) { this.touchPick = null; rr.blur(); this.onStitchPick?.(Number(rr.dataset.reroll)); return; }
      const rib = (e.target as HTMLElement).closest<HTMLElement>('.stitches .st[data-piece], .stwords .sw[data-piece]');
      if (rib) { this.touchPick = null; if (!rib.classList.contains('rest')) this.onStitch?.(Number(rib.dataset.piece)); return; }
      if ((e.target as HTMLElement).closest('.stitches, .stwords')) { this.touchPick = null; return; }
      if ((e.target as HTMLElement).closest('.keyrun i.on')) { this.touchPick = null; return; }
      const sc = (e.target as HTMLElement).closest<HTMLElement>('button.sc');
      if (sc) { this.touchPick = null; this.onScale?.(Number(sc.dataset.seg), sc); return; }
      const th = (e.target as HTMLElement).closest<HTMLElement>('button.think');
      if (th) { this.touchPick = null; this.onThink?.(Number(th.dataset.seg), th); return; }
      const ab = (e.target as HTMLElement).closest<HTMLElement>('[data-ab]');
      const at = ab?.closest<HTMLElement>('span[data-beat]');
      if (ab && at) { this.onForm?.(Number(at.dataset.beat), ab); return; }
      if ((e.target as HTMLElement).closest('.shape .ab')) return; // a badge (a label while playing) never starts the band
      if (e.shiftKey && this.chart && (e.target as HTMLElement).closest('.bar')) {
        // the bar under the chord label pointed at (a joined tile holds several)
        const tile = (e.target as HTMLElement).closest<HTMLElement>('.bar')!;
        const picked = this.hovered ?? this.touchPick;
        const beat = picked ? this.pickedBeat(picked, tile, e.clientX) : null;
        this.onBarShift?.(beat !== null ? this.chart.barAt(beat).bar.index : Number(tile.id.slice(4)));
        return;
      }
      // the chord label under the pointer (the whole tile answers for it, as for hover)
      const picked = this.hovered ?? this.touchPick;
      this.touchPick = null;
      const tile = (e.target as HTMLElement).closest<HTMLElement>('.bar');
      if (tile && picked) this.onPick?.(this.pickedBeat(picked, tile, e.clientX));
    });
  }

  /**
   * The beat a click on a chord label starts from: the label's start, or, in a joined tile ("%" bars) where the label
   * runs over several bars, the start of the bar under the pointer, so any bar of a held chord can be started from.
   */
  private pickedBeat(label: HTMLElement, tile: HTMLElement, x: number): number {
    const start = Number(label.dataset.beat);
    const bars = this.tileBars.get(tile);
    if (!bars) return start;
    const r = tile.getBoundingClientRect();
    const i = Math.max(0, Math.min(bars.length - 1, Math.floor(((x - r.left) / Math.max(1, r.width)) * bars.length)));
    const bar = bars[i], end = Number(label.dataset.end ?? start);
    return bar.startBeat > start && bar.startBeat < end ? bar.startBeat : start;
  }

  /**
   * A held chord over a joined tile's bars: the one bar under the pointer outlined (`.sub-hover`), not the whole label,
   * and the play badge on that bar: a click starts there (`pickedBeat`).
   */
  private hoverBar(x: number): void {
    const sp = this.hovered, tile = sp?.closest<HTMLElement>('.bar') ?? null;
    for (const h of this.el.querySelectorAll<HTMLElement>('.sub-hover')) if (h.parentElement !== tile) h.remove();
    this.el.querySelectorAll('.chords span.hover-bar').forEach((s) => { if (s !== sp) s.classList.remove('hover-bar'); });
    const bars = tile && this.tileBars.get(tile);
    if (!sp || !tile || !bars) return;
    const beat = this.pickedBeat(sp, tile, x), start = Number(sp.dataset.beat), end = Number(sp.dataset.end ?? start);
    const i = bars.findIndex((b) => beat >= b.startBeat && beat < b.startBeat + b.beats);
    const covers = bars.filter((b) => b.startBeat < end && b.startBeat + b.beats > start).length;
    let h = tile.querySelector<HTMLElement>(':scope > .sub-hover');
    if (i < 0 || covers < 2) { h?.remove(); sp.classList.remove('hover-bar'); return; }
    if (!h) { h = document.createElement('i'); h.className = 'sub-hover'; tile.appendChild(h); }
    h.dataset.bar = String(i);
    h.style.setProperty('--f0', String(i / bars.length));
    h.style.setProperty('--f1', String((i + 1) / bars.length));
    sp.classList.add('hover-bar');
    const cue = tile.querySelector<HTMLElement>(':scope > .play-cue');
    if (cue) cue.style.left = `${Math.max(2, ((i + 1) / bars.length) * tile.clientWidth - 19)}px`;
  }

  /** Put the chord's card away (its × button). */
  closeCard(): void {
    this.pinned = false;
    this.hover(null);
  }

  private inCard(t: EventTarget | null): boolean {
    return !!this.card && !this.card.hidden && t instanceof Node && this.card.contains(t);
  }

  /** The point is in the gap between the hovered chord and its card, within the card's width: on its way there. */
  private toCard(x: number, y: number): boolean {
    if (!this.card || this.card.hidden || !this.hovered) return false;
    const c = this.card.getBoundingClientRect(), l = this.hovered.getBoundingClientRect();
    if (x < c.left || x > c.right) return false;
    return c.bottom <= l.top + 1 ? y >= c.bottom - 2 && y < l.top : y > l.bottom && y <= c.top + 2;
  }

  /**
   * The chord under the pointer. A held chord over a joined tile's bars ("%") is hovered bar by bar (`pickedBeat`):
   * its card shows the bar under the pointer, so a repeat's own voicing.
   */
  private hover(sp: HTMLElement | null, x?: number): void {
    if (!sp) this.pinned = false;
    const tile = sp?.closest<HTMLElement>('.bar') ?? null;
    const beat = !sp ? null : x !== undefined && tile ? this.pickedBeat(sp, tile, x) : Number(sp.dataset.beat);
    if (sp === this.hovered && beat === this.hoveredBeat) return;
    this.hoveredBeat = beat;
    if (sp !== this.hovered) {
      this.hovered?.classList.remove('hover', 'hover-bar');
      if (!sp) this.el.querySelectorAll('.sub-hover').forEach((h) => h.remove());
      this.hovered = sp;
      sp?.classList.add('hover');
      this.playCue(sp);
    }
    this.onHover?.(beat, sp);
  }

  /**
   * A play badge on the hovered chord's corner: a click plays from here. In its bar's tile, not the label (which clips
   * what's outside it, for its ellipsis).
   */
  private playCue(sp: HTMLElement | null): void {
    for (const c of this.el.querySelectorAll('.play-cue')) c.remove();
    const tile = sp?.closest<HTMLElement>('.bar');
    if (!sp || !tile) return;
    const t = tile.getBoundingClientRect(), r = sp.getBoundingClientRect();
    const cue = document.createElement('i');
    cue.className = 'play-cue';
    cue.setAttribute('aria-hidden', 'true');
    // on the label's top-right corner, kept inside the tile (the chart clips what's above its first row)
    cue.style.left = `${Math.min(tile.clientWidth - 19, r.right - t.left - tile.clientLeft - 8)}px`;
    cue.style.top = `${Math.max(2, r.top - t.top - tile.clientTop - 9)}px`;
    tile.appendChild(cue);
  }

  /**
   * `isSlot(chartBeat)` says which beats get a mark (target beats, or chord changes).
   * A bar written as "%" joins the bar before it in one wider tile, so a held chord reads as one long bar.
   */
  render(chart: Chart, isSlot: (chartBeat: number) => boolean, scale?: (segIndex: number) => { name: string; title: string; own: boolean }, think?: (segIndex: number) => { html: string; title: string }, keys?: (KeyRun | null)[], degree?: (segIndex: number) => { full: string; short: string; own: string }): void {
    this.chart = chart;
    this.curBar = this.curMark = null;
    this.hover(null);
    this.touchPick = null;
    this.barEls.clear();
    this.pageEls.clear();
    this.tileBars.clear();
    this.lastPlayed = -1;
    this.el.innerHTML = '';
    let prevSym = '';
    const page = pageBars(chart), form = chart.form?.written;
    const perRow = this.perRow;
    let pool: { el: HTMLElement; bars: number; cell: number } | null = null; // the bracket's label being laid out: how far its stretch runs in this row
    for (const group of barGroups(chart, perRow)) {
      const first = group.bars[0];
      const n = group.bars.length;
      const w0 = group.written[0], wN = group.written[n - 1];
      const b = document.createElement('div');
      b.className = n > 1 ? 'bar joined' : 'bar';
      if (w0 % perRow === 0) b.classList.add('row-start'); // a lead sheet: a bar line opens each row
      if (form) { // repeat signs and endings, as on the page
        if (form[w0].start) b.classList.add('rep-start');
        if (form[wN].end !== undefined) {
          b.classList.add('rep-end');
          const x = document.createElement('em');
          x.className = 'rep-times';
          x.dataset.times = '×' + form[wN].end;
          x.textContent = x.dataset.times;
          x.title = `Play this section ${form[wN].end} times`;
          b.appendChild(x);
        }
        const e = form[w0].ending;
        if (e !== undefined) {
          b.classList.add('ending');
          if (form[w0 - 1]?.ending !== e) {
            b.classList.add('ending-first');
            const l = document.createElement('em');
            l.className = 'ending-label';
            l.textContent = e + '.';
            l.title = `Ending ${e}: played on time ${e} through`;
            b.appendChild(l);
          }
        }
      }
      // the same chord again: "%" (group.again), or its name where a row or section starts; greyed, so the changes stand out
      const again = group.labels.length === 1 && group.labels[0].sym === prevSym;
      prevSym = group.labels[group.labels.length - 1]?.sym ?? '';
      if (group.labels.length / n > 2) b.classList.add('dense'); // 3 or 4 chords a bar: smaller names
      b.id = 'bar-' + first.index;
      if (n > 1) {
        b.style.setProperty('--span', String(n)); // as wide as its bars: a group never crosses a row of perRow
        b.title = `${n} bars: the last ${n === 2 ? 'one repeats' : n - 1 + ' repeat'} the first (%)`;
      }
      const chords = document.createElement('div');
      chords.className = 'chords';
      for (const l of group.labels) {
        const sp = document.createElement('span');
        sp.style.flex = String(l.beats);
        // held over "%" bars: its keyboard keeps to the first bar, clear of the "%" signs (styles: .shape max-width)
        if (n > 1 && l.beats > first.beats) sp.style.setProperty('--bars', String(l.beats / first.beats));
        const sign = !!group.again && l === group.labels[0];
        const nm = document.createElement('b'); // the name, and small beside it its degree in the song's key (drawn by CSS: not part of the name)
        nm.className = 'cn';
        nm.textContent = sign ? '%' : pretty(l.sym);
        const deg = sign ? undefined : degree?.(chart.segAt(l.start).index);
        if (deg?.full) {
          const signs = (d: string) => d.replace(/b(?=[IVv i])/g, '♭').replace(/#/g, '♯');
          nm.dataset.degree = signs(deg.full);
          // drawn apart: its degree in the key, in colour, then what it does elsewhere (where there's less room, that alone: styles)
          if (deg.own) nm.dataset.own = signs(deg.own);
          if (deg.short !== deg.own) nm.dataset.fn = signs(deg.short);
        }
        sp.appendChild(nm);
        sp.dataset.beat = String(l.start);
        sp.dataset.end = String(l.start + l.beats);
        if (again || sign) { sp.classList.add('again'); sp.title = `${pretty(l.sym)}: the same chord as before`; }
        if (scale && !chart.segAt(l.start).chord.nc) { // the chord's scale, under it (none under N.C.); click to pick another
          const seg = chart.segAt(l.start).index;
          const sc = scale(seg);
          const b = document.createElement('button');
          b.type = 'button';
          b.className = sc.own ? 'sc own' : 'sc';
          b.dataset.seg = String(seg);
          b.textContent = sc.name;
          b.title = sc.title;
          sp.classList.add('with-sc');
          sp.appendChild(b);
        }
        if (think && !chart.segAt(l.start).chord.nc) { // the shape to think of over it; click for how it's reached
          const seg = chart.segAt(l.start).index, t = think(seg);
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'think';
          b.dataset.seg = String(seg);
          b.innerHTML = t.html;
          b.title = t.title;
          sp.classList.add('with-sc');
          sp.appendChild(b);
        }
        if (l.added) {
          sp.classList.add('added', l.added);
          sp.title = l.added === 'approach' ? 'Approach chord (added: Reharm › Embellish)'
            : l.added === 'passing' ? 'Passing diminished: the chord\'s V7♭9 without its root, leading to the next inversion'
            : l.added === 'dark' ? 'Think, Darkest: the minor chord written here, as an altered dominant into the next chord'
            : l.added === 'dial' ? 'Think\'s dial: the chord written here, in the colours of the scale under it. Voice the colour'
            : l.added === 'sub' ? 'Substituted for the chord written here (Reharm › Substitute, or sus)' : l.sym.endsWith('7#11') ? 'Lydian dominant: not going down a 5th, so a ♯11 (Reharm › 13 → alt, By role)'
              : group.labels.some((x) => x.added === 'tension' && x.sym.endsWith('13') && !x.sym.includes('b')) ? 'Natural, then altered (Reharm › 13 → alt)' : 'Altered (Reharm › 13 → alt)';
        }
        chords.appendChild(sp);
      }
      if (group.labels.some((l) => l.added === 'dark')) { // Think's Darkest turned a minor chord altered
        const tag = document.createElement('em');
        tag.className = 'split-tag dark';
        tag.textContent = 'm→alt';
        chords.appendChild(tag);
      }
      if (group.labels.some((l) => l.added === 'tension')) { // 13 → alt split this dominant
        const tag = document.createElement('em');
        tag.className = 'split-tag';
        tag.textContent = group.labels.some((l) => l.added === 'tension' && !l.sym.endsWith('7#11')) ? '13→alt' : '♯11';
        chords.appendChild(tag);
      }
      const meterBefore = w0 > 0 ? page[w0 - 1].beats : 4;
      if (first.beats !== meterBefore) {
        const ts = document.createElement('em');
        ts.className = 'ts';
        // stacked, as on a lead sheet, in the bar's left margin: it takes no room from the chords
        ts.dataset.ts = `${first.beats}/4`;
        ts.innerHTML = `<b>${first.beats}</b><b>4</b>`;
        ts.title = `${first.beats}/4: ${first.beats} beats to the bar from here`;
        b.classList.add('meter');
        b.appendChild(ts);
      }
      // a joined tile: a full bar line between its bars, and a % in each repeated one
      if (n > 1) {
        // each bar a column of the grid, so its line falls where the next tile's bar line would (the CSS allows for the
        // tile's own borders, a repeat sign's wider than a plain one)
        for (let i = 1; i < n; i++) {
          const line = document.createElement('b');
          line.className = 'rep-line';
          line.style.setProperty('--f', String(i / n));
          const pct = document.createElement('em');
          pct.className = 'pct';
          pct.textContent = '%';
          pct.style.setProperty('--f', String((i + 0.5) / n));
          b.append(line, pct);
        }
      }
      // one column per beat; a thin bar line between the bars of a joined tile
      const marks = document.createElement('div');
      marks.className = 'marks';
      const cols: string[] = [];
      group.bars.forEach((bar, bi) => {
        if (bi > 0) {
          const line = document.createElement('b');
          line.className = 'barline';
          marks.appendChild(line);
          cols.push('1px');
        }
        for (let k = 0; k < bar.beats; k++) {
          const i = document.createElement('i');
          i.id = 'mk-' + (bar.startBeat + k);
          if (isSlot(bar.startBeat + k)) i.className = 'slot';
          marks.appendChild(i);
          cols.push('1fr');
        }
        this.barEls.set(bar.index, b);
      });
      for (const w of group.written) this.pageEls.set(w, b);
      if (n > 1) {
        this.tileBars.set(b, group.bars);
        const now = document.createElement('i'); // the bar being played inside a joined tile
        now.className = 'sub-now';
        now.hidden = true;
        b.appendChild(now);
      }
      marks.style.gridTemplateColumns = cols.join(' ');
      if (keys?.some(Boolean)) { // Think: one scale over several chords, a bracket above them (every bar keeps its room, so the names line up)
        const row = document.createElement('div');
        row.className = 'keyrun';
        group.labels.forEach((l, k) => {
          const cell = document.createElement('i');
          cell.style.flex = String(l.beats);
          const a = keys[chart.segAt(l.start).index], z = keys[chart.segAt(l.start + l.beats - 0.25).index];
          if (a) {
            cell.className = 'on' + (a.first ? ' first' : '') + (z?.last ? ' last' : '');
            const bars = n * l.beats / group.labels.reduce((x, y) => x + y.beats, 0); // its width, in bars
            if (a.first || (k === 0 && w0 % perRow === 0)) {
              const t = document.createElement('b'), part = (cls: string, text: string) => { const e = document.createElement('span'); e.className = cls; e.textContent = text; t.appendChild(e); };
              part('kr-name', pretty(a.label));
              if (a.first && a.move) part('kr-move', moveText(a.move));
              t.dataset.label = a.label;
              if (a.first && a.move) t.dataset.move = moveText(a.move);
              cell.appendChild(t);
              pool = { el: t, bars: 0, cell: bars };
            }
            // its notes, while the mouse is on it or once a finger presses it
            cell.dataset.tip = pretty(a.label) + (a.move ? ` (${moveText(a.move)})` : '');
            cell.dataset.tipBody = a.notes.map(noteLbl).join('  ');
            cell.dataset.tipStay = cell.dataset.tipHold = '';
            if (pool) { pool.bars += bars; pool.el.style.setProperty('--run', String(pool.bars / pool.cell)); }
          }
          row.appendChild(cell);
        });
        b.appendChild(row);
      }
      b.append(chords, marks);
      this.el.appendChild(b);
    }
    // every time through a repeat lights its written bar
    chart.form?.played.forEach((p, i) => this.barEls.set(i, this.pageEls.get(p.written)!));
    this.fitBands();
  }

  /** Think's bands in the room there is, on one line: the name shortened first, then its move (♭2 ↑), which goes if it still doesn't fit. */
  private fitBands(): void {
    for (const b of this.el.querySelectorAll<HTMLElement>('.keyrun b')) {
      const name = b.querySelector<HTMLElement>('.kr-name')!, move = b.querySelector<HTMLElement>('.kr-move');
      const over = () => name.scrollWidth > name.clientWidth || (move?.offsetTop ?? 0) > 8; // cut, or wrapped out of sight
      name.textContent = pretty(b.dataset.label!);
      if (move) move.textContent = b.dataset.move!;
      if (over()) name.textContent = shortBand(b.dataset.label!);
      if (move && over()) move.textContent = b.dataset.move!.replace(/(\d)(nd|rd|th) /, '$1 ');
    }
  }

  /**
   * Under each chord name, its voicing's shape (`shape(chartBeat)`: markup and a title, or null for none); null
   * clears them all. Redrawn in place, so changing the drill doesn't rebuild the chart.
   */
  setShapes(shape: ((chartBeat: number) => { html: string; title: string } | null) | null): void {
    this.el.classList.toggle('with-shapes', !!shape);
    for (const sp of this.el.querySelectorAll<HTMLElement>('.chords span[data-beat]')) {
      const s = shape?.(Number(sp.dataset.beat));
      let box = sp.querySelector<HTMLElement>(':scope > .shape');
      if (!s?.html) { box?.remove(); sp.classList.remove('with-shape'); continue; }
      if (!box) { box = document.createElement('div'); box.className = 'shape'; sp.appendChild(box); }
      if (box.innerHTML !== s.html) box.innerHTML = s.html;
      box.title = s.title;
      sp.classList.add('with-shape');
    }
  }

  /**
   * Under each bar, a stitched solo's ribbon (`cell(playedBar)`: its cells, one for a bar of up to 4 beats, two or
   * three for a longer one: colour, how each joins the cell before, a label where a piece starts, the card's words;
   * none: an empty bar); null clears them. With repeats, a written bar shows
   * the time through in view (the one being played, else the first).
   */
  setStitches(cell: ((playedBar: number) => StitchCell[]) | null): void {
    this.el.classList.toggle('with-stitches', !!cell);
    for (const r of this.el.querySelectorAll('.stitches, .stwords')) r.remove();
    if (!cell || !this.chart) return;
    const chart = this.chart, form = chart.form;
    const writtenOf = (i: number) => (form ? form.played[i].written : i);
    const byTile = new Map<HTMLElement, Map<number, number>>();
    for (const [i, tile] of this.barEls) {
      const m = byTile.get(tile) ?? new Map<number, number>();
      byTile.set(tile, m);
      const w = writtenOf(i), cur = m.get(w);
      if (cur === undefined || (i <= this.lastPlayed && i > cur) || (cur > this.lastPlayed && i < cur)) m.set(w, i);
    }
    for (const [tile, m] of byTile) {
      const row = document.createElement('div');
      row.className = 'stitches';
      // under the ribbon, each cell's words as chips in their colours, lined up with its cell
      const wrow = document.createElement('div');
      wrow.className = 'stwords';
      for (const w of [...m.keys()].sort((a, b) => a - b)) {
        const i = m.get(w)!;
        const cs = cell(i);
        if (!cs.length) {
          const st = document.createElement('b'); st.className = 'st none'; st.style.flex = String(chart.bars[i].beats); row.appendChild(st);
          const sw = document.createElement('span'); sw.className = 'sw'; sw.style.flex = String(chart.bars[i].beats); wrow.appendChild(sw);
        }
        for (const c of cs) {
          const sw = document.createElement('span');
          sw.className = `sw k-${c.kind}`;
          sw.style.flex = String(c.beats);
          if (!c.scramble) sw.dataset.piece = String(c.piece);
          if (c.rest) sw.classList.add('rest');
          if (c.scramble) sw.classList.add('scramble');
          for (const word of c.scramble ? [] : c.words ?? []) {
            const chip = document.createElement('em');
            chip.textContent = WORD_SHORT[word] ?? word;
            chip.style.setProperty('--wc', wordInk(word));
            chip.dataset.word = word;
            sw.appendChild(chip);
          }
          if (c.words?.length && !c.scramble) { sw.dataset.tip = c.head; sw.dataset.tipBody = c.body; sw.dataset.tipLines = ''; sw.dataset.tipStay = ''; }
          wrow.appendChild(sw);
          const st = document.createElement('b');
          st.style.flex = String(c.beats);
          st.className = `st sc${c.colour % 8} k-${c.kind}${c.rest ? ' rest' : ''}${c.now ? ' now' : ''}${c.adjusted ? ' adj' : ''}${c.locked ? ' locked' : ''}${c.picked ? ' picked' : ''}${c.scramble ? ' scramble' : ''}`;
          if (c.ink) st.style.setProperty('--stc', c.ink);
          if (c.scramble) {
            // a new piece being stitched here: its colours and letters shuffle in place till it's made
            st.style.setProperty('--sd', `${(Math.random() * -0.9).toFixed(2)}s`);
            if (c.label) { const l = document.createElement('i'); l.textContent = c.label; l.dataset.text = c.label; st.appendChild(l); }
            row.appendChild(st);
            continue;
          }
          st.dataset.tip = c.head;
          st.dataset.tipBody = c.body;
          st.dataset.tipLines = '';
          st.dataset.tipStay = '';
          st.dataset.piece = String(c.piece);
          if (c.label) { const l = document.createElement('i'); l.textContent = c.label; st.appendChild(l); }
          if (c.adjusted) { const d = document.createElement('s'); d.className = 'adj'; st.appendChild(d); } // notes moved to fit the scale
          if (c.buttons && c.cell !== undefined) {
            // each cell its own lock and dice: a bar of a longer piece can be kept or rerolled alone
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'lk';
            b.dataset.lock = String(c.cell);
            const on = !!c.locked;
            b.dataset.icon = on ? 'lock' : 'unlock';
            b.setAttribute('aria-pressed', String(on));
            b.setAttribute('aria-label', on ? 'Unlock' : 'Lock');
            b.dataset.tip = on ? 'Locked: the dice keeps this bar. Click to unlock' : 'Lock this bar: the dice keeps it as it is';
            st.appendChild(b);
            if (!on) {
              const r = document.createElement('button');
              r.type = 'button';
              r.className = 'rr';
              r.dataset.reroll = String(c.cell);
              r.dataset.icon = 'dice';
              r.setAttribute('aria-pressed', String(!!c.picked));
              r.setAttribute('aria-label', 'Pick to reroll');
              r.dataset.tip = c.picked ? 'Picked to reroll: Reroll makes new bars for the picked ones. Click to unpick'
                : 'Pick this bar to reroll: Reroll then makes new bars for the picked ones, keeping the rest';
              st.appendChild(r);
            }
          }
          row.appendChild(st);
        }
      }
      tile.appendChild(row);
      tile.appendChild(wrow); // empty too, so the tiles stay level
    }
    for (const row of this.el.querySelectorAll<HTMLElement>('.stitches')) fillIcons(row);
    const hp = this.hoveredPiece;
    this.hoveredPiece = -1;
    this.hoverStitch(hp);
    this.scramble();
    this.drawMetronome();
  }

  private scrambling = 0;

  /** The labels of pieces being stitched: their letters shuffle till the new solo is drawn. */
  private scramble(): void {
    clearInterval(this.scrambling);
    this.scrambling = 0;
    const labels = [...this.el.querySelectorAll<HTMLElement>('.stitches .st.scramble i[data-text]')];
    if (!labels.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz♭♯·';
    this.scrambling = window.setInterval(() => {
      if (!labels[0].isConnected) { clearInterval(this.scrambling); this.scrambling = 0; return; }
      for (const l of labels) l.textContent = [...l.dataset.text!].map((ch) => (ch === ' ' || Math.random() < 0.25 ? ch : abc[Math.floor(Math.random() * abc.length)])).join('');
    }, 70);
  }

  private metro: { piece: number; bpm: number; t0: number } | null = null;

  /**
   * A little metronome over a stitched piece while it's heard as played (null: none): its pendulum swings at the
   * tempo it's heard at, one swing a beat, at an end of its swing on each beat from `t0` (performance.now() of beat 1).
   */
  setMetronome(m: { piece: number; bpm: number; t0: number } | null): void {
    this.metro = m;
    this.drawMetronome();
  }

  private drawMetronome(): void {
    for (const e of this.el.querySelectorAll('.metro')) e.remove();
    const m = this.metro;
    const st = m && this.el.querySelector<HTMLElement>(`.stitches .st[data-piece="${m.piece}"]`);
    if (!m || !st) return;
    const el = document.createElement('span');
    el.className = 'metro';
    el.setAttribute('aria-hidden', 'true');
    el.style.setProperty('--beat', `${60 / m.bpm}s`);
    el.style.setProperty('--delay', `${(m.t0 - performance.now()) / 1000}s`); // past beat 1: starts mid-swing, in phase
    el.innerHTML = '<svg viewBox="0 0 20 22" width="17" height="19"><path class="body" d="M5.5 20.5h9L12 2.5H8z"/>'
      + '<path class="face" d="M7.2 17.5h5.6"/><g class="arm"><path d="M10 16.5V4"/><rect x="8.3" y="6.5" width="3.4" height="2.6" rx=".8"/></g>'
      + '<circle class="pivot" cx="10" cy="16.5" r="1.1"/></svg>'
      + `<b>${Math.round(m.bpm)}</b>`;
    // on the ribbon's row (a cell clips what's outside it), over the right end of the piece's first cell
    el.style.left = `${st.offsetLeft + st.offsetWidth - 2}px`;
    st.parentElement!.appendChild(el);
  }

  private hoveredPiece = -1;

  /** Light the stitched piece under the mouse (-1: none). */
  private hoverStitch(piece: number): void {
    if (piece === this.hoveredPiece) return;
    this.hoveredPiece = piece;
    for (const st of this.el.querySelectorAll<HTMLElement>('.stitches .st, .stwords .sw')) st.classList.toggle('hov', piece >= 0 && st.dataset.piece === String(piece));
  }

  /** Light the stitched piece being played (-1: none). */
  nowStitch(piece: number): void {
    for (const st of this.el.querySelectorAll<HTMLElement>('.stitches .st, .stwords .sw')) st.classList.toggle('now', piece >= 0 && st.dataset.piece === String(piece));
  }

  /** Colour the mark for a chart-local beat. */
  mark(chartBeat: number, cls: MarkClass): void {
    const i = document.getElementById('mk-' + (this.chart ? pageBeat(this.chart, chartBeat) : chartBeat));
    if (!i) return;
    i.classList.remove('good', 'bad', 'warn', 'miss');
    i.classList.add(cls);
  }

  clearMarks(): void {
    this.el.querySelectorAll('.marks i').forEach((i) => i.classList.remove('good', 'bad', 'warn', 'miss'));
  }

  /** Highlight the bar and beat at a global beat. */
  highlight(globalBeat: number): void {
    if (!this.chart) return;
    const { bar, beatInBar } = this.chart.barAt(globalBeat);
    const b = this.barEls.get(bar.index) ?? null;
    if (this.chart.form && bar.index !== this.lastPlayed) this.showPass(bar.index, b);
    if (b !== this.curBar) {
      this.curBar?.classList.remove('cur');
      const was = this.curBar?.querySelector<HTMLElement>(':scope > .sub-now');
      if (was) was.hidden = true;
      this.curBar = b;
      if (b) {
        b.classList.add('cur');
        this.revealBar(b);
      }
    }
    this.subNow(b, bar.index);
    this.curMark?.classList.remove('now');
    this.curMark = document.getElementById('mk-' + pageBeat(this.chart, bar.startBeat + beatInBar));
    this.curMark?.classList.add('now');
  }

  /** In a joined tile, light the one bar being played (played bar `played`), as wide as its share of the tile. */
  private subNow(tile: HTMLElement | null, played: number): void {
    const bars = tile && this.tileBars.get(tile);
    const now = tile?.querySelector<HTMLElement>(':scope > .sub-now');
    if (!bars || !now || !this.chart) return;
    const w = this.chart.form ? this.chart.form.written[this.chart.form.played[played].written].first : played;
    const i = bars.findIndex((x) => x.index === w);
    now.hidden = i < 0;
    now.dataset.bar = String(i);
    now.style.setProperty('--f0', String(i / bars.length));
    now.style.setProperty('--f1', String((i + 1) / bars.length));
  }

  /**
   * Keep the bar being played in view inside the chart's own scroll box, never scrolling the page: the player leaves
   * the page where they put it (scrollIntoView would scroll every ancestor, the window too).
   */
  private revealBar(b: HTMLElement): void {
    const box = this.el;
    if (box.scrollHeight <= box.clientHeight) return; // the whole chart shows: nothing to scroll
    const top = b.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const bottom = top + b.offsetHeight;
    if (top < box.scrollTop) box.scrollTo({ top, behavior: 'smooth' });
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTo({ top: bottom - box.clientHeight, behavior: 'smooth' });
  }

  /**
   * Entering a played bar of a chart with repeats: the repeat's sign counts the time through ("2/3"), and a bar
   * played again starts with clean marks.
   */
  private showPass(played: number, tile: HTMLElement | null): void {
    const form = this.chart!.form!;
    const p = form.played[played];
    this.lastPlayed = played;
    this.onPass?.();
    this.el.querySelectorAll<HTMLElement>('.rep-times').forEach((x) => { x.textContent = x.dataset.times!; x.classList.remove('live'); });
    if (p.end >= 0) {
      const x = this.pageEls.get(p.end)?.querySelector<HTMLElement>('.rep-times');
      if (x) { x.textContent = `${p.pass}/${p.of}`; x.classList.add('live'); }
    }
    if (p.pass > 1 && tile) {
      tile.querySelectorAll('.marks i').forEach((i) => i.classList.remove('good', 'bad', 'warn', 'miss'));
    }
  }

  /** The count-in: the bar the band comes in on flashes, once a beat (the animation restarted each time). */
  flash(globalBeat: number): void {
    if (!this.chart) return;
    const played = this.chart.barAt(globalBeat).bar.index;
    const b = this.barEls.get(played);
    if (!b) return;
    // a joined tile ("%" bars): only the bar the band comes in on flashes, not the whole tile
    const bars = this.tileBars.get(b);
    let el: HTMLElement = b;
    if (bars) {
      const w = this.chart.form ? this.chart.form.written[this.chart.form.played[played].written].first : played;
      const i = Math.max(0, bars.findIndex((x) => x.index === w));
      let f = b.querySelector<HTMLElement>(':scope > .sub-flash');
      if (!f) { f = document.createElement('i'); f.className = 'sub-flash'; b.appendChild(f); }
      f.dataset.bar = String(i);
      f.style.setProperty('--f0', String(i / bars.length));
      f.style.setProperty('--f1', String((i + 1) / bars.length));
      el = f;
    }
    el.classList.remove('count-flash');
    void el.offsetWidth;
    el.classList.add('count-flash');
    this.revealBar(b);
  }

  /** The count-in's flash off (paused, or stopped). */
  stopFlash(): void {
    this.el.querySelectorAll('.count-flash').forEach((x) => x.classList.remove('count-flash'));
  }

  clearHighlight(): void {
    this.stopFlash();
    const was = this.lastPlayed;
    this.lastPlayed = -1;
    if (was >= 0) this.onPass?.();
    this.el.querySelectorAll<HTMLElement>('.rep-times').forEach((x) => { x.textContent = x.dataset.times!; x.classList.remove('live'); });
    this.curBar?.classList.remove('cur');
    const sub = this.curBar?.querySelector<HTMLElement>(':scope > .sub-now');
    if (sub) sub.hidden = true;
    this.curMark?.classList.remove('now');
    this.curBar = this.curMark = null;
  }
}
