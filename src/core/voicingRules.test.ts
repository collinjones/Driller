import { describe as suite, expect, it } from 'vitest';
import { parseChord } from './chords';
import { chartExceptions, drillRules, rootRule, ruleExamples } from './voicingRules';
import {
  candidateVoicings, checkVoicing, drillRange, getVoicingDrill, HAND_SPANS, hintWindow, LH_RANGE, LH_RANGE_PRESETS, MAX_STRETCH, WIDE_RANGE_PRESETS,
  plannedVoicing, ruleException, shapeSpan, VOICING_DRILLS, type Range,
} from './voicings';

const ch = parseChord;
const QUALS = ['maj7', '6', 'm7', 'm6', 'mMaj7', 'm7b5', 'dim7', '7', '9', '13', '7b9', '7#9', '7#11', '7b13', '7alt', '7sus4', '7#5'];
const ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FIFTH_DOWN: Record<string, string> = { C: 'F', Db: 'Gb', D: 'G', Eb: 'Ab', E: 'A', F: 'Bb', Gb: 'B', G: 'C', Ab: 'Db', A: 'D', Bb: 'Eb', B: 'E' };

/** Every range a player can set for a drill: each left-hand preset at each hand span; each two-hand preset. */
function rangesFor(reach: 'left' | 'wide'): Range[] {
  if (reach === 'wide') return WIDE_RANGE_PRESETS.map((p) => drillRange({ reach } as never, LH_RANGE, p.range));
  return LH_RANGE_PRESETS.flatMap((p) => HAND_SPANS.map((h) => ({ ...p.range, reach: h.semis })));
}

suite('the rules are kept, in every range, at every hand span, in every key', () => {
  for (const d of Object.values(VOICING_DRILLS)) {
    it(`${d.id}`, () => {
      for (const range of rangesFor(d.reach)) {
        const rules = drillRules(d, range);
        for (const q of QUALS) for (const r of ROOTS) {
          const c = ch(r + q);
          const next = ch(FIFTH_DOWN[r] + 'maj7');
          const where = `${r}${q} in ${range.lo}-${range.hi}/${range.reach}`;
          // every shape the drill lists can be held within its width
          for (const sh of d.shapes?.(c, next) ?? []) expect(shapeSpan(sh), `${where} ${sh.name}`).toBeLessThanOrEqual(d.maxSpan);
          const vs = candidateVoicings(c, d, range, next);
          expect(vs.length, `no voicing at all: ${where}`).toBeGreaterThan(0);
          const ex = ruleException(c, d, range, next);
          for (const v of vs) {
            const k = checkVoicing(v, c, d, range, next);
            expect(k, `${where} ${v}`).toMatchObject({ ok: true, inRange: true });
            expect(v[v.length - 1] - v[0], `${where} width`).toBeLessThanOrEqual(rules.width);
            const root = rootRule(d, c);
            if (root === 'bottom') expect((v[0] - c.root.pc) % 12, `${where} root`).toBe(0);
            if (root === 'none') expect(v.some((n) => (n - c.root.pc) % 12 === 0), `${where} root`).toBe(false);
            if (root === 'inside') expect((v[0] - c.root.pc) % 12, `${where} root`).not.toBe(0);
            if (!ex) expect(v[0] >= range.lo && v[v.length - 1] <= range.hi && !k.exception, `${where} legal`).toBe(true);
          }
          if (ex) expect(ex.by).toBeLessThanOrEqual(MAX_STRETCH);
          // the suggestion is one of them
          const sug = plannedVoicing(null, [c, next], d, range);
          expect(sug && checkVoicing(sug, c, d, range, next).inRange, where).toBe(true);
        }
      }
    }, 60000);
  }
});

suite('exceptions', () => {
  const shells = getVoicingDrill('lh-shells-3');
  const d3a4 = { lo: 50, hi: 69, reach: 14 };

  it('stretch the register as little as they can when no shell fits', () => {
    // Cmaj7 R·3·7: C3 is under D3, and C4 reaches B4, over A4
    const ex = ruleException(ch('Cmaj7'), shells, d3a4);
    expect(ex).toMatchObject({ kind: 'register', by: 2 });
    // C3 (two below the range) or up to B4 (two above): both are as close as the rules allow
    expect(candidateVoicings(ch('Cmaj7'), shells, d3a4)).toEqual([[48, 52, 59], [60, 64, 71]]);
  });

  it('grade the exception voicing as right, and say it is one', () => {
    const k = checkVoicing([48, 52, 59], ch('Cmaj7'), shells, d3a4);
    expect(k).toMatchObject({ ok: true, inRange: true, exception: true });
    // further out than the exception allows is still out of range
    expect(checkVoicing([36, 40, 47], ch('Cmaj7'), shells, d3a4).inRange).toBe(false);
  });

  it('never apply where a legal voicing fits', () => {
    expect(ruleException(ch('Fmaj7'), shells, d3a4)).toBeNull();
    const k = checkVoicing([53, 57, 64], ch('Fmaj7'), shells, d3a4);
    expect(k).toMatchObject({ inRange: true, exception: false, stretch: null });
    for (const d of Object.values(VOICING_DRILLS)) expect(ruleException(ch('Dm7'), d, drillRange(d, LH_RANGE)), d.id).toBeNull();
  });

  it('are listed for a chart, each chord once', () => {
    const chords = ['Dm7', 'G7', 'Cmaj7', 'Cmaj7', 'Dm7'].map(ch);
    expect(chartExceptions(chords, shells, d3a4).map((e) => e.sym)).toEqual(['Cmaj7']);
    expect(chartExceptions(chords, shells, LH_RANGE)).toEqual([]);
  });

  it('keep the hint window around a voicing outside the range', () => {
    expect(hintWindow([48, 52, 59], d3a4)).toEqual({ lo: 48, hi: 61 });
  });
});

