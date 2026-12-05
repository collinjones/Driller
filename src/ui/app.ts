// UI controller: owns settings and the DOM, wires input -> session -> views.
import { parseChartText, type Chart, type Segment } from '../core/chart';
import { EXERCISES, getExercise } from '../core/exercises';
import { describe, spellIn } from '../core/chords';
import { midiName, mod } from '../core/notes';
import { chartChanges, type VoicingEvent, type VoicingSummary } from '../core/voicingGrader';
import { DEFAULT_HAND_SPAN, drillRange, hintWindow, fixRange, getVoicingDrill, HAND_SPANS, handSpanName, MIN_RANGE_SPAN, type Reach, type VoicingDrill, isVoicingDrill, LEVELS, LH_RANGE_PRESETS, VOICING_DRILLS, type Range } from '../core/voicings';
import { CYCLE_KEYS, PRESETS, presetChartText } from '../core/presets';
import { chartKeys, chartTextInKey, guessKey, keyName, keysOfMode, keyWithTonic, MAJOR_KEYS, MINOR_KEYS, parseKey, type PlayKey } from '../core/keys';
import { FEELS } from '../core/backing';
import { addTap, TAP_RESET_MS, tapBpm } from '../core/tapTempo';
import { addProgression, duplicateProgression, find, removeProgression, savedId, savedValue, updateProgression, type SavedProgression } from '../core/progressions';
import { AudioEngine, type Bus } from '../engine/audio';
import { Calibration } from '../engine/calibration';
import { ComputerKeyboard, MidiInput, type MidiStatus } from '../engine/input';
import { PracticeSession, type SessionEvent } from '../engine/session';
import { ChartView } from './chartView';
import { changeDetail, chartLegend, defaultSelection, liveVoicingFigure, movementChart, tooltipText } from './report';
import { noteLbl, pretty } from './format';
import { KeyboardView } from './keyboardView';
import { SetupWizard } from './wizard';
import { SECTIONS, sectionSummaries } from './sections';
import {
  messageFor, statBlocks, summaryParagraphs, voicingMessage, voicingRecipe, voicingStatBlocks, voicingSummaryParagraphs,
  type Message, type StatBlock,
} from './messages';
import { activeDrill, chorusCount, loadProgressions, loadSettings, saveProgressions, saveSettings, type Mode, type Settings } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const VOLUME_BUS: Record<string, Bus> = { vBass: 'bass', vComp: 'comp', vDrums: 'drums', vMe: 'me' };

/** A key for a picker: "B♭", "G minor". */
const keyLbl = (k: string) => noteLbl(keyName(k));

/** A function label short enough to print on a key. */
const keyLabel = (label: string) => (label === 'maj7' ? 'Δ7' : pretty(label));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const describeDrill = (id: string) => (isVoicingDrill(id) ? getVoicingDrill(id).description : getExercise(id).description);

export class App {
  readonly settings: Settings = loadSettings();
  readonly audio = new AudioEngine({ bass: this.settings.vBass, comp: this.settings.vComp, drums: this.settings.vDrums, me: this.settings.vMe });
  session: PracticeSession | null = null;
  private chart: Chart | null = null;
  private saved: SavedProgression[] = loadProgressions();
  /** What the name box is for while it's open. */
  private naming: 'save' | 'rename' | null = null;
  private calib: Calibration | null = null;
  private keyboard = new KeyboardView($('kbd'));
  private chartView = new ChartView($('chart'));
  private midi: MidiInput;
  private lastBeat: number | null = null;
  private chorus = 0;

  constructor() {
    const handlers = { noteOn: this.noteOn.bind(this), noteOff: this.noteOff.bind(this) };
    this.midi = new MidiInput(handlers, (s) => this.showMidiStatus(s));
    new ComputerKeyboard(handlers, (e) => this.isTyping(e));
    this.initControls();
    this.renderStats();
    void this.midi.init();
  }

  // ---------------------------------------------------------------- session lifecycle
  start(): void {
    this.audio.ensure();
    if (this.calib) return;
    const chart = this.readChart();
    if (!chart) return;
    this.chart = chart;
    const s = this.settings;
    this.session = new PracticeSession(this.audio, {
      chart, exerciseId: s.exercise, bpm: s.tempo, choruses: chorusCount(s),
      toleranceMs: s.tol, latencyOffsetMs: s.cal, walking: s.walking, feel: s.feel, voicingRange: this.compRange(),
      stopGo: s.mode === 'comping' && s.stopGo,
    });
    this.session.start();
    this.lastBeat = null;
    this.chorus = 0;
    this.renderChart(chart);
    $('log').innerHTML = '';
    this.renderStats();
    this.setFeedback({ tone: 'miss', main: '', sub: 'Listen to the count-in…', log: '' });
    $('startBtn').textContent = 'Stop';
    $('startBtn').classList.add('stop');
    this.setControlsLocked(true);
    requestAnimationFrame(() => this.frame());
  }

  stop(showSummary: boolean): void {
    const s = this.session;
    if (!s) return;
    s.stop();
    this.session = null;
    $('startBtn').textContent = 'Start';
    $('startBtn').classList.remove('stop');
    $('countin').textContent = '';
    $('countin').classList.remove('wait');
    this.waitingFor = null;
    this.setControlsLocked(false);
    this.keyboard.clearHints();
    this.chartView.clearHighlight();
    $('targets').innerHTML = '';
    if (!showSummary) return;
    const g = s.grading;
    $('sumReport').innerHTML = '';
    if (g.mode === 'line' && g.grader.stats.slots > 0) {
      const sum = g.grader.summary();
      this.openSummary(statBlocks(sum), summaryParagraphs(sum));
    }
    if (g.mode === 'voicing' && g.grader.stats.changes > 0) {
      const sum = g.grader.summary();
      this.openSummary(voicingStatBlocks(sum), voicingSummaryParagraphs(sum));
      this.renderReport(sum, g.grader.drill, s); // after opening, so the chart can measure its width
    }
  }

