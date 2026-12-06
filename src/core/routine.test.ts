import { describe, expect, it } from 'vitest';
import { LESSONS } from './lessons';
import {
  addBlock, addMinutes, blockLesson, blockTitle, copyDay, dayIndex, dayMinutes, defaultRoutine, isDone, markDone, moveBlock, parseLog,
  parseRoutine, removeBlock, schedule, setStart, streak, updateBlock, weekDates, weekMinutes,
} from './routine';

describe('routine', () => {
  it('defaults to weekday evenings, a longer Saturday and Sunday off', () => {
    const r = defaultRoutine();
    expect(r.days).toHaveLength(7);
    expect(dayMinutes(r.days[0]!)).toBe(30);
    expect(dayMinutes(r.days[5]!)).toBe(45);
    expect(r.days[6]!.blocks).toEqual([]);
    expect(weekMinutes(r)).toBe(5 * 30 + 45);
  });

  it('schedules blocks back to back from the start time', () => {
    const r = defaultRoutine();
    expect(schedule(r.days[0]!).map((x) => `${x.from}-${x.to}`)).toEqual(['19:00-19:20', '19:20-19:30']);
    const late = setStart(r, 0, '23:50');
    expect(schedule(late.days[0]!).map((x) => x.to)).toEqual(['00:10', '00:20']);
    expect(schedule(setStart(r, 0, 'bogus').days[0]!)[0]!.from).toBeNull();
  });

  it('adds, edits, moves, removes and copies blocks without touching the original', () => {
    const r0 = defaultRoutine();
    let r = addBlock(r0, 6, 'free', 33);
    expect(r0.days[6]!.blocks).toHaveLength(0);
    const b = r.days[6]!.blocks[0]!;
    expect(b.minutes).toBe(35); // rounded to 5
    r = updateBlock(r, 6, b.id, { minutes: 500, note: 'Blues heads' });
    expect(r.days[6]!.blocks[0]).toMatchObject({ minutes: 120, note: 'Blues heads' });
    const [a, c] = r.days[0]!.blocks;
    r = moveBlock(r, 0, c!.id, -1);
    expect(r.days[0]!.blocks.map((x) => x.id)).toEqual([c!.id, a!.id]);
    expect(moveBlock(r, 0, c!.id, -1)).toEqual(r);
    r = removeBlock(r, 0, a!.id);
    expect(r.days[0]!.blocks).toHaveLength(1);
    r = copyDay(r, 6, [0, 1]);
    expect(r.days[1]!.blocks[0]!.note).toBe('Blues heads');
    expect(r.days[1]!.blocks[0]!.id).not.toBe(r.days[6]!.blocks[0]!.id);
    expect(r.days[1]!.start).toBe('');
  });

  it('parses a stored routine, falling back on junk', () => {
    expect(parseRoutine(null)).toEqual(expect.objectContaining({ days: expect.any(Array) }));
    const r = parseRoutine({ days: [{ start: '7:00', blocks: [{ id: 'x', what: 'next', minutes: 2 }, { bad: 1 }] }] });
    expect(r.days).toHaveLength(7);
    expect(r.days[0]).toEqual({ start: '', blocks: [{ id: 'x', what: 'next', minutes: 5, note: '' }] });
    expect(r.days[3]).toEqual({ start: '', blocks: [] });
  });

  it('resolves blocks to lessons from progress', () => {
    const r = defaultRoutine();
    const [next, review] = r.days[0]!.blocks;
    expect(blockLesson(next!, {})).toBe(LESSONS[0]);
    expect(blockLesson(review!, {})).toBeNull();
    expect(blockTitle(next!, {})).toBe('Next: ' + LESSONS[0]!.title);
    expect(blockTitle(review!, {})).toMatch(/pass a lesson first/);
    const set = { ...next!, what: LESSONS[3]!.id };
    expect(blockLesson(set, {})).toBe(LESSONS[3]);
    expect(blockTitle({ ...next!, what: 'free', note: '' }, {})).toBe('Free practice');
  });
});

describe('dates and the log', () => {
  it('finds the weekday and the week, Monday first', () => {
    expect(dayIndex('2026-12-05')).toBe(5); // a Saturday
    expect(dayIndex('2026-12-07')).toBe(0);
    expect(weekDates('2026-12-05')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(weekDates('2026-12-05', 1)[0]).toBe('2026-12-07');
    expect(weekDates('2026-12-05', -1)[6]).toBe('2026-11-29');
  });

  it('logs minutes and ticks, and counts a streak', () => {
    let log = addMinutes({}, '2026-12-03', 20);
    log = addMinutes(log, '2026-12-04', 10);
    log = markDone(log, '2026-12-04', 'b1', true);
    expect(isDone(log, '2026-12-04', 'b1')).toBe(true);
    expect(isDone(markDone(log, '2026-12-04', 'b1', false), '2026-12-04', 'b1')).toBe(false);
    expect(streak(log, '2026-12-05')).toBe(2); // nothing yet today: yesterday's streak still stands
    expect(streak(addMinutes(log, '2026-12-05', 5), '2026-12-05')).toBe(3);
    expect(streak(log, '2026-12-07')).toBe(0);
    expect(parseLog({ '2026-12-04': { minutes: '12', done: ['a', 3] }, junk: {} })).toEqual({ '2026-12-04': { minutes: 12, done: ['a'] } });
  });
});
