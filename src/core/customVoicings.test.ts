import { describe as suite, expect, it } from 'vitest';
import { parseChord } from './chords';
import {
  allowedTones, chordTable, formOf, stackCheck, leftCount, otherForm, turnForm, cleanSpec, defaultSpec, describeSpec, diagnose, mustCount, settle, specConflict, widthBounds, fromTemplate, parseSpecs, putSpec, removeSpec, spacingFault, specDrill, specDrillId, specProblems,
  STEP_KINDS, TEMPLATES, type VoicingSpec, dropsOf, apartOf, stacksOf, allStacks,
} from './customVoicings';
import { drillRules, ruleExamples } from './voicingRules';
import { allVoicingDrills, checkVoicing, drillIdWithRoot, getVoicingDrill, isVoicingDrill, LH_RANGE, plannedVoicing, setCustomDrills, WIDE_RANGE } from './voicings';

const ch = parseChord;
const spec = (over: Partial<VoicingSpec>): VoicingSpec => cleanSpec({ ...defaultSpec('t'), ...over });
const LH = { ...LH_RANGE, reach: 14 };
const ok = (notes: number[], sym: string, s: VoicingSpec, next?: string) =>
  checkVoicing(notes, ch(sym), specDrill(s), s.hands === 2 ? WIDE_RANGE : LH, next ? ch(next) : undefined);

suite('which notes', () => {
  it('a default spec: four notes, the root optional, the 3rd and 7th, any spacing that keeps the rules', () => {
    expect(defaultSpec('t').root).toBe('any');
    expect(defaultSpec('t', 2).root).toBe('bottom');
    const s: VoicingSpec = { ...defaultSpec('t'), root: 'none' }; // rootless, as below
    expect(ok([53, 57, 60, 64], 'Dm7', s).ok).toBe(true); // F A C E
    expect(ok([48, 52, 53, 57], 'Dm7', s).ok).toBe(false); // C E F A: a B form, and B forms are off
    expect(specDrill(s).whyNot!([48, 52, 53, 57], ch('Dm7'))).toMatch(/A forms only/);
    expect(ok([48, 52, 53, 57], 'Dm7', { ...s, forms: 'AB' }).ok).toBe(true);
    expect(chordTable(s, ch('Dm7')).shapes.some((sh) => sh.rels[0] === 0)).toBe(false); // no C at the bottom
    expect(ok([50, 53, 57, 60], 'Dm7', s).ok).toBe(false); // D: no root
    expect(ok([53, 57, 62, 64], 'Dm7', s).wrong).toEqual([62]);
  });
  it('a tone set to never is wrong; a must tone missing is missing', () => {
    const s = spec({ tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'must', 11: 'may', 13: 'may' } });
    expect(ok([53, 57, 60, 64], 'Dm7', s).wrong).toEqual([57]); // the A
    expect(ok([53, 55, 60, 67], 'Dm7', s).missing).toEqual([2]); // no E: the 9 is a must
  });
  it('a written colour is played (Am9 keeps its 9)', () => {
    const t = chordTable(defaultSpec('t'), ch('Am9'));
    expect(t.shapes.length).toBeGreaterThan(0);
    expect(t.shapes.every((sh) => sh.rels.includes(2))).toBe(true);
  });
  it('plain dominants: natural, free, or altered when they resolve', () => {
    const natural = chordTable(defaultSpec('t'), ch('G7'));
    expect(natural.shapes.some((sh) => sh.rels.some((r) => [1, 3, 6, 8].includes(r)))).toBe(false);
    const free = chordTable(spec({ dominants: 'free' }), ch('G7'));
    expect(free.shapes.some((sh) => sh.rels.includes(8))).toBe(true);
    const alter = spec({ dominants: 'alter' });
    expect(chordTable(alter, ch('G7'), ch('Cm7')).shapes.every((sh) => sh.rels.some((r) => [1, 3, 8].includes(r)))).toBe(true);
    const plain = ok([47, 52, 53, 57], 'G7', alter, 'Cm7'); // B E F A: 3 13 7 9
    expect(plain.ok).toBe(false);
    expect(plain.unaltered).toBe(true);
    expect(ok([47, 51, 53, 56], 'G7', alter, 'Cm7').ok).toBe(true); // B Eb F Ab
  });
  it('a chord with too few tones takes fewer notes; one where nothing fits plays close position', () => {
    const six = spec({ notes: 6, hands: 2, maxSpan: 30, lhNotes: 0 });
    expect(chordTable(six, ch('C6')).size).toBeLessThan(6);
    const two = spec({ notes: 4, root: 'none', tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'never', 11: 'never', 13: 'never' } });
    expect(chordTable(two, ch('Dm7')).size).toBe(2); // only the 3rd and 7th to give
    const none = { ...two, steps: [1] }; // ...and they're never a half step apart
    expect(chordTable(none, ch('Dm7')).fallback).toBe(true);
    expect(specProblems(none, [ch('Dm7'), ch('G7')]).noFit).toEqual(['Dm7', 'G7']);
  });
});