suite('stated rules', () => {
  const rules = (id: string, range: Range = { ...LH_RANGE, reach: 14 }) => drillRules(getVoicingDrill(id), drillRange(getVoicingDrill(id), range));

  it('say where the root goes', () => {
    // half-diminished rootless shapes take the 11, not the root (♭3 11 ♭5 ♭7)
    expect(rules('lh-rootless-4').root).toEqual({ rule: 'none', except: [{ sym: 'Cdim7', rule: 'optional' }] });
    expect(rules('lh-guide-pairs').root).toEqual({ rule: 'none', except: [] });
    expect(rules('lh-shells-2').root).toEqual({ rule: 'bottom', except: [] });
    expect(rules('wide-six').root.rule).toBe('bottom');
  });

  it('say what every voicing holds', () => {
    expect(rules('lh-guide-pairs').hold).toEqual([{ sym: '', labels: ['3rd', '7th'] }]);
    expect(rules('lh-shells-3').hold).toEqual([{ sym: '', labels: ['root', '3rd', '7th'] }]);
  });

  it('say what dominants do', () => {
    expect(rules('lh-guide-pairs').dominants).toBe('none');
    expect(rules('lh-rootless-4').dominants).toBe('natural');
    expect(rules('lh-rootless-alt').dominants).toBe('alter');
    expect(rules('wide-upper').dominants).toBe('free');
  });

  it('give the note counts that change by chord', () => {
    expect(rules('lh-rootless-4').sizes).toEqual([{ size: 4, syms: ['Cmaj7', 'Cm7', 'C7', 'Cm7b5', 'C6', 'Cdim7'] }]);
    expect(rules('wide-upper').sizes.find((s) => s.size === 5)?.syms).toEqual(['Cmaj7', 'Cm7', 'C7']);
  });

  it('take the hand span as the width when it is smaller, and mark shapes it hides', () => {
    expect(rules('lh-shells-2').width).toBe(14);
    expect(rules('lh-shells-2', { ...LH_RANGE, reach: 16 }).width).toBe(16);
    const r10 = rules('lh-shells-2').shapes![0].shapes.find((s) => s.name === 'R·10')!;
    expect(r10).toMatchObject({ labels: ['R', '10'], fits: false });
  });
});

suite('examples', () => {
  const range = { ...LH_RANGE, reach: 14 };
  const iiVI = ['Dm7', 'G7', 'Cmaj7'].map(ch);
  const next = (sym: string) => iiVI[iiVI.findIndex((c) => c.sym === sym) + 1];

  it('are right where marked right and wrong where marked wrong, for every drill', () => {
    for (const d of Object.values(VOICING_DRILLS)) {
      const r = drillRange(d, range);
      const ex = ruleExamples(d, r, iiVI);
      expect(ex.shapes.length, d.id).toBeGreaterThan(0);
      expect(ex.moves.map((m) => m.sym), d.id).toEqual(d.walk ? Array(4).fill('Dm7') : ['Dm7', 'G7', 'Cmaj7']);
      for (const p of [...ex.shapes, ...ex.moves, ...ex.width, ...ex.mud, ...ex.dominants]) {
        const k = checkVoicing(p.notes, ch(p.sym), d, r, next(p.sym));
        expect(k.ok && k.inRange, `${d.id} ${p.sym} ${p.notes} ${p.tag}`).toBe(p.ok);
      }
    }
  });

  it('show the plain and altered dominant for an altered drill', () => {
    const ex = ruleExamples(getVoicingDrill('lh-rootless-alt'), range, iiVI);
    expect(ex.dominants.map((p) => p.ok)).toEqual([false, true]);
  });

  it('show the chart\'s exceptions', () => {
    const ex = ruleExamples(getVoicingDrill('lh-shells-3'), { lo: 50, hi: 69, reach: 14 }, iiVI);
    expect(ex.exceptions).toEqual([{ sym: 'Cmaj7', notes: [48, 52, 59], ok: true, tag: '±2' }]);
  });

  it('name and bracket each upper-structure triad', () => {
    const d = getVoicingDrill('wide-upper');
    const ex = ruleExamples(d, drillRange(d, LH_RANGE), iiVI);
    const g7 = ex.shapes.filter((p) => p.sym === 'G7');
    expect(g7.map((p) => p.tag)).toEqual(['A triad (II)', 'Eb triad (♭VI)', 'C#m triad (♯iv)']);
    const pc = (n: number) => n % 12;
    expect(g7.map((p) => p.group!.notes.map(pc).sort((a, b) => a - b))).toEqual([[1, 4, 9], [3, 7, 10], [1, 4, 8]]);
    expect(g7.map((p) => p.group!.text)).toEqual(['A', 'Eb', 'C#m']);
    // off the dominant too: Dm7 F A | G C E or F C | G B D; Cmaj7 E A | G B D (V) or E B | D F# A (II)
    expect(ex.shapes.filter((p) => p.sym !== 'G7').map((p) => p.tag)).toEqual(['C triad (♭VII)', 'G triad (IV)', 'G triad (V)', 'D triad (II)']);
    expect(ex.moves.find((p) => p.sym === 'G7')?.group).toBeDefined();
  });
});
