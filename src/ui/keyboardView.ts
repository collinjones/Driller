// On-screen piano: pressed keys, verdict flashes, target hints, split point.

const BLACK = new Set([1, 3, 6, 8, 10]);
export type KeyState = 'down' | 'lh' | 'hint' | 'near';
export type Flash = 'good' | 'bad' | 'warn';

export class KeyboardView {
  private keys = new Map<number, HTMLDivElement & { _t?: ReturnType<typeof setTimeout> }>();
  private lastStrong = '';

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

  /**
   * Mark every key with a target pitch class (within `range`, if given) with a stripe, and fill the
   * suggested notes, each labelled (e.g. with its function, "b7"). A new suggestion pulses once.
   */
  showHints(targetPcs: number[], suggested: number[], label: (midi: number) => string = () => '', range?: { lo: number; hi: number }): void {
    this.clearHints();
    const key = suggested.join();
    const fresh = key !== this.lastStrong;
    this.lastStrong = key;
    for (const [m, k] of this.keys) {
      if (targetPcs.includes(m % 12) && (!range || (m >= range.lo && m <= range.hi))) k.classList.add('hint');
      if (!suggested.includes(m)) continue;
      k.classList.add('near');
      const tag = document.createElement('span');
      tag.className = 'hl';
      tag.textContent = label(m);
      k.appendChild(tag);
      if (fresh) { void k.offsetWidth; k.classList.add('fresh'); } // reflow restarts the pulse
    }
  }
  clearHints(): void {
    for (const k of this.keys.values()) {
      k.classList.remove('hint', 'near', 'fresh');
      k.querySelector('.hl')?.remove();
    }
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
  }
}