suite('where the notes go', () => {
  it('root on the bottom (shells)', () => {
    const s = fromTemplate('t', 'shell');
    expect(ok([50, 53, 60], 'Dm7', s).ok).toBe(true); // D F C
    const f = ok([53, 60, 62], 'Dm7', s);
    expect(f.ok).toBe(false);
    expect(f.badShape).toBe(true);
    expect(specDrill(s).whyNot!([53, 60, 62], ch('Dm7'))).toMatch(/bottom note must be the root/);
  });
  it('root on top', () => {
    const s = spec({ notes: 3, root: 'top', tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'never', 11: 'never', 13: 'never' } });
    expect(ok([53, 60, 62], 'Dm7', s).ok).toBe(true); // F C D
    expect(ok([50, 53, 60], 'Dm7', s).ok).toBe(false);
  });
  it('a guide tone on top', () => {
    const s = fromTemplate('t', 'guide-top');
    expect(ok([52, 53, 57, 59], 'G7', s).ok).toBe(true); // E F A B: the 3rd on top
    expect(ok([57, 59, 64, 65], 'G7', s).ok).toBe(false); // A B E F: the 7th on top, but a half step under it
    expect(ok([53, 57, 59, 64], 'G7', s).ok).toBe(false); // the 13 on top
  });
  it('neighbour intervals: 4ths only', () => {
    const s = fromTemplate('t', 'quartal');
    expect(ok([55, 60, 65], 'Dm7', s).ok).toBe(true); // G C F
    expect(ok([53, 57, 60], 'Dm7', s).ok).toBe(false); // F A C: 3rds
  });
  it('width: at least and at most', () => {
    const s = spec({ minSpan: 10, maxSpan: 12 });
    expect(ok([53, 57, 60, 64], 'Dm7', s).ok).toBe(true); // 11 wide
    expect(ok([48, 52, 53, 57], 'Dm7', s).ok).toBe(false); // 9 wide
  });
  it('no half step on top, no minor 9ths', () => {
    expect(spacingFault(spec({ maxSpan: 16 }), ch('Dm7'), [53, 57, 60, 67])).toBe(null); // F A C G
    expect(spacingFault(spec({ maxSpan: 16 }), ch('Dm7'), [57, 60, 64, 65])).toBe('no half step on top'); // A C E F
    expect(spacingFault(spec({ maxSpan: 16 }), ch('G7'), [53, 59, 64])).toBe(null);
    expect(spacingFault(spec({ maxSpan: 16 }), ch('Cmaj7'), [52, 59, 64, 65])).toBe('no half step on top');
    expect(spacingFault(spec({ maxSpan: 16, noTopHalf: false }), ch('G7'), [47, 53, 60])).toBe('no minor 9ths'); // B .. C
  });
  it('two hands: the left hand\'s notes, each hand\'s reach and the gap between them', () => {
    const s = spec({ hands: 2, notes: 5, root: 'bottom', lhNotes: 2, handGap: 7, maxSpan: 30 });
    expect(spacingFault(s, ch('Cmaj7'), [48, 59, 64, 67, 74])).toBe(null); // C B | E G D
    expect(spacingFault(s, ch('Cmaj7'), [48, 59, 69, 74, 76])).toMatch(/hands are more than 7/);
    const any = spec({ hands: 2, notes: 5, root: 'bottom', lhNotes: 0, maxSpan: 36, steps: [...STEP_KINDS] });
    expect(spacingFault(any, ch('Cmaj7'), [36, 53, 54, 71])).toMatch(/no split/); // every split leaves a hand past a 10th
  });
  it('each hand\'s tones: the left hand on the 3rd and 7th, in either order', () => {
    const s = fromTemplate('t', 'guide-lh');
    expect(s).toMatchObject({ hands: 2, lhNotes: 2, lh: ['3', '7'], rh: [] });
    const c = ch('Dm7');
    expect(spacingFault(s, c, [53, 60, 64, 67, 71])).toBe(null); // F C | E G B
    expect(spacingFault(s, c, [48, 53, 55, 57, 64])).toBe(null); // C F | G A E
    expect(spacingFault(s, c, [53, 57, 60, 64, 67])).toMatch(/the 7th is the left hand's/); // F A | C E G
    for (const nx of ['G7', 'Cmaj7']) {
      const t = chordTable(s, ch(nx));
      expect(t.fallback).toBe(false);
      expect(t.shapes.every((sh) => sh.rels.slice(0, 2).every((r) => r === ch(nx).third || r === ch(nx).seventh))).toBe(true);
    }
    // any split: the left hand's tones under the right hand's
    const any = spec({ hands: 2, notes: 5, root: 'none', lhNotes: 0, maxSpan: 30, lh: ['3', '7'], rh: ['9'] });
    expect(spacingFault(any, c, [53, 60, 64, 67, 71])).toBe(null);
    expect(spacingFault(any, c, [52, 53, 60, 67, 71])).toMatch(/the 7th \(left hand\) sits above the 9th/); // E F C | G B
    expect(describeSpec(s)).toContain('left hand: the 3rd and 7th');
  });
  it('each hand\'s tones never contradict the rest', () => {
    expect(cleanSpec({ ...defaultSpec('t', 2), lh: ['3'], rh: ['3', '9'] })).toMatchObject({ lh: ['3'], rh: ['9'] });
    expect(cleanSpec({ ...defaultSpec('t'), lh: ['3'] }).lh).toEqual([]); // one hand: no split
    const two = spec({ hands: 2, notes: 5, root: 'bottom', lhNotes: 2 });
    expect(specConflict({ ...two, rh: ['R'] })).toMatch(/root is on the bottom/);
    expect(settle({ ...two, root: 'top', lh: ['R'] }, 'root').spec.lh).toEqual([]);
    // three left-hand musts with a 2-note left hand: the split grows
    const grown = settle({ ...two, root: 'none', lh: ['3', '7', '9'], tones: { ...two.tones, 9: 'must' } }, 'lh');
    expect(grown.spec.lhNotes).toBe(3);
    expect(grown.blocked).toBe(null);
    // the root on the bottom is the left hand's too: 3rd, 7th and root need three left-hand notes
    const rooted = settle({ ...two, lh: ['3', '7'] }, 'lh');
    expect(rooted.spec.lhNotes).toBe(3);
    expect(specConflict({ ...two, lh: ['3', '7'], lhNotes: 2 })).toMatch(/left hand must play 3 tones/);
  });
});

