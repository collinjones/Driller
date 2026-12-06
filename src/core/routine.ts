// The practice routine: a week of days (Monday first), each with a start time and blocks of practice in order,
// and a log of what was done on each date. Pure; storage lives in ui/settings.
import { getLesson, nextLesson, reviewLesson, type Lesson, type LessonProgress } from './lessons';

/** What a block practises: the next lesson in the course, a review of a passed one, free practice, or a set lesson's id. */
export type BlockWhat = 'next' | 'review' | 'free' | string;

export interface Block {
  id: string;
  what: BlockWhat;
  minutes: number;
  note: string; // the player's own words (free practice: what to play)
}

export interface Day {
  start: string; // 'HH:MM', or '' for no set time
  blocks: Block[];
}

export interface Routine { days: Day[] } // 7 days, Monday first

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MIN_BLOCK = 5;
export const MAX_BLOCK = 120;

const clampMinutes = (m: number): number => Math.max(MIN_BLOCK, Math.min(MAX_BLOCK, Math.round(m / 5) * 5 || MIN_BLOCK));
const isTime = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

let counter = 0;
/** A block id: unique enough within one routine. */
export function newBlockId(): string {
  counter = (counter + 1) % 1e6;
  return Date.now().toString(36) + counter.toString(36);
}

const block = (what: BlockWhat, minutes: number, note = '', id = newBlockId()): Block => ({ id, what, minutes, note });

/** Weekdays: half an hour in the evening (the next lesson, then a review); Saturday longer, with a tune; Sunday off. */
export function defaultRoutine(): Routine {
  const weekday = (i: number): Day => ({ start: '19:00', blocks: [block('next', 20, '', `d${i}a`), block('review', 10, '', `d${i}b`)] });
  return {
    days: [
      weekday(0), weekday(1), weekday(2), weekday(3), weekday(4),
      { start: '10:00', blocks: [block('next', 25, '', 'd5a'), block('free', 20, 'Play through a tune you know', 'd5b')] },
      { start: '', blocks: [] },
    ],
  };
}

/** A routine from storage: anything malformed falls back to an empty day; block minutes clamped to 5-120. */
export function parseRoutine(raw: unknown): Routine {
  const days = (raw && typeof raw === 'object' && Array.isArray((raw as Routine).days)) ? (raw as Routine).days : null;
  if (!days) return defaultRoutine();
  const out: Day[] = [];
  for (let i = 0; i < 7; i++) {
    const d = days[i] as Partial<Day> | undefined;
    const blocks = Array.isArray(d?.blocks) ? d.blocks : [];
    out.push({
      start: isTime(d?.start) ? d.start : '',
      blocks: blocks
        .filter((b): b is Block => !!b && typeof b === 'object' && typeof b.what === 'string' && typeof b.id === 'string')
        .map((b) => block(b.what, clampMinutes(+b.minutes), typeof b.note === 'string' ? b.note.slice(0, 80) : '', b.id)),
    });
  }
  return { days: out };
}

// ---------------------------------------------------------------- edits (each returns a new routine)
const withDay = (r: Routine, day: number, f: (d: Day) => Day): Routine =>
  ({ days: r.days.map((d, i) => (i === day ? f(d) : d)) });

export function setStart(r: Routine, day: number, start: string): Routine {
  return withDay(r, day, (d) => ({ ...d, start: isTime(start) ? start : '' }));
}

export function addBlock(r: Routine, day: number, what: BlockWhat = 'next', minutes = 15): Routine {
  return withDay(r, day, (d) => ({ ...d, blocks: [...d.blocks, block(what, clampMinutes(minutes))] }));
}

export function updateBlock(r: Routine, day: number, id: string, change: Partial<Omit<Block, 'id'>>): Routine {
  return withDay(r, day, (d) => ({
    ...d,
    blocks: d.blocks.map((b) => (b.id !== id ? b : {
      ...b, ...change,
      minutes: change.minutes === undefined ? b.minutes : clampMinutes(change.minutes),
      note: change.note === undefined ? b.note : change.note.slice(0, 80),
    })),
  }));
}

export function removeBlock(r: Routine, day: number, id: string): Routine {
  return withDay(r, day, (d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== id) }));
}

/** Move a block one place earlier (-1) or later (+1) in its day. */
export function moveBlock(r: Routine, day: number, id: string, by: -1 | 1): Routine {
  return withDay(r, day, (d) => {
    const i = d.blocks.findIndex((b) => b.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= d.blocks.length) return d;
    const blocks = [...d.blocks];
    [blocks[i], blocks[j]] = [blocks[j]!, blocks[i]!];
    return { ...d, blocks };
  });
}

