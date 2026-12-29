import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { EXERCISES } from './exercises';
import {
  currentStage, DEFAULT_RUN, getLesson, howTo, lessonNumber, LESSONS, lessonsAt, MODULES, modulesAt, nextLesson, NO_REHARM, parseChecks, parseProgress, passedCount, recordResult, reviewLesson,
  scorePct, setPassed, STAGES, stageState, toggleCheck, whyNotCounted, type Lesson, type RunSetup,
} from './lessons';
import { PRESETS, CYCLE_KEYS, presetChartText } from './presets';
import { reharm } from './reharm';
import { LESSON_IDEAS } from './lessonIdeas';
import { isRunDrill } from './runs';
import { isSoloDrill } from './solo';
import { candidateVoicings, drillRange, getVoicingDrill, isVoicingDrill, LH_RANGE, WIDE_RANGE } from './voicings';

const chartOf = (l: Lesson) => {
  const s = l.setup;
  const c = parseChartText(presetChartText(s.preset, s.key === 'default' ? undefined : s.key));
  return s.mode === 'comping' ? reharm(c, { ...NO_REHARM, ...s.reharm, loop: s.choruses !== '1' }) : c;
};

describe('lesson course', () => {
  it('has unique ids, every stage filled, in stage order', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const s of STAGES) expect(lessonsAt(s.stage).some((l) => l.required), s.name).toBe(true);
    const at = LESSONS.map((l) => l.stage);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect([...new Set(at)]).toEqual(STAGES.map((s) => s.stage));
  });

  it('groups every lesson in a module, in order, and numbers it stage.module.lesson', () => {
    expect(MODULES.flatMap((m) => m.lessons)).toEqual(LESSONS.map((l) => l.id));
    for (const s of STAGES) expect(modulesAt(s.stage).map((m) => m.id)).toEqual(modulesAt(s.stage).map((_, i) => `${s.stage}.${i + 1}`));
    for (const m of MODULES) expect(m.lessons.some((id) => getLesson(id)!.required), m.id).toBe(true);
    for (const m of MODULES) expect(m.lessons.every((id) => getLesson(id)!.stage === m.stage), m.id).toBe(true);
    expect(['s6-so-what', 's6-so-three', 's6-so-scale', 's6-fourths'].map((id) => lessonNumber(getLesson(id)!))).toEqual(['6.1.1', '6.1.2', '6.1.3', '6.2.1']);
  });

  it('plays each stage\'s tune in one of its required lessons', () => {
    for (const s of STAGES) {
      expect(lessonsAt(s.stage).some((l) => l.required && l.setup.preset === s.tune), s.name).toBe(true);
    }
  });

  it('gives every lesson its idea, short', () => {
    expect(Object.keys(LESSON_IDEAS).sort()).toEqual(LESSONS.map((l) => l.id).sort());
    for (const l of LESSONS) {
      const words = l.idea.split(/\s+/).length;
      expect(words, l.id).toBeGreaterThan(20);
      expect(words, l.id).toBeLessThan(70);
    }
  });

  it('points every lesson at a real drill, progression and key', () => {
    for (const l of LESSONS) {
      const s = l.setup;
      const line = !!EXERCISES[s.drill] || isRunDrill(s.drill);
      if (s.mode === 'lines') expect(line || isSoloDrill(s.drill), l.id).toBe(true);
      if (s.mode === 'comping') expect(isVoicingDrill(s.drill), l.id).toBe(true);
      if (s.mode === 'together') expect(line && isVoicingDrill(s.lh!) && getVoicingDrill(s.lh!).reach === 'left', l.id).toBe(true);
      if (s.run) expect(isRunDrill(s.drill), l.id).toBe(true);
      if (s.reharm) expect(s.mode, l.id).toBe('comping');
      const p = PRESETS.find((x) => x.id === s.preset);
      expect(p, l.id).toBeDefined();
      if (p!.fixed) expect(s.key, l.id).toBe('default');
      else expect(['all', ...CYCLE_KEYS], l.id).toContain(s.key);
      expect(l.pass).toBeGreaterThan(0);
      expect(l.pass).toBeLessThanOrEqual(100);
    }
  });

  it('has a voicing for every chord of every lesson, and its Reharm changes the chart', () => {
    for (const l of LESSONS) {
      const id = l.setup.mode === 'comping' ? l.setup.drill : l.setup.lh;
      if (!id) continue;
      const d = getVoicingDrill(id), range = drillRange(d, { ...LH_RANGE, reach: 14 }, WIDE_RANGE);
      const segs = chartOf(l).segments;
      segs.forEach((g, i) => expect(candidateVoicings(g.chord, d, range, segs[(i + 1) % segs.length]!.chord).length, `${l.id} ${g.chord.sym}`).toBeGreaterThan(0));
      if (l.setup.reharm) expect(segs.some((g) => g.added), l.id).toBe(true);
    }
  });
});