suite('A and B forms', () => {
  const aOnly = spec({ notes: 4, root: 'none', bottom: ['3'], maxSpan: 11, steps: [1, 2, 3, 4, 5] });
  const both: VoicingSpec = { ...aOnly, forms: 'AB' };
  const c = ch('Dm7');
  it('A: the 3rd under the 7th; B: the 7th under the 3rd', () => {
    expect(formOf(c, [53, 57, 60, 64])).toBe('A'); // F A C E
    expect(formOf(c, [48, 52, 53, 57])).toBe('B'); // C E F A
    expect(formOf(c, [50, 53, 60])).toBe('A'); // the shell D F C
    expect(formOf(c, [50, 60, 65])).toBe('B'); // D C F
    expect(formOf(c, [53, 57, 64])).toBe(null); // no 7th
  });
  it('turns a voicing into its other form, either way', () => {
    expect(turnForm(both, c, [53, 57, 60, 64])).toEqual([60, 64, 65, 69]); // F A C E -> C E F A
    expect(turnForm(both, c, [60, 64, 65, 69], c.root.pc, true)).toEqual([53, 57, 60, 64]); // and back
    expect(turnForm(both, c, [50, 53, 60])).toEqual([50, 60, 65]); // D F C -> D C F
    expect(turnForm(both, c, [50, 60, 65], c.root.pc, true)).toEqual([50, 53, 60]); // and back
    expect(otherForm(both, c, [48, 52, 53, 57])).toEqual({ notes: [41, 45, 48, 52], form: 'A' });
    expect(leftCount(both, c, [53, 57, 60, 64])).toBe(4);
  });
  it('A only (the default): every voicing turned into its A form', () => {
    const s = defaultSpec('t');
    expect(s.forms).toBe('A');
    expect(chordTable(s, c).shapes.every((sh) => formOf(c, sh.rels.map((r, i) => r + 12 * i + 12 * (sh.gaps?.slice(0, i).reduce((a, b) => a + b, 0) ?? 0)), 0) !== 'B')).toBe(true);
    const bOnly = spec({ notes: 4, root: 'none', bottom: ['7'], maxSpan: 11 });
    expect(ok([53, 57, 60, 64], 'Dm7', bOnly).ok).toBe(true); // F A C E: the A form of a voicing the rules build
    expect(ok([48, 52, 53, 57], 'Dm7', bOnly).ok).toBe(false); // C E F A: a B form
  });
  it('B only: every voicing turned into its B form', () => {
    const b = spec({ forms: 'B' });
    expect(ok([48, 52, 53, 57], 'Dm7', b).ok).toBe(true);
    expect(specDrill(b).whyNot!([53, 57, 60, 64], c)).toMatch(/B forms only/);
    expect(chordTable(b, ch('G7')).shapes.every((sh) => sh.rels.indexOf(10) < sh.rels.indexOf(4))).toBe(true); // F under B
  });
  it('A and B: a turned voicing counts even where it breaks a rule', () => {
    const v = [48, 52, 53, 57]; // C E F A: the 7th at the bottom, which the rules don't allow
    expect(ok(v, 'Dm7', aOnly).ok).toBe(false);
    expect(specDrill(aOnly).whyNot!(v, c)).toMatch(/A forms only/);
    expect(ok(v, 'Dm7', both).ok).toBe(true);
    expect(specDrill(both).whyNot!(v, c)).toBe(null);
    expect(chordTable(both, ch('G7')).shapes.some((sh) => sh.name.endsWith('(B)') && sh.rels[0] === 10)).toBe(true); // F at the bottom
    expect(ok([57, 60, 64, 65], 'Dm7', both).ok).toBe(false); // A C E F: the bottom must be the 3rd, and it's no turn
  });
  it('two hands: turned in the hand holding the guide tones, any split', () => {
    const two = spec({ hands: 2, notes: 5, root: 'none', lhNotes: 0, maxSpan: 30, lh: ['3', '7'], forms: 'AB' });
    expect(leftCount(two, c, [53, 60, 64, 67, 71])).toBe(2); // F C | E G B
    expect(turnForm(two, c, [53, 60, 67, 71, 76])).toEqual([60, 65, 67, 71, 76]); // F C | G B E -> C F | G B E
    expect(turnForm(two, c, [53, 60, 64, 67, 71])).toBe(null); // C F would cross the right hand's E
    expect(leftCount({ ...two, lhNotes: 3 }, c, [53, 60, 64, 67, 71])).toBe(3);
  });
  it('reads a spec stored with the old switch', () => {
    expect(cleanSpec({ id: 't', bForms: true } as Partial<VoicingSpec> & { id: string }).forms).toBe('AB');
    expect(cleanSpec({ id: 't' }).forms).toBe('A');
  });
});

