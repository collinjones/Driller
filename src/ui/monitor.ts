// The Monitor tab: names the chord the player holds, live. No band, no grading: the keys held go to
// core/chordId, which reads them every way it can; the likeliest reading is shown big, the others under it (click
// one to see its notes), each note named over the root. A key and mode, if set, spell the notes, rank the readings
// that belong to the key first, give each chord its Roman numeral, and dot the key's scale on the piano.
import { identifyChord, intervalName, keySpellings, noteName, scalePcs, tonicName, type ChordReading, type KeyCtx } from '../core/chordId';
import { SCALE_FAMILIES, familyOf, keyScale, type FamilyId, type KeyScale } from '../core/keyScales';
import { parseChord, type Chord } from '../core/chords';
import { CHORD_QUALITIES, chordScales, ROOT_NAMES, scaleNotes, splitSymbol } from '../core/chordScales';
import { mod } from '../core/notes';
import { rootlessForm, type AbForm } from '../core/voicings';
import { abBadge, pretty, noteLbl } from './format';
import type { Settings } from './settings';
import { modeWord } from './sections';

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

/** A degree label's look, as on the player's chart: flats shaded, sharps outlined, a double flat solid. */
const degClass = (l: string) => l.startsWith('bb') ? 'dfl' : l.startsWith('b') ? 'fl' : l.startsWith('#') ? 'sh' : '';

/** A scale's notes as 12 slots from the tonic, filled where it has a note (the family chips' picture). */
function dots(sc: KeyScale): string {
  return `<span class="ms-dots">${Array.from({ length: 12 }, (_, i) => `<i${sc.semis.includes(i) ? ' class="on"' : ''}></i>`).join('')}</span>`;
}

/** The degree strip: 1 2 ♭3 4 5 6 ♭7. */
export function degreeStrip(sc: Pick<KeyScale, 'labels'>): string {
  return `<span class="ms-strip">${sc.labels.map((l) => `<i class="${degClass(l)}">${esc(pretty(l))}</i>`).join('')}</span>`;
}

/** A scale's hover text: its other names, its 7th chord, how many notes. */
function scaleTip(sc: KeyScale): string {
  return [sc.name + (sc.aka ? ` (${sc.aka})` : ''), sc.chord ? `7th chord: ${pretty(sc.chord)}` : `${sc.labels.length} notes`].join(' · ');
}

export class ChordMonitor {
  private held = new Set<number>();
  private readings: ChordReading[] = [];
  private pick = 0;
  /** What's on screen: the notes it was read from (kept after release when Hold is on). */
  private shown: number[] = [];
  private history: Logged[] = [];
  private settle = 0;
  private release = 0;
  /** The family whose scales the picker lists (browsing one doesn't change the key's scale). */
  private fam: FamilyId = 'major';
  /** The chord-quality group Chord Scales shows (Major, Minor, Dominant): the chord's own, or the one browsed. */
  private qGroup = '';
  private browsing = false; // a group tab was just clicked: show it, not the chord's own

