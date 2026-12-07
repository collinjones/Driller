// The Monitor tab: names the chord the player holds, live. No band, no grading: the keys held go to
// core/chordId, which reads them every way it can; the likeliest reading is shown big, the others under it (click
// one to see its notes), each note named over the root. A key and mode, if set, spell the notes, rank the readings
// that belong to the key first, give each chord its Roman numeral, and dot the key's scale on the piano.
import { identifyChord, intervalName, noteName, SCALE_MODES, scalePcs, tonicName, isScaleMode, type ChordReading, type KeyCtx } from '../core/chordId';
import { parseChord } from '../core/chords';
import { rootlessForm, type AbForm } from '../core/voicings';
import { abBadge, pretty, noteLbl } from './format';
import type { Settings } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** A chord held this long (ms) without changing goes into the history. */
const SETTLE_MS = 300;
const HISTORY_MAX = 24;
/** Keys let go within this long (ms) are one release: the chord isn't read again on the way up, note by note. */
const RELEASE_MS = 150;

/** A symbol with real accidentals, the slash bass included (C7/B♭; 6/9 is not a bass). */
/** A rootless reading's A or B form (3rd or 7th at the bottom, four notes within an octave); null for anything else. */
export function readingForm(notes: number[], r: Pick<ChordReading, 'symbol' | 'rootless'>): AbForm | null {
  if (!r.rootless || r.symbol.includes('/')) return null;
  try { return rootlessForm(notes, parseChord(r.symbol)); } catch { return null; }
}