suite('the drill', () => {
  it('accepts any voicing that keeps the rules, not only the ones it suggests', () => {
    const s = spec({ root: 'any', maxSpan: 14, noTopHalf: false, noMinor9: false, forms: 'AB' });
    const d = specDrill(s);
    const c = ch('Cmaj7');
    const key = (v: number[]) => v.map((m) => (m - 48) % 12).join() + '|' + v.slice(1).map((m, i) => Math.floor((m - v[i] - 1) / 12)).join();
    const vocab = new Set(d.shapes!(c).map((sh) => sh.rels.join() + '|' + sh.gaps!.join()));
    expect(vocab.size).toBeGreaterThanOrEqual(40); // 40 picked, and the other form of each
    // every 4-note voicing from C3 up an octave and a 3rd, by brute force
    const beyond: number[][] = [];
    for (let a = 48; a <= 64; a++) for (let b = a + 1; b <= 64; b++) for (let e = b + 1; e <= 64; e++) for (let f = e + 1; f <= 64; f++) {
      const v = [a, b, e, f];
      const k = checkVoicing(v, c, d, LH);
      const fault = d.whyNot!(v, c);
      if (k.ok) { expect(fault).toBe(null); if (!vocab.has(key(v))) beyond.push(v); }
    }
    expect(beyond.length).toBeGreaterThan(0);
  });
  it('every template\'s planned voicings pass its own grading, in all 12 keys', () => {
    const roots = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
    const fourths = ['C', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'B', 'E', 'A', 'D', 'G'];
    for (const t of TEMPLATES) {
      const s = fromTemplate('t', t.id);
      const d = specDrill(s);
      const range = s.hands === 2 ? WIDE_RANGE : LH;
      for (const r of roots) {
        const i = fourths.indexOf(r);
        const chords = [`${fourths[(i + 1) % 12]}m7`, `${fourths[(i + 2) % 12]}7`, `${fourths[(i + 3) % 12]}maj7`].map(ch);
        let prev: number[] | null = null;
        chords.forEach((c, k) => {
          const v = plannedVoicing(prev, chords.slice(k), d, range);
          expect(v, `${t.id} ${c.sym}`).not.toBeNull();
          const k2 = checkVoicing(v!, c, d, range, chords[k + 1]);
          expect(k2.ok && k2.inRange, `${t.id} ${c.sym} ${v}`).toBe(true);
          prev = v;
        });
      }
    }
  });
  it('the rules dialog reads it like any drill', () => {
    const d = specDrill(fromTemplate('t', 'spread'));
    const r = drillRules(d, WIDE_RANGE);
    expect(r.sizes[0].size).toBe(5);
    expect(r.root.rule).toBe('bottom');
    expect(ruleExamples(d, WIDE_RANGE, ['Dm7', 'G7', 'Cmaj7'].map(ch)).moves.length).toBe(3);
  });
  it('stays quick with open rules', () => {
    const s = spec({ hands: 2, notes: 6, root: 'any', lhNotes: 0, maxSpan: 36, steps: [...STEP_KINDS], noTopHalf: false, noMinor9: false, tones: { 3: 'may', 5: 'may', 7: 'may', 9: 'may', 11: 'may', 13: 'may' }, dominants: 'free' });
    const t0 = performance.now();
    const d = specDrill(s);
    const chords = ['Dm7', 'G7', 'Cmaj7', 'A7', 'Fm6', 'Bm7b5', 'E7alt'].map(ch);
    let prev: number[] | null = null;
    chords.forEach((_, k) => { prev = plannedVoicing(prev, chords.slice(k, k + 5), d, WIDE_RANGE); });
    expect(performance.now() - t0).toBeLessThan(4000);
    expect(d.shapes!(ch('G7')).length).toBeLessThanOrEqual(48);
  });
});

suite('storage and the registry', () => {
  it('cleans stored specs', () => {
    const list = parseSpecs([{ id: 'a', name: '  Mine  ', notes: 9, hands: 2, tones: { 3: 'bogus' }, steps: [5, 99], minSpan: 50, maxSpan: 20, lhNotes: 7 }, { id: 'a' }, null, { name: 'no id' }]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Mine', notes: 6, hands: 2, steps: [5], maxSpan: 20, minSpan: 20, lhNotes: 5 });
    expect(list[0].tones[3]).toBe('must');
    expect(removeSpec(putSpec(list, { ...list[0], id: 'b', name: 'A' }), 'a').map((s) => s.name)).toEqual(['A']);
  });
  it('registers drills under the Mine level; the root option leaves them be', () => {
    const s = fromTemplate('x1', 'rootless');
    setCustomDrills([specDrill(s)]);
    const id = specDrillId('x1');
    expect(isVoicingDrill(id)).toBe(true);
    expect(getVoicingDrill(id).level).toBe('mine');
    expect(drillIdWithRoot(id, true)).toBe(id);
    expect(allVoicingDrills().filter((d) => d.level === 'mine')).toHaveLength(1);
    setCustomDrills([]);
    expect(isVoicingDrill(id)).toBe(false);
  });
  it('says what it is', () => {
    expect(describeSpec(fromTemplate('t', 'shell'))).toMatch(/^Three notes, one hand, the root on the bottom; must hold the 3rd and 7th; never the 5th, 9th, 11th and 13th/);
  });
});

suite('rules that can\'t all hold', () => {
  const s: VoicingSpec = { ...defaultSpec('t'), root: 'none' }; // 4 notes, rootless, 3rd and 7th Must
  it('counts what must and may sound, and how wide the notes can be', () => {
    expect(mustCount(s)).toBe(2);
    expect(allowedTones(s)).toBe(6);
    expect(mustCount({ ...s, root: 'bottom' })).toBe(3);
    expect(widthBounds({ ...s, steps: [5] })).toEqual({ lo: 15, hi: 15 });
    expect(widthBounds({ ...s, steps: [1, 2] })).toEqual({ lo: 3, hi: 6 });
  });
  it('names each conflict', () => {
    expect(specConflict(s)).toBe(null);
    expect(specConflict({ ...s, notes: 2, tones: { ...s.tones, 9: 'must' } })).toMatch(/3 tones are Must, but there are only 2 notes/);
    expect(specConflict({ ...s, tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'never', 11: 'never', 13: 'never' } })).toMatch(/only 2 tones are allowed/);
    expect(specConflict({ ...s, steps: [5], maxSpan: 12 })).toMatch(/span 15 semitones or more/);
    expect(specConflict({ ...s, steps: [1, 2], minSpan: 8, maxSpan: 12 })).toMatch(/span 6 semitones at most/);
  });
  it('settles a change by moving the other settings: notes up for a Must, down for a Never, the width for intervals', () => {
    const two = { ...s, notes: 2 };
    const up = settle({ ...two, tones: { ...two.tones, 9: 'must' } }, 'tone');
    expect(up.spec.notes).toBe(3);
    expect(up.note).toMatch(/Notes: 3, to hold every Must/);
    expect(up.blocked).toBe(null);
    const down = settle({ ...s, notes: 4, tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'never', 11: 'never', 13: 'never' } }, 'tone');
    expect(down.spec.notes).toBe(3);
    const wide = settle({ ...s, steps: [5] }, 'steps');
    expect(wide.spec.maxSpan).toBe(15);
    expect(wide.note).toMatch(/Width: at most 15/);
  });
  it('never moves the setting just changed: fewer notes than Musts is refused', () => {
    expect(settle({ ...s, notes: 2, root: 'bottom' }, 'notes').blocked).toMatch(/3 tones are Must/);
    expect(settle({ ...s, notes: 2 }, 'notes').blocked).toBe(null);
  });
  it('a bottom or top note set to Never leaves the list', () => {
    const t = settle({ ...s, top: ['3', '9'], tones: { ...s.tones, 9: 'never' } }, 'tone');
    expect(t.spec.top).toEqual(['3']);
    expect(t.note).toMatch(/Top note: not the 9th/);
  });
  it('a chord nothing fits: the single rules that would fix it', () => {
    const tight = { ...s, steps: [1], tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' } } as VoicingSpec;
    const fixes = diagnose(tight, ch('Dm7'));
    expect(fixes.map((f) => f.label)).toContain('Neighbours: all intervals');
    for (const f of fixes) expect(chordTable(cleanSpec({ ...tight, ...f.patch }), ch('Dm7')).fallback).toBe(false);
  });
});

