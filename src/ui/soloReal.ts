// Lines · Invented solo, from real bars: the controls of the stitched solo (core/stitch) and its sources.
// The words as chips (favour, avoid, either), whose bars (eras and players, in a popover), four sliders (language,
// busy, phrase, run) and the Sources list: where each bar of the last solo came from, and the words heard in it.
// It loads the exported Weimar Jazz Database bars once, the first time they're wanted, and keeps the last solo it
// built, so Start doesn't build the same one again.
import type { Chart } from '../core/chart';
import { DEVICES } from '../core/licks';
import type { SoloNote } from '../core/solo';
import { pieceAsPlayed, stitchSolo, WORDS, type BarSource, type Breath, type FitMode, type PlayedNote, type StitchBank, type StitchStyle, type Stitched, type Word } from '../core/stitch';
import { tempoCurve, type WjdBeatsData } from '../core/wjdBeats';
import { findSolo, soloPicks, wjdSolos, type WjdSolo } from '../core/wjdSolos';
import { fillIcons } from './icons';
import type { Settings } from './settings';
import { loadBankOffPage } from './soloLoad';
import { eraName } from './stitchMessages';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const STITCH_DATA_URL = 'data/wjd-stitch.json';
/** WJD's beat tracks (scripts/wjd-beats.py): the notes are re-timed against the smoothed beats, the band follows the record's tempo. */
export const BEATS_DATA_URL = 'data/wjd-beats.json';
/** Choruses stitched as one line at most ("New each chorus"); a longer session plays them again. */
export const REAL_MAX_CHORUSES = 4;

const wordName = (w: Word) => DEVICES.find((d) => d.id === w)!.name;
const wordTip = (w: Word) => DEVICES.find((d) => d.id === w)!.tip;

/** Whose bars, in a few words: "Everyone", "Bebop", "Charlie Parker + 2". Pure. */
export function whoLabel(st: Pick<StitchStyle, 'eras' | 'players'>): string {
  const all = [...st.eras.map(eraName), ...st.players];
  if (!all.length) return 'Everyone';
  return all.length <= 2 ? all.join(', ') : `${all[0]} + ${all.length - 1}`;
}

/**
 * The Sources list, piece by piece: each piece (a run of bars from one source solo) as a heading in its ribbon colour,
 * with its era and a button to hear it as played (not a rest); under it its bars: the bar of the solo (chorus·bar past
 * the first chorus; a, b, c for the parts of a bar longer than 4 beats), the source's bar, the words in it. Pure.
 */
export function sourceRows(st: Pick<Stitched, 'bars' | 'cells' | 'pieces'> & { fitted?: Stitched['fitted'] }, barsPerChorus: number,
  marks?: PieceMarks): string {
  const { bars, cells, pieces } = st;
  const moved = new Set((st.fitted ?? []).map((m) => m.cell));
  const many = cells.length > 0 && cells[cells.length - 1].bar >= barsPerChorus;
  const num = (t: number) => {
    const bar = cells[t].bar, c = Math.floor(bar / barsPerChorus), n = (bar % barsPerChorus) + 1;
    const parts = cells.filter((x) => x.bar === bar).length;
    const sub = parts > 1 ? 'abc'[t - cells.findIndex((x) => x.bar === bar)] : '';
    return (many ? `${c + 1}·${n}` : String(n)) + sub;
  };
  return pieces.map((p, k) => {
    const lk = marks?.locked(k) ?? false, pk = marks?.picked(k) ?? false;
    const keep = !marks ? '' : `<button type="button" class="icon-btn pk${pk ? ' on' : ''}" data-pick="${k}" data-icon="dice" aria-pressed="${pk}"${lk ? ' disabled' : ''}`
      + ` data-tip="${lk ? 'Locked: unlock it to reroll it' : pk ? 'Picked to reroll: the dice rerolls only the picked pieces. Click to unpick' : 'Pick it to reroll: the dice then rerolls only the picked pieces, keeping the rest'}" aria-label="Pick to reroll"></button>`
      + `<button type="button" class="icon-btn lk${lk ? ' on' : ''}" data-lock="${k}" data-icon="${lk ? 'lock' : 'unlock'}" aria-pressed="${lk}"`
      + ` data-tip="${lk ? 'Locked: the dice keeps it. Click to unlock' : 'Lock it: the dice keeps it as it is'}" aria-label="Lock"></button>`;
    const cls = `pc sc${p.colour % 8}${p.rest ? ' rest' : ''}${lk ? ' locked' : ''}${pk ? ' picked' : ''}`;
    const head = p.rest
      ? `<div class="${cls}"><i class="sw"></i><span>Rest <small>from ${esc(p.performer)}</small></span>${keep}</div>`
      : `<div class="${cls}"><i class="sw"></i><span>${(p.phrase ?? 1) > 1 ? `<b>Phrase ${p.phrase}</b> <small>${esc(p.title)}</small>` : `<b>${esc(p.performer)}</b> – ${esc(p.title)} <small>${esc(eraName(p.style))}</small>`}</span>`
        + `<button type="button" class="icon-btn hear" data-hear="${k}" data-icon="play" data-tip="Hear it as ${esc(p.performer)} played it (${p.phrase ? 'this phrase' : p.last > p.first ? 'these bars' : 'this bar'}, at your tempo, in your key)" aria-label="Hear it as played"></button>${keep}</div>`;
    const rows: string[] = [];
    for (let t = p.first; t <= p.last; t++) {
      const b = bars[t];
      const what = b.rest ? '<span class="rest">rest</span>'
        : `bar ${b.bar}` + (b.words.length ? ` <span class="w">${b.words.map((w) => esc(wordName(w))).join(' · ')}</span>` : '');
      const adj = moved.has(t) ? ' <i class="adj" data-tip="Notes moved to fit the scale (Fit): hover the bar\'s ribbon for which"></i>' : '';
      rows.push(`<span class="n">${num(t)}</span><span>${what}${adj}</span>`);
    }
    return head + rows.join('');
  }).join('');
}

