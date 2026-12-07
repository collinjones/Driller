// The chart grid: bars, chord names, one mark per graded beat, current-position highlight.
import { barGroups, pageBars, pageBeat, type Chart } from '../core/chart';
import { pretty } from './format';

/** Bars per row of the chart grid (see .chart in styles.css). */
const PER_ROW = 4;

export type MarkClass = 'good' | 'bad' | 'warn' | 'miss';

/** How long a finger rests on a chord before its card shows (ms), and how far it may stray first (px). */
const LONG_PRESS_MS = 400;
const TOUCH_SLOP = 10;
/** A finger or a pencil: no hover, so a press stands in for it. */
const byFinger = (e: PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';

export class ChartView {
  private chart: Chart | null = null;
  private curBar: HTMLElement | null = null;
  private curMark: HTMLElement | null = null;
  /** The tile each bar is drawn in (joined bars share one; with repeats, every time through shares its bar's). */
  private barEls = new Map<number, HTMLElement>();
  /** With repeats: the tile per written bar, and the played bar highlighted last. */
  private pageEls = new Map<number, HTMLElement>();
  private lastPlayed = -1;
  /** With repeats: the played bar in view (-1: none), and a call when it moves on (the time through may have changed). */
  get playedBar(): number { return this.lastPlayed; }
  onPass: (() => void) | null = null;

  /** Called with the chart-local start beat of the chord under the pointer (null when it leaves), and its label. */
  onHover: ((chartBeat: number | null, label: HTMLElement | null) => void) | null = null;
  private hovered: HTMLElement | null = null;
  /** The chord a finger was on when it lifted: a tap's click starts there, though the card is already put away. */
  private touchPick: HTMLElement | null = null;
  /** Hands together: a chord's scale name was clicked (its segment index, and the name). */
  onScale: ((segIndex: number, el: HTMLElement) => void) | null = null;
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
  /** A bar was shift-clicked (its index): picking a section to loop. */
  onBarShift: ((bar: number) => void) | null = null;

  constructor(private el: HTMLElement) {
    // the whole tile answers for the chord label above the pointer
    // (found from the point, not the event's target: a finger's events all go to where it first touched)
    const labelAt = (x: number, y: number): HTMLElement | null => {
      const tile = document.elementFromPoint(x, y)?.closest('.bar');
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
      this.hover(labelAt(e.clientX, e.clientY));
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
      if (l) this.hover(l); // onto another chord: its card; between chords or just off the tile: keep this one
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
    el.addEventListener('click', (e) => {
      if (this.swallowClick) { this.swallowClick = false; this.touchPick = null; return; }
      const sc = (e.target as HTMLElement).closest<HTMLElement>('button.sc');
      if (sc) { this.onScale?.(Number(sc.dataset.seg), sc); return; }
      const ab = (e.target as HTMLElement).closest<HTMLElement>('[data-ab]');
      const at = ab?.closest<HTMLElement>('span[data-beat]');
      if (ab && at) { this.onForm?.(Number(at.dataset.beat), ab); return; }
      if ((e.target as HTMLElement).closest('.shape .ab')) return; // a badge (a label while playing) never starts the band
      if (e.shiftKey && this.chart && (e.target as HTMLElement).closest('.bar')) {
        // the bar under the chord label pointed at (a joined tile holds several)
        const tile = (e.target as HTMLElement).closest<HTMLElement>('.bar')!;
        const picked = this.hovered ?? this.touchPick;
        const beat = picked ? Number(picked.dataset.beat) : null;
        this.onBarShift?.(beat !== null ? this.chart.barAt(beat).bar.index : Number(tile.id.slice(4)));
        return;
      }
      // the chord label under the pointer (the whole tile answers for it, as for hover)
      const picked = this.hovered ?? this.touchPick;
      this.touchPick = null;
      if ((e.target as HTMLElement).closest('.bar') && picked) this.onPick?.(Number(picked.dataset.beat));
    });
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

  private hover(sp: HTMLElement | null): void {
    if (!sp) this.pinned = false;
    if (sp === this.hovered) return;
    this.hovered?.classList.remove('hover');
    this.hovered = sp;
    sp?.classList.add('hover');
    this.onHover?.(sp ? Number(sp.dataset.beat) : null, sp);
  }

  /**
   * `isSlot(chartBeat)` says which beats get a mark (target beats, or chord changes).
   * A bar written as "%" joins the bar before it in one wider tile, so a held chord reads as one long bar.
   */
  render(chart: Chart, isSlot: (chartBeat: number) => boolean, scale?: (segIndex: number) => { name: string; title: string; own: boolean }): void {
    this.chart = chart;
    this.curBar = this.curMark = null;
    this.hover(null);
    this.touchPick = null;
    this.barEls.clear();
    this.pageEls.clear();
    this.lastPlayed = -1;
    this.el.innerHTML = '';
    let prevSym = '';
    const page = pageBars(chart), form = chart.form?.written;
    for (const group of barGroups(chart, PER_ROW)) {
      const first = group.bars[0];
      const n = group.bars.length;
      const w0 = group.written[0], wN = group.written[n - 1];
      const b = document.createElement('div');
      b.className = n > 1 ? 'bar joined' : 'bar';
      if (w0 % PER_ROW === 0) b.classList.add('row-start'); // a lead sheet: a bar line opens each row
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
      // the same chord again, written out: greyed, so the changes stand out
      const again = group.labels.length === 1 && group.labels[0].sym === prevSym;
      prevSym = group.labels[group.labels.length - 1]?.sym ?? '';
      if (group.labels.length / n > 2) b.classList.add('dense'); // 3 or 4 chords a bar: smaller names
      b.id = 'bar-' + first.index;
      if (n > 1) {
        b.style.gridColumn = `span ${n}`;
        b.title = `${n} bars: the last ${n === 2 ? 'one repeats' : n - 1 + ' repeat'} the first (%)`;
      }
      const chords = document.createElement('div');
      chords.className = 'chords';
      for (const l of group.labels) {
        const sp = document.createElement('span');
        sp.style.flex = String(l.beats);
        sp.textContent = pretty(l.sym);
        sp.dataset.beat = String(l.start);
        if (again) { sp.classList.add('again'); sp.title = 'Same chord as the bar before'; }
        if (scale) { // Hands together: the chord's scale, under it; click to pick another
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
        if (l.added) {
          sp.classList.add('added', l.added);
          sp.title = l.added === 'approach' ? 'Approach chord (added: Playing › Approach)' : 'Natural, then altered (added: Playing › 13 → alt)';
        }
        chords.appendChild(sp);
      }
      if (group.labels.some((l) => l.added === 'tension')) { // 13 → alt split this dominant
        const tag = document.createElement('em');
        tag.className = 'split-tag';
        tag.textContent = '13→alt';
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
        const total = group.bars.reduce((t, bar) => t + bar.beats, 0);
        let at = group.bars[0].beats;
        for (const bar of group.bars.slice(1)) {
          const line = document.createElement('b');
          line.className = 'rep-line';
          line.style.left = (at / total) * 100 + '%';
          const pct = document.createElement('em');
          pct.className = 'pct';
          pct.textContent = '%';
          pct.style.left = ((at + bar.beats / 2) / total) * 100 + '%';
          b.append(line, pct);
          at += bar.beats;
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
      marks.style.gridTemplateColumns = cols.join(' ');
      b.append(chords, marks);
      this.el.appendChild(b);
    }
    // every time through a repeat lights its written bar
    chart.form?.played.forEach((p, i) => this.barEls.set(i, this.pageEls.get(p.written)!));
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
      this.curBar = b;
      if (b) {
        b.classList.add('cur');
        b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    this.curMark?.classList.remove('now');
    this.curMark = document.getElementById('mk-' + pageBeat(this.chart, bar.startBeat + beatInBar));
    this.curMark?.classList.add('now');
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

  clearHighlight(): void {
    const was = this.lastPlayed;
    this.lastPlayed = -1;
    if (was >= 0) this.onPass?.();
    this.el.querySelectorAll<HTMLElement>('.rep-times').forEach((x) => { x.textContent = x.dataset.times!; x.classList.remove('live'); });
    this.curBar?.classList.remove('cur');
    this.curMark?.classList.remove('now');
    this.curBar = this.curMark = null;
  }
}