  private frame(): void {
    const s = this.session;
    if (!s || !this.chart) return;
    for (const r of s.tick()) this.handleResult(r);

    this.showWaiting(s);
    const pos = s.heardBeat();
    if (pos < 0) {
      $('countin').textContent = String(Math.floor(pos) + s.countInBeats + 1);
      this.showBeatDots(this.chart.bars[0].beats, mod(Math.floor(pos), s.countInBeats));
      if (this.lastBeat === null) {
        this.lastBeat = -1;
        const first = this.chart.segAt(0);
        this.showChord(first, this.chart.segAt(first.beats));
        this.updateHints();
      }
    } else {
      if (this.waitingFor === null) $('countin').textContent = '';
      const b = Math.floor(pos);
      if (b >= s.endBeat) {
        if (s.finished) { this.stop(true); return; }
      } else if (b !== this.lastBeat) {
        this.lastBeat = b;
        const chorus = Math.floor(b / this.chart.totalBeats);
        if (chorus !== this.chorus) { this.chorus = chorus; this.chartView.clearMarks(); }
        const seg = this.chart.segAt(b);
        const nextBeat = b - mod(b, this.chart.totalBeats) + seg.startBeat + seg.beats;
        this.showChord(seg, nextBeat < s.endBeat ? this.chart.segAt(nextBeat) : null);
        const { bar, beatInBar } = this.chart.barAt(b);
        this.showBeatDots(bar.beats, beatInBar);
        this.chartView.highlight(b);
        this.updateHints();
      }
    }
    requestAnimationFrame(() => this.frame());
  }

  /** Stop & go: while the band waits for a chord, say so (once per stop). */
  private waitingFor: number | null = null;
  private showWaiting(s: PracticeSession): void {
    const w = s.waiting();
    $('countin').classList.toggle('wait', !!w);
    if (w) $('countin').textContent = '⏸';
    if ((w?.c ?? null) === this.waitingFor) return;
    this.waitingFor = w?.c ?? null;
    if (!w) { $('countin').textContent = ''; return; }
    $('fbSub').innerHTML = `Waiting for <b>${pretty(w.chord.sym)}</b>: play the voicing to go on.`;
  }

  // ---------------------------------------------------------------- input
  noteOn(midi: number, vel: number, perfTs: number): void {
    this.audio.monitorOn(midi, vel);
    const lh = this.settings.mode === 'comping' ? midi <= this.compRange().hi : this.settings.split > 0 && midi < this.settings.split;
    this.keyboard.set(midi, lh ? 'lh' : 'down', true);
    if (this.calib) { this.calib.tap(perfTs); return; }
    if (!this.session || !this.graded(midi)) return;
    for (const r of this.session.noteOn(midi, perfTs)) this.handleResult(r);
  }

  noteOff(midi: number): void {
    if (this.session && this.graded(midi)) this.session.noteOff(midi);
    this.audio.monitorOff(midi);
    this.keyboard.set(midi, 'down', false);
    this.keyboard.set(midi, 'lh', false);
  }

  /**
   * Which notes the drill grades. Lines: notes from the split point up (so the left hand can comp; no split =
   * every note). Comping: the left hand, everything up to the top of the range (notes above are the right hand).
   * Notes below the range still count, so a voicing that sinks too low is marked "too low".
   */
  private graded(midi: number): boolean {
    const s = this.settings;
    return s.mode === 'comping' ? midi <= this.compRange().hi : s.split <= 0 || midi >= s.split;
  }

  /** The range the comping drill is graded in: the left-hand range, or the wide range for two-hand drills. */
  private compRange(): Range {
    const lh = { lo: this.settings.compLo, hi: this.settings.compHi, reach: this.settings.handSpan };
    const id = this.settings.compHands === 'wide' ? this.settings.wideDrill : this.settings.compDrill;
    return isVoicingDrill(id) ? drillRange(getVoicingDrill(id), lh) : lh;
  }
  private twoHands(): boolean { return this.settings.compHands === 'wide'; }

  private isTyping(e: KeyboardEvent): boolean {
    return (e.target as HTMLElement).matches?.('textarea, input[type=number], input[type=text], select') ?? false;
  }

  private showMidiStatus(s: MidiStatus): void {
    const pill = $('midiStatus');
    const text = {
      ok: 'MIDI: ' + s.devices.map((d) => d.name).join(', '),
      none: 'MIDI: no device found (computer keys work)',
      unsupported: 'Web MIDI not supported here, use Chrome or Edge',
      blocked: 'MIDI blocked: allow it in site settings',
    }[s.state];
    pill.textContent = text;
    pill.className = 'pill ' + (s.state === 'ok' ? 'ok' : s.state === 'none' ? '' : 'err');
    const sel = $<HTMLSelectElement>('midiInput');
    const prev = sel.value;
    sel.innerHTML = '<option value="all">All MIDI inputs</option>' + s.devices.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }

  // ---------------------------------------------------------------- results
  private handleResult(r: SessionEvent): void {
    if (r.kind === 'voicing' || r.kind === 'voicingMissed' || r.kind === 'voicingHeld') { this.handleVoicing(r); return; }
    const g = this.session?.grading;
    if (g?.mode !== 'line' || !this.chart) return;
    const msg = messageFor(r, g.grader.step, this.chart);
    if (msg.main !== undefined) this.setFeedback(msg);
    this.log(msg);
    if (r.kind === 'note') {
      this.setTiming(r.dev);
      this.chartView.mark(r.slot.chartBeat, msg.tone);
      this.keyboard.flash(r.midi, msg.tone === 'miss' ? 'warn' : msg.tone);
      this.updateHints();
    } else if (r.kind === 'missed') {
      this.chartView.mark(r.slot.chartBeat, 'miss');
    } else {
      this.keyboard.flash(r.midi, 'warn');
    }
    this.renderStats();
  }

  private handleVoicing(r: VoicingEvent): void {
    const s = this.session;
    if (!s || !this.chart || s.grading.mode !== 'voicing') return;
    const msg = voicingMessage(r, this.chart, s.grading.grader.drill, s.cfg.voicingRange);
    if (msg.main !== undefined) {
      this.setFeedback(msg);
      $('fbFig').innerHTML = liveVoicingFigure(r, s.cfg.voicingRange);
    }
    this.log(msg);
    if (r.kind === 'voicing') {
      if (r.first) this.chartView.mark(r.change.chartBeat, msg.tone);
      for (const n of r.notes) this.keyboard.flash(n, msg.tone === 'miss' ? 'warn' : msg.tone);
      this.updateHints();
    } else if (r.kind === 'voicingHeld') {
      this.chartView.mark(r.change.chartBeat, 'good');
    } else {
      this.chartView.mark(r.change.chartBeat, 'miss');
    }
    this.renderStats();
  }

