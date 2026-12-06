// On-screen piano: pressed keys, verdict flashes, target hints, split point.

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
