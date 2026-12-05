// The chart grid: bars, chord names, one mark per graded beat, current-position highlight.
import { barGroups, type Chart } from '../core/chart';
import { pretty } from './format';

/** Bars per row of the chart grid (see .chart in styles.css). */
const PER_ROW = 4;

export type MarkClass = 'good' | 'bad' | 'warn' | 'miss';

export class ChartView {
  private chart: Chart | null = null;
  private curBar: HTMLElement | null = null;
  private curMark: HTMLElement | null = null;
  /** The tile each bar is drawn in (joined bars share one). */
  private barEls = new Map<number, HTMLElement>();

  constructor(private el: HTMLElement) {}

  /**
   * `isSlot(chartBeat)` says which beats get a mark (target beats, or chord changes).
   * A bar written as "%" joins the bar before it in one wider tile, so a held chord reads as one long bar.
   */
  render(chart: Chart, isSlot: (chartBeat: number) => boolean): void {
    this.chart = chart;
    this.curBar = this.curMark = null;
    this.barEls.clear();
    this.el.innerHTML = '';
    for (const group of barGroups(chart, PER_ROW)) {
      const first = group.bars[0];
      const n = group.bars.length;
      const b = document.createElement('div');
      b.className = n > 1 ? 'bar joined' : 'bar';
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
        chords.appendChild(sp);
      }
      if (n > 1) {
        const tag = document.createElement('em');
        tag.className = 'times';
        tag.textContent = `×${n}`;
        chords.appendChild(tag);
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
      marks.style.gridTemplateColumns = cols.join(' ');
      b.append(chords, marks);
      this.el.appendChild(b);
    }
  }

  /** Colour the mark for a chart-local beat. */
  mark(chartBeat: number, cls: MarkClass): void {
    const i = document.getElementById('mk-' + chartBeat);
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
    if (b !== this.curBar) {
      this.curBar?.classList.remove('cur');
      this.curBar = b;
      if (b) {
        b.classList.add('cur');
        b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
    this.curMark?.classList.remove('now');
    this.curMark = document.getElementById('mk-' + (bar.startBeat + beatInBar));
    this.curMark?.classList.add('now');
  }

  clearHighlight(): void {
    this.curBar?.classList.remove('cur');
    this.curMark?.classList.remove('now');
    this.curBar = this.curMark = null;
  }
}