/** Which pieces of the solo shown are locked (the dice keeps them) and picked (the dice rerolls only those). */
export interface PieceMarks { locked(k: number): boolean; picked(k: number): boolean }

/** What locks and kept cells are for: the chart's chords and meters, and the choruses stitched. Pure. */
export function soloSig(chart: Chart, choruses: number): string {
  return JSON.stringify([chart.bars.map((b) => b.segments.map((g) => [g.sym, g.startBeat, g.beats])), choruses]);
}

export interface RealOpts {
  tempo: number; lo: number; hi: number; seed: number; choruses: number;
  /** Each chart segment's chord scale, its notes over the root (the chart's scale choices as rolled): the bars fit these. */
  scales: number[][];
  /** Fit: the chart's scale choices now, the notes moved into them (the bars kept). */
  fitScales?: number[][];
  /** Cells the dice kept as they were: [cell, unit, transposition] (core/stitch `StitchOptions.fixed`). */
  fixed?: [number, number, number][];
  /** Bars a reroll of some pieces took away (dearer, so they come back new). */
  stale?: number[];
  /**
   * The chart's own WJD solo instead of a stitched one (core/wjdSolos): its `soloKey`, and the solo's bar the chart
   * starts on (a loop's first bar). Its bars as played, moved with the chart's key; nothing is searched. A lick
   * (`span`): its bars from `from`, again and again (all 12 keys), the chart's first bar `at` bars into them.
   */
  solo?: { key: string; from: number; span?: { bars: number; at: number } };
}

export class RealBars {
  private bank: StitchBank | null = null;
  private beats: WjdBeatsData | null = null;
  private solos: WjdSolo[] = [];
  private loading: Promise<StitchBank> | null = null;
  private last: { key: string; pickKey: string; sig: string; made: SoloNote[][]; bars: BarSource[]; perChorus: number; stitched: Stitched } | null = null;
  private locked = false;
  /** Solos built so far (a new number: a new solo). */
  builtCount = 0;

  constructor(private readonly s: Settings, private readonly h: {
    save(): void;
    /** A control changed (the solo to build is another). */
    changed(): void;
    /** The stitch style the solo is made with (the dice's copy, not the controls as they are now). */
    style(): StitchStyle;
    /** The chart and the options a solo is built with now (null: no chart). */
    current(): { chart: Chart; o: RealOpts } | null;
    /** Hear piece k of the last solo as played (a Sources button). */
    hear(k: number): void;
    /** The Sources list was drawn again. */
    sourcesShown?(): void;
    /** Lock or unlock piece k, pick it to reroll or not (the Sources buttons), and which are. */
    lock?(k: number): void;
    pick?(k: number): void;
    marks?(): PieceMarks;
  }) {}

