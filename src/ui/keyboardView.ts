// On-screen piano: pressed keys, verdict flashes, target hints, split point.

const BLACK = new Set([1, 3, 6, 8, 10]);
export type KeyState = 'down' | 'lh' | 'hint' | 'near';
export type Flash = 'good' | 'bad' | 'warn';

export class KeyboardView {
  private keys = new Map<number, HTMLDivElement & { _t?: ReturnType<typeof setTimeout> }>();

  constructor(el: HTMLElement, readonly lo = 36, readonly hi = 96) {
    el.innerHTML = '';
    const whites: number[] = [];
    for (let m = lo; m <= hi; m++) if (!BLACK.has(m % 12)) whites.push(m);
    const ww = 100 / whites.length;
    for (let m = lo; m <= hi; m++) {
      const black = BLACK.has(m % 12);
      const k = document.createElement('div');
      k.className = 'k ' + (black ? 'b' : 'w');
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
  }

  set(m: number, state: KeyState, on: boolean): void { this.keys.get(m)?.classList.toggle(state, on); }

  flash(m: number, cls: Flash): void {
    const k = this.keys.get(m);
    if (!k) return;
    k.classList.remove('good', 'bad', 'warn');
    k.classList.add(cls);
    clearTimeout(k._t);
    k._t = setTimeout(() => k.classList.remove(cls), 350);
  }

  /** Soft-highlight every key with a target pitch class; strongly highlight specific notes. */
  showHints(targetPcs: number[], nearest: number[]): void {
    this.clearHints();
    for (const [m, k] of this.keys) {
      if (targetPcs.includes(m % 12)) k.classList.add('hint');
      if (nearest.includes(m)) k.classList.add('near');
    }
  }
  clearHints(): void { for (const k of this.keys.values()) k.classList.remove('hint', 'near'); }

  markSplit(split: number): void {
    for (const [m, k] of this.keys) k.classList.toggle('split', m === split);
  }
}
