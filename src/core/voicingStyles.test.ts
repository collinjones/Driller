import { describe as suite, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { getScale, recommendScale } from './scales';
import { ConstantTempoMap } from './tempoMap';
import { createVoicingGrader, type VoicingEvent } from './voicingGrader';
import {
  candidateVoicings, checkVoicing, drillRange, hintWindow, getVoicingDrill, lookahead, LH_RANGE, LH_RANGE_PRESETS, movement, plannedVoicing, roughness,
  drillIdWithRoot, shapeSpan, shapesInReach, smoothest, soundCost, startingVoicing, VOICING_DRILLS, voicingSize, WIDE_RANGE,
} from './voicings';
import { bossaShapes, chordScale, colourFit, drop2Shapes, stackShapes, QUARTAL_3, shellFourthsShapes, sixShapes, SO_WHAT, spreadShapes, upperShapes, upperTriad } from './voicingShapes';

const ch = parseChord;
const drill = getVoicingDrill;
const rels = (v: number[], root: number) => v.map((m) => (((m - root) % 12) + 12) % 12);
const SYMS = ['Cmaj7', 'C6', 'Cm7', 'Cm6', 'CmMaj7', 'Cm7b5', 'Cdim7', 'C+', 'C7#5', 'C7', 'C9', 'C13', 'C7b9', 'C7#9', 'C7#11', 'C7b13', 'C7alt', 'C7sus4', 'C7b9b13', 'C'];

suite('every style covers every chord', () => {
  for (const d of Object.values(VOICING_DRILLS)) {
    it(`${d.id}: suggests valid, in-range voicings over every chord quality`, () => {
      const range = drillRange(d, LH_RANGE);
      for (const sym of SYMS) {
        const c = ch(sym);
        const vs = candidateVoicings(c, d, range);
        expect(vs.length, `${d.id} ${sym}`).toBeGreaterThan(0);
        for (const v of vs) {
          expect(v.length).toBe(voicingSize(d, c));
          expect(v[v.length - 1] - v[0]).toBeLessThanOrEqual(d.maxSpan);
          expect(checkVoicing(v, c, d, range), `${d.id} ${sym} ${v}`).toMatchObject({ ok: true, inRange: true });
        }
        // the colours every shape uses come from the chord's scale (or are chord tones)
        const scale = chordScale(c);
        const allowed = new Set([...scale.tones, ...scale.odd, c.third, c.seventh, ...c.fifths, 0]);
        if (c.dominant) [1, 3, 6, 8].forEach((r) => allowed.add(r)); // altered colours on any dominant
        if (['wide-herbie', 'lh-neo-soul', 'wide-neo-soul'].includes(d.id) && c.dominant) allowed.add(5); // the sus option (Herbie, neo-soul's 13sus)
        if (d.walk) for (const r of getScale(recommendScale(c)).rels) allowed.add(r); // the whole scale, its 4th too
        // the diminished chord between, the diminished scale's four, and Monk's half steps go outside the chord's own scale
        if (['wide-drop2-scale', 'wide-drop2-dim', 'wide-upper-thirds', 'lh-bite'].includes(d.id)) for (let r = 0; r < 12; r++) allowed.add(r);
        for (const r of [...d.required(c), ...d.colors(c)]) expect(allowed.has(r), `${d.id} ${sym} rel ${r}`).toBe(true);
      }
    });
  }
  it('left-hand styles start somewhere in every range preset', () => {
    for (const d of Object.values(VOICING_DRILLS).filter((x) => x.reach === 'left')) {
      for (const p of LH_RANGE_PRESETS) expect(startingVoicing(ch('Dm7'), d, p.range), `${d.id} ${p.id}`).not.toBeNull();
    }
  });
  it('two-hand styles use the wide range', () => {
    expect(drillRange(drill('wide-upper'), LH_RANGE)).toEqual(WIDE_RANGE);
    expect(drillRange(drill('lh-quartal'), LH_RANGE)).toEqual(LH_RANGE);
  });
});

suite('style vocabularies', () => {
  it('bebop shells put the root on the bottom: R 3 7 or R 7 10', () => {
    const d = drill('lh-shells-3');
    expect(checkVoicing([43 + 12, 59, 65], ch('G7'), d, LH_RANGE)).toMatchObject({ ok: true, shape: 'R·3·7' }); // G3 B3 F4
    expect(checkVoicing([55, 65, 71], ch('G7'), d, LH_RANGE)).toMatchObject({ ok: true, shape: 'R·7·10' }); // G3 F4 B4
    expect(checkVoicing([59, 65, 67], ch('G7'), d, LH_RANGE)).toMatchObject({ ok: false, badShape: true }); // root on top
  });
  it('McCoy fourths: G C F on Dm7 is a first choice, dorian 4ths without 3rd or 7th still count', () => {
    const dm = stackShapes(ch('Dm7'), QUARTAL_3);
    expect(dm).toContainEqual({ name: '4ths', rels: [5, 10, 3], primary: true }); // G C F
    expect(dm.find((s) => s.rels.join() === '7,0,5')).toMatchObject({ primary: false }); // A D G
    // no 4ths on a dominant lose the 3rd and 7th both: no C over G7 (the 11 is an avoid note)
    expect(stackShapes(ch('G7'), QUARTAL_3).some((s) => s.rels.includes(5))).toBe(false);
  });
  it('So What: D G C F A on Dm7, E A D G B on Cmaj7, a tritone and 4ths on G7', () => {
    expect(stackShapes(ch('Dm7'), SO_WHAT)).toContainEqual({ name: 'So What', rels: [0, 5, 10, 3, 7], primary: true });
    expect(stackShapes(ch('Cmaj7'), SO_WHAT)).toContainEqual({ name: 'So What', rels: [4, 9, 2, 7, 11], primary: true });
    expect(stackShapes(ch('G7'), SO_WHAT)).toContainEqual({ name: 'tritone + 4ths', rels: [10, 4, 9, 2, 7], primary: true }); // F B E A D
  });
  it('Herbie: plain dominants may go sus, written ones may not', () => {
    const d = drill('wide-herbie');
    expect(d.shapes!(ch('G7')).some((s) => s.name.endsWith('(sus)'))).toBe(true);
    expect(d.shapes!(ch('G7b9')).some((s) => s.name.endsWith('(sus)'))).toBe(false);
  });
  it('Corea: every shape mixes a 2nd and a 4th inside an octave', () => {
    for (const s of drill('lh-corea').shapes!(ch('Dm7')).filter((x) => x.name !== '')) {
      const steps = s.rels.slice(1).map((r, i) => (((r - s.rels[i]) % 12) + 12) % 12);
      expect(steps.includes(2) && (steps.includes(5) || steps.includes(6))).toBe(true);
      expect(steps.reduce((a, b) => a + b, 0)).toBeLessThan(12);
    }
  });
  it('drop 2: the second voice from the top of a close voicing drops an octave', () => {
    // close C E G B -> G C E B
    expect(drop2Shapes(ch('Cmaj7')).map((s) => s.rels.join())).toContain('7,0,4,11');
    // bossa uses rootless colour sets: E G B D close -> B E G D (drop 2) and G E B D (drop 3)
    const b = bossaShapes(ch('Cmaj7')).map((s) => `${s.name}:${s.rels.join()}`);
    expect(b).toContain('drop 2:11,4,7,2');
    expect(b).toContain('drop 3:7,4,11,2');
  });
  it('upper structures: tritone plus a triad on dominants, rootless elsewhere', () => {
    const c7 = upperShapes(ch('C7')).map((s) => s.rels.join());
    // the triad sits right on the tritone, in the inversion that starts on the first triad tone above it
    expect(c7).toEqual([
      '4,10,2,6,9', '10,4,6,9,2', // E Bb + D F# A; Bb E + F# A D
      '4,10,0,3,8', '10,4,8,0,3', // E Bb + C Eb Ab; Bb E + Ab C Eb
      '4,10,1,6,9', '10,4,6,9,1', // E Bb + Db F# A; Bb E + F# A Db
    ]);
    expect(upperShapes(ch('C7')).every((s) => s.gaps?.join() === '0,0,0,0')).toBe(true); // close: no octave gaps
    const close = drill('wide-upper');
    expect(checkVoicing([52, 58, 62, 66, 69], ch('C7'), close, WIDE_RANGE).shape).toBe('II triad'); // E Bb D F# A
    expect(checkVoicing([52, 58, 66, 69, 74], ch('C7'), close, WIDE_RANGE).ok).toBe(false); // the triad an inversion up
    expect(upperShapes(ch('C7alt')).every((s) => s.name === '♭VI triad')).toBe(true);
    expect(upperShapes(ch('C7#11')).every((s) => s.name === 'II triad')).toBe(true);
    const d = drill('wide-upper');
    expect(voicingSize(d, ch('C7'))).toBe(5);
    expect(voicingSize(d, ch('Fmaj7'))).toBe(5);
    expect(voicingSize(d, ch('C7sus4'))).toBe(5);
    expect(voicingSize(d, ch('Cm7b5'))).toBe(4);
    expect(voicingSize(d, ch('C6'))).toBe(4);
  });
  it('upper structures off the dominant: maj7, m7 and 7sus', () => {
    const d = drill('wide-upper');
    const shape = (notes: number[], sym: string) => checkVoicing(notes, ch(sym), d, WIDE_RANGE);
    // Bbmaj7: D G | F A C (the V triad in root position) and D G | A C F (right on top)
    expect(shape([50, 55, 65, 69, 72], 'Bbmaj7')).toMatchObject({ ok: true, shape: 'V triad' });
    expect(shape([50, 55, 57, 60, 65], 'Bbmaj7')).toMatchObject({ ok: true, shape: 'V triad' });
    expect(shape([50, 57, 60, 64, 67], 'Bbmaj7')).toMatchObject({ ok: true, shape: 'II triad' }); // D A | C E G, lydian
    // Bbmaj7#11: only the lydian II triad holds the #11
    expect(d.shapes!(ch('Bbmaj7#11')).every((s) => s.name === 'II triad')).toBe(true);
    // Cm7: Eb G | Bb D F; Cm13: only IV (11 13 R)
    expect(shape([51, 55, 58, 62, 65], 'Cm7')).toMatchObject({ ok: true, shape: '♭VII triad' });
    expect(d.shapes!(ch('Cm13')).every((s) => s.name === 'IV triad')).toBe(true);
    // D7sus: D A | C E G
    expect(shape([50, 57, 60, 64, 67], 'D7sus')).toMatchObject({ ok: true, shape: '♭VII triad' });
    expect(upperShapes(ch('D7susb9')).some((s) => /triad/.test(s.name))).toBe(false); // written b9: rootless
    expect(upperTriad('V triad', ch('Bbmaj7'))).toMatchObject({ sym: 'F', degree: 'V' });
    expect(upperTriad('♭VII triad', ch('D7sus'))).toMatchObject({ sym: 'C', degree: '♭VII' });
    expect(upperTriad('IV triad', ch('Dm7'))).toMatchObject({ sym: 'G', degree: 'IV' });
  });
});

suite('spreads: five and six notes', () => {
  it('five-note spreads: root and 7th (or 3rd) below, three notes above', () => {
    expect(spreadShapes(ch('Cmaj7')).map((s) => s.rels.join())).toContain('0,11,4,9,2'); // C B | E A D
    expect(spreadShapes(ch('Dm7')).map((s) => s.rels.join())).toContain('0,3,10,2,7'); // D F | C E A
    const d = drill('wide-spread');
    expect(checkVoicing([48, 59, 64, 69, 74], ch('Cmaj7'), d, WIDE_RANGE)).toMatchObject({ ok: true, inRange: true, shape: 'R·7 spread' });
    expect(checkVoicing([59, 64, 69, 74, 79], ch('Cmaj7'), d, WIDE_RANGE)).toMatchObject({ ok: false }); // no root
    for (const sym of SYMS) expect(voicingSize(d, ch(sym)), sym).toBe(5);
  });
  it('shell + 4ths: guide tones below (3·7 or 7·3), a 4ths triad above, no root', () => {
    const top = (sym: string) => shellFourthsShapes(ch(sym)).filter((s) => s.primary).map((s) => s.rels.join());
    expect(top('Dm7').sort()).toEqual(['10,3,7,0,5', '3,10,2,7,0']); // C F | A D G, F C | E A D (not F C | A D G: a 6th between the hands)
    expect(top('G7')).toEqual(expect.arrayContaining(['4,10,2,7,0', '10,4,9,2,7'])); // B F | A D G, F B | E A D
    expect(top('G7')).not.toContain('10,4,2,7,0'); // F B | A D G: a 7th between the hands
    expect(top('Cmaj7')).toEqual(['4,9,2,7,11']); // E A | D G B: the 6th below, the 7th on top
    expect(top('G7alt')).toContain('4,10,3,8,1'); // B F | Bb Eb Ab
    expect(top('Dm7b5')).toEqual(['10,3,6,0,5']); // C F | Ab D G
    expect(shellFourthsShapes(ch('Bm7b5')).map((s) => s.rels.join())).toContain('3,10,0,5,8'); // D A | B E G
    expect(drill('wide-shell-4ths').shapes!(ch('Cmaj7#11')).map((s) => s.rels.join())).toEqual(['4,9,2,6,11']); // E A | D F# B
    expect(top('G7#9b13')).toContain('4,10,3,8,1'); // a written alteration reads as altered
    expect(drill('wide-shell-4ths').shapes!(ch('G7b9')).every((s) => s.rels.includes(1))).toBe(true); // the written ♭9 is played
    const d = drill('wide-shell-4ths');
    const g13 = d.shapes!(ch('G13'));
    expect(g13.every((s) => s.rels.includes(9))).toBe(true); // the written 13 is played
    expect(g13.filter((s) => s.primary).map((s) => s.rels.join())).toEqual(['10,4,9,2,7']); // F B | E A D: B F | E A D leaves a 7th between the hands
    expect(d.shapes!(ch('G9#5')).every((s) => s.rels.includes(2) && !s.rels.includes(1))).toBe(true); // its 9 is natural
    expect(d.level).toBe('fundamentals');
    expect(checkVoicing([48, 53, 57, 62, 67], ch('Dm7'), d, WIDE_RANGE)).toMatchObject({ ok: true, inRange: true, shape: '7·3 + 4ths' });
    expect(checkVoicing([53, 60, 64, 69, 74], ch('Dm7'), d, WIDE_RANGE)).toMatchObject({ ok: true, inRange: true, shape: '3·7 + 4ths' });
    expect(checkVoicing([53, 60, 69, 74, 79], ch('Dm7'), d, WIDE_RANGE).ok).toBe(false); // F C | A D G: the hands a 6th apart
    expect(checkVoicing([50, 57, 65, 71, 76], ch('Bm7b5'), d, WIDE_RANGE).ok).toBe(false); // D A | F B E: the hands a 6th apart
    expect(checkVoicing([53, 59, 64, 69, 74], ch('G7'), d, WIDE_RANGE)).toMatchObject({ ok: true, inRange: true, shape: '7·3 + 4ths' }); // F B | E A D
    expect(checkVoicing([52, 57, 62, 67, 71], ch('Cmaj7'), d, WIDE_RANGE)).toMatchObject({ ok: true, inRange: true, shape: '3·6 + 9 5 7' });
    expect(checkVoicing([53, 60, 81, 86, 91], ch('Dm7'), d, WIDE_RANGE)).toMatchObject({ ok: false }); // the right hand an octave too high
    expect(checkVoicing([50, 53, 60, 69, 74], ch('Dm7'), d, WIDE_RANGE)).toMatchObject({ ok: false }); // a root isn't a shell + 4ths
    // fundamentals: a plain dominant stays unaltered
    expect(d.colors(ch('G7'), ch('Cmaj7')).some((r) => [1, 3, 6, 8].includes(r))).toBe(false);
  });
  it('shell + 4ths: the textbook ii–V–I, and 13 → alt a small move in every altered colour', () => {
    const d = drill('wide-shell-4ths');
    const plan = (syms: string[]) => {
      const cs = syms.map(ch);
      let prev: number[] | null = null;
      return cs.map((_, i) => (prev = plannedVoicing(prev, cs.slice(i), d, WIDE_RANGE)!));
    };
    const [ii, v, i] = plan(['Dm7', 'G7', 'Cmaj7', 'Cmaj7']);
    expect(rels(ii, 2)).toEqual([3, 10, 2, 7, 0]); // F C | E A D
    expect(rels(v, 7).slice(2)).toEqual([9, 2, 7]); // E A D held over F B
    expect(rels(i, 0)).toEqual([4, 9, 2, 7, 11]); // E A | D G B
    for (const alt of ['7alt', '7b9b13', '7#9b13', '13b9', '9#5']) {
      for (const [ii2, v2, i2] of [['F#m7', 'B', 'Em7'], ['Dm7', 'G', 'Cmaj7']]) {
        const vs = plan([ii2, v2 + '13', v2 + alt, i2]);
        expect(movement(vs[1], vs[2])!.moved, `${v2}13 → ${v2}${alt}`).toBeLessThanOrEqual(6);
      }
    }
  });
  it('six notes: Kenny Barron on minor chords, root and 5th (and 7th) below elsewhere', () => {
    expect(sixShapes(ch('Dm7'))).toContainEqual({ name: 'stacked 5ths', rels: [0, 7, 2, 3, 10, 5], primary: true });
    // Kenny Barron, and only Barron: R 5 9 | b3 b7 11 on minor, R 5 9 | 3 7 #11 on major (a written 13 aside)
    expect(sixShapes(ch('Dm7')).map((sh) => sh.rels)).toEqual([[0, 7, 2, 3, 10, 5]]);
    expect(sixShapes(ch('Cmaj7')).map((sh) => sh.rels)).toEqual([[0, 7, 2, 4, 11, 6]]);
    expect(sixShapes(ch('G7')).map((s) => s.rels.join())).toContain('0,7,10,4,9,2'); // G D F | B E A
    expect(sixShapes(ch('G7alt')).map((s) => s.rels.join())).toContain('0,10,4,8,1,3'); // G F | B Eb Ab Bb
    const d = drill('wide-six');
    expect(checkVoicing([50, 57, 64, 65, 72, 79], ch('Dm7'), d, WIDE_RANGE)).toMatchObject({ ok: true, inRange: true, shape: 'stacked 5ths' });
    expect(voicingSize(d, ch('Cmaj7'))).toBe(6);
    expect(voicingSize(d, ch('C6'))).toBe(5); // only five notes to give
    expect(voicingSize(d, ch('Cdim7'))).toBe(5);
  });
  it('spreads keep the hands close and no half step on top', () => {
    const step = (a: number, b: number) => 1 + ((((b - a - 1) % 12) + 12) % 12);
    for (const sym of [...SYMS, 'E7#9b13', 'Dm11', 'G13', 'Am6', 'Cmaj7#11']) {
      const c = ch(sym);
      for (const [f, n] of [[spreadShapes, 5], [sixShapes, 6]] as const) {
        for (const sh of f(c)) {
          if (!sh.name.includes('spread') && !sh.name.includes('stacked')) continue; // root + rootless fallbacks
          const lh = sh.name.includes('stacked') || sh.name.startsWith('R·5·7') || sh.name.startsWith('R·♭5·7') ? 3 : 2;
          expect(step(sh.rels[lh - 1], sh.rels[lh]), `${sym} ${sh.name} ${sh.rels}`).toBeLessThanOrEqual(7);
          expect(step(sh.rels[n - 2], sh.rels[n - 1]), `${sym} ${sh.name} ${sh.rels}`).toBeGreaterThan(1);
        }
        expect(f(c).some((sh) => sh.primary), `${sym} has a first choice`).toBe(true);
      }
    }
    // E7♯9♭13: E B D | C G G♯ (a 7th between the hands, ♯9 under the 3rd on top) is gone; E B D | G♯ C G stays
    const d = drill('wide-six');
    expect(checkVoicing([52, 59, 62, 72, 79, 80], ch('E7#9b13'), d, WIDE_RANGE).ok).toBe(false);
    expect(checkVoicing([52, 59, 62, 68, 72, 79], ch('E7#9b13'), d, WIDE_RANGE)).toMatchObject({ ok: true, inRange: true });
  });
  it('plans a ii–V–I in six notes without leaving the range', () => {
    const d = drill('wide-six');
    const chords = ['Dm7', 'G7', 'Cmaj7'].map(ch);
    let prev: number[] | null = null;
    for (let i = 0; i < chords.length; i++) {
      const v: number[] = plannedVoicing(prev, chords.slice(i), d, WIDE_RANGE)!;
      expect(checkVoicing(v, chords[i], d, WIDE_RANGE, chords[i + 1])).toMatchObject({ ok: true, inRange: true });
      prev = v;
    }
  });
});

suite('levels', () => {
  const ALTERED = [1, 3, 6, 8];
  const fundamentals = Object.values(VOICING_DRILLS).filter((d) => d.level === 'fundamentals');
  it('fundamentals never alter a plain dominant', () => {
    for (const d of fundamentals) {
      for (const v of candidateVoicings(ch('G7'), d, drillRange(d, LH_RANGE))) {
        expect(rels(v, 7).filter((r) => ALTERED.includes(r)), d.id).toEqual([]);
      }
    }
  });
  it('but play alterations the chart writes', () => {
    const four = drill('lh-rootless-4');
    expect(candidateVoicings(ch('G7b9'), four, LH_RANGE).some((v) => rels(v, 7).includes(1))).toBe(true);
    expect(candidateVoicings(ch('G7alt'), four, LH_RANGE).length).toBeGreaterThan(0);
  });
  it('the altered rootless drill may alter a plain dominant', () => {
    const alt = drill('lh-rootless-alt');
    expect(candidateVoicings(ch('G7'), alt, LH_RANGE).some((v) => rels(v, 7).some((r) => r === 1 || r === 8))).toBe(true);
  });
  it('each hand has fundamentals and beyond', () => {
    for (const reach of ['left', 'wide']) {
      const ds = Object.values(VOICING_DRILLS).filter((d) => d.reach === reach);
      expect(new Set(ds.map((d) => d.level))).toEqual(new Set(['fundamentals', 'beyond']));
    }
  });
});

suite('taste', () => {
  const four = drill('lh-rootless-alt');
  it('into a minor chord a plain dominant takes b9 and b13; into major, 9 and 13', () => {
    expect(colourFit([4, 9, 10, 2], ch('G7'), ch('Cm7'))).toBe(2);
    expect(colourFit([4, 8, 10, 1], ch('G7'), ch('Cm7'))).toBe(0);
    expect(colourFit([4, 9, 10, 2], ch('G7'), ch('Cmaj7'))).toBe(0);
    expect(colourFit([4, 9, 10, 2], ch('G7'), ch('Am7'))).toBe(0); // not a resolution
    expect(colourFit([4, 9, 10, 2], ch('G7b9'), ch('Cm7'))).toBe(0); // written: no choice to make
    const fromDm = [53, 57, 60, 64]; // F A C E
    const toMinor = lookahead(fromDm, ch('G7'), [ch('Cm7')], four, LH_RANGE).suggestion!;
    expect(rels(toMinor, 7).some((r) => r === 1 || r === 8)).toBe(true);
    const toMajor = lookahead(fromDm, ch('G7'), [ch('Cmaj7')], four, LH_RANGE).suggestion!;
    expect(rels(toMajor, 7).some((r) => [1, 3, 8].includes(r))).toBe(true); // this drill always alters a V
    const plain = lookahead(fromDm, ch('G7'), [ch('Cmaj7')], drill('lh-rootless-4'), LH_RANGE).suggestion!;
    expect(rels(plain, 7)).toEqual(expect.arrayContaining([9, 2]));
  });
  it('the plain smoothest move prefers suitable colours among equal moves', () => {
    const s = smoothest([53, 57, 60, 64], ch('G7'), four, LH_RANGE, ch('Cmaj7'))!;
    expect(s.voicings[0]).toEqual([53, 57, 59, 63]); // F A B Eb: 7 9 3 b13, one alteration into major
  });
  it('altered drill: a V held two bars is resolving in its first bar too', () => {
    const g = createVoicingGrader({ chart: parseChartText('| G7 | G7 | Cmaj7 |'), drillId: 'lh-rootless-alt', tempoMap: new ConstantTempoMap(0, 60), range: LH_RANGE });
    [53, 57, 59, 64].forEach((n) => g.noteOn(n, 0));
    const ev = g.tick(0.2).find((e) => e.kind === 'voicing') as Extract<VoicingEvent, { kind: 'voicing' }>;
    expect(ev.check.unaltered).toBe(true);
    expect(ev.next?.sym).toBe('Cmaj7');
  });
  it('altered drill: a resolving plain dominant must be altered; one that does not resolve is free', () => {
    const natural = [53, 57, 59, 64]; // F A B E: 7 9 3 13
    const altered = [53, 56, 59, 63]; // F Ab B Eb: 7 b9 3 b13
    const toC = checkVoicing(natural, ch('G7'), four, LH_RANGE, ch('Cmaj7'));
    expect(toC.ok).toBe(false);
    expect(toC.unaltered).toBe(true);
    expect(checkVoicing(altered, ch('G7'), four, LH_RANGE, ch('Cmaj7')).ok).toBe(true);
    expect(checkVoicing(natural, ch('G7'), four, LH_RANGE, ch('Am7')).ok).toBe(true); // deceptive: no resolution
    expect(checkVoicing([53, 58, 59, 63], ch('Db7'), four, LH_RANGE, ch('Cmaj7')).unaltered).toBe(true); // tritone sub resolves too
    expect(checkVoicing(natural, ch('G7'), four, LH_RANGE).ok).toBe(true); // nothing after it
    expect(checkVoicing(natural, ch('G7'), drill('lh-rootless-4'), LH_RANGE, ch('Cmaj7')).ok).toBe(true);
    expect(checkVoicing(altered, ch('G7'), drill('lh-rootless-4'), LH_RANGE, ch('Cmaj7')).ok).toBe(false);
  });
  it('roughness: a half step on top is worst', () => {
    expect(roughness([60, 64, 67, 71])).toBe(0);
    expect(roughness([60, 64, 70, 71])).toBe(1);
    expect(roughness([60, 61, 65, 70])).toBe(0.4);
    expect(roughness([48, 61])).toBe(0.5);
  });
  it('register: a voicing far from the style\'s centre costs more', () => {
    const c = ch('Dm7');
    expect(soundCost([53, 57, 60, 64], c, four, LH_RANGE)).toBeLessThan(soundCost([65, 69, 72, 76], c, four, WIDE_RANGE));
    // Basie sits high, shells low
    const basie = startingVoicing(c, drill('wide-basie'), WIDE_RANGE)!;
    const shells = startingVoicing(c, drill('lh-shells-3'), LH_RANGE)!;
    expect(basie[0]).toBeGreaterThan(shells[shells.length - 1]);
  });
  it('plans through a whole tune in every style without getting stuck', () => {
    const tune = ['Dm7', 'G7', 'Cmaj7', 'A7', 'Dm7', 'G7', 'Cm7', 'F7', 'Bbmaj7', 'Eb7', 'Am7b5', 'D7alt', 'Gm6'].map(ch);
    for (const d of Object.values(VOICING_DRILLS)) {
      const range = drillRange(d, LH_RANGE);
      let prev: number[] | null = null;
      for (let i = 0; i < tune.length; i++) {
        const v = plannedVoicing(prev, tune.slice(i, i + 5), d, range);
        expect(v, `${d.id} at ${tune[i].sym}`).not.toBeNull();
        expect(checkVoicing(v!, tune[i], d, range)).toMatchObject({ ok: true, inRange: true });
        if (prev && d.reach === 'left') expect(Math.abs(v![v!.length - 1] - prev[prev.length - 1])).toBeLessThanOrEqual(12);
        prev = v;
      }
    }
  });
});

suite('grading across voicing sizes', () => {
  it('grades the move from a 4-note rootless voicing into a 5-note upper structure', () => {
    const chart = parseChartText('| Dm7b5 | G7 | Cm6 | Cm6 |');
    const g = createVoicingGrader({ chart, drillId: 'wide-upper', tempoMap: new ConstantTempoMap(0, 60), range: WIDE_RANGE });
    const strike = (notes: number[], t: number, release: number[] = []): VoicingEvent[] => {
      release.forEach((n) => g.noteOff(n));
      const out: VoicingEvent[] = [];
      notes.forEach((n, i) => out.push(...g.noteOn(n, t + i * 0.01)));
      out.push(...g.tick(t + 0.2));
      return out;
    };
    expect(strike([53, 55, 56, 60], 0)[0]).toMatchObject({ verdict: 'good' }); // Dm7b5 A shape: F G Ab C
    const hint = g.hintFor(1, 'plan');
    expect(hint.best).toHaveLength(5);
    const ev = strike([53, 59, 64, 69, 72], 4, [53, 55, 56, 60])[0]; // G7: F B + E A C? not a triad
    expect(ev).toMatchObject({ verdict: 'wrong' });
    const ev2 = strike(hint.best, 4.5, [53, 59, 64, 69, 72])[0];
    expect(ev2).toMatchObject({ first: false, check: { ok: true } });
  });
});

suite("the player's hand span", () => {
  const ninth = { ...LH_RANGE, reach: 14 };
  it('no left-hand style suggests anything wider than the hand, at any span', () => {
    for (const reach of [12, 13, 14, 15, 16]) {
      const r = { ...LH_RANGE, reach };
      for (const d of Object.values(VOICING_DRILLS).filter((x) => x.reach === 'left')) {
        for (const sym of SYMS) {
          const vs = candidateVoicings(ch(sym), d, r);
          expect(vs.length, `${d.id} ${sym} reach ${reach}`).toBeGreaterThan(0);
          for (const v of vs) expect(v[v.length - 1] - v[0]).toBeLessThanOrEqual(reach);
        }
      }
    }
  });
  it('a 9th hand plays shells as R·3·7 only; a 10th hand gets R·7·10 too', () => {
    const shells = drill('lh-shells-3');
    const shapes = (r: typeof ninth) => new Set(candidateVoicings(ch('G7'), shells, r).map((v) => checkVoicing(v, ch('G7'), shells, r).shape));
    expect([...shapes(ninth)]).toEqual(['R·3·7']);
    expect(shapes({ ...LH_RANGE, reach: 16 }).has('R·7·10')).toBe(true);
    expect(shapesInReach(shells, ch('G7'), ninth).map((s) => s.name)).toEqual(['R·3·7']);
  });
  it('grades a voicing wider than the hand as out of range, not wrong', () => {
    const shells = drill('lh-shells-3');
    expect(checkVoicing([55, 65, 71], ch('G7'), shells, ninth)).toMatchObject({ ok: true, shape: 'R·7·10', tooWide: true, inRange: false }); // G3 F4 B4: a 10th
    expect(checkVoicing([55, 59, 65], ch('G7'), shells, ninth)).toMatchObject({ ok: true, tooWide: false, inRange: true });
    expect(checkVoicing([55, 65, 71], ch('G7'), shells, LH_RANGE)).toMatchObject({ tooWide: false }); // no reach set: no limit
  });
  it('plans a whole tune inside an octave hand', () => {
    const tune = ['Dm7', 'G7', 'Cmaj7', 'A7', 'Dm7', 'G7', 'Cm7', 'F7', 'Bbmaj7', 'Am7b5', 'D7alt', 'Gm6'].map(ch);
    const r = { ...LH_RANGE, reach: 12 };
    for (const d of Object.values(VOICING_DRILLS).filter((x) => x.reach === 'left')) {
      let prev: number[] | null = null;
      tune.forEach((c, i) => {
        const v = plannedVoicing(prev, tune.slice(i, i + 5), d, r)!;
        expect(v, `${d.id} ${c.sym}`).not.toBeNull();
        expect(v[v.length - 1] - v[0]).toBeLessThanOrEqual(12);
        prev = v;
      });
    }
  });
});

suite('two-note shells (Bud Powell)', () => {
  const two = drill('lh-shells-2');
  const tenth = { ...LH_RANGE, reach: 16 };
  it('names R·7, R·3 and R·10 by their spacing', () => {
    expect(checkVoicing([55, 65], ch('G7'), two, tenth)).toMatchObject({ ok: true, shape: 'R·7' }); // G3 F4
    expect(checkVoicing([55, 59], ch('G7'), two, tenth)).toMatchObject({ ok: true, shape: 'R·3' }); // G3 B3
    expect(checkVoicing([55, 71], ch('G7'), two, tenth)).toMatchObject({ ok: true, shape: 'R·10' }); // G3 B4
    expect(checkVoicing([59, 65], ch('G7'), two, tenth)).toMatchObject({ ok: false, missing: [0] }); // no root
    expect(checkVoicing([55, 67], ch('G7'), two, tenth)).toMatchObject({ ok: false, doubled: true }); // root twice
  });
  it('suggests R·10 only to a hand that reaches a 10th', () => {
    const shapes = (r: typeof tenth) => new Set(candidateVoicings(ch('G7'), two, r).map((v) => checkVoicing(v, ch('G7'), two, r).shape));
    expect(shapes(tenth)).toEqual(new Set(['R·7', 'R·3', 'R·10']));
    expect(shapes({ ...LH_RANGE, reach: 14 })).toEqual(new Set(['R·7', 'R·3']));
  });
});

suite('hint stripes', () => {
  it('stripe only around the suggested voicing', () => {
    expect(hintWindow([53, 57, 60, 64], LH_RANGE)).toEqual({ lo: 51, hi: 66 });
    expect(hintWindow([47, 52], LH_RANGE)).toEqual({ lo: 46, hi: 54 }); // clipped to the range
    expect(hintWindow([], LH_RANGE)).toEqual(LH_RANGE);
  });
});

suite('half-diminished: the 11 is its tension', () => {
  it('every style with colours holds the 11 on Bm7♭5, written or not; rootless A/B: D E F A, A D E F', () => {
    for (const d of Object.values(VOICING_DRILLS).filter((x) => x.shapes && !x.walk && !x.id.includes('-shells'))) {
      for (const sym of ['Bm7b5', 'Em7b5', 'F#m7b5']) {
        const shapes = d.shapes!(ch(sym));
        expect(shapes.length, `${d.id} ${sym}`).toBeGreaterThan(0);
        for (const sh of shapes) expect(sh.rels, `${d.id} ${sym} ${sh.name}`).toContain(5);
      }
    }
    expect(drill('lh-rootless-4').shapes!(ch('Bm7b5')).map((sh) => sh.rels)).toEqual([[3, 5, 6, 10], [10, 3, 5, 6]]);
  });
});

suite('neo-soul: the 11 and 13 whether written or not', () => {
  const has = (d: string, sym: string, r: number[], primary = true) =>
    drill(d).shapes!(ch(sym)).some((sh) => sh.rels.join() === r.join() && sh.primary === primary);
  it('left hand: m11, maj13, 13 and 13sus (IV over V), any inversion', () => {
    expect(has('lh-neo-soul', 'Dm7', [10, 2, 3, 5])).toBe(true); // C E F G
    expect(has('lh-neo-soul', 'Cmaj7', [11, 2, 4, 9])).toBe(true); // B D E A
    expect(has('lh-neo-soul', 'G7', [4, 9, 10, 2])).toBe(true); // B E F A
    expect(has('lh-neo-soul', 'G7', [10, 2, 5, 9], false)).toBe(true); // F A C E: sus, a second choice on a plain G7
    expect(has('lh-neo-soul', 'G7sus', [10, 2, 5, 9])).toBe(true); // first choice when written
    expect(has('lh-neo-soul', 'Cmaj7#11', [4, 6, 11, 2])).toBe(true);
  });
  it('half-diminished: ♭3 ♭5 ♭7 11 (F A D E on Bm7♭5)', () => {
    expect(has('lh-neo-soul', 'Bm7b5', [6, 10, 3, 5])).toBe(true);
    for (const sh of drill('lh-neo-soul').shapes!(ch('Bm7b5'))) expect([3, 5, 6, 10].every((r) => sh.rels.includes(r))).toBe(true);
  });
  it('written alterations are played: the plain rootless shapes', () => {
    for (const sh of drill('lh-neo-soul').shapes!(ch('G7b9'))) expect(sh.rels).toContain(1);
    for (const sh of drill('wide-neo-soul').shapes!(ch('G7alt'))) expect(sh.rels.some((r) => [1, 3, 8].includes(r))).toBe(true);
  });
  it('two hands: R·7 under four notes with the 11 or 13 (5 notes on a sixth chord)', () => {
    expect(has('wide-neo-soul', 'Dm7', [0, 10, 2, 3, 5, 7])).toBe(true); // D C | E F G A
    expect(has('wide-neo-soul', 'G7', [0, 10, 2, 4, 7, 9])).toBe(true); // G F | A B D E
    expect(has('wide-neo-soul', 'G7', [0, 10, 2, 5, 7, 9], false)).toBe(true); // G F | A C D E
    expect(has('wide-neo-soul', 'Cmaj7', [0, 11, 2, 4, 7, 9])).toBe(true); // C B | D E G A
    expect(has('wide-neo-soul', 'C6', [0, 7, 9, 2, 4])).toBe(true); // C G | A D E
  });
});

suite('the root option', () => {
  const rooted = (id: string) => drill(drillIdWithRoot(id, true));
  it('adds each shape with a free colour given up for the root, never the 3rd or 7th', () => {
    const d = rooted('lh-rootless-4');
    expect(d.id).toBe('lh-rootless-4~root:free'); // (the old '+root' still reads the same)
    expect(drill('lh-rootless-4+root')).toBe(d);
    const cmaj = d.shapes!(ch('Cmaj7'));
    expect(cmaj).toContainEqual(expect.objectContaining({ rels: [4, 7, 11, 0], primary: false })); // E G B C
    for (const sh of cmaj) expect(sh.rels).toEqual(expect.arrayContaining([4, 11]));
    expect(checkVoicing([52, 55, 59, 60], ch('Cmaj7'), d, LH_RANGE).ok).toBe(true);
    expect(checkVoicing([52, 55, 59, 60], ch('Cmaj7'), drill('lh-rootless-4'), LH_RANGE).ok).toBe(false);
  });
  it('keeps what the rules require: written colours, the half-diminished 11, a resolving dominant\'s alteration', () => {
    for (const sh of rooted('lh-rootless-4').shapes!(ch('Bm11b5'))) expect(sh.rels).toContain(5); // a written 11 stays
    for (const sh of rooted('lh-rootless-4').shapes!(ch('Am9'))) expect(sh.rels).toContain(2);
    for (const sh of rooted('lh-rootless-alt').shapes!(ch('G7'), ch('Cm7'))) expect(sh.rels.some((r) => [1, 3, 8].includes(r))).toBe(true);
  });
  it('the root may stand in for an unwritten half-diminished 11, in the stack where it fits: B♭maj7 D F A C → Bm7♭5 D F A B', () => {
    const d = rooted('lh-rootless-4');
    expect(d.shapes!(ch('Bm7b5'))).toContainEqual(expect.objectContaining({ rels: [3, 6, 10, 0] }));
    expect(checkVoicing([50, 53, 57, 59], ch('Bm7b5'), d, LH_RANGE).ok).toBe(true);
    expect(smoothest([50, 53, 57, 60], ch('Bm7b5'), d, LH_RANGE)).toMatchObject({ moved: 1, voicings: [[50, 53, 57, 59]] });
    expect(checkVoicing([50, 53, 57, 59], ch('Bm7b5'), drill('lh-rootless-4'), LH_RANGE).ok).toBe(false); // off: the 11 stays
  });
  it('every drill: off by default, the same id back when off, guide-tone pairs unchanged', () => {
    expect(drillIdWithRoot('lh-rootless-4', false)).toBe('lh-rootless-4');
    expect(drillIdWithRoot('guide-half', true)).toBe('guide-half'); // not a voicing drill
    expect(rooted('lh-guide-pairs').required(ch('Dm7'))).toEqual([3, 10]);
    for (const d of Object.values(VOICING_DRILLS)) {
      const r = rooted(d.id);
      for (const sym of SYMS) for (const sh of r.shapes?.(ch(sym)) ?? []) expect(shapeSpan(sh), `${r.id} ${sym}`).toBeLessThanOrEqual(d.maxSpan);
    }
  });
});

suite('neo-soul, two hands: the half-diminished ♭13 stays inside', () => {
  it('never on top (Bm7♭5: B A | E F G D, not B A | D E F G, heard as G9/B), in every key', () => {
    for (const r of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']) {
      const shapes = VOICING_DRILLS['wide-neo-soul'].shapes!(parseChord(r + 'm7b5'));
      expect(shapes.length, r).toBeGreaterThan(0);
      expect(shapes.some((sh) => sh.rels[sh.rels.length - 1] === 8), r).toBe(false);
      expect(shapes.some((sh) => sh.rels.includes(8)), r).toBe(true);
    }
  });
});