  /** Called once the bars have loaded (the WJD solos are known from then). */
  onLoad?: () => void;

  /**
   * The record's tempo curve for the chart's own WJD solo (`o.solo`), a shape per chart beat (core/wjdBeats
   * `tempoCurve`), so the band speeds up and slows down as the record's did. Null: not the solo, or no beat track.
   */
  tempoShape(chart: Chart, o: RealOpts): number[] | null {
    if (!o.solo || !this.bank || !this.beats) return null;
    const solo = findSolo(this.solos, o.solo.key);
    const u = solo && this.bank.units[solo.first + o.solo.from];
    return u ? tempoCurve(this.beats, o.solo.key, u.bar, chart.totalBeats) : null;
  }

  /** The bars, if they've loaded. */
  loaded(): StitchBank | null { return this.bank; }

  /** The WJD solos whole (empty till the bars load). */
  wjd(): readonly WjdSolo[] { return this.solos; }

  /** The last solo built, and the chart signature (`soloSig`) it was built for. */
  shown(): { stitched: Stitched; sig: string } | null {
    return this.last && { stitched: this.last.stitched, sig: this.last.sig };
  }

  /** The bars, loaded once: built in a worker (soloLoad), so the page doesn't stall while they're made ready. */
  load(): Promise<StitchBank> {
    if (this.bank) return Promise.resolve(this.bank);
    this.loading ??= loadBankOffPage(new URL(STITCH_DATA_URL, document.baseURI).href, new URL(BEATS_DATA_URL, document.baseURI).href)
      .then(({ bank, beats }) => {
        this.beats = beats;
        this.bank = bank; this.solos = wjdSolos(bank); this.onLoad?.(); this.fillWho(); $('realCredit').textContent = `Bars from the ${bank.data.credit}.`; return bank;
      })
      .catch((e: Error) => { this.loading = null; throw e; });
    return this.loading;
  }

  private key(chart: Chart, o: RealOpts): string {
    return JSON.stringify([chart.bars.map((b) => b.segments.map((g) => [g.sym, g.startBeat, g.beats])), o, this.h.style()]);
  }
  /** What picks the bars: all of it but how the notes are fitted (Regular or Fit, the scales Fit moves them into). */
  private pickKey(chart: Chart, o: RealOpts): string {
    const { fitScales: _f, ...pick } = o;
    return this.key(chart, pick).replace(/"fit":"\w+"/, '');
  }

  /**
   * The solo for this chart and these options if it's built, or only fitted another way: the same bars, its notes
   * moved into other scales (Regular ⇄ Fit, a scale picked in Fit), made at once, never picked again.
   */
  private ready(chart: Chart, o: RealOpts): NonNullable<RealBars['last']> | null {
    const L = this.last;
    if (!L) return null;
    if (L.key === this.key(chart, o)) return L;
    if (this.bank && L.pickKey === this.pickKey(chart, o)) { this.build(this.bank, chart, o, L.stitched.picks); return this.last; }
    return null;
  }

  /** The solo for this chart and these options, if it's built already. */
  cached(chart: Chart, o: RealOpts): SoloNote[][] | null {
    return this.ready(chart, o)?.made ?? null;
  }

  /** The whole stitched solo for this chart and these options (pieces and joins too), if it's built already. */
  built(chart: Chart, o: RealOpts): Stitched | null {
    return this.ready(chart, o)?.stitched ?? null;
  }

  /** Piece `k` of the last solo built, as its player played it (null: none, or a rest). */
  asPlayed(k: number): { notes: PlayedNote[]; tempo: number; beats: number; bars: number[]; who: string } | null {
    const st = this.last?.stitched, p = st?.pieces[k];
    if (!this.bank || !st || !p || p.rest) return null;
    return { ...pieceAsPlayed(this.bank, st.picks, p, st, st.pieces[k + 1]), who: p.performer };
  }

  /** Build the solo (loading the bars first, the first time). Throws with a readable message. */
  async make(chart: Chart, o: RealOpts): Promise<SoloNote[][]> {
    const bank = await this.load();
    await new Promise((r) => setTimeout(r, 30)); // let "Building…" show before the search takes the thread
    return this.build(bank, chart, o);
  }