export function prettySymbol(sym: string): string {
  const m = /^(.*)\/([A-G](?:b|#)?)$/.exec(sym);
  return m ? pretty(m[1]) + '/' + noteLbl(m[2]) : pretty(sym);
}

interface Logged { symbol: string; notes: number[] }

export class ChordMonitor {
  private held = new Set<number>();
  private readings: ChordReading[] = [];
  private pick = 0;
  /** What's on screen: the notes it was read from (kept after release when Hold is on). */
  private shown: number[] = [];
  private history: Logged[] = [];
  private settle = 0;
  private release = 0;

  constructor(
    private s: Settings,
    private hooks: { save: () => void; keyChanged: () => void; play: (notes: number[]) => void },
  ) {
    const key = $<HTMLSelectElement>('monKey');
    const mode = $<HTMLSelectElement>('monMode');
    mode.innerHTML = SCALE_MODES.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
    this.fillKeys();
    key.value = String(s.monKey);
    mode.value = s.monMode;
    key.addEventListener('change', () => { s.monKey = +key.value; this.changed(); });
    mode.addEventListener('change', () => { if (isScaleMode(mode.value)) s.monMode = mode.value; this.fillKeys(); this.changed(); });
    const hold = $<HTMLInputElement>('monHold');
    hold.checked = s.monHold;
    hold.addEventListener('change', () => {
      s.monHold = hold.checked;
      hooks.save();
      if (!this.held.size) this.read([]);
    });
    const rootless = $<HTMLInputElement>('monRootless');
    rootless.checked = s.monRootless;
    rootless.addEventListener('change', () => { s.monRootless = rootless.checked; this.changed(); });
    $('monClear').addEventListener('click', () => { this.history = []; this.renderHistory(); });
    $('monAlts').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
      if (!b) return;
      this.pick = +b.dataset.i!;
      this.render();
    });
    $('monHist').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-h]');
      if (!b) return;
      const h = this.history[+b.dataset.h!];
      if (!h) return;
      hooks.play(h.notes);
      if (!this.held.size) this.read(h.notes);
    });
    this.render();
    this.renderHistory();
  }

  /** The key to hear chords in, or null (no key). */
  key(): KeyCtx | null {
    return this.s.monKey < 0 ? null : { tonic: this.s.monKey, mode: this.s.monMode };
  }

  /** Rootless: voicings are named for the root they imply; with a key set, that root is the key's tonic. */
  private opts() {
    const k = this.key();
    return { rootless: this.s.monRootless, root: this.s.monRootless && k ? k.tonic : undefined };
  }

  /** The key's scale (for the piano's dots), or null. */
  scale(): number[] | null {
    const k = this.key();
    return k ? scalePcs(k) : null;
  }

  noteOn(midi: number): void {
    clearTimeout(this.release);
    this.held.add(midi);
    this.read([...this.held]);
  }

  noteOff(midi: number): void {
    if (!this.held.delete(midi)) return;
    clearTimeout(this.release);
    if (!this.held.size) {
      clearTimeout(this.settle);
      if (this.s.monHold) $('monitorPane').classList.add('held'); // keep the last chord up, dimmed
      else this.read([]);
      return;
    }
    // some keys still down: read what's left once the hand has settled (a chord let go of isn't read note by note)
    this.release = window.setTimeout(() => this.read([...this.held]), RELEASE_MS);
  }

  /** Let go of everything (leaving the tab). */
  reset(): void { this.held.clear(); clearTimeout(this.settle); clearTimeout(this.release); this.read([]); }

  private fillKeys(): void {
    const sel = $<HTMLSelectElement>('monKey');
    const v = sel.value || String(this.s.monKey);
    sel.innerHTML = '<option value="-1">None</option>'
      + Array.from({ length: 12 }, (_, pc) => `<option value="${pc}">${noteLbl(tonicName({ tonic: pc, mode: this.s.monMode }))}</option>`).join('');
    sel.value = v;
  }

  private changed(): void {
    this.hooks.save();
    this.hooks.keyChanged();
    this.read(this.shown);
    this.renderHistory();
  }

  private read(notes: number[]): void {
    this.shown = [...notes].sort((a, b) => a - b);
    this.readings = identifyChord(this.shown, this.key(), 5, this.opts());
    this.pick = 0;
    $('monitorPane').classList.remove('held');
    this.render();
    clearTimeout(this.settle);
    if (this.readings.length && this.held.size) {
      const r = this.readings[0];
      const notesNow = this.shown;
      this.settle = window.setTimeout(() => this.log({ symbol: r.symbol, notes: notesNow }), SETTLE_MS);
    }
  }

  private log(e: Logged): void {
    if (this.history.at(-1)?.symbol === e.symbol) return;
    this.history.push(e);
    if (this.history.length > HISTORY_MAX) this.history.shift();
    this.renderHistory();
  }

  private render(): void {
    const k = this.key();
    const n = this.shown;
    const big = $('monChord'), sub = $('monSub'), tones = $('monTones'), alts = $('monAlts');
    const r = this.readings[this.pick];
    if (r) {
      big.innerHTML = esc(prettySymbol(r.symbol));
      const bits = [
        r.numeral ? `<b class="mon-num">${esc(pretty(r.numeral))}</b>` : '',
        r.rootless ? `<span class="mon-tag">rootless: no ${esc(noteLbl(r.rootName))} played</span>` : '',
        abBadge(readingForm(n, r)),
        k && r.diatonic === false ? `<span class="mon-tag out">outside ${esc(this.keyName())}</span>` : '',
      ];
      sub.innerHTML = bits.filter(Boolean).join(' ');
      const seen = new Set<string>(); // a note doubled in another octave is named once
      tones.innerHTML = r.tones.filter((t) => !seen.has(t.name) && !!seen.add(t.name)).map((t) =>
        `<span class="mon-tone${t.label === 'R' ? ' root' : ''}${t.outside ? ' out' : ''}"${t.outside ? ' title="Not in the key"' : ''}><b>${esc(noteLbl(t.name))}</b><i>${esc(pretty(t.label))}</i></span>`).join('');
      alts.innerHTML = this.readings.length < 2 ? '' : '<span class="mon-also">Or</span>' + this.readings.map((x, i) => i === this.pick ? '' :
        `<button type="button" class="mon-alt${x.rootless ? ' rootless' : ''}" data-i="${i}" title="${x.rootless ? 'Rootless: the root isn\'t played' : 'Show this reading'}">${esc(prettySymbol(x.symbol))}${x.rootless ? '<sup>*</sup>' : ''}${x.numeral ? ` <small>${esc(pretty(x.numeral))}</small>` : ''}</button>`).join('');
    } else {
      const names = n.map((m) => noteLbl(noteName(m, k)));
      big.textContent = n.length ? [...new Set(names)].join(' · ') : '—';
      const other = n.find((m) => (m - n[0]) % 12 !== 0);
      sub.textContent = !n.length ? 'Play a chord' : other !== undefined ? intervalName(n[0], other) : n.length > 1 ? 'octave' : '';
      tones.innerHTML = '';
      alts.innerHTML = '';
    }
  }

  private keyName(): string {
    const k = this.key();
    if (!k) return '';
    return noteLbl(tonicName(k)) + ' ' + SCALE_MODES.find((m) => m.id === k.mode)!.name.toLowerCase();
  }

  private renderHistory(): void {
    const k = this.key(); // read again: the key may have changed since
    $('monHist').innerHTML = this.history.length
      ? this.history.map((h, i) => {
        const r = identifyChord(h.notes, k, 1, this.opts())[0];
        const f = readingForm(h.notes, r);
        return `<button type="button" class="mon-h" data-h="${i}" title="Play it again">${esc(prettySymbol(r.symbol))}${f ? ` ${abBadge(f)}` : ''}${r.numeral ? `<small>${esc(pretty(r.numeral))}</small>` : ''}</button>`;
      }).join('')
      : '<span class="help">The chords you play line up here.</span>';
  }
}