  constructor(
    private s: Settings,
    private hooks: { save: () => void; keyChanged: () => void; play: (notes: number[]) => void },
  ) {
    const key = $<HTMLSelectElement>('monKey');
    this.fillKeys();
    key.value = String(s.monKey);
    key.addEventListener('change', () => {
      s.monKey = +key.value;
      // the key picked is the root of Chord Scales too (no key: the chord stays as it is). Only here: a scale
      // picked from that card sets the key to its parent's tonic, which mustn't move the chord
      if (s.monKey >= 0) s.monCsSym = ROOT_NAMES[s.monKey] + splitSymbol(s.monCsSym)[1];
      this.renderKeys();
      this.changed();
      this.renderRef();
    });
    $('monKeys').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pc]');
      if (!b) return;
      const pc = +b.dataset.pc!;
      key.value = String(pc === s.monKey ? -1 : pc); // the lit key again: no key
      key.dispatchEvent(new Event('change'));
    });
    this.fam = familyOf(s.monMode).id;
    $('monScale').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const f = t.closest<HTMLElement>('[data-fam]');
      if (f) { this.fam = f.dataset.fam as FamilyId; this.renderScales(); return; }
      const r = t.closest<HTMLElement>('[data-scale]');
      if (r) this.setScale(r.dataset.scale!);
    });
    this.renderScales();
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
    this.initRef();
    this.render();
    this.renderHistory();
  }

  // ---------------------------------------------------------------- the chord–scale reference
  /** The reference's chord, parsed (the stored symbol, or G7 if it no longer reads). */
  private refChord(): Chord {
    try { return parseChord(this.s.monCsSym); } catch { return parseChord('G7'); }
  }

  private initRef(): void {
    const sym = $<HTMLInputElement>('csSym');
    const setSym = (v: string) => {
      const t = v.trim().replace(/♭/g, 'b').replace(/♯/g, '#');
      try { parseChord(t); } catch { sym.classList.add('bad'); return; }
      sym.classList.remove('bad');
      this.s.monCsSym = t;
      this.hooks.save();
      this.renderRef();
    };
    $('csQuals').addEventListener('click', (e) => {
      const g = (e.target as HTMLElement).closest<HTMLElement>('[data-qg]');
      if (g) { this.qGroup = g.dataset.qg!; this.browsing = true; this.renderRef(); return; }
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-q]');
      if (b) setSym(splitSymbol(this.s.monCsSym)[0] + b.dataset.q!);
    });
    sym.addEventListener('change', () => setSym(sym.value));
    sym.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); setSym(sym.value); sym.blur(); } });
    sym.addEventListener('input', () => sym.classList.remove('bad'));
    $('csPlayed').addEventListener('click', () => {
      const r = this.readings[this.pick];
      if (r) setSym(r.symbol.replace(/\/.*$/, '')); // the chord itself, not its slash bass
    });
    $('csList').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cs]');
      if (!b) return;
      // the scale becomes the key's: dotted on the piano, boxed on the neck from its root
      const c = this.refChord(), o = chordScales(c)[+b.dataset.cs!];
      if (!o) return;
      const pc = mod(c.root.pc + o.shift, 12);
      this.s.monKey = pc;
      this.s.fretBox = -1;
      $<HTMLSelectElement>('monKey').value = String(pc);
      this.setScale(o.base);
      this.renderKeys();
    });
    this.renderRef();
  }

  /**
   * The chord's qualities (its root is the Monitor's key: no root picker here), and its scales: each with its degree strip
   * (the accidentals) and notes spelled from the root. The qualities a group at a time (Major, Minor, Dominant), so the card
   * isn't a wall of buttons.
   */
  private renderRef(): void {
    const c = this.refChord();
    const [root, q] = splitSymbol(c.sym);
    const own = CHORD_QUALITIES.find((g) => g.qs.includes(q))?.group;
    if (own && own !== this.qGroup && !this.browsing) this.qGroup = own;
    this.browsing = false;
    if (!CHORD_QUALITIES.some((g) => g.group === this.qGroup)) this.qGroup = CHORD_QUALITIES[0].group;
    const grp = CHORD_QUALITIES.find((g) => g.group === this.qGroup)!;
    $('csRootNote').textContent = this.s.monKey < 0 ? `on ${noteLbl(root)}: pick a key to change it` : `on ${noteLbl(root)}, the key`;
    $('csQuals').innerHTML = `<div class="seg cs-groups" role="tablist">${CHORD_QUALITIES.map((g) =>
      `<button type="button" data-qg="${g.group}"${g.group === own ? ' class="own"' : ''} role="tab" aria-pressed="${g.group === this.qGroup}" aria-selected="${g.group === this.qGroup}">${g.group}</button>`).join('')}</div>`
      + `<div class="cs-grp">${grp.qs.map((x) =>
      `<button type="button" class="cs-q${x === q ? ' on' : ''}" data-q="${esc(x)}">${esc(noteLbl(root))}${esc(pretty(x))}</button>`).join('')}</div>`;
    const sym = $<HTMLInputElement>('csSym');
    if (document.activeElement !== sym) sym.value = c.sym;
    const k = this.key();
    const opts = chordScales(c);
    $('csList').innerHTML = `<div class="cs-head"><b>${esc(prettySymbol(c.sym))}</b> <span>${opts.length} scale${opts.length === 1 ? '' : 's'}, the first choice first. Click one to show it ${this.s.instrument === 'piano' ? 'on the piano' : 'on the neck'}.</span></div>`
      + opts.map((o, i) => {
        const on = !!k && k.tonic === mod(c.root.pc + o.shift, 12) && k.mode === o.base;
        const notes = scaleNotes(o.scale, c.root).map(noteLbl);
        return `<button type="button" class="cs-row${on ? ' on' : ''}${i === 0 ? ' first' : ''}" data-cs="${i}" title="${esc(scaleTip(o.scale))}">`
          + `<span class="cs-name"><span><b>${esc(noteLbl(c.root.name))} ${esc(o.scale.name)}</b>${i === 0 ? ' <small>first choice</small>' : ''}</span><i>${esc(o.why)}</i></span>`
          + `${degreeStrip(o.scale)}<span class="ms-strip note-strip cs-notes">${notes.map((n) => `<i>${/[♭♯𝄫𝄪]/.test(n) ? `<span class="acc">${esc(n)}</span>` : esc(n)}</i>`).join('')}</span></button>`;
      }).join('');
  }

  /** The key and scale as the header shows them: the tonic as spelled ('E♭', '' with no key) and the scale's name. */
  keyLabel(): { tonic: string; scale: string } {
    const k = this.key();
    return { tonic: k ? noteLbl(tonicName(k)) : '', scale: keyScale(this.s.monMode).name };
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
    this.renderKeys();
  }

  /** The key picker: one octave of keys, each named as the key's tonic is spelled in the current scale; the key lit. */
  private renderKeys(): void {
    const name = (pc: number) => noteLbl(tonicName({ tonic: pc, mode: this.s.monMode }));
    const btn = (pc: number, cls: string, style = '') =>
      `<button type="button" class="mk ${cls}${pc === this.s.monKey ? ' on' : ''}" data-pc="${pc}" role="radio" aria-checked="${pc === this.s.monKey}"${style}><span>${esc(name(pc))}</span></button>`;
    const whites = [0, 2, 4, 5, 7, 9, 11].map((pc) => btn(pc, 'w')).join('');
    // a black key sits on the line between two whites: after white 1, 2, 4, 5, 6 (of 7)
    const blacks = ([[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]] as const).map(([pc, at]) => btn(pc, 'b', ` style="left:calc(${at} * 100% / 7)"`)).join('');
    $('monKeys').innerHTML = whites + blacks;
    $('monKeyName').textContent = this.s.monKey < 0 ? 'none' : name(this.s.monKey);
  }

  /** The key's scale, picked from the list (and a smoke-test hook). */
  setScale(id: string): void {
    if (keyScale(id).id !== id) return;
    this.s.monMode = id;
    this.fam = familyOf(id).id;
    this.fillKeys();
    this.renderScales();
    this.changed();
  }

  /** The scale picker: the families as chips (the four parents, then the other sets), the browsed family's scales as rows. */
  private renderScales(): void {
    const cur = keyScale(this.s.monMode);
    const chip = (f: (typeof SCALE_FAMILIES)[number]) =>
      `<button type="button" class="ms-fam${f.id === this.fam ? ' on' : ''}${f.id === cur.family ? ' cur' : ''}" data-fam="${f.id}" role="tab" aria-selected="${f.id === this.fam}" title="${esc(f.name)}${f.parent ? ': 7 modes' : ': ' + f.scales.length + ' scales'}">${dots(f.scales[0])}<span>${esc(f.short)}</span></button>`;
    const fams = `<div class="ms-fams" role="tablist">${SCALE_FAMILIES.filter((f) => f.parent).map(chip).join('')}</div>`
      + `<div class="ms-fams" role="tablist">${SCALE_FAMILIES.filter((f) => !f.parent).map(chip).join('')}</div>`;
    const fam = SCALE_FAMILIES.find((f) => f.id === this.fam)!;
    const rows = fam.scales.map((sc) =>
      `<button type="button" class="ms-row${sc.id === cur.id ? ' on' : ''}" data-scale="${sc.id}" title="${esc(scaleTip(sc))}">${sc.mode ? `<span class="ms-n">${sc.mode}</span>` : ''}<span class="ms-name">${esc(sc.name)}</span>${degreeStrip(sc)}</button>`).join('');
    const sub = `<div class="ms-sub">${fam.parent ? 'Modes' : 'Scales'}</div>`;
    $('monScale').innerHTML = fams + sub + `<div class="ms-list${fam.parent ? '' : ' sets'}">${rows}</div><div class="ms-foot" id="monScaleFoot">${this.scaleFoot()}</div>`;
  }

  /** Under the list: the key's scale spelled, and where a mode comes from (C Dorian ♭2: mode 2 of B♭ melodic minor). */
  private scaleFoot(): string {
    const k = this.key();
    const sc = keyScale(this.s.monMode);
    const spelled = k ? keySpellings(k) : [];
    // the parent's tonic, spelled as the mode has it: C altered is mode 7 of D♭ melodic minor (its 2nd), not C♯
    const parentName = k && sc.mode ? noteLbl(spelled[(8 - sc.mode) % 7]) + ' ' : '';
    const from = sc.mode && sc.mode > 1 ? `mode ${sc.mode} of ${parentName}${modeWord(familyOf(sc.id).scales[0].id)}` : sc.aka ? `(${sc.aka})` : '';
    const notes = spelled.map(noteLbl).join(' ');
    const name = (k ? noteLbl(tonicName(k)) + ' ' : '') + sc.name;
    return `<b>${esc(name)}</b>${from ? ` <span>${esc(from)}</span>` : ''}${notes ? `<div class="ms-notes">${esc(notes)}</div>` : '<div class="ms-notes dim">Pick a key to spell it</div>'}`;
  }

  private changed(): void {
    $('monScaleFoot').innerHTML = this.scaleFoot();
    this.renderRef();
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
      sub.textContent = !n.length ? (this.s.instrument === 'piano' ? 'Play a chord' : 'Play a note') : other !== undefined ? intervalName(n[0], other) : n.length > 1 ? 'octave' : '';
      tones.innerHTML = '';
      alts.innerHTML = '';
    }
  }

  private keyName(): string {
    const k = this.key();
    if (!k) return '';
    return noteLbl(tonicName(k)) + ' ' + modeWord(k.mode);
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
