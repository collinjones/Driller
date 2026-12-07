import { describe as suite, expect, it } from 'vitest';
import { parseChord } from './chords';
import {
  allowedTones, chordTable, formOf, leftCount, otherForm, turnForm, cleanSpec, defaultSpec, describeSpec, diagnose, mustCount, settle, specConflict, widthBounds, fromTemplate, parseSpecs, putSpec, removeSpec, spacingFault, specDrill, specDrillId, specProblems,
  STEP_KINDS, TEMPLATES, type VoicingSpec,
} from './customVoicings';
import { drillRules, ruleExamples } from './voicingRules';
import { allVoicingDrills, checkVoicing, drillIdWithRoot, getVoicingDrill, isVoicingDrill, LH_RANGE, plannedVoicing, setCustomDrills, WIDE_RANGE } from './voicings';

const ch = parseChord;
const spec = (over: Partial<VoicingSpec>): VoicingSpec => cleanSpec({ ...defaultSpec('t'), ...over });
const LH = { ...LH_RANGE, reach: 14 };
const ok = (notes: number[], sym: string, s: VoicingSpec, next?: string) =>
  checkVoicing(notes, ch(sym), specDrill(s), s.hands === 2 ? WIDE_RANGE : LH, next ? ch(next) : undefined);

suite('which notes', () => {
  it('a default spec: four notes, no root, the 3rd and 7th, any spacing that keeps the rules', () => {
    const s = defaultSpec('t');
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
    const two = spec({ notes: 4, tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'never', 11: 'never', 13: 'never' } });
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
  const s = defaultSpec('t'); // 4 notes, rootless, 3rd and 7th Must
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