suite('tones by kind of chord', () => {
  const rootless = (over: Partial<VoicingSpec> = {}) => spec({ notes: 4, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'must', 11: 'written', 13: 'may' }, bottom: ['3', '7'], maxSpan: 11, oneEach: true, forms: 'AB', ...over });

  it('If written: a colour only where the symbol writes it, then always', () => {
    const s = rootless();
    expect(ok([52, 54, 59, 62], 'Cmaj7', s).ok).toBe(false); // E F# B D: no #11 on a plain Cmaj7
    expect(ok([52, 54, 59, 62], 'Cmaj7#11', s).ok).toBe(true);
    expect(ok([52, 55, 59, 62], 'Cmaj7#11', s).ok).toBe(false); // the written #11 left out
    expect(cleanSpec({ ...rootless(), tones: { ...rootless().tones, 3: 'written' } }).tones[3]).toBe('may'); // only colours
  });

  it('a kind sets its own tones: the half-diminished 11 for the 9', () => {
    const plain = rootless();
    const half = rootless({ kinds: { half: { 5: 'must', 9: 'never', 11: 'must', 13: 'never' } } });
    expect(ok([50, 52, 53, 57], 'Bm7b5', half).ok).toBe(true); // D E F A: b3 11 b5 b7
    expect(ok([50, 53, 57, 61], 'Bm7b5', half).ok).toBe(false); // D F A C#: the 9, never here
    expect(ok([53, 57, 60, 64], 'Dm7', half).ok).toBe(ok([53, 57, 60, 64], 'Dm7', plain).ok); // other kinds as All
  });

  it('the root, per kind: diminished takes its four tones, any inversion', () => {
    const s = rootless({ kinds: { dim: { R: 'must', 5: 'must', 9: 'never' } } });
    expect(ok([48, 51, 54, 57], 'Cdim7', s).ok).toBe(true); // C Eb Gb A: the bottom rule reads any tone as a 3rd or 7th
    expect(ok([51, 54, 57, 60], 'Cdim7', s).ok).toBe(true);
    expect(ok([53, 57, 60, 64], 'Dm7', s).ok).toBe(true);
  });

  it('One of each: no b9 beside the 9', () => {
    expect(ok([58, 61, 62, 64], 'C7', rootless({ oneEach: false, dominants: 'free' })).ok).toBe(true); // Bb Db D E
    expect(ok([58, 61, 62, 64], 'C7', rootless({ dominants: 'free' })).ok).toBe(false);
  });

  it('a kind keeps only what differs, and can\'t ask for more Musts than notes', () => {
    const s = cleanSpec({ ...rootless(), kinds: { minor: { 3: 'must', 13: 'written' }, major: { 9: 'must' } } });
    expect(s.kinds).toEqual({ minor: { 13: 'written' } });
    const crowded = rootless({ kinds: { minor: { 5: 'must', 13: 'must' } } });
    expect(specConflict(crowded)).toMatch(/on minor 7th chords 5 tones are Must/);
    const settled = settle(crowded, 'tone'); // the notes rise to hold them
    expect([settled.spec.notes, settled.blocked]).toEqual([5, null]);
    expect(describeSpec(rootless({ kinds: { half: { 11: 'must' } } }))).toMatch(/on half-diminished chords: 11th must/);
  });
});

