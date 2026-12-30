// The Path card, under the chart: the open song's steps (core/songPath) as a row of pills, the one picked opened below:
// what to do, where in this tune it falls, Practice (which sets the drill up over this song), and a tick. The player's
// own steps follow, ticked by hand. A graded run of the step being practiced is recorded for the song.
import type { Chart } from '../core/chart';
import type { Lesson } from '../core/lessons';
import type { KeyContext, ScalePicks } from '../core/scales';
import {
  addOwn, emptyProgress, MAX_OWN_TEXT, nextStep, recordStep, removeOwn, songSteps, stepLesson, tickOwn, tickStep, type OwnStep, type PathStep, type SongProgress, type Spot,
} from '../core/songPath';
import { pretty } from './format';
import { loadPaths, savePaths } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Spots shown before "+ n more". */
const SPOTS = 6;

/** The open song: which it is, its whole chart as written (no practice chords, no loop), its scale picks, its key. */
export interface Song { key: string; preset: string; chart: Chart; loop: boolean; picks?: ScalePicks; home?: KeyContext }

const barsWord = (bars: number[]) => `${bars.length > 1 ? 'bars' : 'bar'} ${bars.join(', ')}`;

function stepHtml(s: PathStep, p: SongProgress, on: boolean): string {
  const r = p.steps[s.id], pick = s.choices.find((c) => c.id === p.picks[s.id]) ?? s.choices[0]!;
  const score = [r?.tries ? `best ${r.best}%` : '', r?.tempo ? `passed at ${r.tempo} bpm` : '', `pass mark ${s.pass}% at ${pick.setup.tempo} bpm or faster`].filter(Boolean).join(' · ');
  const list = (where: string, all: readonly Spot[]) => (all.length ? `<div class="pa-where"><span class="pa-lbl">${esc(where)}</span>${all.slice(0, SPOTS).map((x) => `<span class="pa-spot"><b>${esc(x.label.split(' ').map((w) => (/^[A-G]/.test(w) ? pretty(w) : w)).join(' '))}</b> ${barsWord(x.bars)}</span>`).join('')}${all.length > SPOTS ? `<span class="pa-more">+ ${all.length - SPOTS} more</span>` : ''}</div>` : '');
  return `<div class="pa-head"><b class="pa-title">${esc(s.title)}</b><span class="pa-score">${esc(score)}</span></div>
    <ol class="pa-how">${s.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol>
    ${list(s.where ?? '', s.spots)}${s.also ? list(s.also.where, s.also.spots) : ''}
    <div class="pa-acts">${s.choices.length > 1 ? `<div class="seg pa-pick" role="group" aria-label="Which way">${s.choices.map((c) => `<button type="button" data-pa="pick" data-id="${c.id}" aria-pressed="${c === pick}">${esc(c.name)}</button>`).join('')}</div>` : ''}
      <button type="button" class="pa-go" data-pa="go">${on ? 'Set up again' : 'Practice'}</button><button type="button" data-pa="tick" aria-pressed="${!!r?.passed}">${r?.passed ? '✓ Done' : 'Mark done'}</button>
      <button type="button" class="link" data-pa="learn">Learn the theory</button></div>`;
}

function ownHtml(o: OwnStep): string {
  return `<div class="pa-head"><b class="pa-title">${esc(o.text)}</b><span class="pa-score">your own step</span></div>
    <div class="pa-acts"><button type="button" class="pa-go" data-pa="own" aria-pressed="${o.done}">${o.done ? '✓ Done' : 'Mark done'}</button><button type="button" data-pa="drop">Remove</button></div>`;
}

/** The card's inside: the pills and the step open (`at`: a step's id, one of the player's own, or 'new'). */
export function pathHtml(steps: readonly PathStep[], p: SongProgress, at: string, active: string | null): string {
  const pill = (id: string, n: string, text: string, done: boolean) =>
    `<button type="button" class="pa-pill${done ? ' done' : ''}${id === active ? ' active' : ''}" data-pa="at" data-id="${esc(id)}" aria-pressed="${id === at}"><i>${done ? '✓' : n}</i><span>${esc(text)}</span></button>`;
  const step = steps.find((s) => s.id === at), own = p.own.find((o) => o.id === at);
  const body = step ? stepHtml(step, p, step.id === active) : own ? ownHtml(own)
    : `<div class="pa-acts"><input id="paNew" type="text" maxlength="${MAX_OWN_TEXT}" placeholder="Your own step: the bridge in block chords…" aria-label="Your own step"><button type="button" class="pa-go" data-pa="add">Add</button></div>`;
  return `<div class="pa-pills">${steps.map((s, i) => pill(s.id, String(i + 1), s.short, !!p.steps[s.id]?.passed)).join('')}${p.own.map((o, i) => pill(o.id, String(steps.length + i + 1), o.text, o.done)).join('')}`
    + `<button type="button" class="pa-pill new" data-pa="at" data-id="new" aria-pressed="${at === 'new'}" aria-label="Add your own step" title="Add your own step">+</button></div><div class="pa-body">${body}</div>`;
}