  private build(bank: StitchBank, chart: Chart, o: RealOpts, picks?: readonly [number, number][]): SoloNote[][] {
    const key = this.key(chart, o), pickKey = this.pickKey(chart, o);
    if (this.last?.key === key) return this.last.made;
    if (!picks && this.last?.pickKey === pickKey) picks = this.last.stitched.picks; // only fitted another way
    let style = this.h.style();
    if (o.solo) {
      // the chart's own solo: its bars as played, never fitted
      const solo = findSolo(this.solos, o.solo.key);
      const own = solo && soloPicks(bank, solo, chart, o.solo.from, o.choruses, o.solo.span);
      if (!own) throw new Error(solo ? `These changes no longer match ${solo.performer}'s solo bar for bar: play a stitched solo, or open the solo again` : 'This solo isn\'t in the bars loaded');
      picks = own;
      style = { ...style, fit: 'regular' };
    }
    const t0 = performance.now();
    const made = stitchSolo(bank, chart, { ...o, style, ...(picks && { picks }), ...(o.solo && { phrases: true }) });
    console.info(`stitched solo: ${made.choruses.reduce((a, c) => a + c.length, 0)} notes, ${made.bars.length} bars in ${Math.round(performance.now() - t0)} ms`);
    this.last = { key, pickKey, sig: soloSig(chart, o.choruses), made: made.choruses, bars: made.bars, perChorus: chart.bars.length, stitched: made };
    this.builtCount++;
    this.showSources();
    return made.choruses;
  }

  // ---------------------------------------------------------------- controls

