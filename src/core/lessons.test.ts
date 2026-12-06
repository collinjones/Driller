import { describe, expect, it } from 'vitest';
import { EXERCISES } from './exercises';
import {
  getLesson, LESSON_LEVELS, LESSONS, lessonsAt, nextLesson, parseProgress, passedCount, recordResult, reviewLesson, scorePct, setPassed,
} from './lessons';
import { PRESETS, CYCLE_KEYS } from './presets';
import { isRunDrill } from './runs';
import { isSoloDrill } from './solo';
import { getVoicingDrill, isVoicingDrill } from './voicings';

describe('lesson course', () => {
  it('has unique ids, every level filled, in level order', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const lv of LESSON_LEVELS) expect(lessonsAt(lv.level).length).toBeGreaterThan(0);
    const levels = LESSONS.map((l) => l.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
  });

  it('points every lesson at a real drill, progression and key', () => {
    for (const l of LESSONS) {
      const s = l.setup;
      if (s.mode === 'lines') expect(!!EXERCISES[s.drill] || isSoloDrill(s.drill), l.id).toBe(true);
      if (s.mode === 'comping') expect(isVoicingDrill(s.drill) && getVoicingDrill(s.drill).reach === 'left', l.id).toBe(true);
      if (s.mode === 'together') {
        expect(isRunDrill(s.drill), l.id).toBe(true);
        expect(isVoicingDrill(s.lh!) && getVoicingDrill(s.lh!).reach === 'left', l.id).toBe(true);
      }
      const p = PRESETS.find((x) => x.id === s.preset);
      expect(p, l.id).toBeDefined();
      if (p!.fixed) expect(s.key, l.id).toBe('default');
      else expect(['all', 'default', ...CYCLE_KEYS], l.id).toContain(s.key);
      expect(l.pass).toBeGreaterThan(0);
      expect(l.pass).toBeLessThanOrEqual(100);
    }
  });

  it('gets slower-to-faster within the first level', () => {
    const t = lessonsAt(1).map((l) => l.setup.tempo);
    expect(t[0]).toBe(Math.min(...t));
  });
});

describe('lesson progress', () => {
  const first = LESSONS[0]!;
  it('scores as a percentage', () => {
    expect(scorePct(3, 4)).toBe(75);
    expect(scorePct(0, 0)).toBeNull();
  });

  it('records the best score and passes at the mark, and stays passed', () => {
    let p = recordResult({}, first.id, first.pass - 1, '2026-12-01');
    expect(p[first.id]).toEqual({ best: first.pass - 1, tries: 1, passed: false, last: '2026-12-01' });
    p = recordResult(p, first.id, first.pass, '2026-12-02');
    expect(p[first.id]!.passed).toBe(true);
    p = recordResult(p, first.id, 10, '2026-12-03');
    expect(p[first.id]).toMatchObject({ best: first.pass, tries: 3, passed: true });
    expect(recordResult(p, 'nope', 100, 'x')).toBe(p);
  });

  it('next is the first lesson not passed; review the passed one Practiced longest ago', () => {
    expect(nextLesson({})).toBe(first);
    expect(reviewLesson({})).toBeNull();
    let p = setPassed({}, LESSONS[0]!.id, true, '2026-12-01');
    p = recordResult(p, LESSONS[1]!.id, 100, '2026-12-02');
    p = { ...p, [LESSONS[0]!.id]: { ...p[LESSONS[0]!.id]!, last: '2026-11-20' } };
    expect(nextLesson(p)).toBe(LESSONS[2]);
    expect(reviewLesson(p)).toBe(LESSONS[0]);
    expect(passedCount(p)).toBe(2);
    const all = Object.fromEntries(LESSONS.map((l) => [l.id, { best: 100, tries: 1, passed: true, last: '2026-12-01' }]));
    expect(nextLesson(all)).toBeNull();
  });

  it('parses stored progress, dropping junk', () => {
    const p = parseProgress({ [first.id]: { best: 140, tries: 2, passed: true, last: '2026-12-01' }, ghost: { best: 1 }, [LESSONS[1]!.id]: 5 });
    expect(p).toEqual({ [first.id]: { best: 100, tries: 2, passed: true, last: '2026-12-01' } });
    expect(parseProgress(null)).toEqual({});
    expect(getLesson(first.id)).toBe(first);
  });
});
