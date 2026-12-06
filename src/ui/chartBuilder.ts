// The chart builder dialog: bars of beat cells, a chord or a hold on each beat (a beat may split for its "and"),
// a meter per bar, a chord palette.
// It edits a GridBar list (core/chartGrid) and hands back chart text; the chord text box stays the source of truth.
import { parseChartText } from '../core/chart';
import {
  andOf, emptyBar, formError, GRID_METERS, gridErrors, gridFromChart, gridToText, QUALITIES, resizeBar, ROOTS, toggleSplit, withQuality, withRoot, type GridBar,
} from '../core/chartGrid';
import { noteLbl, pretty } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export class ChartBuilder {
  private bars: GridBar[] = [];
  private sel = { bar: 0, beat: 0, half: false };
  private apply: ((text: string) => void) | null = null;
  private readonly dlg = $<HTMLDialogElement>('builder');
  private readonly grid = $('bldGrid');

  constructor() {
    $('bldMeter').innerHTML = GRID_METERS.map((m) => `<option value="${m}"${m === 4 ? ' selected' : ''}>${m}/4</option>`).join('');
    $('bldRoots').innerHTML = ROOTS.map((r) => `<button type="button" data-root="${r}">${noteLbl(r)}</button>`).join('');
    $('bldQuals').innerHTML = QUALITIES.map(([q, l]) => `<button type="button" data-q="${esc(q)}">${pretty(l)}</button>`).join('')
      + '<button type="button" data-hold title="Clear the beat: the chord before carries on">/ hold</button>'
      + '<button type="button" data-split aria-pressed="false"></button>';
    // the palette fills the beat last selected; mousedown keeps the focus in the cell
    for (const id of ['bldRoots', 'bldQuals']) $(id).addEventListener('mousedown', (e) => e.preventDefault());
    $('bldRoots').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-root]');
      if (b) this.setCell(withRoot(this.cell(), b.dataset.root!), false);
    });
    $('bldQuals').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-q], [data-hold], [data-split]');
      if (!b) return;
      if (b.dataset.split !== undefined) { this.split(); return; }
      this.setCell(b.dataset.q !== undefined ? withQuality(this.cell(), b.dataset.q) : '', true);
    });
    this.grid.addEventListener('input', (e) => {
      const el = e.target as HTMLElement;
      if (el instanceof HTMLInputElement && el.classList.contains('bld-cell')) {
        const bar = this.bars[+el.dataset.bar!];
        if (el.dataset.half) bar.ands![+el.dataset.beat!] = el.value; else bar.cells[+el.dataset.beat!] = el.value;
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
      if (el instanceof HTMLSelectElement && el.classList.contains('bld-times')) {
        this.bars[+el.dataset.bar!].end = +el.value;
        this.update();
      }
      if (el instanceof HTMLSelectElement && el.classList.contains('bld-ending')) {
        const b = this.bars[+el.dataset.bar!];
        if (el.value) b.ending = +el.value; else delete b.ending;
        this.render();
      }
    });
    this.grid.addEventListener('focusin', (e) => {
      const el = e.target as HTMLElement;
      if (el.classList.contains('bld-cell')) this.select(+el.dataset.bar!, +el.dataset.beat!, false, !!el.dataset.half);
    });
    this.grid.addEventListener('keydown', (e) => this.onKey(e));
    this.grid.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-act]');
      if (!b) return;
      const i = +b.dataset.bar!;
      const act = b.dataset.act;
      if (act === 'start' || act === 'end') { // repeat signs: toggles
        const bar = this.bars[i];
        if (act === 'start') { if (bar.start) delete bar.start; else bar.start = true; }
        else if (bar.end !== undefined) delete bar.end; else bar.end = 2;
        const { bar: sb, beat, half } = this.sel;
        this.render();
        this.select(sb, beat, false, half);
        return;
      }
      if (act === 'del' && this.bars.length > 1) this.bars.splice(i, 1);
      if (act === 'dup') this.bars.splice(i + 1, 0, { ...this.bars[i], cells: this.bars[i].cells.slice(), ...(this.bars[i].ands && { ands: this.bars[i].ands!.slice() }) });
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
      if (gridErrors(this.bars).size || formError(this.bars)) return;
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

  private cell(): string {
    const { bar, beat, half } = this.sel;
    const b = this.bars[bar];
    return (b && (half ? andOf(b, beat) : b.cells[beat])) ?? '';
  }

  /** Put `sym` in the selected cell (a beat, or its "and"). */
  private setCell(sym: string, advance: boolean): void {
    const { bar, beat, half } = this.sel;
    const b = this.bars[bar];
    if (!b) return;
    if (half) b.ands![beat] = sym; else b.cells[beat] = sym;
    const el = this.cellEl(bar, beat, half);
    if (el) el.value = sym;
    this.update();
    if (advance) this.move(1); else el?.focus();
  }

  /** Split the selected beat for its "and" (and go to it), or join a split beat again. */
  private split(): void {
    const { bar, beat } = this.sel;
    if (!this.bars[bar]) return;
    this.bars[bar] = toggleSplit(this.bars[bar], beat);
    this.render();
    this.select(bar, beat, true, andOf(this.bars[bar], beat) !== null);
  }

  private cellEl(bar: number, beat: number, half = false): HTMLInputElement | null {
    return this.grid.querySelector<HTMLInputElement>(`.bld-cell[data-bar="${bar}"][data-beat="${beat}"]${half ? '[data-half]' : ':not([data-half])'}`);
  }

  private select(bar: number, beat: number, focus: boolean, half = false): void {
    this.sel = { bar, beat, half };
    this.grid.querySelectorAll('.bld-cell.sel').forEach((c) => c.classList.remove('sel'));
    const el = this.cellEl(bar, beat, half);
    el?.classList.add('sel');
    if (focus && el) { el.focus(); el.select(); }
    this.showSplit();
  }

  /** The split button follows the selected beat: "split" for a whole beat, pressed and "join" for a split one. */
  private showSplit(): void {
    const btn = $('bldQuals').querySelector<HTMLButtonElement>('[data-split]');
    const bar = this.bars[this.sel.bar];
    if (!btn || !bar) return;
    const on = andOf(bar, this.sel.beat) !== null;
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? '½ join beat' : '½ split beat';
    btn.title = on
      ? `Beat ${this.sel.beat + 1} is split. Click (or press ,) to make it one beat again; a chord on its "and" goes.`
      : `Split beat ${this.sel.beat + 1} in two, for a chord on its "and" (key: ,). Click again to join it.`;
  }

  /** One cell on or back (a split beat's "and" is a cell of its own), across bar lines; past the last a new bar is added. */
  private move(dir: 1 | -1): void {
    let { bar, beat, half } = this.sel;
    const split = (b: number, k: number) => andOf(this.bars[b], k) !== null;
    if (dir === 1 && !half && split(bar, beat)) { this.select(bar, beat, true, true); return; }
    if (dir === -1 && half) { this.select(bar, beat, true, false); return; }
    beat += dir;
    if (beat >= this.bars[bar].beats) {
      bar++; beat = 0;
      if (bar >= this.bars.length) { this.bars.push(emptyBar(this.bars[bar - 1].beats)); this.render(); }
    } else if (beat < 0) {
      if (bar === 0) return;
      bar--; beat = this.bars[bar].beats - 1;
    }
    this.select(bar, beat, true, dir === -1 && split(bar, beat));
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
    else if (e.key === '/' || e.key === '.') { e.preventDefault(); this.setCell('', true); }
    else if (e.key === ',') { // to this beat's "and", splitting the beat if it isn't yet; on the "and", join it again
      e.preventDefault();
      if (andOf(this.bars[this.sel.bar], this.sel.beat) === null || this.sel.half) this.split(); // on the "and": join again
      else this.move(1);
    }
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
    this.grid.innerHTML = this.bars.map((b, i) => `<div class="${this.barClass(b, i)}" data-bar="${i}">
      <div class="bld-bar-head"><span class="bld-n">${i + 1}</span>
        <select class="bld-meter" data-bar="${i}" tabindex="-1" aria-label="Bar ${i + 1} meter">${meters(b.beats)}</select>
        <span class="bld-acts">
          <button type="button" data-act="ins" data-bar="${i}" tabindex="-1" title="Insert a bar before this one">+</button>
          <button type="button" data-act="dup" data-bar="${i}" tabindex="-1" title="Duplicate this bar">⧉</button>
          <button type="button" data-act="del" data-bar="${i}" tabindex="-1" title="Delete this bar"${this.bars.length < 2 ? ' disabled' : ''}>✕</button>
        </span></div>
      ${this.formRow(b, i)}
      <div class="bld-cells" style="grid-template-columns:repeat(${b.beats},1fr)">${b.cells.map((c, k) => {
        const and = andOf(b, k);
        const cell = `<input type="text" class="bld-cell" data-bar="${i}" data-beat="${k}" value="${esc(c)}" placeholder="/" spellcheck="false" autocomplete="off" aria-label="Bar ${i + 1} beat ${k + 1}">`;
        if (and === null) return cell;
        return `<div class="bld-split">${cell}<input type="text" class="bld-cell and" data-bar="${i}" data-beat="${k}" data-half="1" value="${esc(and)}" placeholder="&amp;" spellcheck="false" autocomplete="off" aria-label="Bar ${i + 1} beat ${k + 1} and"></div>`;
      }).join('')}</div>
    </div>`).join('');
    this.update();
  }

  /** A bar's tile classes: its repeat signs and ending drawn on it, as on the chart. */
  private barClass(b: GridBar, i: number): string {
    const c = ['bld-bar'];
    if (b.start) c.push('rep-start');
    if (b.end !== undefined) c.push('rep-end');
    if (b.ending !== undefined) c.push('ending', ...(this.bars[i - 1]?.ending !== b.ending ? ['ending-first'] : []));
    return c.join(' ');
  }

  /** A bar's repeat controls: |: and :| toggles, how many times, and which ending it's in. */
  private formRow(b: GridBar, i: number): string {
    const end = b.end !== undefined;
    const times = [2, 3, 4, 5, 6, 8].map((n) => `<option value="${n}"${n === b.end ? ' selected' : ''}>×${n}</option>`).join('');
    const endings = ['', '1', '2', '3', '4'].map((n) => `<option value="${n}"${String(b.ending ?? '') === n ? ' selected' : ''}>${n ? n + '. ending' : 'no ending'}</option>`).join('');
    return `<div class="bld-form">
        <button type="button" data-act="start" data-bar="${i}" tabindex="-1" aria-pressed="${!!b.start}" title="${b.start ? 'Repeat starts here: click to remove' : 'Start a repeat here (|:)'}">‖:</button>
        <button type="button" data-act="end" data-bar="${i}" tabindex="-1" aria-pressed="${end}" title="${end ? 'Repeat ends here: click to remove' : 'End a repeat here (:|): back to the |: (or the start)'}">:‖</button>
        ${end ? `<select class="bld-times" data-bar="${i}" tabindex="-1" aria-label="Bar ${i + 1}: times through" title="Times through the section">${times}</select>` : ''}
        <select class="bld-ending${b.ending !== undefined ? ' on' : ''}" data-bar="${i}" tabindex="-1" aria-label="Bar ${i + 1}: ending" title="Numbered ending: 1 is played the first time through, 2 the last (after the :‖)">${endings}</select>
      </div>`;
  }

  /** After any edit: mark holds and mistakes, show the text it will write, and allow keeping it only when it reads. */
  private update(): void {
    const errs = gridErrors(this.bars);
    this.grid.querySelectorAll<HTMLInputElement>('.bld-cell').forEach((el) => {
      const err = errs.get(`${el.dataset.bar}:${el.dataset.beat}${el.dataset.half ? '&' : ''}`);
      el.classList.toggle('bad', !!err);
      el.classList.toggle('hold', !el.value.trim());
      el.title = err ?? (el.value.trim() ? '' : el.dataset.half ? 'The "and" of the beat: type a chord to change here' : 'Holds the chord before');
    });
    const text = gridToText(this.bars);
    $('bldText').textContent = text;
    const first = errs.size ? [...errs.entries()][0] : null;
    const formErr = first ? null : formError(this.bars);
    const where = (key: string) => { const [bar, beat] = key.split(':'); return `Bar ${+bar + 1}, beat ${parseInt(beat) + 1}${beat.endsWith('&') ? '&' : ''}`; };
    $('bldErr').textContent = first ? `${where(first[0])}: ${first[1]}` : formErr ? `Repeats: ${formErr}` : '';
    $<HTMLButtonElement>('bldOk').disabled = errs.size > 0 || !!formErr;
    let beats = 0;
    for (const b of this.bars) beats += b.beats;
    $('bldCount').textContent = `${this.bars.length} bar${this.bars.length === 1 ? '' : 's'} · ${beats} beats`;
  }
}