  private setFeedback(m: Message): void {
    const main = $('fbMain');
    main.className = 'fb-main ' + m.tone;
    main.innerHTML = m.main ?? '';
    $('fbSub').innerHTML = m.sub ?? '';
    $('fbFig').innerHTML = ''; // a voicing's picture is drawn after its message
  }

  private setTiming(dev: number): void {
    const x = 50 + Math.max(-1, Math.min(1, dev / 0.2)) * 50;
    $('tTick').style.left = x + '%';
  }

  private updateTimingZone(): void {
    const w = Math.min(1, this.settings.tol / 200) * 50;
    Object.assign($('tZone').style, { left: 50 - w + '%', width: 2 * w + '%' });
  }

  private log(m: Message): void {
    const d = document.createElement('div');
    d.className = m.tone;
    d.innerHTML = m.log;
    const L = $('log');
    L.prepend(d);
    while (L.children.length > 80) L.lastChild!.remove();
  }

  private renderStats(): void {
    const g = this.session?.grading;
    let blocks: StatBlock[];
    if (g?.mode === 'line') blocks = statBlocks(g.grader.summary());
    else if (g?.mode === 'voicing') blocks = voicingStatBlocks(g.grader.stats);
    else if (isVoicingDrill(this.settings.exercise)) {
      blocks = voicingStatBlocks({ played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0, extraMoved: 0, common: 0, topMoves: [] });
    } else {
      blocks = statBlocks({ played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0, timing: [], meanMs: 0, sdMs: 0, offbeat: 0, extras: 0 });
    }
    $('liveStats').innerHTML = this.statHtml(blocks);
  }
  private statHtml(blocks: StatBlock[]): string {
    return blocks.map((b) => `<div class="stat"><div class="n">${b.value}</div><div class="l">${b.label}</div></div>`).join('');
  }

  private openSummary(blocks: StatBlock[], { paragraphs, worst }: { paragraphs: string[]; worst: string[] }): void {
    $('sumStats').innerHTML = this.statHtml(blocks);
    let html = paragraphs.map((p) => `<p>${p}</p>`).join('');
    if (worst.length) html += '<p>Chords to work on:</p><ul>' + worst.map((w) => `<li>${w}</li>`).join('') + '</ul>';
    $('sumText').innerHTML = html;
    $<HTMLDialogElement>('summary').showModal();
  }