  init(): void {
    const st = () => this.s.soloReal;
    const set = (patch: Partial<StitchStyle>) => { this.s.soloReal = { ...st(), ...patch }; this.h.save(); this.show(); this.h.changed(); };
    // words: either -> favour -> avoid -> either
    const words = $('realWords');
    words.innerHTML = `<div class="chips-row"><span class="chips-h">Words</span>${WORDS.map((w) =>
      `<button type="button" data-word="${w}" data-tip="${esc(wordTip(w))} Click: favour bars with it; again: avoid them; again: either.">${esc(wordName(w))}</button>`).join('')}</div>`;
    words.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-word]');
      if (!b || b.disabled) return;
      b.blur();
      const w = b.dataset.word as Word, { favour, avoid } = st();
      if (favour.includes(w)) set({ favour: favour.filter((x) => x !== w), avoid: [...avoid, w] });
      else if (avoid.includes(w)) set({ avoid: avoid.filter((x) => x !== w) });
      else set({ favour: [...favour, w] });
    });
    // fit the chord scales
    $('realFit').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
      if (!b || b.disabled) return;
      b.blur();
      set({ fit: b.dataset.v as FitMode });
    });
    // how it breathes
    $('realBreath').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
      if (!b || b.disabled) return;
      b.blur();
      set({ breath: b.dataset.v as Breath });
    });
    // sliders
    const slide = (id: string, read: (v: number) => Partial<StitchStyle>) =>
      $<HTMLInputElement>(id).addEventListener('input', (e) => set(read(+(e.target as HTMLInputElement).value)));
    slide('realLanguage', (v) => ({ language: v / 100 }));
    slide('realBusy', (v) => ({ busy: v / 100 }));
    slide('realPhrase', (v) => ({ phrase: v }));
    slide('realRun', (v) => ({ run: v }));
    // whose bars: eras and players as chips in a popover
    $('realWhoRows').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-era], button[data-player]');
      if (!b || b.disabled) return;
      b.blur();
      const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
      if (b.dataset.era) set({ eras: toggle(st().eras, b.dataset.era) });
      else set({ players: toggle(st().players, b.dataset.player!) });
    });
    const pop = (btnId: string, panelId: string, open: () => void) => {
      const btn = $(btnId), panel = $(panelId);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        btn.blur();
        const show = panel.hidden;
        for (const p of ['realWhoPanel', 'realSrcPanel']) $(p).hidden = true;
        panel.hidden = !show;
        if (show) open();
      });
      for (const el of [btn, panel]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
    };
    pop('realWhoBtn', 'realWhoPanel', () => { if (!this.bank) { $('realWhoRows').textContent = 'Loading the bars…'; this.load().catch((e: Error) => { $('realWhoRows').textContent = e.message; }); } });
    pop('realSrcBtn', 'realSrcPanel', () => this.openSources());
    $('realSrcRows').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-hear]');
      if (b) { b.blur(); this.h.hear(Number(b.dataset.hear)); return; }
      const l = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-lock]');
      if (l) { l.blur(); this.h.lock?.(Number(l.dataset.lock)); return; }
      const p = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pick]');
      if (p && !p.disabled) { p.blur(); this.h.pick?.(Number(p.dataset.pick)); }
    });
    document.addEventListener('pointerdown', () => this.closePanels());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closePanels(); });
    fillIcons($('soloReal'));
  }

  closePanels(): void {
    $('realWhoPanel').hidden = true;
    $('realSrcPanel').hidden = true;
  }

  private fillWho(): void {
    const bank = this.bank!;
    const eras = bank.eras.filter((e) => e.bars >= 200);
    const byEra = new Map<string, StitchBank['players']>();
    for (const p of bank.players) if (p.bars >= 20) byEra.set(p.style, [...(byEra.get(p.style) ?? []), p]);
    $('realWhoRows').innerHTML = `<div class="chips"><div class="chips-row"><span class="chips-h">Eras</span>${eras.map((e) =>
      `<button type="button" data-era="${esc(e.name)}" data-tip="${e.bars} bars">${esc(eraName(e.name))}</button>`).join('')}</div>`
      + eras.filter((e) => byEra.has(e.name)).map((e) => `<div class="chips-row"><span class="chips-h">${esc(eraName(e.name))}</span>${byEra.get(e.name)!.map((p) =>
        `<button type="button" data-player="${esc(p.name)}" data-tip="${p.bars} bars">${esc(p.name)}</button>`).join('')}</div>`).join('') + '</div>';
    this.show();
  }

  private openSources(): void {
    const rows = $('realSrcRows');
    const cur = this.h.current();
    if (this.last && cur && this.last.key === this.key(cur.chart, cur.o)) { this.showSources(); return; }
    if (!cur) { rows.textContent = 'No chart to build a solo over.'; return; }
    rows.textContent = 'Building a solo from real bars…';
    this.make(cur.chart, cur.o).catch((e: Error) => { rows.textContent = e.message; });
  }

  /** Draw the Sources list again (a lock or pick changed). */
  showSources(): void {
    if (!this.last) return;
    $('realSrcRows').innerHTML = sourceRows(this.last.stitched, this.last.perChorus, this.h.marks?.());
    fillIcons($('realSrcRows'));
    this.h.sourcesShown?.();
  }

  /** Show the settings on the controls (and fetch the bars as soon as they're likely wanted). */
  show(): void {
    const st = this.s.soloReal;
    for (const b of document.querySelectorAll<HTMLButtonElement>('#realWords button[data-word]')) {
      const w = b.dataset.word as Word;
      const state = st.favour.includes(w) ? 'favour' : st.avoid.includes(w) ? 'avoid' : '';
      b.dataset.state = state;
      b.setAttribute('aria-pressed', String(state === 'favour'));
      b.disabled = this.locked;
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('#realWhoRows button')) {
      b.setAttribute('aria-pressed', String(b.dataset.era ? st.eras.includes(b.dataset.era) : st.players.includes(b.dataset.player!)));
      b.disabled = this.locked;
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('#realFit button')) {
      b.setAttribute('aria-pressed', String(b.dataset.v === st.fit));
      b.disabled = this.locked;
    }
    for (const b of document.querySelectorAll<HTMLButtonElement>('#realBreath button')) {
      b.setAttribute('aria-pressed', String(b.dataset.v === (st.breath ?? 'classic')));
      b.disabled = this.locked;
    }
    $('realWhoVal').textContent = whoLabel(st);
    $('realWhoBtn').title = [...st.eras.map(eraName), ...st.players].join(', ');
    $<HTMLInputElement>('realLanguage').value = String(Math.round(st.language * 100));
    $<HTMLInputElement>('realBusy').value = String(Math.round(st.busy * 100));
    $<HTMLInputElement>('realPhrase').value = String(st.phrase);
    $<HTMLInputElement>('realRun').value = String(st.run);
    $('realRunVal').textContent = st.run === 1 ? '1 bar' : `${st.run} bars`;
    for (const id of ['realLanguage', 'realBusy', 'realPhrase', 'realRun', 'realWhoBtn']) $<HTMLInputElement>(id).disabled = this.locked;
  }

  lock(on: boolean): void {
    this.locked = on;
    if (on) $('realWhoPanel').hidden = true;
    this.show();
  }
}
