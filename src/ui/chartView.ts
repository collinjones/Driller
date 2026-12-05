// The chart grid: bars, chord names, one mark per target beat, current-position highlight.
import type { Chart } from '../core/chart';
import { pretty } from './format';

export type MarkClass = 'good' | 'bad' | 'warn' | 'miss';

export class ChartView {
  private chart: Chart | null = null;
  private curBar: HTMLElement | null = null;
  private curMark: HTMLElement | null = null;

  constructor(private el: HTMLElement) {}

  render(chart: Chart, step: number): void {
    this.chart = chart;
    this.curBar = this.curMark = null;
    this.el.innerHTML = '';
    for (const bar of chart.bars) {
      const b = document.createElement('div');
      b.className = 'bar';
      b.id = 'bar-' + bar.index;
      const chords = document.createElement('div');
      chords.className = 'chords';
      for (const s of bar.segments) {
        const sp = document.createElement('span');
        sp.style.flex = String(s.beats);
        sp.textContent = pretty(s.sym);
        chords.appendChild(sp);
      }
      const marks = document.createElement('div');
      marks.className = 'marks';
      marks.style.gridTemplateColumns = `repeat(${bar.beats}, 1fr)`;
      for (let k = 0; k < bar.beats; k++) {
        const i = document.createElement('i');
        i.id = 'mk-' + (bar.startBeat + k);
        if (k % step === 0) i.className = 'slot';
        marks.appendChild(i);
      }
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
    const b = document.getElementById('bar-' + bar.index);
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
