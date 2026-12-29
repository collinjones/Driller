import { describe, expect, it } from 'vitest';
import { parseChartText, type Chart } from './chart';
import { ConstantTempoMap } from './tempoMap';
import { chartChanges, createVoicingGrader } from './voicingGrader';
import { approachChord, autoAltColour, reharm, splitPoint, substitute, tensionCue, tensionMatters, tensionReport, tensionSplit, type ReharmOptions } from './reharm';
import { parseChord } from './chords';
import { getVoicingDrill, LH_RANGE, startingVoicing, VOICING_DRILLS, drillRange } from './voicings';
import { mod } from './notes';

const OFF: ReharmOptions = { tension: false, approach: 'off', loop: false };
/** Each bar as "sym:beats[*]" (* = added). */
const layout = (c: Chart) => c.bars.map((b) => b.segments.map((s) => `${s.sym}:${s.beats}${s.added ? '*' : ''}`).join(' '));

describe('tension on the V', () => {
  it('splits a resolving plain dominant into 13 then alt', () => {
    const c = reharm(parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |'), { ...OFF, tension: true });
    expect(layout(c)).toEqual(['Dm7:4', 'G13:2* G7alt:2*', 'Cmaj7:4', 'Cmaj7:4']);
    expect(c.totalBeats).toBe(16);
  });
  it('splits a dominant held over two bars at the bar line', () => {
    const c = reharm(parseChartText('| Dm7 | G7 | % | Cmaj7 |'), { ...OFF, tension: true });
    expect(layout(c)).toEqual(['Dm7:4', 'G13:4*', 'G7alt:4*', 'Cmaj7:4']);
    expect(c.bars[2].repeat).toBe(false);
  });
  it('splits a two-beat dominant into single beats', () => {
    expect(layout(reharm(parseChartText('| Dm7 G7 | Cmaj7 |'), { ...OFF, tension: true }))).toEqual(['Dm7:2 G13:1* G7alt:1*', 'Cmaj7:4']);
  });
  it('splits a dominant written altered into 13, then the chord as written', () => {
    expect(layout(reharm(parseChartText('| Bm7b5 | E7#9 | Am7 | Am7 |'), { ...OFF, tension: true }))).toEqual(['Bm7b5:4', 'E13:2* E7#9:2*', 'Am7:4', 'Am7:4']);
    expect(tensionSplit('G7b9b13', parseChartText('| Cm7 |').segments[0].chord)).toEqual(['G13', 'G7b9b13']);
    expect(tensionSplit('G7alt', parseChartText('| C |').segments[0].chord)).toEqual(['G13', 'G7alt']);
    // #5 and b5 are alterations however they're spelled
    for (const sym of ['G7#5', 'G+7', 'G7+', 'Gaug7', 'G7b5', 'G7#5#9', 'G9#5']) expect(tensionSplit(sym, parseChord('C')), sym).toEqual(['G13', sym]);
    // altered with a #11 or a natural 13 beside an altered 9 too
    for (const sym of ['G7#9#11', 'G7b9#11', 'G13b9', 'G13#9', 'G7alt#11']) expect(tensionSplit(sym, parseChord('C')), sym).toEqual(['G13', sym]);
    expect(layout(reharm(parseChartText('| Em7 | B7#9#11 | Em7 |'), { ...OFF, tension: true }))[1]).toBe('B13:2* B7#9#11:2*');
    // looping: the last bar's dominant resolves to the top
    expect(layout(reharm(parseChartText('| Em7 | B7#9 |'), { ...OFF, tension: true, loop: true }))).toEqual(['Em7:4', 'B13:2* B7#9:2*']);
  });
  it('says what to do on each half', () => {
    expect(tensionCue('G13', 'tension', 'G7alt')).toContain('G7alt next');
    expect(tensionCue('G7alt', 'tension')).toContain('b13');
    expect(tensionCue('G7', undefined)).toBeNull();
  });
  it('leaves written, unresolved and one-beat dominants alone', () => {
    expect(tensionSplit('G7#11', parseChartText('| C |').segments[0].chord)).toBeNull();
    expect(tensionSplit('G13', parseChartText('| C |').segments[0].chord)).toBeNull();
    for (const sym of ['G13#11', 'G9#11', 'G13b13']) expect(tensionSplit(sym, parseChord('C')), sym).toBeNull();
    expect(layout(reharm(parseChartText('| G7 | Am7 |'), { ...OFF, tension: true }))).toEqual(['G7:4', 'Am7:4']);
    expect(layout(reharm(parseChartText('| Dm7 Em7 F7 G7 | C |'), { ...OFF, tension: true }))).toEqual(['Dm7:1 Em7:1 F7:1 G7:1', 'C:4']);
  });
  it('a dominant at the end resolves to the top only when the chart loops', () => {
    const t = '| Cmaj7 | G7 |';
    expect(layout(reharm(parseChartText(t), { ...OFF, tension: true }))).toEqual(['Cmaj7:4', 'G7:4']);
    expect(layout(reharm(parseChartText(t), { ...OFF, tension: true, loop: true }))).toEqual(['Cmaj7:4', 'G13:2* G7alt:2*']);
  });
  it('matters only to drills with colours', () => {
    expect(tensionMatters(getVoicingDrill('lh-rootless-4'))).toBe(true);
    expect(tensionMatters(getVoicingDrill('wide-six'))).toBe(true);
    expect(tensionMatters(getVoicingDrill('lh-guide-pairs'))).toBe(false);
    expect(tensionMatters(getVoicingDrill('lh-shells-3'))).toBe(false);
  });
  it('grades the move from 13 to alt as voice leading: one or two notes', () => {
    const chart = reharm(parseChartText('| Dm7 | G7 | Cmaj7 |'), { ...OFF, tension: true });
    const map = new ConstantTempoMap(0, 60); // a beat a second
    const g = createVoicingGrader({ chart, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE });
    const play = (t: number, ns: number[]) => { const ev = ns.flatMap((n) => g.noteOn(n, t)); ns.forEach((n) => g.noteOff(n)); return ev; };
    play(0, [53, 57, 60, 64]); // F A C E
    play(4, [53, 57, 59, 64]); // G13: F A B E
    const out = [...play(6, [53, 56, 59, 63]), ...g.tick(6.5)]; // G7alt: F Ab B Eb: A and E move down a half step
    const ev = out.find((e) => e.kind === 'voicing' && e.change.seg.sym === 'G7alt')!;
    expect(ev.kind === 'voicing' && ev.verdict).toBe('good');
    expect(ev.kind === 'voicing' && ev.move?.moved).toBe(2);
    expect(chartChanges(chart).map((c) => c.seg.sym)).toEqual(['Dm7', 'G13', 'G7alt', 'Cmaj7']);
  });
});

describe('13 → alt options', () => {
  const T = { ...OFF, tension: true };
  it('names the altered half by the colour picked', () => {
    const at = (alt: ReharmOptions['alt']) => layout(reharm(parseChartText('| Dm7 | G7 | Cm7 |'), { ...T, alt }))[1];
    expect(at('b9b13')).toBe('G13:2* G7b9b13:2*');
    expect(at('s9b13')).toBe('G13:2* G7#9b13:2*');
    expect(at('b9')).toBe('G13:2* G13b9:2*');
    expect(at('s5')).toBe('G13:2* G9#5:2*');
    // a dominant written altered keeps its own colours
    expect(layout(reharm(parseChartText('| Em7 | B7#9 | Em7 |'), { ...T, alt: 'b9' }))[1]).toBe('B13:2* B7#9:2*');
  });
  it('Auto picks the colour from where the dominant goes', () => {
    const at = (chart: string, which?: 'all') => layout(reharm(parseChartText(chart), { ...T, alt: 'auto', ...(which && { which }) }))[1];
    expect(at('| Dm7 | G7 | Cm7 |')).toBe('G13:2* G7b9b13:2*'); // into minor
    expect(at('| Dm7 | G7 | Cmaj7 |')).toBe('G13:2* G7#9b13:2*'); // into major
    expect(at('| Am7 | D7 | G7 |')).toBe('D13:2* D13b9:2*'); // into another dominant
    expect(autoAltColour()).toBe('alt'); // nowhere to go
    expect(at('| Dm7 | G7 | Am7 |', 'all')).toBe('G13:2* G7b9b13:2*');
  });
  it('Override lets the picked colour replace what a dominant is written with', () => {
    const at = (chart: string, alt: ReharmOptions['alt'], override?: boolean) => layout(reharm(parseChartText(chart), { ...T, alt, override }))[1];
    expect(at('| Em7 | B7#9 | Em7 |', 's5')).toBe('B13:2* B7#9:2*'); // off: kept as written
    expect(at('| Em7 | B7#9 | Em7 |', 's5', true)).toBe('B13:2* B9#5:2*');
    expect(at('| Dm7 | G13 | Cm7 |', 'auto', true)).toBe('G13:2* G7b9b13:2*'); // natural colours, replaced
    expect(at('| Dm7 | G7alt | Cmaj7 |', 'b9', true)).toBe('G13:2* G13b9:2*');
    expect(at('| Dm7 | G7sus | Cmaj7 |', 'b9', true)).toBe('G7sus:4'); // sus and slash chords still left alone
  });
  it('puts the split halfway, or on the last two beats or the last beat', () => {
    expect([2, 3, 4, 8].map((b) => splitPoint(b, 'half'))).toEqual([1, 2, 2, 4]);
    expect([2, 3, 4, 8].map((b) => splitPoint(b, 'last2'))).toEqual([1, 1, 2, 6]);
    expect([2, 3, 4, 8].map((b) => splitPoint(b, 'last'))).toEqual([1, 2, 3, 7]);
    expect(layout(reharm(parseChartText('| Dm7 | G7 | Cmaj7 |'), { ...T, at: 'last' }))[1]).toBe('G13:3* G7alt:1*');
  });
  it('alters the whole dominant when asked, from its first beat, a one-beat one too', () => {
    const W = { ...T, at: 'whole' as const };
    expect(splitPoint(4, 'whole')).toBe(0);
    expect(layout(reharm(parseChartText('| Dm7 | G7 | Cmaj7 |'), W))).toEqual(['Dm7:4', 'G7alt:4*', 'Cmaj7:4']);
    expect(layout(reharm(parseChartText('| Dm7 / / G7 | Cmaj7 |'), W))[0]).toBe('Dm7:3 G7alt:1*');
    expect(layout(reharm(parseChartText('| Bm7b5 | E7#9 | Am7 |'), W))[1]).toBe('E7#9:4'); // altered already
    expect(layout(reharm(parseChartText('| Bm7b5 | E7#9 | Am7 |'), { ...W, override: true }))[1]).toBe('E7alt:4*');
    expect(layout(reharm(parseChartText('| G7 | Db7 | Cmaj7 |'), { ...W, which: 'role' }))[1]).toBe('Db7#11:4*');
    const [g, e] = tensionReport(parseChartText('| G7 | Cmaj7 | E7#9 | Am7 |'), { at: 'whole', loop: false });
    expect(g).toMatchObject({ why: 'split', whole: 'G7alt' });
    expect(g.halves).toBeUndefined();
    expect(e.why).toBe('altered');
  });
  it('splits every dominant when asked, not only those that resolve', () => {
    const blues = '| C7 | F7 | C7 | C7 |';
    expect(layout(reharm(parseChartText(blues), T))).toEqual(['C7:4', 'F7:4', 'C7:4', 'C7:4'].map((x, i) => (i === 0 ? 'C13:2* C7alt:2*' : x)));
    expect(layout(reharm(parseChartText(blues), { ...T, which: 'all' }))).toEqual(['C13:2* C7alt:2*', 'F13:2* F7alt:2*', 'C13:4*', 'C7alt:4*']);
  });
  it('by role: a V going down a 5th or after its ii splits, any other turns lydian', () => {
    const R: ReharmOptions = { ...T, which: 'role' };
    expect(layout(reharm(parseChartText('| Fm7 | Bb7 | Am7b5 | Db7 | Cmaj7 |'), R))).toEqual(['Fm7:4', 'Bb13:2* Bb7alt:2*', 'Am7b5:4', 'Db7#11:4*', 'Cmaj7:4']);
    expect(layout(reharm(parseChartText('| C7 | F7 | C7 | C7 |'), R))).toEqual(['C13:2* C7alt:2*', 'F7#11:4*', 'C7:4', 'C7:4']); // the last has nowhere to go
    expect(layout(reharm(parseChartText('| G7 | Cmaj7 | Dm7 |'), { ...R, loop: true }))[0]).toBe('G13:2* G7alt:2*'); // its ii is round the corner
    expect(tensionReport(parseChartText('| Db7 | C | F13 | C |'), { which: 'role', loop: false })).toMatchObject([{ why: 'lydian', whole: 'Db7#11' }, { why: 'written' }]);
  });
  it('reports every dominant and why it was or wasn’t split', () => {
    const r = tensionReport(parseChartText('| Dm7 G7 | Cmaj7 | A7 | Bb7sus | G7/B | E7#9 | Am7 | G13 | C7 |'), { loop: false });
    expect(r.map((n) => `${n.bar}:${n.sym}:${n.why}`)).toEqual([
      '0:G7:split', '2:A7:noResolve', '3:Bb7sus:sus', '4:G7/B:slash', '5:E7#9:split', '7:G13:written', '8:C7:end',
    ]);
    expect(r[0]).toMatchObject({ halves: ['G13', 'G7alt'], lengths: [1, 1], next: 'Cmaj7' });
    expect(tensionReport(parseChartText('| Dm7 G7 C7 F7 |'), { loop: false }).map((n) => n.why)).toEqual(['short', 'short', 'end']);
  });
  it('says what moves on the altered half, from its symbol', () => {
    expect(tensionCue('G13', 'tension', 'G13b9')).toContain('the 9 down to b9, the 13 stays');
    expect(tensionCue('G13b9', 'tension')).toContain('the 9 down to b9');
    expect(tensionCue('E7#9', 'tension')).toContain('the 9 up to #9');
    expect(tensionCue('G9#5', 'tension')).toContain('the 13 down to b13, the 9 stays');
    expect(tensionCue('G7#9b13', 'tension')).toContain('the 9 up to #9, the 13 down to b13');
    expect(tensionCue('G7#9#11', 'tension')).toContain('the 9 up to #9, add the #11');
  });
});

describe('written colours are played', () => {
  it('every drill with colours puts the #9 in a 7#9, the b9 and 13 in a 13b9 (as many as it has room for)', () => {
    for (const [sym, next, want] of [['B7#9', 'Em7', [3]], ['Bb7#9', 'Ebmaj7', [3]], ['G13b9', 'Cmaj7', [1, 9]], ['G7#9b13', 'Cm7', [3, 8]], ['G7#9#11', 'Cmaj7', [3, 6]]] as const) {
      const c = parseChord(sym), n = parseChord(next);
      for (const d of Object.values(VOICING_DRILLS)) {
        if (!tensionMatters(d) || d.walk || d.id === 'lh-bite') continue; // (a walk plays its shapes in order, colours or not; Monk's three notes are three fixed ones)
        const v = startingVoicing(c, d, drillRange(d, LH_RANGE), n)!;
        const rels = v.map((m) => mod(m - c.root.pc, 12));
        // every written colour the style has room for (three notes in 4ths hold one besides the tritone)
        for (const r of d.required(c, n).filter((x) => (want as readonly number[]).includes(x))) expect(rels, `${d.id} ${sym}`).toContain(r);
        expect(rels.some((r) => (want as readonly number[]).includes(r)), `${d.id} ${sym}`).toBe(true);
      }
    }
  });
});

describe('a written 9 is played', () => {
  it('reads m9, maj9, 6/9, 11 and add9 as asking for the 9 (and the 11); a G9 stays a plain dominant', () => {
    const f = (sym: string) => parseChord(sym).flags;
    for (const sym of ['Am9', 'A-9', 'Am7(9)', 'Am(add9)', 'Cmaj9', 'C69', 'Cadd9', 'Dm11']) expect(f(sym).n9, sym).toBe(true);
    for (const sym of ['Am7', 'Cmaj7', 'Am7b5', 'G9', 'G13']) expect(f(sym).n9, sym).toBe(false);
    expect(f('Dm11').n11).toBe(true);
    expect(parseChord('Am(add9)').type).toBe('m7'); // not A major
    expect(parseChord('Cadd9').type).toBe('6');
    expect(tensionSplit('G9', parseChord('C'))).toEqual(['G13', 'G7alt']);
  });
  it('every drill with colours voices a written 11, #11 or 13: Am11, Cmaj7#11, Am13', () => {
    for (const [sym, want] of [['Am11', 5], ['Cmaj7#11', 6], ['Am13', 9]] as const) {
      const c = parseChord(sym);
      for (const d of Object.values(VOICING_DRILLS)) {
        if (!tensionMatters(d) || d.walk || d.id === 'lh-bite') continue; // (a walk plays its shapes in order, colours or not; Monk's three notes are three fixed ones)
        const v = startingVoicing(c, d, drillRange(d, LH_RANGE))!;
        expect(v.map((m) => mod(m - c.root.pc, 12)), `${d.id} ${sym}`).toContain(want);
      }
    }
    // rootless A/B: the 11 in the 5th's place, the A shape C D G B
    expect(getVoicingDrill('lh-rootless-4').shapes!(parseChord('Am11')).map((sh) => sh.rels.join())).toEqual(['3,5,10,2', '10,2,3,5']);
  });
  it('every drill with colours voices the 9 in Am9 and Cmaj9', () => {
    for (const sym of ['Am9', 'Cmaj9', 'Ebm9']) {
      const c = parseChord(sym);
      for (const d of Object.values(VOICING_DRILLS)) {
        if (!tensionMatters(d) || d.walk || d.id === 'lh-bite') continue; // (a walk plays its shapes in order, colours or not; Monk's three notes are three fixed ones)
        const v = startingVoicing(c, d, drillRange(d, LH_RANGE))!;
        expect(v.map((m) => mod(m - c.root.pc, 12)), `${d.id} ${sym}`).toContain(2);
      }
    }
  });
});

describe('approach chords', () => {
  it('names the chord a half step above, below, or the dominant', () => {
    expect(approachChord('Dm7', 'Cmaj7', 'above')).toBe('Ebm7');
    expect(approachChord('Dm7', 'Cmaj7', 'below')).toBe('C#m7');
    expect(approachChord('Dm7', 'Cmaj7', 'dominant')).toBe('A7');
    expect(approachChord('Cmaj7', 'G7', 'dominant')).toBeNull(); // already its V
    expect(approachChord('Cmaj7', 'Db7', 'above')).toBeNull(); // already a half step above
  });
  it('chromatic: a half step away, on the side the bass comes from', () => {
    expect(approachChord('Dm7', 'Cmaj7', 'chromatic')).toBe('C#m7'); // rising: from below
    expect(approachChord('Dm7', 'Fmaj7', 'chromatic')).toBe('Ebm7'); // falling: from above
    expect(approachChord('Cmaj7', 'G7', 'chromatic')).toBe('Bmaj7'); // up a 4th: from below
    expect(approachChord('Cmaj7', 'F#7', 'chromatic')).toBe('Dbmaj7'); // a tritone: from above
    expect(approachChord('Cmaj7', 'Db7', 'chromatic')).toBeNull(); // already a half step away
    expect(approachChord('Cmaj7', 'B7', 'chromatic')).toBeNull();
  });
  it('takes the last beat before each new chord', () => {
    const c = reharm(parseChartText('| Cmaj7 | Dm7 | G7 | Cmaj7 |'), { ...OFF, approach: 'above' });
    expect(layout(c)).toEqual(['Cmaj7:3 Ebm7:1*', 'Dm7:3 Ab7:1*', 'G7:3 Dbmaj7:1*', 'Cmaj7:4']);
  });
  it('skips chords too short to give up a beat, and approaches the top when looping', () => {
    const c = reharm(parseChartText('| Dm7 G7 | Cmaj7 |'), { ...OFF, approach: 'below', loop: true });
    expect(layout(c)).toEqual(['Dm7:1 F#7:1* G7:1 Bmaj7:1*', 'Cmaj7:3 C#m7:1*']);
  });
  it('with tension on, leaves the split dominant whole', () => {
    const c = reharm(parseChartText('| Dm7 | G7 | Cmaj7 |'), { tension: true, approach: 'above', loop: false });
    expect(layout(c)).toEqual(['Dm7:3 Ab13:1*', 'G13:2* G7alt:2*', 'Cmaj7:4']);
  });
});

describe('approach chords: diminished, common tone, mediant', () => {
  it('names the chord', () => {
    expect(approachChord('Dm7', 'Cmaj7', 'diminished')).toBe('C#dim7'); // passing: C C# D
    expect(approachChord('Cmaj7', 'G7', 'diminished')).toBe('Bdim7');
    expect(approachChord('Cmaj7', 'Dm7', 'commonTone')).toBe('Cdim7');
    expect(approachChord('Bbmaj7', 'F7', 'commonTone')).toBe('Bbdim7');
    expect(approachChord('Dm7', 'Cmaj7', 'commonTone')).toBeNull(); // a minor target: no
    expect(approachChord('Cmaj7', 'G7', 'mediant')).toBe('Abmaj7');
    expect(approachChord('Dm7', 'Cmaj7', 'mediant')).toBe('Bbm7');
    expect(approachChord('Cmaj7', 'Abmaj7', 'mediant')).toBeNull(); // already there
  });
  it('takes the last beat, as the others do', () => {
    expect(layout(reharm(parseChartText('| Cmaj7 | Dm7 |'), { ...OFF, approach: 'diminished' }))).toEqual(['Cmaj7:3 C#dim7:1*', 'Dm7:4']);
  });
});

describe('substitutions', () => {
  const sub = (chart: string, o: Partial<ReharmOptions>) => layout(reharm(parseChartText(chart), { ...OFF, ...o }));
  it('secondary dominants: a chord going down a 5th turns dominant; a ii before its V stays', () => {
    expect(sub('| Cmaj7 | Am7 | Dm7 | G7 | Cmaj7 |', { secondary: true })).toEqual(['Cmaj7:4', 'A7:4*', 'Dm7:4', 'G7:4', 'Cmaj7:4']);
    expect(sub('| Em7 | Am7 | Dm7 | G7 |', { secondary: true })).toEqual(['E7:4*', 'A7:4*', 'Dm7:4', 'G7:4']);
    expect(sub('| Bm7b5 | E7 | Am7 |', { secondary: true })).toEqual(['Bm7b5:4', 'E7:4', 'Am7:4']); // ø left alone
  });
  it('tritone: a V going down a 5th becomes the dominant a tritone away', () => {
    expect(sub('| Dm7 | G7 | Cmaj7 |', { domSub: 'tritone' })).toEqual(['Dm7:4', 'Db7:4*', 'Cmaj7:4']);
    expect(sub('| G7 | Am7 |', { domSub: 'tritone' })).toEqual(['G7:4', 'Am7:4']); // doesn't resolve
    // after secondary dominants: A7 → E♭7 → Dm7
    expect(sub('| Am7 | Dm7 | G7 | C |', { secondary: true, domSub: 'tritone' })).toEqual(['Eb7:4*', 'Dm7:4', 'Db7:4*', 'C:4']);
  });
  it('backdoor: ♭VII7 into a major chord, its ii turned iv', () => {
    expect(sub('| Dm7 | G7 | Cmaj7 |', { domSub: 'backdoor' })).toEqual(['Fm7:4*', 'Bb7:4*', 'Cmaj7:4']);
    expect(sub('| Cmaj7 | G7 | Cmaj7 |', { domSub: 'backdoor' })).toEqual(['Cmaj7:4', 'Bb7:4*', 'Cmaj7:4']);
    expect(sub('| Dm7b5 | G7 | Cm7 |', { domSub: 'backdoor' })).toEqual(['Dm7b5:4', 'G7:4', 'Cm7:4']); // into minor: no
  });
  it('minor iv: IV then iv, going home or down to iii', () => {
    expect(sub('| Fmaj7 | Cmaj7 |', { minorIv: true })).toEqual(['Fmaj7:2 Fm6:2*', 'Cmaj7:4']);
    expect(sub('| Fmaj7 | Em7 A7 |', { minorIv: true })).toEqual(['Fmaj7:2 Fm6:2*', 'Em7:2 A7:2']);
    expect(sub('| Fmaj7 | Bb7 |', { minorIv: true })).toEqual(['Fmaj7:4', 'Bb7:4']);
  });
  it('sus: the ii becomes the V\'s sus; with no ii, the V\'s first half', () => {
    expect(sub('| Dm7 | G7 | Cmaj7 |', { sus: true })).toEqual(['G7sus4:4*', 'G7:4', 'Cmaj7:4']);
    expect(sub('| Cmaj7 | G7 | Cmaj7 |', { sus: true })).toEqual(['Cmaj7:4', 'G7sus4:2* G7:2', 'Cmaj7:4']);
    expect(sub('| Cmaj7 | G7 | % | Cmaj7 |', { sus: true })).toEqual(['Cmaj7:4', 'G7sus4:4*', 'G7:4', 'Cmaj7:4']);
    // then 13 → alt splits what's left of the V
    expect(sub('| Dm7 | G7 | Cmaj7 |', { sus: true, tension: true })).toEqual(['G7sus4:4*', 'G13:2* G7alt:2*', 'Cmaj7:4']);
    expect(sub('| Dm7 | G7 | Cmaj7 |', { sus: true, domSub: 'tritone' })).toEqual(['Dm7:4', 'Db7:4*', 'Cmaj7:4']); // a subbed V has no sus
  });
  it('13 → alt and approach chords work on the substituted chart', () => {
    expect(sub('| Dm7 | G7 | Cmaj7 |', { domSub: 'tritone', tension: true })).toEqual(['Dm7:4', 'Db13:2* Db7alt:2*', 'Cmaj7:4']);
    expect(sub('| Cmaj7 | Am7 | Dm7 |', { secondary: true, approach: 'above' })).toEqual(['Cmaj7:3 Bb7:1*', 'A7:3* Ebm7:1*', 'Dm7:4']) // the approach leads into the A7 now there;
    const r = tensionReport(parseChartText('| Dm7 | G7 | Cmaj7 |'), { loop: false, domSub: 'tritone' });
    expect(r.map((n) => `${n.sym}:${n.why}`)).toEqual(['Db7:split']);
  });
  it('keeps every bar its length', () => {
    const c = substitute(parseChartText('| Am7 D7 | Dm7 | G7 | Fmaj7 | Cmaj7 |'), { secondary: true, domSub: 'backdoor', minorIv: true, sus: true, loop: true });
    expect(c.bars.map((b) => b.beats)).toEqual([4, 4, 4, 4, 4]);
    expect(c.totalBeats).toBe(20);
  });
});