/** Copy one day's plan (time and blocks, with new ids) onto other days. */
export function copyDay(r: Routine, from: number, to: number[]): Routine {
  const src = r.days[from]!;
  return { days: r.days.map((d, i) => (to.includes(i) && i !== from ? { start: src.start, blocks: src.blocks.map((b) => block(b.what, b.minutes, b.note)) } : d)) };
}

// ---------------------------------------------------------------- reading it
export const dayMinutes = (d: Day): number => d.blocks.reduce((t, b) => t + b.minutes, 0);
export const weekMinutes = (r: Routine): number => r.days.reduce((t, d) => t + dayMinutes(d), 0);

const toClock = (mins: number): string => {
  const m = ((mins % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};

/** Each block's start and end time, back to back from the day's start (null times when the day has none). */
export function schedule(d: Day): { block: Block; from: string | null; to: string | null }[] {
  if (!d.start) return d.blocks.map((b) => ({ block: b, from: null, to: null }));
  const [h, m] = d.start.split(':').map(Number) as [number, number];
  let t = h * 60 + m;
  return d.blocks.map((b) => {
    const from = toClock(t);
    t += b.minutes;
    return { block: b, from, to: toClock(t) };
  });
}

/** The lesson a block stands for today (null: free practice, or nothing left to do / review). */
export function blockLesson(b: Block, p: LessonProgress): Lesson | null {
  if (b.what === 'next') return nextLesson(p);
  if (b.what === 'review') return reviewLesson(p);
  if (b.what === 'free') return null;
  return getLesson(b.what) ?? null;
}

/** A block's name in the calendar. */
export function blockTitle(b: Block, p: LessonProgress): string {
  const l = blockLesson(b, p);
  if (b.what === 'free') return b.note || 'Free practice';
  if (b.what === 'next') return l ? `Next: ${l.title}` : 'Next lesson (course finished!)';
  if (b.what === 'review') return l ? `Review: ${l.title}` : 'Review (pass a lesson first)';
  return l ? l.title : 'Unknown lesson';
}

// ---------------------------------------------------------------- dates and the practice log
/** 'YYYY-MM-DD' of a local date. */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const fromIso = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

/** The routine's day for a date: 0 = Monday … 6 = Sunday. */
export const dayIndex = (iso: string): number => (fromIso(iso).getDay() + 6) % 7;

/** The seven dates of the week holding `iso`, Monday first; `offset` weeks later (negative: earlier). */
export function weekDates(iso: string, offset = 0): string[] {
  const d = fromIso(iso);
  d.setDate(d.getDate() - dayIndex(iso) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    return isoDate(x);
  });
}

export interface LogDay { minutes: number; done: string[] } // minutes practised; ids of blocks ticked off
export type PracticeLog = Record<string, LogDay>;

const LOG_DAYS = 400; // kept in storage

export function parseLog(raw: unknown): PracticeLog {
  const out: PracticeLog = {};
  if (!raw || typeof raw !== 'object') return out;
  const dates = Object.keys(raw).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-LOG_DAYS);
  for (const k of dates) {
    const v = (raw as Record<string, Partial<LogDay>>)[k];
    if (!v || typeof v !== 'object') continue;
    out[k] = {
      minutes: Math.max(0, Math.round(+(v.minutes ?? 0)) || 0),
      done: Array.isArray(v.done) ? v.done.filter((x): x is string => typeof x === 'string') : [],
    };
  }
  return out;
}

const logDay = (log: PracticeLog, date: string): LogDay => log[date] ?? { minutes: 0, done: [] };

/** Add practice time to a date. */
export function addMinutes(log: PracticeLog, date: string, minutes: number): PracticeLog {
  const d = logDay(log, date);
  return { ...log, [date]: { ...d, minutes: Math.max(0, d.minutes + Math.round(minutes)) } };
}

/** Tick a block off on a date (or un-tick it). */
export function markDone(log: PracticeLog, date: string, blockId: string, done: boolean): PracticeLog {
  const d = logDay(log, date);
  const rest = d.done.filter((x) => x !== blockId);
  return { ...log, [date]: { ...d, done: done ? [...rest, blockId] : rest } };
}

export const isDone = (log: PracticeLog, date: string, blockId: string): boolean => log[date]?.done.includes(blockId) ?? false;

/** Days in a row, up to `today`, with any practice logged (today counts only once it has some). */
export function streak(log: PracticeLog, today: string): number {
  const d = fromIso(today);
  if (!(log[today]?.minutes)) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((log[isoDate(d)]?.minutes ?? 0) > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
