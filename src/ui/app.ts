// UI controller: owns settings and the DOM, wires input -> session -> views.
import { parseChartText, type Chart, type Segment } from '../core/chart';
import { EXERCISES, getExercise } from '../core/exercises';
import { spellIn } from '../core/chords';
import type { GradeEvent, Summary } from '../core/grader';
import { mod } from '../core/notes';
import { CYCLE_KEYS, PRESETS, presetChartText } from '../core/presets';
import { AudioEngine, type Bus } from '../engine/audio';
import { Calibration } from '../engine/calibration';
import { ComputerKeyboard, MidiInput, type MidiStatus } from '../engine/input';
import { PracticeSession } from '../engine/session';
import { ChartView } from './chartView';
import { noteLbl, pretty } from './format';
import { KeyboardView } from './keyboardView';
import { messageFor, statBlocks, summaryParagraphs, type Message } from './messages';
import { chorusCount, loadSettings, saveSettings, type Settings } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const VOLUME_BUS: Record<string, Bus> = { vBass: 'bass', vComp: 'comp', vDrums: 'drums', vMe: 'me' };

export class App {
  readonly settings: Settings = loadSettings();
  readonly audio = new AudioEngine({ bass: this.settings.vBass, comp: this.settings.vComp, drums: this.settings.vDrums, me: this.settings.vMe });
  session: PracticeSession | null = null;
  private chart: Chart | null = null;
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
      toleranceMs: s.tol, latencyOffsetMs: s.cal, walking: s.walking,
    });
    this.session.start();
    this.lastBeat = null;
    this.chorus = 0;
    this.chartView.render(chart, getExercise(s.exercise).step);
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
    this.setControlsLocked(false);
    this.keyboard.clearHints();
    this.chartView.clearHighlight();
    $('targets').innerHTML = '';
    if (showSummary && s.grader.stats.slots > 0) this.openSummary(s.grader.summary());
  }

  private frame(): void {
    const s = this.session;
    if (!s || !this.chart) return;
    for (const r of s.tick()) this.handleResult(r);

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
      $('countin').textContent = '';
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

  // ---------------------------------------------------------------- input
  noteOn(midi: number, vel: number, perfTs: number): void {
    this.audio.monitorOn(midi, vel);
    const lh = this.settings.split > 0 && midi < this.settings.split;
    this.keyboard.set(midi, lh ? 'lh' : 'down', true);
    if (this.calib) { this.calib.tap(perfTs); return; }
    if (!this.session || lh) return;
    const r = this.session.noteOn(midi, perfTs);
    if (r) this.handleResult(r);
  }

  noteOff(midi: number): void {
    this.audio.monitorOff(midi);
    this.keyboard.set(midi, 'down', false);
    this.keyboard.set(midi, 'lh', false);
  }

  private isTyping(e: KeyboardEvent): boolean {
    return (e.target as HTMLElement).matches?.('textarea, input[type=number], select') ?? false;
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
  private handleResult(r: GradeEvent): void {
    if (!this.session || !this.chart) return;
    const msg = messageFor(r, this.session.grader.step, this.chart);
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

  private setFeedback(m: Message): void {
    const main = $('fbMain');
    main.className = 'fb-main ' + m.tone;
    main.innerHTML = m.main ?? '';
    $('fbSub').innerHTML = m.sub ?? '';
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
    const sum = this.session?.grader.summary() ?? { played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0, timing: [], meanMs: 0, sdMs: 0, offbeat: 0, extras: 0 };
    $('liveStats').innerHTML = this.statHtml(statBlocks(sum));
  }
  private statHtml(blocks: { value: string; label: string }[]): string {
    return blocks.map((b) => `<div class="stat"><div class="n">${b.value}</div><div class="l">${b.label}</div></div>`).join('');
  }

  private openSummary(sum: Summary): void {
    $('sumStats').innerHTML = this.statHtml(statBlocks(sum));
    const { paragraphs, worst } = summaryParagraphs(sum);
    let html = paragraphs.map((p) => `<p>${p}</p>`).join('');
    if (worst.length) html += '<p>Chords to work on:</p><ul>' + worst.map((w) => `<li>${w}</li>`).join('') + '</ul>';
    $('sumText').innerHTML = html;
    $<HTMLDialogElement>('summary').showModal();
  }

  // ---------------------------------------------------------------- now panel + hints
  private showChord(seg: Segment, next: Segment | null): void {
    $('nowChord').textContent = pretty(seg.sym);
    $('nextChord').innerHTML = next && next !== seg ? `next: <b>${pretty(next.sym)}</b>` : '&nbsp;';
  }

  private showBeatDots(beats: number, current: number): void {
    const el = $('beats');
    const step = getExercise(this.settings.exercise).step;
    if (el.children.length !== beats) el.innerHTML = '<i></i>'.repeat(beats);
    [...el.children].forEach((d, i) => {
      d.classList.toggle('on', i === current);
      d.classList.toggle('slot', i % step === 0);
    });
  }

  private updateHints(): void {
    this.keyboard.clearHints();
    $('targets').innerHTML = '';
    if (!this.session || !this.settings.hints) return;
    const h = this.session.hint();
    this.keyboard.showHints(h.targets, h.nearest);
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
      const c = parseChartText($<HTMLTextAreaElement>('chartText').value);
      $('chartErr').textContent = '';
      return c;
    } catch (e) {
      $('chartErr').textContent = (e as Error).message;
      return null;
    }
  }

  private loadPresetIntoText(): void {
    const s = this.settings;
    const p = PRESETS.find((x) => x.id === s.preset);
    const text = !p ? s.customChart : presetChartText(s.preset, p.fixed ? undefined : s.key === 'default' ? undefined : s.key);
    $<HTMLTextAreaElement>('chartText').value = text;
    $<HTMLSelectElement>('key').disabled = !p || !!p.fixed;
    this.refreshChart();
  }

  private refreshChart(): void {
    const c = this.readChart();
    if (c) { this.chart = c; this.chartView.render(c, getExercise(this.settings.exercise).step); }
  }

  private setControlsLocked(on: boolean): void {
    for (const id of ['exercise', 'preset', 'key', 'chartText', 'tempo', 'choruses', 'tol', 'calBtn']) {
      ($(id) as HTMLInputElement).disabled = on;
    }
    if (!on) {
      const p = PRESETS.find((x) => x.id === this.settings.preset);
      $<HTMLSelectElement>('key').disabled = !p || !!p.fixed;
    }
  }

  private initControls(): void {
    const s = this.settings;
    const fill = (id: string, items: [string, string][]) => {
      $(id).innerHTML = items.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    };
    fill('exercise', Object.values(EXERCISES).map((e) => [e.id, e.name]));
    fill('preset', [...PRESETS.map((p): [string, string] => [p.id, p.name]), ['custom', 'Custom (edit below)']]);
    fill('key', [['all', 'All 12 keys (cycle of 4ths)'], ['default', 'Default key'], ...CYCLE_KEYS.map((k): [string, string] => [k, noteLbl(k)])]);

    const numeric = new Set(['tempo', 'tol', 'cal', 'split', 'vBass', 'vComp', 'vDrums', 'vMe']);
    const fmt: Record<string, (v: number | string) => string> = { tempo: (v) => v + ' bpm', tol: (v) => v + ' ms' };
    for (const id of ['exercise', 'preset', 'key', 'tempo', 'choruses', 'tol', 'cal', 'split', 'vBass', 'vComp', 'vDrums', 'vMe'] as const) {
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
    for (const id of ['hints', 'walking'] as const) {
      const el = $<HTMLInputElement>(id);
      el.checked = s[id];
      el.addEventListener('change', () => { s[id] = el.checked; saveSettings(s); this.onSettingChanged(id); });
    }
    $<HTMLSelectElement>('midiInput').addEventListener('change', (e) => { this.midi.selected = (e.target as HTMLSelectElement).value; });
    $('chartText').addEventListener('input', () => {
      s.preset = 'custom';
      s.customChart = $<HTMLTextAreaElement>('chartText').value;
      $<HTMLSelectElement>('preset').value = 'custom';
      $<HTMLSelectElement>('key').disabled = true;
      saveSettings(s);
      this.refreshChart();
    });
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
      if (e.code !== 'Space' || this.isTyping(e)) return;
      e.preventDefault();
      if (e.repeat) return;
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (this.session) this.stop(true); else this.start();
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space' && !this.isTyping(e)) e.preventDefault(); });

    $('exDesc').textContent = getExercise(s.exercise).description;
    this.loadPresetIntoText();
    this.updateTimingZone();
    this.keyboard.markSplit(s.split);
    this.showBeatDots(4, -1);
  }

  private onSettingChanged(id: string): void {
    if (id === 'preset' || id === 'key') this.loadPresetIntoText();
    if (id === 'exercise') {
      $('exDesc').textContent = getExercise(this.settings.exercise).description;
      this.refreshChart();
      this.showBeatDots(4, -1);
    }
    if (id === 'tol') this.updateTimingZone();
    if (id === 'split') this.keyboard.markSplit(this.settings.split);
    if (id === 'hints') this.updateHints();
    if (id in VOLUME_BUS) this.audio.setVolume(VOLUME_BUS[id], this.settings[id as 'vBass']);
  }
}