export class SongPathPanel {
  private store = loadPaths();
  private song: Song | null = null;
  private steps: PathStep[] = [];
  private active: { key: string; step: PathStep; lesson: Lesson } | null = null;
  private drawn = '';

  constructor(private readonly hooks: { shown(): boolean; song(): Song | null; apply(l: Lesson): void; learn(module: string): void }) {
    const card = $('pathBody');
    card.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pa]');
      if (b) this.act(b.dataset.pa!, b.dataset.id ?? '');
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.target as HTMLElement).id === 'paNew') { e.preventDefault(); this.act('add', ''); }
    });
  }

  private get progress(): SongProgress { return (this.song && this.store[this.song.key]) || emptyProgress(); }
  private keep(p: SongProgress): void {
    if (!this.song) return;
    this.store = { ...this.store, [this.song.key]: p };
    savePaths(this.store);
    this.render();
  }

  /** The step open: the one last opened, else the first not done. */
  private at(): string {
    const p = this.progress, at = p.at;
    if (at && (at === 'new' || this.steps.some((s) => s.id === at) || p.own.some((o) => o.id === at))) return at;
    return nextStep(this.steps, p) ?? this.steps[0]!.id;
  }

  private act(what: string, id: string): void {
    const p = this.progress, at = this.at(), step = this.steps.find((s) => s.id === at);
    switch (what) {
      case 'at': this.keep({ ...p, at: id }); if (id === 'new') $('paNew')?.focus(); break;
      case 'pick': this.keep({ ...p, picks: { ...p.picks, [at]: id } }); break;
      case 'tick': this.keep(tickStep(p, at)); break;
      case 'own': this.keep(tickOwn(p, at)); break;
      case 'drop': this.keep({ ...removeOwn(p, at), at: undefined }); break;
      case 'add': {
        const nid = 'own-' + Date.now().toString(36), q = addOwn(p, nid, $<HTMLInputElement>('paNew').value);
        if (q !== p) this.keep({ ...q, at: nid });
        break;
      }
      case 'learn': if (step) this.hooks.learn(step.module); break;
      case 'go':
        if (!step || !this.song) break;
        { const song = this.song, lesson = stepLesson(step, p.picks[step.id], song.preset, song.chart.bars.length);
          this.hooks.apply(lesson); // may redraw the card, and lets go of what was being practiced
          this.active = { key: song.key, step, lesson }; }
        this.render();
        break;
    }
  }

  /** The step being practiced, as a lesson: until another is, a lesson is, the card is shut or the song changes. */
  get activeLesson(): Lesson | null { return this.active?.lesson ?? null; }
  leave(): void { if (this.active) { this.active = null; this.render(); } }

  /** A graded run of it: recorded, and how it went (HTML for the summary). */
  graded(pct: number, tempo: number): string {
    const a = this.active;
    if (!a || this.song?.key !== a.key) return '';
    const was = this.progress.steps[a.step.id]?.passed ?? false;
    const q = recordStep(this.progress, a.step, pct, tempo), next = this.steps.find((s) => s.id === nextStep(this.steps, q));
    const pass = pct >= a.step.pass;
    this.keep(q);
    const head = `<b>${esc(a.lesson.title)}</b> · ${pct}% at ${tempo} bpm (pass mark ${a.step.pass}%)`;
    const then = !pass ? 'Go again, a little slower if you need to, or loop the bars that tripped you first.'
      : was ? 'Passed again. Nudge the tempo up, or go on.' : next ? `Passed! Next on this tune: <b>${esc(next.title)}</b>.` : 'Passed! That is every step on this tune.';
    return `<p class="lesson-result${pass ? ' pass' : ''}">${head}<br>${then}</p>`;
  }

  /** Draw the card for the song open now (nothing when it's shut). */
  render(): void {
    const on = this.hooks.shown();
    $('pathCard').hidden = !on;
    if (!on) { this.drawn = ''; this.active = null; return; }
    this.song = this.hooks.song() ?? this.song;
    if (!this.song) return;
    if (this.active && this.active.key !== this.song.key) this.active = null;
    this.steps = songSteps(this.song.chart, { loop: this.song.loop, picks: this.song.picks, home: this.song.home });
    const p = this.progress, html = pathHtml(this.steps, p, this.at(), this.active?.step.id ?? null);
    const all = this.steps.length + p.own.length, done = this.steps.filter((s) => p.steps[s.id]?.passed).length + p.own.filter((o) => o.done).length;
    $('pathCount').textContent = `${done} of ${all}`;
    if (html === this.drawn) return; // the same: a word being typed stays
    this.drawn = html;
    $('pathBody').innerHTML = html;
  }
}