  /** Comping report: movement chart (hover for numbers, click or arrow keys to pick a change) and its detail. */
  private renderReport(sum: VoicingSummary, drill: VoicingDrill, session: PracticeSession): void {
    const tl = sum.timeline;
    const el = $('sumReport');
    if (!tl.length) return;
    el.innerHTML = '<div class="rp-title">Hand movement at each chord change <span>semitones · hover for numbers, click for the voicings</span></div>' +
      `<div class="rp-legend">${chartLegend(tl)}</div>` +
      '<div class="rp-scroll"></div><div class="rp-tip" hidden></div><div class="rp-detail"></div>';
    const scroll = el.querySelector<HTMLElement>('.rp-scroll')!;
    scroll.innerHTML = movementChart(tl, Math.max(300, scroll.clientWidth - 8));
    const tip = el.querySelector<HTMLElement>('.rp-tip')!;
    const detail = el.querySelector<HTMLElement>('.rp-detail')!;
    const groups = [...el.querySelectorAll<SVGGElement>('g.mv')];
    const chart = session.cfg.chart;
    const select = (i: number) => {
      groups.forEach((g, k) => g.classList.toggle('sel', k === i));
      detail.innerHTML = changeDetail(tl[i], voicingMessage(tl[i], chart, drill, session.cfg.voicingRange));
    };
    groups.forEach((g, i) => {
      g.addEventListener('pointerenter', () => {
        tip.innerHTML = tooltipText(tl[i]);
        tip.hidden = false;
        const r = g.getBoundingClientRect(), box = el.getBoundingClientRect();
        tip.style.left = Math.min(box.width - 180, Math.max(0, r.left - box.left + r.width / 2 - 90)) + 'px';
        tip.style.top = r.top - box.top - 8 + 'px';
      });
      g.addEventListener('pointerleave', () => { tip.hidden = true; });
      g.addEventListener('click', () => select(i));
      g.addEventListener('focus', () => select(i));
      g.addEventListener('keydown', (e) => {
        const k = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
        if (k >= 0 && k < groups.length) { e.preventDefault(); groups[k].focus(); }
      });
    });
    const first = defaultSelection(tl);
    select(first);
    requestAnimationFrame(() => groups[first]?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  // ---------------------------------------------------------------- now panel + hints
  private showChord(seg: Segment, next: Segment | null): void {
    $('nowChord').textContent = pretty(seg.sym);
    $('nextChord').innerHTML = next && next !== seg ? `next: <b>${pretty(next.sym)}</b>` : '&nbsp;';
  }

  private showBeatDots(beats: number, current: number): void {
    const el = $('beats');
    // voicing drills have no target beats: comp in any rhythm
    const step = isVoicingDrill(this.settings.exercise) ? 0 : getExercise(this.settings.exercise).step;
    if (el.children.length !== beats) el.innerHTML = '<i></i>'.repeat(beats);
    [...el.children].forEach((d, i) => {
      d.classList.toggle('on', i === current);
      d.classList.toggle('slot', step > 0 && i % step === 0);
    });
  }

  private updateHints(): void {
    this.keyboard.clearHints();
    $('targets').innerHTML = '';
    if (!this.session || !this.settings.hints) return;
    const g = this.session.grading;
    if (g.mode === 'voicing') {
      const h = g.grader.hintFor(this.session.hintTime(), this.settings.suggest);
      this.keyboard.showHints(h.targets, h.best, (m) => keyLabel(describe(m, h.chord).label), hintWindow(h.best, this.session.cfg.voicingRange));
      const best = h.best.length ? ` · ${!h.fromPrev ? 'start with' : this.settings.suggest === 'plan' ? 'best' : 'smoothest'}: <b>${h.best.map((m) => noteLbl(spellIn(m, h.chord))).join(' ')}</b>` : '';
      $('targets').innerHTML = `Targets for ${pretty(h.chord.sym)}: ${voicingRecipe(h.chord, g.grader.drill, this.session.cfg.voicingRange).replace(/<\/?b>/g, '')}${best}`;
      return;
    }
    const h = g.grader.hintFor(this.session.hintTime());
    this.keyboard.showHints(h.targets, h.nearest, (m) => keyLabel(describe(m, h.chord).label));
    const names = h.chord.members
      .filter((mb) => h.targets.includes(mod(h.chord.root.pc + mb.semis, 12)))
      .map((mb) => `${noteLbl(mb.name)} (${pretty(mb.label)})`)
      .join(' · ');
    const near = h.nearest.length ? ` · nearest: <b>${h.nearest.map((m) => noteLbl(spellIn(m, h.chord))).join(' / ')}</b>` : '';
    $('targets').innerHTML = `Targets for ${pretty(h.chord.sym)}: ${names}${near}`;
  }

  // ---------------------------------------------------------------- calibration
  private calibrate(): void {
    this.audio.ensure();
    if (this.session) this.stop(false);
    const c = new Calibration(this.audio);
    this.calib = c;
    $('calMsg').textContent = 'Play any key exactly on each click (12 clicks)…';
    setTimeout(() => {
      this.calib = null;
      const r = c.result();
      if (!r) { $('calMsg').textContent = 'Not enough taps landed near the clicks. Try again.'; return; }
      this.settings.cal = r.offsetMs;
      saveSettings(this.settings);
      $<HTMLInputElement>('cal').value = String(r.offsetMs);
      $('calMsg').textContent = `Offset set to ${r.offsetMs} ms. Positive means your notes register late.`;
    }, c.durationMs);
  }

  // ---------------------------------------------------------------- controls
  private readChart(): Chart | null {
    try {
      const text = $<HTMLTextAreaElement>('chartText').value;
      const k = this.customKeys();
      const c = parseChartText(k ? chartTextInKey(text, k.written, k.play) : text);
      $('chartErr').textContent = '';
      return c;
    } catch (e) {
      $('chartErr').textContent = (e as Error).message;
      this.showChartEditor(true);
      return null;
    }
  }

  private loadPresetIntoText(): void {
    const s = this.settings;
    const p = PRESETS.find((x) => x.id === s.preset);
    const mine = this.savedSelected();
    const text = p ? presetChartText(s.preset, p.fixed ? undefined : s.key === 'default' ? undefined : s.key) : mine ? mine.text : s.customChart;
    $<HTMLTextAreaElement>('chartText').value = text;
    this.showKeys();
    if (!p && !mine) this.showChartEditor(true);
    this.closeNameBox();
    this.showProgActions();
    this.refreshChart();
    this.showSummaries();
  }

  /**
   * Keys of the picked custom or saved chart: the key it's written in (stored, or guessed from its chords)
   * and the key to play it in. Null for a built-in, which uses the shared Key setting.
   */
  private customKeys(): { written: string; play: PlayKey } | null {
    const s = this.settings;
    if (PRESETS.some((p) => p.id === s.preset)) return null;
    const mine = this.savedSelected();
    return mine ? chartKeys(mine.text, mine.key, mine.play) : chartKeys(s.customChart, s.customKey, s.customPlay);
  }

  /** Store the custom or saved chart's keys. Picking a key to play in pins the written key, so later edits can't move it. */
  private setCustomKeys(patch: { key?: string; play?: string }): void {
    const k = this.customKeys();
    if (!k) return;
    const key = patch.key ?? k.written;
    const mine = this.savedSelected();
    if (mine) {
      this.saved = updateProgression(this.saved, mine.id, { key, ...(patch.play !== undefined && { play: patch.play }) });
      saveProgressions(this.saved);
    } else {
      this.settings.customKey = key;
      if (patch.play !== undefined) this.settings.customPlay = patch.play;
      saveSettings(this.settings);
    }
  }

  /** The key a built-in is showing in, for saving a copy: its tonic, in the mode its chords end in. */
  private presetWrittenKey(): string {
    const s = this.settings;
    const p = PRESETS.find((x) => x.id === s.preset);
    const text = $<HTMLTextAreaElement>('chartText').value;
    const guess = guessKey(text);
    if (!p || p.fixed) return guess;
    const tonic = s.key === 'all' ? CYCLE_KEYS[0] : s.key === 'default' ? p.defaultKey ?? 'C' : s.key;
    return keyWithTonic(parseKey(tonic)!.tonic.pc, parseKey(guess)!.minor);
  }

  /**
   * The Key picker, and Written in for a custom or saved chart. A built-in offers the cycle's keys and the shared setting;
   * the player's own chart offers its own: as written, all keys, or any key of its mode.
   */
  private showKeys(): void {
    const s = this.settings;
    const sel = $<HTMLSelectElement>('key');
    const written = $<HTMLSelectElement>('writtenKey');
    const opts = (items: [string, string][]) => items.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    const k = this.customKeys();
    $('writtenRow').hidden = !k;
    if (!k) {
      const p = PRESETS.find((x) => x.id === s.preset);
      sel.innerHTML = opts([['all', 'All 12 keys (cycle of 4ths)'], ['default', 'Default key'], ...CYCLE_KEYS.map((c): [string, string] => [c, noteLbl(c)])]);
      sel.value = s.key;
      sel.disabled = !!this.session || !!p?.fixed;
      return;
    }
    const minor = parseKey(k.written)!.minor;
    sel.innerHTML = opts([
      ['default', `As written (${keyLbl(k.written)})`],
      ['all', 'All 12 keys (cycle of 4ths)'],
      ...keysOfMode(minor).map((c): [string, string] => [c, keyLbl(c)]),
    ]);
    sel.value = k.play;
    sel.disabled = !!this.session;
    written.innerHTML = `<optgroup label="Major">${opts(MAJOR_KEYS.map((c) => [c, keyLbl(c)]))}</optgroup>`
      + `<optgroup label="Minor">${opts(MINOR_KEYS.map((c) => [c, keyLbl(c)]))}</optgroup>`;
    written.value = k.written;
    written.disabled = !!this.session;
  }

  /** The saved progression picked, if one is. */
  private savedSelected(): SavedProgression | undefined {
    const id = savedId(this.settings.preset);
    return id !== null ? find(this.saved, id) : undefined;
  }

  /** The progression picker: built-ins, then the player's own, then the scratch chart. Names go in as text, not HTML. */
  private fillProgressions(): void {
    const sel = $<HTMLSelectElement>('preset');
    sel.replaceChildren();
    const opt = (value: string, label: string) => Object.assign(document.createElement('option'), { value, textContent: label });
    const group = (label: string, opts: HTMLOptionElement[]) => {
      const g = document.createElement('optgroup');
      g.label = label;
      g.append(...opts);
      sel.append(g);
    };
    group('Built-in', PRESETS.map((p) => opt(p.id, p.name)));
    if (this.saved.length) group('My progressions', this.saved.map((p) => opt(savedValue(p.id), p.name)));
    sel.append(opt('custom', 'Custom (edit below)'));
    sel.value = this.settings.preset;
  }

  /** Save… for a built-in or the scratch chart; Rename, Duplicate and Delete for a saved one. */
  private showProgActions(): void {
    const mine = !!this.savedSelected();
    $('progSave').hidden = mine;
    $('progSave').textContent = this.settings.preset === 'custom' ? 'Save…' : 'Save a copy…';
    for (const id of ['progRename', 'progDup', 'progDelete']) $(id).hidden = !mine;
  }

  private openNameBox(kind: 'save' | 'rename'): void {
    const s = this.settings;
    const mine = this.savedSelected();
    const p = PRESETS.find((x) => x.id === s.preset);
    const keyName = !p || p.fixed ? '' : s.key === 'all' ? ' (all keys)' : ` in ${noteLbl(s.key === 'default' ? p.defaultKey ?? 'C' : s.key)}`;
    const name = kind === 'rename' ? mine?.name ?? '' : p ? p.name + keyName : 'My progression';
    this.naming = kind;
    $('progNameRow').hidden = false;
    $('progNameOk').textContent = kind === 'rename' ? 'Rename' : 'Save';
    const box = $<HTMLInputElement>('progName');
    box.value = name;
    box.focus();
    box.select();
  }

  private closeNameBox(): void {
    this.naming = null;
    $('progNameRow').hidden = true;
  }

  private commitName(): void {
    const name = $<HTMLInputElement>('progName').value;
    const mine = this.savedSelected();
    if (this.naming === 'rename' && mine) {
      this.storeProgressions(updateProgression(this.saved, mine.id, { name }));
    } else if (this.naming === 'save') {
      const id = newId();
      const k = this.customKeys();
      const keys = k ? { key: k.written, play: k.play } : { key: this.presetWrittenKey(), play: 'default' };
      this.storeProgressions(addProgression(this.saved, id, name, $<HTMLTextAreaElement>('chartText').value, keys));
      this.selectProgression(savedValue(id));
    }
    this.closeNameBox();
    this.showSummaries();
  }

  private duplicateSaved(): void {
    const mine = this.savedSelected();
    if (!mine) return;
    const id = newId();
    this.storeProgressions(duplicateProgression(this.saved, mine.id, id));
    this.selectProgression(savedValue(id));
    this.openNameBox('rename'); // the copy's name is the first thing you'd change
  }

  /** Delete after asking; its chords stay in the box as the Custom chart, so nothing is lost by a slip. */
  private deleteSaved(): void {
    const mine = this.savedSelected();
    if (!mine || !confirm(`Delete “${mine.name}”? Its chords stay in the Custom chart until you change them.`)) return;
    const k = chartKeys(mine.text, mine.key, mine.play);
    this.storeProgressions(removeProgression(this.saved, mine.id));
    Object.assign(this.settings, { customChart: mine.text, customKey: k.written, customPlay: k.play });
    this.selectProgression('custom');
  }

  private storeProgressions(list: SavedProgression[]): void {
    this.saved = list;
    saveProgressions(list);
    this.fillProgressions();
  }

  private selectProgression(value: string): void {
    this.settings.preset = value;
    saveSettings(this.settings);
    $<HTMLSelectElement>('preset').value = value;
    this.loadPresetIntoText();
  }

  private refreshChart(): void {
    const c = this.readChart();
    if (c) { this.chart = c; this.renderChart(c); }
  }

  /** Line drills mark their target beats; voicing drills mark each chord change. */
  private renderChart(c: Chart): void {
    const id = this.settings.exercise;
    if (isVoicingDrill(id)) {
      const starts = new Set(chartChanges(c).map((ch) => ch.start)); // every chord change and bar line
      this.chartView.render(c, (b) => starts.has(b));
    } else {
      const step = getExercise(id).step;
      this.chartView.render(c, (b) => (b - c.barAt(b).bar.startBeat) % step === 0);
    }
  }

  private setControlsLocked(on: boolean): void {
    for (const id of ['exercise', 'preset', 'key', 'writtenKey', 'chartText', 'progSave', 'progRename', 'progDup', 'progDelete', 'progName', 'progNameOk', 'tempo', 'tapBtn', 'feel', 'choruses', 'tol', 'calBtn', 'tabLines', 'tabComping', 'handLeft', 'handWide', 'compRange', 'compLo', 'compHi', 'handSpan', 'split']) {
      ($(id) as HTMLInputElement).disabled = on;
    }
    if (on) this.closeNameBox();
    if (!on) this.showKeys();
  }

  private initControls(): void {
    const s = this.settings;
    const fill = (id: string, items: [string, string][]) => {
      $(id).innerHTML = items.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    };
    if (!EXERCISES[s.lineDrill]) s.lineDrill = 'guide-half';
    if (savedId(s.preset) !== null && !this.savedSelected()) s.preset = 'custom'; // deleted in another tab
    else if (savedId(s.preset) === null && s.preset !== 'custom' && !PRESETS.some((p) => p.id === s.preset)) s.preset = 'custom';
    this.fillProgressions();
    fill('feel', FEELS.map((f): [string, string] => [f.id, f.name]));

    const numeric = new Set(['tempo', 'tol', 'cal', 'vBass', 'vComp', 'vDrums', 'vMe']);
    const fmt: Record<string, (v: number | string) => string> = { tempo: (v) => v + ' bpm', tol: (v) => v + ' ms' };
    for (const id of ['exercise', 'preset', 'tempo', 'feel', 'choruses', 'tol', 'cal', 'suggest', 'vBass', 'vComp', 'vDrums', 'vMe'] as const) {
      const el = $<HTMLInputElement>(id);
      el.value = String(s[id]);
      const label = document.getElementById(id + 'Val');
      if (label) label.textContent = fmt[id]?.(s[id]) ?? String(s[id]);
      el.addEventListener('input', () => {
        (s as unknown as Record<string, unknown>)[id] = numeric.has(id) ? +el.value : el.value;
        if (label) label.textContent = fmt[id]?.(s[id]) ?? String(s[id]);
        saveSettings(s);
        this.onSettingChanged(id);
      });
      if (el.tagName === 'SELECT') el.addEventListener('change', () => el.blur());
    }
    for (const id of ['hints', 'walking', 'stopGo'] as const) {
      const el = $<HTMLInputElement>(id);
      el.checked = s[id];
      el.addEventListener('change', () => { s[id] = el.checked; saveSettings(s); this.onSettingChanged(id); });
    }
    // Key: the shared setting for a built-in; the chart's own play key for a custom or saved one
    const key = $<HTMLSelectElement>('key');
    key.addEventListener('input', () => {
      if (this.customKeys()) this.setCustomKeys({ play: key.value });
      else { s.key = key.value; saveSettings(s); }
      this.onSettingChanged('key');
    });
    const written = $<HTMLSelectElement>('writtenKey');
    written.addEventListener('input', () => {
      const play = this.customKeys()?.play;
      // a key to play in keeps its tonic when the mode changes (Bb -> Bbm)
      this.setCustomKeys({ key: written.value, ...(play && play !== 'default' && play !== 'all' && { play: chartKeys('', written.value, play).play }) });
      this.onSettingChanged('key');
    });
    for (const el of [key, written]) el.addEventListener('change', () => el.blur());
    const split = $<HTMLSelectElement>('split');
    split.value = String(s.split);
    split.addEventListener('input', () => { s.split = +split.value; saveSettings(s); this.onSettingChanged('split'); });
    split.addEventListener('change', () => split.blur());
    this.initRangeControls();
    this.initTapTempo();
    this.showFeel();
    for (const tab of ['tabLines', 'tabComping']) {
      $(tab).addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); this.setMode($(tab).dataset.mode as Mode); });
    }
    for (const tab of ['handLeft', 'handWide']) {
      $(tab).addEventListener('click', (e) => {
        (e.currentTarget as HTMLElement).blur();
        if (this.session) return;
        s.compHands = $(tab).dataset.hands as Reach;
        this.setMode('comping');
      });
    }
    const click = (id: string, f: () => void) => $(id).addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); f(); });
    this.initMixer();
    this.initSettingsDialog();
    this.initSections();
    const wizard = new SetupWizard(s, { beforeOpen: () => this.stop(false), finish: () => this.finishSetup() });
    click('wizardBtn', () => { $('mixPanel').hidden = true; wizard.open(); });
    $<HTMLSelectElement>('midiInput').addEventListener('change', (e) => { this.midi.selected = (e.target as HTMLSelectElement).value; });
    $('chartText').addEventListener('input', () => {
      const text = $<HTMLTextAreaElement>('chartText').value;
      const mine = this.savedSelected();
      if (mine) { // editing a saved progression saves it as you type
        this.saved = updateProgression(this.saved, mine.id, { text });
        saveProgressions(this.saved);
      } else { // editing a built-in turns it into the scratch chart, written in the key it was showing in
        if (s.preset !== 'custom') Object.assign(s, { customKey: this.presetWrittenKey(), customPlay: 'default' });
        s.preset = 'custom';
        s.customChart = text;
        $<HTMLSelectElement>('preset').value = 'custom';
        saveSettings(s);
        this.showProgActions();
      }
      this.showKeys(); // a guessed key follows the chords as they're typed
      this.refreshChart();
      this.showSummaries();
    });
    click('progSave', () => this.openNameBox('save'));
    click('progRename', () => this.openNameBox('rename'));
    click('progDup', () => this.duplicateSaved());
    click('progDelete', () => this.deleteSaved());
    click('progNameCancel', () => this.closeNameBox());
    $('progNameRow').addEventListener('submit', (e) => { e.preventDefault(); this.commitName(); });
    $('progName').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); this.closeNameBox(); } });
    $('startBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      if (this.session) this.stop(true); else this.start();
    });
    $('calBtn').addEventListener('click', () => this.calibrate());
    $('sumClose').addEventListener('click', () => $<HTMLDialogElement>('summary').close());
    $('sumAgain').addEventListener('click', () => { $<HTMLDialogElement>('summary').close(); this.start(); });
    document.addEventListener('pointerdown', () => this.audio.ensure(), { once: true });

    // Space toggles start/stop (but not while typing in the chart box)
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || this.isTyping(e) || $<HTMLDialogElement>('settingsDlg').open || $<HTMLDialogElement>('wizard').open) return;
      e.preventDefault();
      if (e.repeat) return;
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (this.session) this.stop(true); else this.start();
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space' && !this.isTyping(e)) e.preventDefault(); });

    this.loadPresetIntoText();
    this.updateTimingZone();
    this.setMode(s.mode);
  }

  /** After Quick setup: fold the sidebar to its one-line summaries (what was just set) and wait for Start. */
  private finishSetup(): void {
    for (const el of document.querySelectorAll<HTMLDetailsElement>('details.sec')) el.open = false;
    this.settings.openSecs = []; // now, not when the toggle events arrive
    saveSettings(this.settings);
    this.setFeedback({ tone: 'miss', main: 'Ready', sub: 'Press Start or Space when you are.', log: '' });
  }

  /** The feel's description; walking bass only applies to swing. */
  private showFeel(): void {
    const s = this.settings;
    $('feelHelp').textContent = FEELS.find((f) => f.id === s.feel)?.description ?? '';
    const walking = $<HTMLInputElement>('walking');
    walking.disabled = s.feel !== 'swing';
    $('walkingRow').title = s.feel === 'swing' ? '' : 'Walking bass is a swing feel: the Brazilian bass plays its own two-feel pattern.';
    $('walkingRow').classList.toggle('off', s.feel !== 'swing');
  }

  /** Tap tempo: each tap sets the slider from the taps so far; a pause of 2 s starts a new count. */
  private initTapTempo(): void {
    const btn = $<HTMLButtonElement>('tapBtn');
    const slider = $<HTMLInputElement>('tempo');
    let taps: number[] = [];
    let idle: ReturnType<typeof setTimeout> | undefined;
    const tap = (t: number) => {
      taps = addTap(taps, t);
      btn.classList.add('on');
      btn.textContent = taps.length < 2 ? 'Tap…' : `Tap ${taps.length}`;
      clearTimeout(idle);
      idle = setTimeout(() => { taps = []; btn.classList.remove('on'); btn.textContent = 'Tap'; }, TAP_RESET_MS);
      const bpm = tapBpm(taps, +slider.min, +slider.max, +slider.step);
      if (bpm !== null && bpm !== +slider.value) {
        slider.value = String(bpm);
        slider.dispatchEvent(new Event('input')); // the slider's own handler saves and shows it
      }
    };
    // pointerdown, not click: a click lands when the button is released, which drifts with how long you hold it
    btn.addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); tap(e.timeStamp); } });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.repeat) return;
      e.preventDefault();
      tap(e.timeStamp);
    });
  }

  /** Switch tabs: Lines (single-note drills) or Comping (voicing drills). Each tab keeps its own drill and split. */
  setMode(mode: Mode): void {
    if (this.session) return;
    const s = this.settings;
    s.mode = mode;
    s.exercise = activeDrill(s);
    saveSettings(s);
    const comping = mode === 'comping';
    document.body.classList.toggle('comping', comping);
    for (const [id, m] of [['tabLines', 'lines'], ['tabComping', 'comping']] as const) $(id).setAttribute('aria-selected', String(m === mode));
    for (const [id, h] of [['handLeft', 'left'], ['handWide', 'wide']] as const) $(id).setAttribute('aria-selected', String(h === s.compHands));
    const sel = $<HTMLSelectElement>('exercise');
    const opt = (d: { id: string; name: string }) => `<option value="${d.id}">${d.name}</option>`;
    if (comping) {
      // this sub-tab's drills: fundamentals first, then beyond, each in list order
      const mine = Object.values(VOICING_DRILLS).filter((x) => x.reach === s.compHands);
      sel.innerHTML = LEVELS.map((l) => [l, mine.filter((d) => d.level === l.id)] as const).filter(([, ds]) => ds.length)
        .map(([l, ds]) => `<optgroup label="${l.name}">${ds.map(opt).join('')}</optgroup>`).join('');
    } else {
      sel.innerHTML = Object.values(EXERCISES).map(opt).join('');
    }
    sel.value = s.exercise;
    $('splitRow').style.display = comping ? 'none' : '';
    this.showRange();
    $('tolRow').style.display = comping ? 'none' : ''; // comping rhythm is free
    $('suggestRow').style.display = comping ? '' : 'none';
    $('stopGoRow').style.display = comping ? '' : 'none';
    $('stopGoHelp').style.display = comping ? '' : 'none';
    this.showSuggestHelp();
    $('vCompRow').title = comping ? 'No backing piano in Comping: you are the piano' : '';
    this.keyboard.markSplit(comping ? 0 : s.split);
    this.showDrill();
    this.refreshChart();
    this.showBeatDots(4, -1);
    this.renderStats();
    this.showSummaries();
    this.setFeedback({ tone: 'miss', main: 'Press Start', sub: 'You get one bar of count-in, then play along.', log: '' });
  }

  private showSuggestHelp(): void {
    const s = this.settings;
    $('suggestHelp').style.display = s.mode === 'comping' ? '' : 'none';
    $('suggestHelp').textContent = s.suggest === 'plan'
      ? 'Looks a few chords ahead and weighs how each voicing sounds: a smooth top note, the style\'s register, colours that suit where the chord goes (♭9 ♭13 into a minor chord). May move a little more now; grading credits it.'
      : 'Shows exactly the voicing your move is measured against: follow it and every move is the smoothest.';
  }

  /** Comping range: a preset, or Custom with From / To. */
  private initRangeControls(): void {
    const s = this.settings;
    const preset = $<HTMLSelectElement>('compRange');
    preset.innerHTML = LH_RANGE_PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('') + '<option value="custom">Custom…</option>';
    // From: E2..Ab4, To: F#3..C6, so widening a too-narrow range (fixRange) always lands on a listed note
    const opts = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
      .map((m) => `<option value="${m}">${noteLbl(midiName(m))}</option>`).join('');
    $('compLo').innerHTML = opts(40, 84 - MIN_RANGE_SPAN);
    $('compHi').innerHTML = opts(40 + MIN_RANGE_SPAN, 84);
    const apply = (r: Range) => {
      s.compLo = r.lo; s.compHi = r.hi;
      saveSettings(s);
      this.showRange();
      this.keyboard.markRange(this.compRange());
      this.showSummaries();
    };
    preset.addEventListener('input', () => {
      const p = LH_RANGE_PRESETS.find((x) => x.id === preset.value);
      this.customRange = !p;
      if (p) apply(p.range); else this.showRange();
    });
    preset.addEventListener('change', () => preset.blur());
    const span = $<HTMLSelectElement>('handSpan');
    span.innerHTML = HAND_SPANS.map((h) => `<option value="${h.semis}">${h.label} · ${h.semis} semitones</option>`).join('');
    if (!HAND_SPANS.some((h) => h.semis === s.handSpan)) s.handSpan = DEFAULT_HAND_SPAN;
    span.value = String(s.handSpan);
    span.addEventListener('input', () => { s.handSpan = +span.value; saveSettings(s); this.showRange(); this.showSummaries(); });
    span.addEventListener('change', () => span.blur());
    for (const end of ['lo', 'hi'] as const) {
      const el = $<HTMLSelectElement>(end === 'lo' ? 'compLo' : 'compHi');
      el.addEventListener('input', () => {
        apply(fixRange(end === 'lo' ? +el.value : s.compLo, end === 'hi' ? +el.value : s.compHi, end));
      });
      el.addEventListener('change', () => el.blur());
    }
  }

  /** Custom was picked, even if the From / To happen to match a preset. */
  private customRange = false;

  /** Reflect the comping range in its controls and help text. */
  private showRange(): void {
    const s = this.settings;
    const p = LH_RANGE_PRESETS.find((x) => x.range.lo === s.compLo && x.range.hi === s.compHi);
    const custom = this.customRange || !p;
    const wide = s.mode === 'comping' && this.twoHands();
    $<HTMLSelectElement>('compRange').value = custom ? 'custom' : p!.id;
    $('compRangeRow').style.display = s.mode === 'comping' && !wide ? '' : 'none';
    $('compCustomRow').style.display = s.mode === 'comping' && custom && !wide ? '' : 'none';
    $('handSpanRow').style.display = s.mode === 'comping' && !wide ? '' : 'none';
    this.keyboard.markRange(s.mode === 'comping' ? this.compRange() : null);
    $<HTMLSelectElement>('compLo').value = String(s.compLo);
    $<HTMLSelectElement>('compHi').value = String(s.compHi);
    const name = (m: number) => noteLbl(midiName(m));
    const r = this.compRange();
    $('splitHelp').textContent = wide
      ? `Two-hand voicings: every note from ${name(r.lo)} to ${name(r.hi)} is graded, both hands together. Suggestions sit where the style likes them.`
      : s.mode === 'comping'
      ? `Voicings should sit between ${name(s.compLo)} and ${name(s.compHi)}: suggestions stay there, and lower is marked "too low". Notes above ${name(s.compHi)} are your right hand and aren't graded. Your hand reaches ${handSpanName(s.handSpan)}: nothing wider is suggested or accepted.`
      : 'Only notes from the split up are graded, so your left hand can comp underneath. Off = every note counts.';
  }

  /** The mixer: a dropdown that stays open while you play, closed by Mix again, Escape or a click elsewhere. */
  private initMixer(): void {
    const panel = $('mixPanel');
    const btn = $('mixBtn');
    btn.addEventListener('click', (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; btn.blur(); });
    // Pressing Mix mustn't count as a click elsewhere, or it would close the panel and then reopen it.
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', () => { panel.hidden = true; });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.hidden = true; });
  }

  private initSettingsDialog(): void {
    const dlg = $<HTMLDialogElement>('settingsDlg');
    const open = () => { $('mixPanel').hidden = true; dlg.showModal(); };
    $('settingsBtn').addEventListener('click', open);
    $('midiStatus').addEventListener('click', open);
    $('settingsClose').addEventListener('click', () => dlg.close());
    // A press on the backdrop (outside the dialog's box) closes it. Checked on pointerdown so
    // dragging a slider out of the box doesn't count.
    dlg.addEventListener('pointerdown', (e) => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dlg.close();
    });
  }

  /** Sidebar sections fold to one line; remember which are open. "?" shows a section's longer help. */
  private initSections(): void {
    const s = this.settings;
    for (const el of document.querySelectorAll<HTMLDetailsElement>('details.sec')) {
      const sec = el.dataset.sec!;
      el.open = s.openSecs.includes(sec);
      el.addEventListener('toggle', () => {
        s.openSecs = SECTIONS.filter((x) => (x === sec ? el.open : s.openSecs.includes(x)));
        saveSettings(s);
      });
    }
    const help = $('playingHelpBtn');
    help.addEventListener('click', (e) => {
      e.preventDefault(); // a button in a <summary> would otherwise fold the section
      const on = $('secPlaying').classList.toggle('show-help');
      help.setAttribute('aria-pressed', String(on));
      help.blur();
    });
    $('editChords').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.showChartEditor($('chartEditor').hidden === true);
    });
  }

  /** The chord text box: hidden unless asked for, a custom chart, or a typo to fix. */
  private showChartEditor(on: boolean): void {
    $('chartEditor').hidden = !on;
    $('editChords').textContent = on ? 'Hide chord text' : 'Edit chords';
    $('editChords').setAttribute('aria-expanded', String(on));
    if (on) $<HTMLDetailsElement>('secChanges').open = true;
  }

  private showSummaries(): void {
    const sum = sectionSummaries(this.settings, this.saved);
    $('sumDrill').textContent = sum.drill;
    $('sumChanges').textContent = sum.changes;
    $('sumTime').textContent = sum.time;
    $('sumPlaying').textContent = sum.playing;
  }

  /** Drill description, and the early/late meter only where rhythm is graded (voicing drills are free rhythm). */
  private showDrill(): void {
    const id = this.settings.exercise;
    $('exDesc').textContent = describeDrill(id);
    const level = isVoicingDrill(id) ? LEVELS.find((l) => l.id === getVoicingDrill(id).level) : undefined;
    $('exLevel').textContent = level?.blurb ?? '';
    $('exLevel').dataset.level = level?.id ?? '';
    $('exLevel').hidden = !level;
    $('timing').style.display = isVoicingDrill(id) ? 'none' : '';
  }

  private onSettingChanged(id: string): void {
    if (id === 'preset') this.loadPresetIntoText();
    if (id === 'key') {
      if (this.customKeys()) { this.showKeys(); this.refreshChart(); } else this.loadPresetIntoText();
    }
    if (id === 'exercise') {
      const s = this.settings;
      if (s.mode !== 'comping') s.lineDrill = s.exercise;
      else if (s.compHands === 'wide') s.wideDrill = s.exercise; else s.compDrill = s.exercise;
      saveSettings(s);
      this.showRange();
      this.showDrill();
      this.refreshChart();
      this.showBeatDots(4, -1);
      this.renderStats();
    }
    if (id === 'tol') this.updateTimingZone();
    if (id === 'feel') this.showFeel();
    if (id === 'split') this.keyboard.markSplit(this.settings.split);
    if (id === 'hints' || id === 'suggest') { this.updateHints(); this.showSuggestHelp(); }
    if (!(id in VOLUME_BUS) && id !== 'cal') this.showSummaries();
    if (id in VOLUME_BUS) this.audio.setVolume(VOLUME_BUS[id], this.settings[id as 'vBass']);
  }
}
