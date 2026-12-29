// Lessons dialog: the week's routine as a calendar (what to Practice, when, for how long; editable) and the course
// (eight stages from simple to harder, their modules as cards; a module's page explains its idea (core/concepts, ui/concepts), then lists its lessons). Picking a lesson sets the sidebar up for it (via the app's hook)
// and starts a countdown in the header for the block's time. Practice time and graded results come back from the app.
import {
  currentStage, getLesson, howTo, lessonNumber, LESSONS, moduleOf, MODULES, modulesAt, nextLesson, passedCount, recordResult, reviewLesson, setPassed, STAGES, stageState, toggleCheck,
  type Lesson, type LessonProgress, type LessonSetup, type Module,
} from '../core/lessons';
import { CONCEPTS } from '../core/concepts';
import { conceptHtml, heardSteps } from './concepts';
import { getVoicingDrill } from '../core/voicings';
import { PRESETS } from '../core/presets';
import {
  addBlock, addMinutes, blockLesson, blockTitle, copyDay, DAY_NAMES, dayMinutes, defaultRoutine, isDone, isoDate, markDone,
  moveBlock, removeBlock, schedule, setStart, streak, updateBlock, weekDates, weekMinutes, type Block, type PracticeLog, type Routine,
} from '../core/routine';
import { pretty } from './format';
import { loadLessonChecks, loadLessonProgress, loadPracticeLog, loadRoutine, saveLessonChecks, saveLessonProgress, savePracticeLog, saveRoutine } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** '1h 05m', '45m', '0m'. */
export function fmtMinutes(m: number): string {
  m = Math.round(m);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

const MODE_NAME = { lines: 'Lines', comping: 'Comping', together: 'Hands together' } as const;
/** One line saying what a lesson sets up: tab · changes · key · tempo. */
export function setupLine(s: LessonSetup): string {
  const prog = PRESETS.find((p) => p.id === s.preset)?.name ?? s.preset;
  const key = s.key === 'all' ? 'all 12 keys' : s.key === 'default' ? '' : pretty(s.key);
  return [MODE_NAME[s.mode], prog, key, `${s.tempo} bpm`, ...extras(s), s.hints ? '' : 'targets off'].filter(Boolean).join(' · ');
}

/** What else a lesson switches on, in words: Reharm, the feel, two hands. */
function extras(s: LessonSetup): string[] {
  const r = s.reharm ?? {};
  return [
    s.mode === 'comping' && getVoicingDrill(s.drill).reach === 'wide' && 'two hands',
    r.sus && 'sus before the V', r.domSub === 'tritone' && 'tritone subs', r.domSub === 'backdoor' && 'backdoor V', r.secondary && 'secondary dominants',
    r.minorIv && 'minor iv', r.tension && '13 → alt', r.approach && r.approach !== 'off' && 'approach chords', s.feel === 'brazilian' && 'Brazilian feel',
    s.run?.notes === 'quarters' && 'quarter notes', s.run?.turn === 'edges' && 'turn at the edges only',
  ].filter((x): x is string => !!x);
}

interface Active { lessonId: string | null; blockId: string | null; date: string; title: string; endsAt: number }

export class LessonsPanel {
  progress: LessonProgress = loadLessonProgress();
  /** Self-checks ticked. */
  checks: string[] = loadLessonChecks();
  routine: Routine = loadRoutine();
  log: PracticeLog = loadPracticeLog();
  private view: 'week' | 'course' = 'week';
  /** The module whose page is open in the course; null: the overview. */
  private page: Module | null = null;
  /** What's being played from a page. */
  private hearing: number[] = [];
  private week = 0; // weeks from this one
  private editing = false;
  private active: Active | null = null;
  private timer = 0;
  private readonly dlg = $<HTMLDialogElement>('lessons');

  constructor(private readonly hooks: { apply(lesson: Lesson): void; beforeOpen(): void; sound(notes: number[], ms: number): void }, private readonly now: () => Date = () => new Date()) {
    this.wire();
  }

  private today(): string { return isoDate(this.now()); }

  /** Open the dialog; with a module's id, on its page. */
  open(view: 'week' | 'course' = this.view, module?: string): void {
    this.hooks.beforeOpen();
    this.view = view;
    this.page = MODULES.find((m) => m.id === module) ?? null;
    this.week = 0;
    this.render();
    if (!this.dlg.open) this.dlg.showModal();
    this.scrollTo();
  }

  /** The page of a lesson's module, at that lesson. */
  showLesson(id: string): void {
    const l = getLesson(id);
    if (!l) return;
    this.open('course', moduleOf(l).id);
    $('lessonsBody').querySelector(`.lesson[data-lesson="${id}"]`)?.scrollIntoView({ block: 'center' });
  }

  private scrollTo(stage?: number): void {
    if (stage) $(`course-st-${stage}`)?.scrollIntoView({ block: 'start' });
    else $('lessonsBody').scrollTop = 0;
  }

  /** A module's page, or the overview (at a stage). */
  private turnTo(module: string | null, stage?: number): void {
    this.hush();
    this.page = MODULES.find((m) => m.id === module) ?? null;
    this.render();
    this.scrollTo(stage);
    $('lessonsBody').querySelector<HTMLElement>('.pg-title')?.focus({ preventScroll: true });
  }

  private hush(): void {
    this.hearing.forEach((t) => clearTimeout(t));
    this.hearing = [];
    for (const b of $('lessonsBody').querySelectorAll('.cp-ex.on')) b.classList.remove('on');
  }

  /** Play a page's example, or all of a part's in a row, each lit while it sounds. */
  private hear(module: string, part: number, ex: number | null): void {
    this.hush();
    const exs = CONCEPTS[module]?.parts[part]?.ex ?? [], from = ex ?? 0;
    const cards = [...$('lessonsBody').querySelectorAll(`.cp-ex[data-part="${part}"]`)];
    const steps = heardSteps(ex === null ? exs : exs.slice(ex, ex + 1));
    const light = (k: number) => cards.forEach((c, i) => c.classList.toggle('on', i === k));
    this.hearing = steps.map((s) => window.setTimeout(() => { light(from + s.ex); this.hooks.sound(s.notes, s.ms); }, s.at));
    const last = steps[steps.length - 1];
    if (last) this.hearing.push(window.setTimeout(() => light(-1), last.at + last.ms));
  }

  // ---------------------------------------------------------------- from the app
  /** The lesson being Practiced (set from the course or a routine block), if any. */
  get activeLesson(): Lesson | null {
    return this.active?.lessonId ? getLesson(this.active.lessonId) ?? null : null;
  }

  /** Something else is being practiced now: a lesson's strip goes (a routine block's timer runs on). */
  leaveLesson(): void { if (this.active?.lessonId && !this.active.blockId) this.endActive(false); }

  /** Time spent in a session, logged against today. */
  addPractice(ms: number): void {
    if (ms < 5000) return; // a false start
    this.log = addMinutes(this.log, this.today(), ms / 60000);
    savePracticeLog(this.log);
    this.renderBar();
  }

  /** A graded run of the active lesson: record it and say how it went (HTML for the summary). */
  graded(pct: number): string {
    const l = this.activeLesson;
    if (!l) return '';
    const was = this.progress[l.id]?.passed ?? false;
    this.progress = recordResult(this.progress, l.id, pct, this.today());
    saveLessonProgress(this.progress);
    const r = this.progress[l.id]!;
    const next = nextLesson(this.progress);
    const head = `<b>Lesson: ${esc(l.title)}</b> · ${pct}% (pass mark ${l.pass}%, best ${r.best}%)`;
    if (r.passed && !was) return `<p class="lesson-result pass">${head}<br>Passed! ${next ? `Next up: <b>${esc(next.title)}</b>.` : 'That was the last lesson of the course.'}</p>`;
    if (r.passed) return `<p class="lesson-result pass">${head}<br>Already passed: this one is review.</p>`;
    return `<p class="lesson-result">${head}<br>${pct >= l.pass - 10 ? 'Close. ' : ''}Go again, or slow the tempo down a little and build it back up.</p>`;
  }

  // ---------------------------------------------------------------- starting a lesson or block
  private go(lesson: Lesson | null, minutes: number, title: string, blockId: string | null, date: string): void {
    this.active = { lessonId: lesson?.id ?? null, blockId, date, title, endsAt: Date.now() + minutes * 60000 };
    this.dlg.close();
    if (lesson) this.hooks.apply(lesson);
    this.showDo();
    this.startTimer();
  }

  private startTimer(): void {
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.renderBar(), 1000);
    this.renderBar();
  }

  /** Under the strip: what to do on this screen for the lesson, and its idea (folded). Free practice has neither. */
  private showDo(): void {
    const l = this.activeLesson;
    $('lessonBarDo').hidden = !l;
    if (!l) return;
    $('lessonBarGoal').textContent = l.goal;
    $('lessonBarHow').textContent = howTo(l, l.setup.mode === 'comping' && getVoicingDrill(l.setup.drill).reach === 'wide');
    $('lessonBarIdea').textContent = l.idea;
    $('lessonBarDo').querySelector('details')!.open = false;
  }

  /** The header strip: what's on and how long is left. */
  private renderBar(): void {
    const bar = $('lessonBar');
    const a = this.active;
    bar.hidden = !a;
    if (!a) { clearInterval(this.timer); return; }
    const left = Math.max(0, Math.round((a.endsAt - Date.now()) / 1000));
    const up = left === 0;
    bar.classList.toggle('up', up);
    $('lessonBarTitle').textContent = a.title;
    $('lessonBarTitle').title = this.activeLesson ? `${this.activeLesson.goal}\n\n${this.activeLesson.idea}` : a.title;
    $('lessonBarTime').textContent = up ? "Time's up" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    $('lessonBarDone').hidden = !a.blockId;
  }

  private endActive(done: boolean): void {
    const a = this.active;
    if (a?.blockId && done) {
      this.log = markDone(this.log, a.date, a.blockId, true);
      savePracticeLog(this.log);
    }
    this.active = null;
    this.renderBar();
    if (this.dlg.open) this.render();
  }

  // ---------------------------------------------------------------- wiring
  private wire(): void {
    $('lessonsBtn').addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); this.open(); });
    $('lessonsClose').addEventListener('click', () => this.dlg.close());
    this.dlg.addEventListener('close', () => { if (!this.dlg.open) this.hush(); }); // the event comes late: it may be open again
    // A press on the backdrop (outside the dialog's box) closes it.
    this.dlg.addEventListener('pointerdown', (e) => {
      if (e.target !== this.dlg) return;
      const r = this.dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.dlg.close();
    });
    $('lessonBarTitle').addEventListener('click', () => { const l = this.activeLesson; if (l) this.showLesson(l.id); else this.open('week'); });
    $('lessonBarMore').addEventListener('click', () => { const l = this.activeLesson; if (l) this.open('course', moduleOf(l).id); });
    $('lessonBarDone').addEventListener('click', () => this.endActive(true));
    $('lessonBarEnd').addEventListener('click', () => this.endActive(false));
    for (const b of this.dlg.querySelectorAll<HTMLElement>('[data-view]')) {
      b.addEventListener('click', () => { b.blur(); this.view = b.dataset.view as 'week' | 'course'; this.editing = false; this.turnTo(null); });
    }
    // one listener per kind of event: the content is redrawn after every change
    const body = $('lessonsBody');
    body.addEventListener('click', (e) => this.onClick(e));
    body.addEventListener('change', (e) => this.onChange(e));
  }

  private saveRoutine(r: Routine): void {
    this.routine = r;
    saveRoutine(r);
    this.render();
  }

  private onClick(e: Event): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!t) return;
    const day = +(t.dataset.day ?? -1);
    const id = t.dataset.id ?? '';
    switch (t.dataset.act) {
      case 'prev': this.week--; break;
      case 'next': this.week++; break;
      case 'thisweek': this.week = 0; break;
      case 'page': this.turnTo(id); return;
      case 'course': this.turnTo(null); return;
      case 'hear': this.hear(id, +t.dataset.part!, t.dataset.ex === undefined ? null : +t.dataset.ex); return;
      case 'stage':
        if (this.page) this.turnTo(null, +t.dataset.stage!);
        else $(`course-st-${t.dataset.stage}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      case 'edit': this.editing = !this.editing; break;
      case 'reset': if (confirm('Put the routine back to the default week? Your own blocks and times are replaced.')) { this.saveRoutine(defaultRoutine()); return; } break;
      case 'add': this.saveRoutine(addBlock(this.routine, day)); return;
      case 'up': this.saveRoutine(moveBlock(this.routine, day, id, -1)); return;
      case 'down': this.saveRoutine(moveBlock(this.routine, day, id, 1)); return;
      case 'del': this.saveRoutine(removeBlock(this.routine, day, id)); return;
      case 'goblock': {
        const b = this.routine.days[day]?.blocks.find((x) => x.id === id);
        if (!b) return;
        this.go(blockLesson(b, this.progress), b.minutes, blockTitle(b, this.progress), b.id, t.dataset.date!);
        return;
      }
      case 'golesson': {
        const l = getLesson(id);
        if (l) this.go(l, l.minutes, l.title, null, this.today());
        return;
      }
      case 'pass': {
        const passed = !(this.progress[id]?.passed ?? false);
        this.progress = setPassed(this.progress, id, passed, this.today());
        saveLessonProgress(this.progress);
        break;
      }
      default: return;
    }
    this.render();
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const day = +(t.dataset.day ?? -1);
    const id = t.dataset.id ?? '';
    switch (t.dataset.act) {
      case 'check': this.checks = toggleCheck(this.checks, id); saveLessonChecks(this.checks); break;
      case 'tick': this.log = markDone(this.log, t.dataset.date!, id, (t as HTMLInputElement).checked); savePracticeLog(this.log); break;
      case 'start': this.saveRoutine(setStart(this.routine, day, t.value)); return;
      case 'what': this.saveRoutine(updateBlock(this.routine, day, id, { what: t.value })); return;
      case 'mins': this.saveRoutine(updateBlock(this.routine, day, id, { minutes: +t.value })); return;
      case 'note': this.saveRoutine(updateBlock(this.routine, day, id, { note: t.value })); return;
      case 'copy': {
        const to = t.value === 'weekdays' ? [0, 1, 2, 3, 4] : t.value === 'all' ? [0, 1, 2, 3, 4, 5, 6] : [+t.value];
        if (t.value !== '') this.saveRoutine(copyDay(this.routine, day, to));
        return;
      }
      default: return;
    }
    this.render();
  }

  // ---------------------------------------------------------------- drawing
  render(): void {
    for (const b of this.dlg.querySelectorAll<HTMLElement>('[data-view]')) b.setAttribute('aria-selected', String(b.dataset.view === this.view));
    $('lessonsBody').innerHTML = this.view === 'week' ? this.weekHtml() : this.page ? this.pageHtml(this.page) : this.courseHtml();
  }

  private weekHtml(): string {
    const today = this.today();
    const dates = weekDates(today, this.week);
    const planned = weekMinutes(this.routine);
    const done = dates.reduce((t, d) => t + (this.log[d]?.minutes ?? 0), 0);
    const run = streak(this.log, today);
    const range = `${fmtDate(dates[0]!)} – ${fmtDate(dates[6]!)}`;
    let h = `<div class="cal-head">
      <button type="button" class="icon-btn" data-act="prev" aria-label="Previous week">‹</button>
      <b class="cal-range">${this.week === 0 ? 'This week' : range}</b>
      <button type="button" class="icon-btn" data-act="next" aria-label="Next week">›</button>
      ${this.week !== 0 ? '<button type="button" class="link" data-act="thisweek">Today</button>' : ''}
      <span class="cal-stats">Planned <b>${fmtMinutes(planned)}</b> · Practiced <b>${fmtMinutes(done)}</b>${run ? ` · <b>${run}</b>-day streak` : ''}</span>
      <span class="spacer"></span>
      ${this.editing ? '<button type="button" data-act="reset">Default week</button>' : ''}
      <button type="button" data-act="edit" class="${this.editing ? 'primary' : ''}">${this.editing ? 'Done editing' : 'Edit routine'}</button>
    </div>
    <div class="cal${this.editing ? ' editing' : ''}">`;
    dates.forEach((date, i) => { h += this.editing ? this.editDayHtml(i) : this.dayHtml(i, date, today); });
    return h + '</div>' + (this.editing
      ? '<p class="help">Each day\'s blocks run back to back from its start time. <b>Next lesson</b> is always the first lesson you haven\'t passed; <b>Review</b> is a passed one you haven\'t played for longest.</p>'
      : '<p class="help">▶ sets up the lesson and starts a timer in the top bar. Tick a block off when you\'ve done it; time spent playing is logged on its own.</p>');
  }

  private dayHtml(i: number, date: string, today: string): string {
    const d = this.routine.days[i]!;
    const cls = date === today ? ' today' : date < today ? ' past' : '';
    const logged = this.log[date]?.minutes ?? 0;
    let h = `<div class="cal-day${cls}" data-date="${date}"><div class="cal-dh"><b>${DAY_NAMES[i]!.slice(0, 3)}</b> <span>${fmtDate(date)}</span></div>`;
    if (!d.blocks.length) h += '<div class="cal-rest">Rest day</div>';
    for (const { block: b, from, to } of schedule(d)) {
      const l = blockLesson(b, this.progress);
      const ticked = isDone(this.log, date, b.id);
      const tip = l ? `${l.goal}\n${setupLine(l.setup)}` : b.note || 'Practice anything you like';
      h += `<div class="cal-block${ticked ? ' done' : ''} k-${b.what === 'next' || b.what === 'review' || b.what === 'free' ? b.what : 'set'}" title="${esc(tip)}">
        <div class="cb-top"><span class="cb-time">${from ? `${from}–${to}` : ''}</span><span class="cb-min">${b.minutes}m</span></div>
        <div class="cb-title">${esc(blockTitle(b, this.progress))}</div>
        ${l ? `<div class="cb-sub">${esc(setupLine(l.setup))}</div>` : ''}
        <div class="cb-acts"><label class="cb-tick"><input type="checkbox" data-act="tick" data-date="${date}" data-id="${b.id}"${ticked ? ' checked' : ''}> done</label>
        <button type="button" class="cb-go" data-act="goblock" data-day="${i}" data-id="${b.id}" data-date="${date}" title="Set up and start the timer">▶</button></div>
      </div>`;
    }
    const plan = dayMinutes(d);
    if (plan || logged) h += `<div class="cal-foot">${fmtMinutes(plan)} planned${logged ? ` · <b>${fmtMinutes(logged)}</b> played` : ''}</div>`;
    return h + '</div>';
  }

  private editDayHtml(i: number): string {
    const d = this.routine.days[i]!;
    const whatOpts = (v: string) => {
      const o = (val: string, label: string) => `<option value="${val}"${val === v ? ' selected' : ''}>${esc(label)}</option>`;
      return o('next', 'Next lesson') + o('review', 'Review') + o('free', 'Free practice')
        + MODULES.map((m) => `<optgroup label="${m.id} ${esc(m.name)}">${m.lessons.map((id) => getLesson(id)!).map((l) => o(l.id, `${lessonNumber(l)} ${l.title}`)).join('')}</optgroup>`).join('');
    };
    const days = DAY_NAMES.map((n, j) => (j === i ? '' : `<option value="${j}">${n}</option>`)).join('');
    let h = `<div class="cal-day"><div class="cal-dh"><b>${DAY_NAMES[i]!.slice(0, 3)}</b></div>
      <label class="cal-start">Start <input type="time" data-act="start" data-day="${i}" value="${d.start}"></label>`;
    d.blocks.forEach((b: Block, k) => {
      h += `<div class="cal-block edit">
        <div class="cb-edit-row"><select data-act="what" data-day="${i}" data-id="${b.id}" aria-label="What">${whatOpts(b.what)}</select>
        <button type="button" class="mini" data-act="del" data-day="${i}" data-id="${b.id}" aria-label="Remove" title="Remove">✕</button></div>
        ${b.what === 'free' ? `<input type="text" data-act="note" data-day="${i}" data-id="${b.id}" value="${esc(b.note)}" placeholder="What to play" maxlength="80">` : ''}
        <div class="cb-edit-row"><input type="number" min="5" max="120" step="5" data-act="mins" data-day="${i}" data-id="${b.id}" value="${b.minutes}" aria-label="Minutes"><span>min</span>
        <span class="spacer"></span>
        <button type="button" class="mini" data-act="up" data-day="${i}" data-id="${b.id}"${k === 0 ? ' disabled' : ''} aria-label="Earlier">↑</button>
        <button type="button" class="mini" data-act="down" data-day="${i}" data-id="${b.id}"${k === d.blocks.length - 1 ? ' disabled' : ''} aria-label="Later">↓</button></div>
      </div>`;
    });
    h += `<button type="button" class="cal-add" data-act="add" data-day="${i}">+ Block</button>
      <div class="cal-foot">${fmtMinutes(dayMinutes(d))}</div>
      <select class="cal-copy" data-act="copy" data-day="${i}" aria-label="Copy this day to"><option value="">Copy to…</option><option value="weekdays">Mon–Fri</option><option value="all">Every day</option>${days}</select>
    </div>`;
    return h;
  }

  /** The rail: overall progress, then each stage with its own; on a module's page, its stage's modules under it. */
  private railHtml(page?: Module): string {
    const p = this.progress, n = passedCount(p), current = currentStage(p, this.checks);
    let rail = `<div class="cr-total"><div class="cr-total-n"><b>${n}</b> / ${LESSONS.length}</div><div class="help">lessons passed</div>
      <div class="course-bar"><span style="width:${(100 * n) / LESSONS.length}%"></span></div></div><nav class="cr-levels" aria-label="Stages">`;
    for (const st of STAGES) {
      const { passed, required, ticked, done } = stageState(st, p, this.checks);
      const left = st.checks.length - ticked;
      rail += `<button type="button" class="cr-level ${done ? 'done' : st === current ? 'current' : ''}" data-act="stage" data-stage="${st.stage}">
        <span class="lv-num">${done ? '✓' : st.stage}</span>
        <span class="cr-name">${esc(st.name)}<span class="cr-sub">${passed}/${required}${passed === required && left ? ` · ${left} to tick` : ''}</span></span></button>`;
      if (page?.stage === st.stage) rail += `<div class="cr-mods">${modulesAt(st.stage).map((m) => `<button type="button" class="cr-mod" data-act="page" data-id="${m.id}"${m === page ? ' aria-current="page"' : ''}><span class="md-num">${m.id}</span> ${esc(m.name)}</button>`).join('')}</div>`;
    }
    return rail + '</nav>';
  }

  /** The course: a rail of stages to jump between, the lesson to play now, then every stage's modules as cards (each opens its page) and its self-checks. */
  private courseHtml(): string {
    const p = this.progress;
    const next = nextLesson(p);
    const review = reviewLesson(p);

    // what to play now
    const card = (kind: 'next' | 'review', l: Lesson, label: string) => `<div class="cr-pick ${kind}">
      <div class="cr-pick-label">${label} <span>· ${lessonNumber(l)} ${esc(moduleOf(l).name)}</span></div>
      <div class="cr-pick-title">${esc(l.title)}</div>
      <div class="cr-pick-goal">${esc(l.goal)}</div>
      ${kind === 'next' ? `<div class="cr-pick-idea"><b>The idea</b>${esc(l.idea)}</div>` : ''}
      <div class="cr-pick-foot">${setupChips(l)}<span class="spacer"></span>
 <button type="button" data-act="page" data-id="${moduleOf(l).id}">Learn it</button>
        <button type="button" class="${kind === 'next' ? 'primary' : ''}" data-act="golesson" data-id="${l.id}">▶ Practice</button></div>
    </div>`;
    let main = '<div class="cr-picks">';
    main += next ? card('next', next, 'Up next') : '<div class="cr-pick next"><div class="cr-pick-label">Lessons complete</div><div class="cr-pick-title">Every lesson passed</div><div class="cr-pick-goal">Keep them fresh with the review pick, or set your own blocks in the Routine.</div></div>';
    if (review && review !== next) main += card('review', review, 'Review');
    main += '</div>';

    // every stage, in order
    main += '<p class="help cr-open">Open a module to read its idea and hear it, then practice its lessons. Any order is fine.</p>';
    for (const st of STAGES) {
      const { passed, required, done } = stageState(st, p, this.checks);
      main += `<section class="course-level" id="course-st-${st.stage}">
        <div class="cl-head"><span class="lv-num">${st.stage}</span><div><h3>${esc(st.name)}</h3><p class="help">${esc(st.blurb)}</p></div>
          <span class="cl-count${done ? ' done' : ''}">${passed}/${required}</span></div>`;
      main += '<div class="md-grid">';
      for (const m of modulesAt(st.stage)) {
        const { got, need } = this.moduleCount(m), at = !!next && m.lessons.includes(next.id);
        main += `<button type="button" class="md-card${at ? ' next' : ''}${got === need ? ' done' : ''}" data-act="page" data-id="${m.id}">
          <span class="md-top"><span class="md-num">${m.id}</span><span class="md-count">${got === need ? '✓ ' : ''}${got}/${need}</span></span>
          <b>${esc(m.name)}</b><span class="md-lead">${esc(CONCEPTS[m.id]!.lead)}</span>
          <span class="md-foot">${m.lessons.length} lessons${at ? ' · <em>up next</em>' : ''}</span></button>`;
      }
      main += '</div>';
      main += `<div class="st-checks"><b>Move on when this is true (tick it yourself: the app can’t hear it)</b>${st.checks.map((c) =>
        `<label><input type="checkbox" data-act="check" data-id="${c.id}"${this.checks.includes(c.id) ? ' checked' : ''}> ${esc(c.text)}</label>`).join('')}</div></section>`;
    }
    return `<div class="course"><div class="cr-rail">${this.railHtml()}</div><div class="cr-main">${main}</div></div>`;
  }

  /** Required lessons passed in a module, as the stage counts them. */
  private moduleCount(m: Module): { got: number; need: number } {
    const need = m.lessons.filter((id) => getLesson(id)!.required);
    return { got: need.filter((id) => this.progress[id]?.passed).length, need: need.length };
  }

  /** One module: its idea explained, then its lessons. */
  private pageHtml(m: Module): string {
    const st = STAGES.find((x) => x.stage === m.stage)!, i = MODULES.indexOf(m), next = nextLesson(this.progress);
    const step = (to: Module | undefined, cls: string, label: string) => to
      ? `<button type="button" class="pg-step ${cls}" data-act="page" data-id="${to.id}"><span>${label}</span><b>${to.id} ${esc(to.name)}</b></button>` : '<span></span>';
    return `<div class="course"><div class="cr-rail">${this.railHtml(m)}</div><article class="cr-main md-page">
      <nav class="pg-crumb" aria-label="Where you are"><button type="button" class="link" data-act="course">All lessons</button> <span>›</span> <button type="button" class="link" data-act="stage" data-stage="${st.stage}">${st.stage} ${esc(st.name)}</button></nav>
      <h3 class="pg-title" tabindex="-1"><span class="md-num">${m.id}</span> ${esc(m.name)}</h3>
      ${conceptHtml(m.id, CONCEPTS[m.id]!)}
      <section class="pg-lessons"><h4>Practice it</h4><ol class="course-list">${m.lessons.map((id) => this.lessonHtml(getLesson(id)!, next)).join('')}</ol></section>
      <nav class="pg-steps" aria-label="Other modules">${step(MODULES[i - 1], 'prev', '← Before')}${step(MODULES[i + 1], 'next', 'After →')}</nav>
    </article></div>`;
  }

  private lessonHtml(l: Lesson, next: Lesson | null): string {
    const r = this.progress[l.id];
    const state = r?.passed ? 'passed' : l === next ? 'next' : r ? 'tried' : '';
    const status = r?.passed ? 'Passed' : l === next ? 'Up next' : r ? 'Not yet passed' : 'Not tried';
    return `<li class="lesson ${state}" data-lesson="${l.id}">
      <span class="ls-mark" title="${status}" aria-label="${status}">${r?.passed ? '✓' : lessonNumber(l)}</span>
      <div class="ls-main"><b>${esc(l.title)}</b>${l.required ? '' : ' <span class="ls-opt">optional</span>'}<div class="ls-goal">${esc(l.goal)}</div>${setupChips(l)}<details class="ls-idea"><summary>The idea</summary><p>${esc(l.idea)}</p></details></div>
      ${scoreHtml(l, r)}
      <div class="ls-acts"><button type="button" class="${state === 'next' ? 'primary' : ''}" data-act="golesson" data-id="${l.id}">▶ Practice</button>
        <button type="button" class="link" data-act="pass" data-id="${l.id}" title="${r?.passed ? 'Count it as not passed yet' : 'Already know this one? Count it as passed'}">${r?.passed ? 'Unmark' : 'Mark passed'}</button></div>
    </li>`;
  }
}

/** A lesson's setup as labelled chips: tab, changes, key, tempo, time, and targets off when they are. */
function setupChips(l: Lesson): string {
  const s = l.setup;
  const prog = PRESETS.find((x) => x.id === s.preset)?.name ?? s.preset;
  const chip = (cls: string, label: string, v: string) => `<span class="ls-chip ${cls}" title="${label}">${esc(v)}</span>`;
  return `<div class="ls-chips">${chip(`m-${s.mode}`, 'Tab', MODE_NAME[s.mode])}${chip('', 'Changes', prog)}`
    + (s.key === 'default' ? '' : chip('', 'Key', s.key === 'all' ? 'All 12 keys' : `Key of ${pretty(s.key)}`))
    + chip('', 'Tempo', `${s.tempo} bpm`) + extras(s).map((x) => chip('', 'Set up with', x)).join('') + chip('', 'Time to spend', `${l.minutes} min`)
    + (s.hints ? '' : chip('off', 'Show targets', 'Targets off')) + '</div>';
}

/** Best score against the pass mark: a bar with the mark on it. */
function scoreHtml(l: Lesson, r: LessonProgress[string] | undefined): string {
  const best = r && r.tries ? r.best : null;
  const fig = best === null ? '<span class="sc-none">–</span>' : `<b>${best}%</b>`;
  const tries = r?.tries ? `${r.tries} ${r.tries === 1 ? 'try' : 'tries'}` : r?.passed ? 'marked passed' : 'not tried';
  return `<div class="ls-score${r?.passed ? ' pass' : ''}" title="Best score ${best ?? 0}%, pass mark ${l.pass}%">
    <div class="sc-row">${fig}<span class="help">pass ${l.pass}%</span></div>
    <div class="sc-bar"><span style="width:${best ?? 0}%"></span><i style="left:${l.pass}%"></i></div>
    <div class="help">${tries}</div></div>`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso: string): string => `${+iso.slice(8)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