suite('stacks, guide tones, sus, as built', () => {
  const fourths = (over: Partial<VoicingSpec> = {}) => spec({ notes: 3, root: 'any', tones: { 3: 'may', 5: 'may', 7: 'may', 9: 'may', 11: 'may', 13: 'may' }, stacks: [[5, 5], [5, 4]], maxSpan: 11, forms: 'built', noTopHalf: false, dominants: 'free', ...over });

  it('a stack is exact: its intervals, note for note, and Neighbours steps aside', () => {
    const s = fourths();
    expect(ok([50, 55, 60], 'Dm7', s).ok).toBe(true); // D G C: P4 P4
    expect(ok([52, 57, 61], 'A7', fourths({ dominants: 'free', root: 'any' })).ok).toBe(true); // E A C#: P4 M3
    expect(ok([50, 55, 58], 'Gm7', s).ok).toBe(false); // D G Bb: P4 m3
    expect(spacingFault(s, ch('Dm7'), [50, 53, 57])).toMatch(/aren't one of your stacks/); // D F A: thirds
    expect(widthBounds(s)).toEqual({ lo: 9, hi: 10 });
  });

  it('stacks set the note count; a new count drops the ones that no longer fit', () => {
    const s = spec({ stacks: [] });
    const added = settle({ ...s, stacks: [[5, 5, 5, 4]] }, 'stacks');
    expect([added.spec.notes, added.note]).toEqual([5, 'Notes: 5, as the stacks have']);
    const fewer = settle({ ...added.spec, notes: 4 }, 'notes');
    expect([fewer.spec.stacks, fewer.note]).toEqual([[], 'Stacks: off (they had another number of notes)']);
    expect(specConflict({ ...s, stacks: [[5, 5]] })).toMatch(/has 3 notes, but the voicing has 4/);
  });

  it('guide tones at least: one on most chords, both on dominants, none on a minor 7th (per kind)', () => {
    const s = fourths({ guides: 1, kinds: { dominant: { guides: 2 }, minor: { guides: 0 } } });
    expect(ok([50, 55, 60], 'Cmaj7', s).ok).toBe(false); // D G C: no 3rd or 7th
    expect(ok([50, 55, 60], 'Dm7', s).ok).toBe(true); // D G C on Dm7: modal, fine
    expect(chordTable(s, ch('G7')).fallback).toBe(true); // no 4ths stack holds G7's tritone: close position
    expect(describeSpec(s)).toMatch(/at least one guide tone.*on dominant chords: both guide tones/);
    expect(specConflict(spec({ guides: 2, tones: { ...defaultSpec('t').tones, 3: 'never' } }))).toMatch(/guide tone/);
  });

  it('a written colour the stacks can\'t hold gives way, before close position does', () => {
    const s = fourths({ guides: 1, stacks: [[6, 5]], kinds: { dominant: { guides: 2 } } });
    const t = chordTable(s, ch('C7b9'));
    expect(t.fallback).toBe(false); // Bb E A: no b9 stacks in a tritone and a 4th
    expect(t.shapes.some((sh) => sh.rels.join() === '10,4,9')).toBe(true);
  });

  it('nothing stacks: five notes and up fall back to the root under a rootless voicing', () => {
    const t = chordTable(spec({ hands: 2, notes: 5, stacks: [[1, 1, 1, 1]], lhNotes: 0, maxSpan: 28 }), ch('Cmaj7'));
    expect(t.fallback).toBe(true);
    expect(t.shapes.every((sh) => sh.rels.length === 5 && sh.rels[0] === 0)).toBe(true);
  });

  it('May go sus: a plain dominant takes the 4th for the 3rd, never first', () => {
    const s = spec({ hands: 2, notes: 4, root: 'any', tones: { 3: 'may', 5: 'may', 7: 'may', 9: 'may', 11: 'may', 13: 'may' }, stacks: [[5, 5, 4]], lhNotes: 0, maxSpan: 17, forms: 'built', dominants: 'free', guides: 1, kinds: { dominant: { guides: 2 } } });
    expect(ok([48, 53, 58, 62], 'C7', s).ok).toBe(false); // C F Bb D: sus
    expect(ok([48, 53, 58, 62], 'C7', { ...s, sus: true }).ok).toBe(true);
    expect(ok([48, 53, 58, 62], 'C7b9', { ...s, sus: true }).ok).toBe(false); // only plain dominants
    expect(chordTable({ ...s, sus: true }, ch('C7')).shapes.filter((sh) => sh.rels.includes(5)).every((sh) => !sh.primary)).toBe(true);
  });

  it('As built: no voicing turned, no form asked for', () => {
    const s = spec({ forms: 'built' });
    expect(ok([48, 52, 53, 57], 'Dm7', s).ok).toBe(true); // C E F A: a B form, as built
    expect(specDrill(s).maxSpan).toBe(s.maxSpan);
  });
});

suite('a stack, checked before it\'s added', () => {
  const two = (over: Partial<VoicingSpec> = {}) => spec({ hands: 2, notes: 5, root: 'any', tones: { 3: 'may', 5: 'may', 7: 'may', 9: 'may', 11: 'may', 13: 'may' }, stacks: [[5, 5, 5, 4]], lhNotes: 2, handGap: 6, maxSpan: 22, noTopHalf: false, forms: 'built', ...over });

  it('fits: its span, nothing moved', () => {
    expect(stackCheck(two(), [6, 5, 5, 5])).toEqual({ span: 21, blocked: null, warn: [], note: null });
  });
  it('wider than the width: adding it widens the width, and says so first', () => {
    const c = stackCheck(two(), [5, 5, 5, 9]);
    expect([c.span, c.blocked, c.note]).toEqual([24, null, 'Width: at most 24, to hold every stack']);
    expect(settle({ ...two(), stacks: [[5, 5, 5, 4], [5, 5, 5, 9]] }, 'stacks').spec.maxSpan).toBe(24);
  });
  it('can\'t: past a hand\'s reach, the hands too far apart, Avoid, the wrong note count, already there', () => {
    expect(stackCheck(two(), [5, 5, 11, 11]).blocked).toMatch(/right hand \(its 3 notes\) would span 22/);
    expect(stackCheck(two(), [5, 7, 5, 4]).blocked).toMatch(/hands would be 7 apart .*at most 6/);
    expect(stackCheck(two({ lhNotes: 0 }), [5, 12, 12, 5]).blocked).toMatch(/no split leaves each hand within a 10th/);
    expect(stackCheck(two({ noTopHalf: true }), [5, 5, 5, 1]).blocked).toMatch(/half step on top/);
    expect(stackCheck(two({ noMinor9: true }), [7, 6, 5, 4]).blocked).toMatch(/minor 9th/);
    expect(stackCheck(two(), [5, 5, 4]).blocked).toMatch(/other stacks have 5 notes; this one has 4/);
    expect(stackCheck(two(), [5, 5, 5, 4]).blocked).toMatch(/already/);
    expect(stackCheck(spec({ notes: 3, stacks: [] }), [11, 11]).blocked).toMatch(/one hand reach at most 16/);
  });
  it('one hand: wider than your hand span adds, with a warning', () => {
    const c = stackCheck(spec({ notes: 3, stacks: [], maxSpan: 16 }), [7, 8], 14);
    expect([c.blocked, c.warn]).toEqual([null, ['wider than your hand span (14): never suggested or accepted']]);
  });
});

suite('bottom and top note, per kind of chord', () => {
  const six = (over: Partial<VoicingSpec> = {}) => spec({ hands: 2, notes: 6, root: 'bottom', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, lhNotes: 2, handGap: 7, maxSpan: 30, forms: 'built', dominants: 'free', ...over });
  const noB13 = six({ kinds: { half: { top: ['3', '5', '7', '9', '11'] } } });

  it('no ♭13 on top of a half-diminished chord; the 13 on top of C13 still fine', () => {
    expect(ok([47, 57, 62, 64, 65, 67], 'Bm7b5', six()).ok).toBe(true); // B A | D E F G: G on top
    expect(ok([47, 57, 62, 64, 65, 67], 'Bm7b5', noB13).ok).toBe(false);
    expect(specDrill(noB13).whyNot!([47, 57, 62, 64, 65, 67], ch('Bm7b5'))).toMatch(/the top note must be/);
    expect(ok([47, 57, 64, 65, 67, 74], 'Bm7b5', noB13).ok).toBe(true); // B A | E F G D
    expect(ok([48, 58, 62, 64, 67, 69], 'C13', noB13).ok).toBe(true); // C Bb | D E G A: the 13 on top
  });

  it('a kind keeps its own list only where it differs; a tone it never plays leaves its list', () => {
    expect(cleanSpec({ ...six({ top: ['3'] }), kinds: { major: { top: ['3'] } } }).kinds).toEqual({});
    expect(cleanSpec({ ...six(), kinds: { major: { top: [] } } }).kinds).toEqual({}); // [] is any, as All
    const t = settle(six({ kinds: { half: { 13: 'never', top: ['11', '13'] } } }), 'tone');
    expect([t.spec.kinds.half?.top, t.note]).toEqual([['11'], 'Top note on half-diminished chords: not the 13th (Never there)']);
    expect(describeSpec(noB13)).toMatch(/on half-diminished chords: top note 3rd or 5th or 7th or 9th or 11th/);
  });
});

suite('spacings (drops) and tones never together', () => {
  it('reads a voicing\'s spacing back', () => {
    expect(dropsOf([60, 64, 67, 71])).toEqual(['close']);
    expect(dropsOf([55, 60, 64, 71])).toEqual(['drop2']); // G C E B
    expect(dropsOf([52, 60, 67, 71])).toEqual(['drop3']); // E C G B
    expect(dropsOf([48, 55, 64, 71])).toEqual(['drop24']); // C G E B
    expect(dropsOf([48, 60, 64, 79])).toEqual([]);
  });
  it('a drop 2 spec plays and accepts only drop 2', () => {
    const s = spec({ hands: 2, notes: 4, root: 'any', drops: ['drop2'], maxSpan: 20, forms: 'built' });
    const up = (rels: number[], gaps: number[] = []) => rels.reduce<number[]>((p, r, i) => (i ? [...p, p[i - 1] + 1 + ((r - rels[i - 1] - 1 + 24) % 12) + 12 * (gaps[i - 1] ?? 0)] : [r]), []);
    const shapes = chordTable(s, ch('Cmaj7')).shapes;
    expect(shapes.length).toBeGreaterThan(0);
    for (const sh of shapes) expect(dropsOf(up(sh.rels, sh.gaps))).toContain('drop2');
    expect(spacingFault(s, ch('Cmaj7'), [55, 60, 64, 71])).toBeNull();
    expect(spacingFault(s, ch('Cmaj7'), [60, 64, 67, 71])).toMatch(/drop 2/);
  });
  it('a drop needs its notes and more than an octave: settle makes room, or says why not', () => {
    const s = spec({ notes: 3, hands: 2, maxSpan: 12 });
    const t = settle({ ...s, drops: ['drop3'] }, 'drops');
    expect(t.spec.notes).toBe(4);
    expect(t.spec.maxSpan).toBeGreaterThanOrEqual(13);
    expect(t.blocked).toBeNull();
    expect(t.spec.forms).toBe('built');
    expect(specConflict({ ...spec({ notes: 3, hands: 2 }), drops: ['drop24'] })).toMatch(/4 notes/);
    // fewer notes later: the drops that can't be had go
    expect(settle({ ...t.spec, notes: 3 }, 'notes').spec.drops).toEqual([]);
  });
  it('a pair never together: no voicing holds both, per kind where set', () => {
    const s = spec({ hands: 2, notes: 4, root: 'any', maxSpan: 20, apart: ['R-9'] });
    const has = (sym: string, a: number, b: number) => chordTable(s, ch(sym)).shapes.some((sh) => sh.rels.some((r) => r % 12 === a) && sh.rels.some((r) => r % 12 === b));
    expect(has('Cmaj9', 0, 2)).toBe(false);
    const k = cleanSpec({ ...s, kinds: { minor: { apart: [] } } });
    expect(apartOf(k, 'minor')).toEqual([]);
    expect(apartOf(k, 'major')).toEqual(['R-9']);
    expect(describeSpec(s)).toMatch(/never root with 9/);
  });
});

suite('stacks per kind of chord', () => {
  // Kenny Barron: 5ths a half step apart on minor chords, a whole step on major, none on dominants
  const barron = spec({
    hands: 2, notes: 6, root: 'bottom', tones: { 3: 'must', 5: 'must', 7: 'must', 9: 'must', 11: 'must', 13: 'never' }, maxSpan: 32, lhNotes: 3, handGap: 9,
    stacks: [[7, 7, 1, 7, 7]], forms: 'built', noTopHalf: false, noMinor9: false, dominants: 'free',
    kinds: { major: { stacks: [[7, 7, 2, 7, 7]] }, dominant: { 5: 'may', 11: 'may', 13: 'may', stacks: [] } },
  });
  const shapes = (sym: string) => chordTable(barron, ch(sym)).shapes.map((sh) => sh.rels.join(' '));
  it('each kind stacks its own way', () => {
    expect(shapes('Dm7')).toEqual(['0 7 2 3 10 5']); // D A E | F C G
    expect(shapes('Cmaj7')).toEqual(['0 7 2 4 11 6']); // C G D | E B F#
    expect(shapes('G7').length).toBeGreaterThan(1); // Neighbours decides
    expect(chordTable(barron, ch('G7')).fallback).toBe(false);
    expect(stacksOf(barron, 'minor')).toEqual([[7, 7, 1, 7, 7]]);
    expect(stacksOf(barron, 'dominant')).toEqual([]);
    expect(allStacks(barron)).toHaveLength(2);
  });
  it('a kind\'s stacks are graded as its own', () => {
    expect(spacingFault(barron, ch('Cmaj7'), [48, 55, 62, 64, 71, 78])).toBeNull();
    expect(spacingFault(barron, ch('Cmaj7'), [48, 55, 62, 63, 70, 77])).toMatch(/stacks/);
  });
  it('the note count holds every kind\'s stacks; a new count drops them all', () => {
    expect(specConflict(cleanSpec({ ...barron, kinds: { major: { stacks: [[7, 7, 2, 7]] } } }))).toMatch(/has 5 notes/);
    const fewer = settle({ ...barron, notes: 5 }, 'notes').spec;
    expect(allStacks(fewer)).toEqual([]);
    expect(describeSpec(barron)).toMatch(/on major chords: stacked P5 P5 M2 P5 P5/);
  });
});

suite('right-hand stacks and a preferred bottom note (Mu)', () => {
  const C = (sym: string) => parseChord(sym);
  const M = (...names: string[]) => names.map((n) => { const m = /^([A-G][b#]?)(\d)$/.exec(n)!; return 12 * (+m[2] + 1) + parseChord(m[1]).root.pc; });
  it('a right-hand stack leaves the left hand and the gap free', async () => {
    const { cleanSpec, spacingFault } = await import('./customVoicings');
    const s = cleanSpec({ id: 'x', hands: 2, notes: 4, root: 'in', lhNotes: 1, handGap: 14, maxSpan: 28, stackHand: 'rh', stacks: [[5, 5]] });
    expect(spacingFault(s, C('Cmaj7'), M('E3', 'D4', 'G4', 'C5'))).toBeNull(); // E | D G C
    expect(spacingFault(s, C('Dm7'), M('F3', 'E4', 'A4', 'D5'))).toBeNull(); // F | E A D: another gap, the same stack
    expect(spacingFault(s, C('Cmaj7'), M('C3', 'D4', 'E4', 'G4'))).toMatch(/right hand's intervals/);
    // the whole voicing's stack would fix the gap too
    const whole = cleanSpec({ ...s, stackHand: 'all', stacks: [[10, 5, 5]] });
    expect(spacingFault(whole, C('Dm7'), M('F3', 'E4', 'A4', 'D5'))).toMatch(/aren't one of your stacks/);
  });
  it('needs a set split: with any split, stacks are the whole voicing\'s', async () => {
    const { cleanSpec } = await import('./customVoicings');
    expect(cleanSpec({ id: 'x', hands: 2, notes: 4, lhNotes: 0, stackHand: 'rh' }).stackHand).toBe('all');
    expect(cleanSpec({ id: 'x', hands: 1, notes: 4, stackHand: 'rh' }).stackHand).toBe('all');
  });
  it('the right hand\'s stacks fix its notes; the left hand adds to them', async () => {
    const { cleanSpec, settle, stackCheck } = await import('./customVoicings');
    const s = cleanSpec({ id: 'x', hands: 2, notes: 5, lhNotes: 2, handGap: 14, maxSpan: 28, stackHand: 'rh' });
    expect(settle({ ...s, stacks: [[5, 5]] }, 'stacks').spec.notes).toBe(5); // 2 left, 3 right
    expect(settle({ ...s, stacks: [[5, 5, 5]] }, 'stacks').spec.notes).toBe(6);
    const mu = cleanSpec({ ...s, notes: 4, lhNotes: 1, stacks: [[5, 5]] });
    expect(settle({ ...mu, lhNotes: 2 }, 'lhNotes').spec).toMatchObject({ notes: 5, lhNotes: 2, stacks: [[5, 5]] });
    expect(stackCheck(mu, [5, 5]).blocked).toMatch(/already/);
    expect(stackCheck(mu, [9, 9]).blocked).toMatch(/right hand would span 18/);
    expect(stackCheck(mu, [2, 3]).blocked).toBeNull();
  });
  it('the Mu template: the 3rd under 9 5 R in 4ths first, the root under 9 3 5 also counts', async () => {
    const { fromTemplate, specConflict, chordTable, specDrill } = await import('./customVoicings');
    const { startingVoicing } = await import('./voicings');
    const mu = fromTemplate('mu', 'mu');
    expect(specConflict(mu)).toBeNull();
    const names = (sym: string) => chordTable(mu, C(sym)).shapes.map((sh) => sh.name + (sh.primary ? '' : '~'));
    expect(names('Cmaj7')[0]).toBe('3·9·5·R');
    expect(names('Cmaj7')).toContain('R·9·3·5~');
    expect(names('Dm7')[0]).toBe('3·9·5·R');
    const d = specDrill(mu);
    expect(startingVoicing(C('Cmaj7'), d, WIDE_RANGE)).toEqual(M('E3', 'D4', 'G4', 'C5'));
    expect(d.match!(M('C3', 'D4', 'E4', 'G4'), C('Cmaj7'))).toBeTruthy(); // the root under 2 3 5
    expect(d.match!(M('E3', 'D4', 'G4', 'C5'), C('Cmaj7'))).toBeTruthy();
    expect(chordTable(mu, C('G7')).fallback).toBe(false); // no Mu on a dominant: still voiced (guide tone low)
    expect(chordTable(mu, C('Bm7b5')).fallback).toBe(false);
  });
});