describe('what counts for a lesson', () => {
  const run = (l: Lesson, over: Partial<RunSetup> = {}): RunSetup => ({
    ...l.setup, choruses: +l.setup.choruses, reharm: { ...NO_REHARM, ...l.setup.reharm }, feel: l.setup.feel ?? 'swing', run: l.setup.run ?? DEFAULT_RUN, loop: false, fromTop: true, stopGo: false, ...over,
  });
  it('a run with the lesson\'s own setup does, for every lesson', () => {
    for (const l of LESSONS) expect(whyNotCounted(l, run(l)), l.id).toBeNull();
  });
  it('faster, longer or without the targets does too', () => {
    const l = getLesson('s2-shells-keys')!;
    expect(whyNotCounted(l, run(l, { tempo: 200, choruses: 4, hints: false }))).toBeNull();
  });
  it('an easier run does not, and says why', () => {
    const l = getLesson('s2-shells-keys')!;
    expect(whyNotCounted(l, run(l, { key: 'C' }))).toMatch(/key/);
    expect(whyNotCounted(l, run(l, { tempo: 40 }))).toMatch(/40 bpm.*70/);
    expect(whyNotCounted(l, run(l, { preset: 'blues' }))).toMatch(/changes/);
    expect(whyNotCounted(l, run(l, { loop: true }))).toMatch(/changes/);
    expect(whyNotCounted(l, run(l, { drill: 'lh-guide-pairs' }))).toMatch(/drill/);
    expect(whyNotCounted(l, run(l, { stopGo: true }))).toMatch(/Stop/);
    expect(whyNotCounted(l, run(l, { fromTop: false }))).toMatch(/top/);
    const link = getLesson('s5-link')!;
    expect(whyNotCounted(link, run(link, { run: { notes: 'quarters', turn: 'change' } }))).toMatch(/turned around at each chord/);
    expect(whyNotCounted(link, run(link, { run: { notes: 'eighths', turn: 'edges' } }))).toBeNull(); // harder
    const free = getLesson('s5-scale')!; // doesn't say: either way counts
    expect(whyNotCounted(free, run(free, { run: { notes: 'quarters', turn: 'edges' } }))).toBeNull();
    const sub = getLesson('s3-tritone')!;
    expect(whyNotCounted(sub, run(sub, { reharm: NO_REHARM }))).toMatch(/Reharm/);
    const blind = getLesson('s8-blues')!;
    expect(whyNotCounted(blind, run(blind, { hints: true }))).toMatch(/targets/);
    expect(whyNotCounted(blind, run(blind, { choruses: 1 }))).toMatch(/short/);
  });
});

describe('what the banner says to do', () => {
  it('names the hands, the length, the tempo and the pass mark', () => {
    expect(howTo(getLesson('s4-keys')!)).toMatch(/left hand through all 12 keys.*80 bpm or faster; 70%/);
    expect(howTo(getLesson('s2-shells')!, true)).toMatch(/both hands for 2 choruses/);
    expect(howTo(getLesson('s8-autumn-lines')!)).toMatch(/right hand once through.*targets are off/);
    expect(howTo(getLesson('s5-link')!)).toMatch(/One note a beat, from any note.*only at the top and bottom.*60 bpm/);
  });
});

describe('stages', () => {
  const pass = (ls: Lesson[]) => Object.fromEntries(ls.map((l) => [l.id, { best: 100, tries: 1, passed: true, last: '2026-12-01' }]));
  it('are complete with the required lessons passed and the self-checks ticked', () => {
    const s = STAGES[1]!, need = lessonsAt(2).filter((l) => l.required), ids = s.checks.map((c) => c.id);
    expect(need.length).toBeLessThan(lessonsAt(2).length);
    expect(stageState(s, pass(need), []).done).toBe(false);
    expect(stageState(s, {}, ids).done).toBe(false);
    expect(stageState(s, pass(need), ids)).toEqual({ passed: need.length, required: need.length, ticked: 1, done: true });
    expect(currentStage({}, [])).toBe(STAGES[0]);
    expect(currentStage(pass(LESSONS), STAGES.flatMap((x) => x.checks.map((c) => c.id)))).toBeNull();
  });
  it('Up next leaves the optional lessons for last', () => {
    const next = nextLesson(pass(LESSONS.filter((l) => l.required)))!;
    expect(next).toBe(LESSONS.find((l) => !l.required));
  });
  it('ticks and stores self-checks, dropping junk', () => {
    const id = STAGES[0]!.checks[0]!.id;
    expect(toggleCheck([], id)).toEqual([id]);
    expect(toggleCheck([id], id)).toEqual([]);
    expect(parseChecks([id, 'ghost', 3])).toEqual([id]);
    expect(parseChecks({})).toEqual([]);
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
