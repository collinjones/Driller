// The chart builder dialog: bars of beat cells, a chord or a hold on each beat, a meter per bar, a chord palette.
// It edits a GridBar list (core/chartGrid) and hands back chart text; the chord text box stays the source of truth.
import { parseChartText } from '../core/chart';
import {
  emptyBar, GRID_METERS, gridErrors, gridFromChart, gridToText, QUALITIES, resizeBar, ROOTS, withQuality, withRoot, type GridBar,
} from '../core/chartGrid';
import { noteLbl, pretty } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export class ChartBuilder {
  private bars: GridBar[] = [];
  private sel = { bar: 0, beat: 0 };
  private apply: ((text: string) => void) | null = null;
  private readonly dlg = $<HTMLDialogElement>('builder');
  private readonly grid = $('bldGrid');

  constructor() {
    $('bldMeter').innerHTML = GRID_METERS.map((m) => `<option value="${m}"${m === 4 ? ' selected' : ''}>${m}/4</option>`).join('');
    $('bldRoots').innerHTML = ROOTS.map((r) => `<button type="button" data-root="${r}">${noteLbl(r)}</button>`).join('');
    $('bldQuals').innerHTML = QUALITIES.map(([q, l]) => `<button type="button" data-q="${esc(q)}">${pretty(l)}</button>`).join('')
      + '<button type="button" data-hold title="Clear the beat: the chord before carries on">/ hold</button>';
    // the palette fills the beat last selected; mousedown keeps the focus in the cell
    for (const id of ['bldRoots', 'bldQuals']) $(id).addEventListener('mousedown', (e) => e.preventDefault());
    $('bldRoots').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-root]');
      if (b) this.setCell(this.sel.bar, this.sel.beat, withRoot(this.cell(), b.dataset.root!), false);
    });
    $('bldQuals').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-q], [data-hold]');
      if (!b) return;
      this.setCell(this.sel.bar, this.sel.beat, b.dataset.q !== undefined ? withQuality(this.cell(), b.dataset.q) : '', true);
    });
    this.grid.addEventListener('input', (e) => {
      const el = e.target as HTMLElement;
      if (el instanceof HTMLInputElement && el.classList.contains('bld-cell')) {
        this.bars[+el.dataset.bar!].cells[+el.dataset.beat!] = el.value;
        this.update();
      }
    });
    this.grid.addEventListener('change', (e) => {
      const el = e.target as HTMLElement;
      if (el instanceof HTMLSelectElement && el.classList.contains('bld-meter')) {
        const i = +el.dataset.bar!;
        this.bars[i] = resizeBar(this.bars[i], +el.value);
        this.render();
      }
    });
    this.grid.addEventListener('focusin', (e) => {
      const el = e.target as HTMLElement;
      if (el.classList.contains('bld-cell')) this.select(+el.dataset.bar!, +el.dataset.beat!, false);
    });
    this.grid.addEventListener('keydown', (e) => this.onKey(e));
    this.grid.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-act]');
      if (!b) return;
      const i = +b.dataset.bar!;
      const act = b.dataset.act;
      if (act === 'del' && this.bars.length > 1) this.bars.splice(i, 1);
      if (act === 'dup') this.bars.splice(i + 1, 0, { beats: this.bars[i].beats, cells: this.bars[i].cells.slice() });
      if (act === 'ins') this.bars.splice(i, 0, emptyBar(this.bars[i].beats));
      this.render();
      this.select(Math.min(act === 'dup' ? i + 1 : i, this.bars.length - 1), 0, true);
    });
    const add = (n: number) => {
      const beats = +$<HTMLSelectElement>('bldMeter').value;
      for (let k = 0; k < n; k++) this.bars.push(emptyBar(beats));
      this.render();
      this.select(this.bars.length - n, 0, true);
    };
    $('bldAdd').addEventListener('click', () => add(1));
    $('bldAdd4').addEventListener('click', () => add(4));
    $('bldCancel').addEventListener('click', () => this.dlg.close());
    $('bldOk').addEventListener('click', () => {
      if (gridErrors(this.bars).size) return;
      this.apply?.(gridToText(this.bars));
      this.dlg.close();
    });
  }

  get isOpen(): boolean { return this.dlg.open; }

  /** Open on `text` (the chord box's); `apply` gets the new text when the player keeps it. */
  open(text: string, apply: (text: string) => void): void {
    this.apply = apply;
    let note = '';
    try {
      this.bars = text.trim() ? gridFromChart(parseChartText(text)) : [];
    } catch (e) {
      this.bars = [];
      note = `The chord text has a mistake (${(e as Error).message}), so this starts blank. Cancel keeps the text as it is.`;
    }
    if (!this.bars.length) this.bars = [emptyBar(), emptyBar(), emptyBar(), emptyBar()];
    $('bldNote').textContent = note;
    $('bldNote').hidden = !note;
    this.render();
    this.dlg.showModal();
    this.select(0, 0, true);
  }

  private cell(): string { return this.bars[this.sel.bar]?.cells[this.sel.beat] ?? ''; }

  private setCell(bar: number, beat: number, sym: string, advance: boolean): void {
    if (!this.bars[bar]) return;
    this.bars[bar].cells[beat] = sym;
    const el = this.cellEl(bar, beat);
    if (el) el.value = sym;
    this.update();
    if (advance) this.move(1); else el?.focus();
  }

  private cellEl(bar: number, beat: number): HTMLInputElement | null {
    return this.grid.querySelector<HTMLInputElement>(`.bld-cell[data-bar="${bar}"][data-beat="${beat}"]`);
  }

  private select(bar: number, beat: number, focus: boolean): void {
    this.sel = { bar, beat };
    this.grid.querySelectorAll('.bld-cell.sel').forEach((c) => c.classList.remove('sel'));
    const el = this.cellEl(bar, beat);
    el?.classList.add('sel');
    if (focus && el) { el.focus(); el.select(); }
  }

  /** One beat on or back, across bar lines; past the last beat a new bar is added. */
  private move(dir: 1 | -1): void {
    let { bar, beat } = this.sel;
    beat += dir;
    if (beat >= this.bars[bar].beats) {
      bar++; beat = 0;
      if (bar >= this.bars.length) { this.bars.push(emptyBar(this.bars[bar - 1].beats)); this.render(); }
    } else if (beat < 0) {
      if (bar === 0) return;
      bar--; beat = this.bars[bar].beats - 1;
    }
    this.select(bar, beat, true);
  }

  private onKey(e: KeyboardEvent): void {
    const el = e.target as HTMLInputElement;
    if (!el.classList?.contains('bld-cell')) return;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd = el.selectionStart === el.value.length;
    if (e.key === 'Enter' || (e.key === ' ' && !e.isComposing)) { e.preventDefault(); this.move(1); } // space moves on, like typing a chart
    else if (e.key === 'ArrowRight' && atEnd) { e.preventDefault(); this.move(1); }
    else if (e.key === 'ArrowLeft' && atStart) { e.preventDefault(); this.move(-1); }
    else if (e.key === 'Backspace' && !el.value) { e.preventDefault(); this.move(-1); }
    else if (e.key === 'Tab') { e.preventDefault(); this.move(e.shiftKey ? -1 : 1); }
    else if (e.key === '/' || e.key === '.') { e.preventDefault(); this.setCell(this.sel.bar, this.sel.beat, '', true); }
    else if (e.key === '|') { // to the next bar
      e.preventDefault();
      const bar = this.sel.bar + 1;
      if (bar >= this.bars.length) { this.bars.push(emptyBar(this.bars[bar - 1].beats)); this.render(); }
      this.select(bar, 0, true);
    }
  }

  private render(): void {
    const meters = (cur: number) => [...new Set([...GRID_METERS, cur])].sort((a, b) => a - b)
      .map((m) => `<option value="${m}"${m === cur ? ' selected' : ''}>${m}/4</option>`).join('');
    this.grid.innerHTML = this.bars.map((b, i) => `<div class="bld-bar" data-bar="${i}">
      <div class="bld-bar-head"><span class="bld-n">${i + 1}</span>
        <select class="bld-meter" data-bar="${i}" tabindex="-1" aria-label="Bar ${i + 1} meter">${meters(b.beats)}</select>
        <span class="bld-acts">
          <button type="button" data-act="ins" data-bar="${i}" tabindex="-1" title="Insert a bar before this one">+</button>
          <button type="button" data-act="dup" data-bar="${i}" tabindex="-1" title="Duplicate this bar">⧉</button>
          <button type="button" data-act="del" data-bar="${i}" tabindex="-1" title="Delete this bar"${this.bars.length < 2 ? ' disabled' : ''}>✕</button>
        </span></div>
      <div class="bld-cells" style="grid-template-columns:repeat(${b.beats},1fr)">${b.cells.map((c, k) =>
        `<input type="text" class="bld-cell" data-bar="${i}" data-beat="${k}" value="${esc(c)}" placeholder="/" spellcheck="false" autocomplete="off" aria-label="Bar ${i + 1} beat ${k + 1}">`).join('')}</div>
    </div>`).join('');
    this.update();
  }

  /** After any edit: mark holds and mistakes, show the text it will write, and allow keeping it only when it reads. */
  private update(): void {
    const errs = gridErrors(this.bars);
    this.grid.querySelectorAll<HTMLInputElement>('.bld-cell').forEach((el) => {
      const err = errs.get(`${el.dataset.bar}:${el.dataset.beat}`);
      el.classList.toggle('bad', !!err);
      el.classList.toggle('hold', !el.value.trim());
      el.title = err ?? (el.value.trim() ? '' : 'Holds the chord before');
    });
    const text = gridToText(this.bars);
    $('bldText').textContent = text;
    const first = errs.size ? [...errs.entries()][0] : null;
    $('bldErr').textContent = first ? `Bar ${+first[0].split(':')[0] + 1}, beat ${+first[0].split(':')[1] + 1}: ${first[1]}` : '';
    $<HTMLButtonElement>('bldOk').disabled = errs.size > 0;
    let beats = 0;
    for (const b of this.bars) beats += b.beats;
    $('bldCount').textContent = `${this.bars.length} bar${this.bars.length === 1 ? '' : 's'} · ${beats} beats`;
  }
}
