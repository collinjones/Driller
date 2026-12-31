import { describe, expect, it } from 'vitest';
import { parseChartText, type Chart } from './chart';
import { parseChord } from './chords';
import { mod, parseNote } from './notes';
import { chartScales, getScale, localKey, pickScale, recommendScale, scalesFor } from './scales';
import { darken, reharm } from './reharm';
import { createAutoComper, suggestedVoicings } from './autoComp';
import { BAND_COMP_DRILL, BAND_COMP_RANGE } from './band';
import { getVoicingDrill, LH_RANGE, VOICING_DRILLS, WIDE_RANGE } from './voicings';
import { bluesOver, dialChart, dialChord, DIALS, dialRows, dialScale, keyRuns, oneScale, raises, scaleStart, thinkOf, vamps, waysInto, type Dial } from './think';

const think = (sym: string, scale?: string, next?: string) => {
  const c = parseChord(sym);
  return thinkOf(c, getScale(scale ?? recommendScale(c)), next ? parseChord(next) : undefined);
};
const notes = (ns: { name: string }[]) => ns.map((n) => n.name).join(' ');
const labels = (ns: { label: string }[]) => ns.map((n) => n.label).join(' ');

describe('think: a chord as a shape already known', () => {
  it.each([
    // chord, scale, shape, where it starts, its notes over the chord, the scale's other name
    ['Cmaj7', 'ionian', 'Em', '3', '3 5 maj7', 'I C major'],
    ['Cmaj7', 'lydian', 'Em', '3', '3 5 maj7', 'IV G major'],
    ['Cm7', 'dorian', 'Eb', 'b3', 'b3 5 b7', 'II Bb major'],
    ['CmMaj7', 'melodic-minor', 'Eb+', 'b3', 'b3 5 maj7', 'I C melodic minor'],
    ['C7', 'mixolydian', 'E°', '3', '3 5 b7', 'V F major'],
    ['C7', 'lydian-dom', 'E°', '3', '3 5 b7', 'IV G melodic minor'],
    ['C7sus', 'mixolydian', 'Bb', 'b7', 'b7 9 4', 'V F major'],
    ['C7alt', 'altered', 'Bbm7b5', 'b7', 'b7 b9 3 b13', 'VII Db melodic minor'],
    ['C13b9', 'half-whole', 'Db°7', 'b9', 'b9 3 5 b7', ' C Half-whole diminished'],
    ['C7#5', 'whole-tone', 'C+', 'R', 'R 3 b13', ' C Whole tone'],
    ['Cm7b5', 'locrian', 'Ebm', 'b3', 'b3 b5 b7', 'VII Db major'],
    ['Cm7b5', 'super-locrian', 'Ebm', 'b3', 'b3 b5 b7', 'VII Db melodic minor'],
    ['Cm7b5', 'locrian-2', 'Ebm', 'b3', 'b3 b5 b7', 'VI Eb melodic minor'],
    ['A7b9', 'phrygian-dom', 'Bb°7', 'b9', 'b9 3 5 b7', 'V D harmonic minor'],
  ])('%s over %s: %s from the %s', (sym, scale, shape, from, over, name) => {
    const t = think(sym, scale);
    expect([t.shape.sym, t.shape.label, labels(t.shape.notes), `${t.scale.step} ${t.scale.name}`]).toEqual([shape, from, over, name]);
  });

  it('a diminished 7th is the 7b9 a half step below', () => {
    expect(think('Cdim7').shape).toMatchObject({ sym: 'B7b9', interval: 'a half step down' });
  });

  it('a plain dominant is the diminished triad on its 3rd, which leads into the next chord', () => {
    expect(['F7', 'G13', 'E7', 'C#7'].map((s) => { const t = think(s, 'mixolydian').shape; return `${t.sym} ${notes(t.notes)}`; })).toEqual(['A° A C Eb', 'B° B D F', 'G#° G# B D', 'F° F Ab Cb']);
    expect(think('F7', 'mixolydian', 'Bb6').moves.map((m) => [m.from.name, m.to.name, m.by])).toContainEqual(['A', 'Bb', 1]);
  });

  it('G7b9 with half-whole picked: nothing in it to avoid', () => {
    const t = think('G7b9', 'half-whole');
    expect([t.shape.sym, t.mode.name, t.scale.own]).toEqual(['Ab°7', 'G Half-whole diminished', true]);
    expect(t.mode.notes.some((n) => n.tense)).toBe(false);
  });

  it('every altered V is one thought: the half-diminished on its b7, which has the tritone, and melodic minor a half step up', () => {
    for (const s of ['G7b9', 'G7#9', 'G7b9b13', 'G7b9#11', 'G7alt']) { const t = think(s); expect([t.shape.sym, t.scale.name], s).toEqual(['Fm7b5', 'Ab melodic minor']); expect(t.mode.notes.some((n) => n.name === 'C' || n.tense), s).toBe(false); }
  });

  it('G7b9 with Phrygian dominant picked: its own mode from the root, C and Eb to pass through, the V of C harmonic minor', () => {
    const t = think('G7b9', 'phrygian-dom');
    expect([t.mode.name, t.scale.name]).toEqual(['G Phrygian dominant', 'C harmonic minor']);
    expect(t.mode.notes.map((n) => n.name + ' ' + n.label + (n.tense ? '!' : '')).join(', ')).toBe('G R, Ab b9!, B 3, C 11!, D 5, Eb b13!, F b7');
  });

  it('says which minor: a triad, or natural, harmonic or melodic', () => {
    expect([think('Cmaj7', 'lydian').shape.name, think('Dm7', 'aeolian').scale.short]).toEqual(['E minor triad', 'F major']);
    expect([think('G7b9', 'phrygian-dom').scale.short, think('G7alt').scale.short]).toEqual(['C harm. min', 'Ab mel. min']);
  });

  it('says open or tense for the notes between the chord tones', () => {
    const tense = (sym: string, scale?: string) => think(sym, scale).gaps.map((g) => g.name + (g.tense ? '!' : '')).join(' ');
    expect(tense('Am7', 'dorian')).toBe('B D F#');
    expect(tense('Am7', 'aeolian')).toBe('B D F!');
    expect(tense('Am7', 'phrygian')).toBe('Bb! D F!');
    expect(tense('Cmaj7', 'ionian')).toBe('D F! A');
    expect(tense('C7', 'lydian-dom')).toBe('D F# A');
    expect(tense('C7sus', 'mixolydian')).toBe('D E! A');
    expect(tense('Cm7b5', 'locrian')).toBe('Db! F Ab');
  });

  it('the shape\'s notes lead into the next chord: Gm7b5 into Dm, G falls to F, Bb to A, Db rises to D, F stays', () => {
    const t = think('A7alt', undefined, 'Dm7');
    expect(t.shape.sym).toBe('Gm7b5');
    expect(t.moves.map((m) => [m.to.name, m.by])).toEqual([['F', -2], ['A', -1], ['D', 1], ['F', 0]]);
    expect(think('A7alt').moves).toEqual([]);
  });

  it('names a root as players do, and spells the shape from it', () => {
    expect(notes(think('Ab7alt').shape.notes)).toBe('Gb A C E');
    expect(think('Abm7').shape.sym).toBe('B');
    expect(think('C#maj7').shape.sym).toBe('Fm');
  });

  it('every chord, root and scale that fits it: the shape is in the scale, and the renamed scale is the same notes', () => {
    for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) {
      for (const q of ['', '6', 'maj7', 'maj7#11', 'maj7#5', 'm', 'm7', 'm9', 'm6', 'mMaj7', 'm7b5', 'dim7', '7', '9', '13', '7sus', '7b9', '13b9', '7#9', '7#11', '7b13', '7#5', '7alt', '+']) {
        const c = parseChord(root + q);
        for (const sc of scalesFor(c)) {
          const t = thinkOf(c, sc), pcs = new Set(sc.rels.map((r) => mod(c.root.pc + r, 12)));
          const tones = new Set([...pcs, ...c.tonePcs]);
          expect(t.shape.notes.every((n) => tones.has(n.pc)), `${root}${q} ${sc.id}: ${t.shape.sym}`).toBe(true);
          expect(new Set(t.scale.notes.map((n) => n.pc)), `${root}${q} ${sc.id}: ${t.scale.name}`).toEqual(pcs);
          expect(t.scale.notes.every((n) => n.label), `${root}${q} ${sc.id}`).toBe(true);
          expect(t.shape.root, `${root}${q}`).toMatch(/^[A-G][b#]?$/);
        }
      }
    }
  });

  it('a written #11 gets the triad that holds it, a whole step up: 9 #11 13', () => {
    const colour = (sym: string, scale?: string) => { const c = think(sym, scale).colour; return c && `${c.sym} ${notes(c.notes)} ${labels(c.notes)}`; };
    expect(colour('Gbmaj7#11')).toBe('Ab Ab C Eb 9 #11 13');
    expect(colour('C7#11')).toBe('D D F# A 9 #11 13');
    expect(['Gbmaj7', 'C7', 'G7b9'].map((s) => colour(s, s === 'G7b9' ? 'half-whole' : undefined))).toEqual([undefined, undefined, undefined]);
  });

  it('an altered V has a second triad for colour, the major one on its b13, in the same scale', () => {
    const c = (sym: string) => { const t = think(sym, 'altered'); return `${t.shape.sym} ${t.colour!.sym} ${notes(t.colour!.notes)} ${labels(t.colour!.notes)}`; };
    expect(['F7alt', 'G7b9', 'E7#9', 'C7b9#11'].map(c)).toEqual(['Ebm7b5 Db Db F Ab b13 R #9', 'Fm7b5 Eb Eb G Bb b13 R #9', 'Dm7b5 C C E G b13 R #9', 'Bbm7b5 Ab Ab C Eb b13 R #9']);
  });

  it('a plain V into a minor chord is its harmonic minor on Inside; Lydian dominant on Colourful, altered further out', () => {
    const v = (text: string, dial: Dial) => { const t = chartThinks(text, dial).ts[0]!; return [t.shape.sym, t.mode.name, t.colour?.sym]; };
    expect(DIALS.map((d) => v('| G7 | Cm7 |', d.id))).toEqual([['Ab°7', 'G Phrygian dominant', undefined], ['B°', 'G Lydian dominant', 'A'], ...Array(2).fill(['Fm7b5', 'G Altered', 'Eb'])]);
    expect(['G7b9', 'G7alt', 'G7#9'].map((s) => v(`| ${s} | Cm7 |`, 'mine'))).toEqual(Array(3).fill(['Fm7b5', 'G Altered', 'Eb']));
    const c = parseChartText('| G7 | Cm7 |'), picked = chartScales(c, { 0: { q: '7', scale: 'altered' } })[0]!;
    expect(picked.overridden).toBe(true);
    expect(dialScale(c.segments[0]!.chord, picked, 'mine', true).id).toBe('altered');
    expect(thinkOf(parseChord('G7'), getScale('altered')).colour).toBeUndefined(); // a run's
  });

  it('the same notes from the shape\'s root, where that is a familiar scale', () => {
    expect(['Gbmaj7#11', 'G7', 'Am7b5', 'Dm7', 'G7alt'].map((s) => think(s).scale.also)).toEqual(['Bb natural minor', undefined, 'C Dorian', undefined, undefined]);
  });

  it('a ii-V-I is one parent, C major; in a minor key the V borrows melodic minor a half step up', () => {
    const parents = (text: string) => { const c = parseChartText(text), sc = chartScales(c); return c.segments.map((s, i) => { const t = thinkOf(s.chord, sc[i]!.scale, undefined, localKey(c, i)).scale; return `${t.step} ${t.short}`; }); };
    expect(parents('| Dm7 | G7 | Cmaj7 |')).toEqual(['II C major', 'V C major', 'I C major']);
    expect(parents('| Dm7b5 | G7b9 | Cm7 |')).toEqual(['II C nat. min', 'VII Ab mel. min', 'II Bb major']);
    expect(parents('| Dm7b5 | G7 | Cm7 |')).toEqual(['II C nat. min', 'VII Ab mel. min', 'II Bb major']);
    expect(parents('| Dm7b5 | G7alt | Cm(maj7) |')).toEqual(['II C nat. min', 'VII Ab mel. min', 'I C mel. min']);
    expect(parents('| Dm7 | Dm7 | Ebm7 | Dm7 |')).toEqual(['II C major', 'II C major', 'II Db major', 'II C major']);
  });

  it('over a minor ii-V-i: G minor, the same with a b5, then F major', () => {
    const c = parseChartText('| Em7b5 | A7alt | Dm7 | Dm7 |'), sc = chartScales(c);
    expect(c.segments.map((s, i) => thinkOf(s.chord, sc[i]!.scale).shape.sym)).toEqual(['Gm', 'Gm7b5', 'F', 'F']);
  });
});

const chartThinks = (text: string, dial: Dial = 'mine') => {
  const c = parseChartText(text), sc = chartScales(c);
  return { c, ts: c.segments.map((s, i) => thinkOf(s.chord, dialScale(s.chord, sc[i]!, dial, raises(c, i), oneScale(c, i, dial)), undefined, localKey(c, i), dial)) };
};

describe('think: the dial, from inside to dark', () => {
  const plays = (text: string, dial: Dial) => chartThinks(text, dial).ts.map((t) => t.scale.short);
  it('a major ii-V-I', () => {
    const t = '| Dm7 | G7 | Cmaj7 |';
    expect(plays(t, 'mine')).toEqual(['C major', 'C major', 'C major']);
    expect(plays(t, 'colour')).toEqual(['D mel. min', 'D mel. min', 'C major']);
    expect(plays(t, 'dark')).toEqual(['C major', 'Ab mel. min', 'A mel. min']);
    expect(chartThinks(t, 'colour').ts.map((x) => x.colour?.sym)).toEqual([undefined, 'A', undefined]);
    expect(chartThinks(t, 'dark').ts[2]!.shape.sym).toBe('E'); // E G# B
  });
  it('Colourful raises the 4th only where it is in the key: not at home, nor where a V has just led', () => {
    const lyd = (text: string, home?: { tonic: number; minor: boolean }) => { const c = parseChartText(text); return c.segments.filter((s, i) => s.chord.type === 'maj7' && raises(c, i, home)).map((s) => s.sym).join(' '); };
    const C = { tonic: 0, minor: false };
    expect(lyd('| Cmaj7 | Fmaj7 | Dbmaj7 | Ebmaj7 | Abmaj7 | Bbmaj7 | Gmaj7 | Dm7 G7 |', C)).toBe('Fmaj7 Dbmaj7 Ebmaj7 Abmaj7 Bbmaj7');
    expect(lyd('| Cm7 | F7 | Bbmaj7 | % | Ebmaj7 | Am7b5 | D7 | Gm6 |', { tonic: 7, minor: true })).toBe('Ebmaj7'); // Autumn Leaves
    expect(lyd('| Cmaj7 | F#m7b5 B7 | Em7 | Dm7 G7 |', C)).toBe('');
  });
  it('a minor ii-V-i', () => {
    const t = '| Dm7b5 | G7b9 | Cm7 |';
    expect(plays(t, 'mine')).toEqual(['C nat. min', 'Ab mel. min', 'Bb major']);
    expect(plays(t, 'colour')).toEqual(['F mel. min', 'Ab mel. min', 'Bb major']);
    for (const x of ['E7b9', 'E7#9', 'E7b13', 'E7#5', 'E7alt', 'E7b9b13']) expect(plays(`| Bm7b5 | ${x} | Am7 |`, 'colour')[1]).toBe(plays(`| Bm7b5 | ${x} | Am7 |`, 'mine')[1]);
  });
  it('a written colour, a slash bass and the player\'s own pick stand', () => {
    expect(plays('| G13 | Cmaj7 |', 'dark')[0]).toBe('C major');
    expect(plays('| G7#11 | Cmaj7 |', 'dark')[0]).toBe('D mel. min');
    expect(plays('| Cmaj7/F | Dm7 |', 'colour')[0]).toBe(plays('| Cmaj7/F | Dm7 |', 'mine')[0]);
    const c = parseChartText('| G7 | Cmaj7 |'), picked = chartScales(c, { 0: { q: '7', scale: 'whole-tone' } })[0]!;
    for (const d of DIALS) expect(dialScale(c.segments[0]!.chord, picked, d.id, true).id).toBe('whole-tone');
  });
  it('at every setting, in every key: the shape and scale agree, and the 3rd, 7th and bass are in', () => {
    for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const q of ['', '6', 'maj7', 'maj7#11', 'maj7#5', 'm7', 'm6', 'mMaj7', 'm7b5', 'dim7', '7', '9', '13', '7sus', '7b9', '13b9', '7#9', '7#11', '7b13', '7#5', '7alt', '+']) for (const d of DIALS) {
      const { c, ts } = chartThinks(`| ${root}${q} | F6 |`, d.id), ch = c.segments[0]!.chord, t = ts[0]!, pcs = t.mode.notes.map((n) => n.pc), at = `${root}${q} ${d.id}`;
      expect(pcs, at).toEqual(expect.arrayContaining(ch.guidePcs));
      expect(t.shape.notes.every((n) => pcs.includes(n.pc) || ch.tonePcs.includes(n.pc)), at).toBe(true);
    }
  });
});

describe('think: one scale over several chords', () => {
  const runs = (text: string, dial?: Dial) => { const { c, ts } = chartThinks(text, dial); return keyRuns(c, ts).map((r) => r && `${r.first ? '[' : ''}${r.label}${r.last ? ']' : ''}`); };
  it('brackets a ii-V-I, and breaks where the scale changes', () => {
    expect(runs('| Dm7 | G7 | Cmaj7 | Cmaj7 |')).toEqual(['[C major', 'C major', 'C major', 'C major]']);
    expect(runs('| Dm7 G7 | Cmaj7 | Cm7 F7 | Bbmaj7 |')).toEqual(['[C major', 'C major', 'C major]', '[Bb major', 'Bb major', 'Bb major]']);
    expect(runs('| Dm7 | G7 | Cmaj7 |', 'dark')).toEqual(['[C major]', '[Ab mel. min]', '[A mel. min]']);
  });
  it('a long stretch of one key stays whole on every setting: vi ii vi, ii iii IV', () => {
    const t = '| Cm7 | Cm7 | Fm7/C | Cm7 | Fm7 | Gm7 | Abmaj7 | Abmaj7 | Bb7 | Ebmaj7 |', eb = (n: number) => Array.from({ length: n }, (_, i) => `${i ? '' : '['}Eb major${i === n - 1 ? ']' : ''}`);
    expect(runs(t)).toEqual(eb(10));
    expect(runs(t, 'colour').slice(0, 8)).toEqual(eb(8)); // then Bb7's #11
    expect(runs(t, 'dark').slice(0, 6)).toEqual(eb(6)); // then Abmaj7's #5
  });
  it('a minor ii-V is one scale, the harmonic minor it goes to (Windows), on Inside and Colourful', () => {
    const t = '| Bbm7b5 | Bbm7b5/Ab | Eb7/G | Eb7 | Abm7 |', one = ['[Ab harm. min', 'Ab harm. min', 'Ab harm. min', 'Ab harm. min]'];
    for (const d of ['mine', 'colour'] as Dial[]) expect(runs(t, d).slice(0, 4)).toEqual(one);
    expect(runs('| Bm7b5 | E7 | Am7 |', 'dark').slice(0, 2)).toEqual(['[D mel. min]', '[F mel. min]']);
    expect(runs('| Bm7b5 | E7b9 | Am7 |').slice(0, 2)).toEqual(['[A nat. min]', '[F mel. min]']); // written altered
    expect(runs('| Bm7b5 | E7 | Amaj7 |')[1]).toBe('[A major');
    expect(think('Bm7b5', 'locrian-6').scale.short).toBe('A harm. min');
  });
  it("Windows' last line is B major, then the tritone sub's own scale", () => {
    expect(runs('| Bm7 | C#m7b5 | F#7 | Bm7 | Emaj7 | D#m7 | C#m7 | C7#11 |').slice(4)).toEqual(['[B major', 'B major', 'B major]', '[G mel. min]']);
  });
  it("carries the scale's notes, from its tonic", () => {
    const { c, ts } = chartThinks('| Cm7 | F7 | Bbmaj7 |');
    expect(keyRuns(c, ts)[0]!.notes.join(' ')).toBe('Bb C D Eb F G A');
  });
  it("says how far the band's scale starts from each chord's root", () => {
    const from = (text: string, dial?: Dial) => { const { c, ts } = chartThinks(text, dial), r = keyRuns(c, ts); return c.segments.map((s, i) => scaleStart(s.chord, ts[i]!, r[i])?.label ?? null); };
    expect(from('| Dm7 | G7 | Cmaj7 | Am7 | Bdim7 |')).toEqual(['b7', '4', 'R', 'b3', null]);
    expect(from('| Bbm7b5 | Eb7/G | Eb7 | Abm7 |').slice(0, 3)).toEqual(['b7', '4', '4']);
    expect(from('| Dm7 | G7 | Cmaj7 |', 'dark')[1]).toBe('b2');
    const { c, ts } = chartThinks('| Dm7 | G7 | Cmaj7 |');
    expect(scaleStart(c.segments[0]!.chord, ts[0]!)).toEqual({ root: 'C', label: 'b7', interval: 'a whole step down', step: 'ii', scale: 'C major', way: { by: '2', down: true } });
    const way = (sym: string, scale: string) => { const w = scaleStart(parseChord(sym), think(sym, scale))!.way; return w.by + (w.down ? ' down' : ' up'); };
    expect([way('F#m7', 'dorian'), way('B7', 'mixolydian'), way('Fmaj7', 'lydian'), way('Am7', 'aeolian'), way('Em7', 'phrygian'), way('Bm7b5', 'locrian'), way('G7alt', 'altered')]).toEqual(['2 down', '4 up', '4 down', 'b3 up', '3 down', 'b2 up', 'b2 up']);
    const why = (text: string, dial?: Dial) => { const x = chartThinks(text, dial), r = keyRuns(x.c, x.ts); return x.c.segments.map((s, i) => { const f = scaleStart(s.chord, x.ts[i]!, r[i]); return f && `${f.step} of ${f.scale}`; }); };
    expect(why('| F#m7 | B7 | Emaj7 |')).toEqual(['ii of E major', 'V of E major', 'I of E major']);
    expect(why('| Bbm7b5 | Eb7 | Abm7 |').slice(0, 2)).toEqual(['iiø of Ab harm. min', 'V of Ab harm. min']);
    expect(why('| Dm7 | G7 | Cmaj7 |', 'dark')[1]).toBe('VII of Ab mel. min');
  });
  it('a ii and its V back and forth, never resolving, are one scale past Inside (Triste)', () => {
    const t = '| Bbm7 Eb7 | Bbm7 Eb7 | Bbm7 Eb7 | Bbmaj7 |', one = ['[Bb mel. min', ...Array(4).fill('Bb mel. min'), 'Bb mel. min]'];
    for (const d of ['colour', 'dark', 'darkest'] as Dial[]) expect(runs(t, d).slice(0, 6)).toEqual(one);
    expect(runs(t).slice(0, 6)).toEqual(['[Ab major', ...Array(4).fill('Ab major'), 'Ab major]']);
    const { ts } = chartThinks(t, 'dark');
    expect(ts[0]!.mode.notes.filter((n) => n.tense).map((n) => n.name)).toEqual(['A']); // over the m7's Ab
    expect([ts[1]!.mode.name, ts[1]!.colour?.sym]).toEqual(['Eb Lydian dominant', 'F']);
    const v = (x: string) => { const c = parseChartText(x); return c.segments.map((_, i) => (vamps(c, i) ? 1 : 0)).join(''); };
    expect(['| Dm7 G7 | Cmaj7 |', '| Dm7 G7 | Dm7 G7 | Cmaj7 |', '| Dm7 G7 | Dm7 G7 | Em7 |', '| Dm7 G7b9 | Dm7 G7b9 | Em7 |', '| Dm7 | Dm7 | G7 | Dm7 | Fmaj7 |'].map(v)).toEqual(['000', '11100', '11110', '00000', '11110']);
    const c = parseChartText(t);
    expect(dialChart(c, chartScales(c), 'dark').segments.slice(0, 2).map((s) => s.sym)).toEqual(['Bbm7', 'Eb7#11']);
  });
  it('Colourful: a plain ii-V is one scale, the ii\'s melodic minor; not a ii held for long, nor into a written altered V', () => {
    expect(runs('| Cm7 F7 | Bbmaj7 |', 'colour')).toEqual(['[C mel. min', 'C mel. min]', '[Bb major]']);
    expect(runs('| Cm7 F7 | Bbmaj7 |')).toEqual(['[Bb major', 'Bb major', 'Bb major]']);
    expect(runs('| Cm7 F7 | Bbmaj7 |', 'dark')[0]).toBe('[Bb major]');
    expect(runs('| Cm7 | Cm7 | F7 | Bbmaj7 |', 'colour').slice(0, 3)).toEqual(['[C mel. min', 'C mel. min', 'C mel. min]']);
    expect(runs('| Cm7 | Cm7 | Cm7 | F7 | Bbmaj7 |', 'colour')[0]).toBe('[Bb major');
    expect(runs('| Cm7 F7b9 | Bbmaj7 |', 'colour')[0]).toBe('[Bb major]');
  });
  it("a blues's I7 and IV7 there and back: one blues scale over both", () => {
    const b = bluesOver(parseChartText('| F7 | Bb7 | F7 | Cm7 F7 |'), 'mine');
    expect(b.map((x) => x?.name ?? null)).toEqual(['F blues', 'F blues', 'F blues', null, null]);
    expect(b[1]!.notes.filter((n) => n.tense).map((n) => n.label)).toEqual(['b9', '11']);
    const names = (t: string, tonic?: number) => bluesOver(parseChartText(t), 'mine', () => tonic).map((x) => x?.name ?? null);
    expect(names('| G7 | C7 | G7 | C7 |', 0)).toEqual(Array(4).fill('C blues'));
    expect(names('| D7 | G7 | D7 | G7 |', 0)).toEqual(Array(4).fill(null));
    expect(names('| C7 | F7 | Bb7 | Eb7 |')).toEqual(Array(4).fill(null));
  });
  it('says how far each stretch is from the one before, the shorter way; nothing on the same root', () => {
    const moves = (text: string, dial?: Dial) => { const { c, ts } = chartThinks(text, dial); return keyRuns(c, ts).filter((r) => r?.first).map((r) => (r!.move ? r!.move.by + (r!.move.down ? ' down' : ' up') : null)); };
    expect(moves('| Dm7 G7 | Cmaj7 | Ebm7 Ab7 | Dbmaj7 | Cm7 F7 | Bbmaj7 |')).toEqual([null, 'b2 up', 'b3 down']);
    expect(moves('| Bbm7b5 | Eb7 | Abm7 |')).toEqual([null, '2 down']);
    expect(moves('| Dm7 | G7 | Cmaj7 |', 'dark')).toEqual([null, '3 down', 'b2 up']);
    expect(moves('| Dm7 | N.C. | Ebm7 |')).toEqual([null, 'b2 up']);
  });
  it('one chord held too, and a scale with no parent, but not N.C.', () => {
    expect(runs('| Dm7 | Dm7 | Dm7 |')).toEqual(['[C major', 'C major', 'C major]']);
    expect(runs('| Dm7 Ebm7 | Bdim7 |').map((r) => r && r[0] + r.at(-1))).toEqual(['[]', '[]', '[]']);
    const { c, ts } = chartThinks('| Dm7 | Dm7 | Ebm7 | Abm7 Db7 |');
    expect(keyRuns(c, ts).map((r) => r!.many)).toEqual([false, false, false, true, true]);
    expect(runs('| N.C. | G7 | Cmaj7 |')).toEqual([null, '[C major', 'C major]']);
  });
});

describe('think: one blues scale over two dominants a half step apart', () => {
  const at = (text: string, dial: Dial = 'mine') => bluesOver(parseChartText(text), dial);
  const names = (text: string, dial?: Dial) => at(text, dial).map((b) => b?.name ?? null);
  it("Windows' Ab7 and A7: Ab blues, the major 7th and 4th of A7 only to pass through", () => {
    const b = at('| E7#11 | Ab7 | A7 | Ab7 | A7 | Emaj7 |');
    expect(b.map((x) => x?.name ?? null)).toEqual([null, 'Ab blues', 'Ab blues', 'Ab blues', 'Ab blues', null]);
    expect(notes(b[1]!.notes)).toBe('Ab Cb Db D Eb Gb');
    expect(labels(b[1]!.notes)).toBe('R #9 11 #11 5 b7');
    expect(labels(b[2]!.notes)).toBe('maj7 9 3 11 #11 13');
    expect(labels(b[2]!.notes.filter((n) => n.tense))).toBe('maj7 11');
    expect(b[1]!.notes.some((n) => n.tense)).toBe(false);
    expect([b[1]!.aim.name, b[1]!.aimIn, b[2]!.aim.name, b[2]!.aimIn]).toEqual(['C', false, 'C#', true]);
  });
  it('the lower chord is home whichever comes first, held bars and all', () => {
    expect(names('| A7 | Ab7 | % | A7 |')).toEqual(['Ab blues', 'Ab blues', 'Ab blues', 'Ab blues']);
    expect(names('| B7 | Bb7 | B7 | C7 | B7 |').slice(0, 3)).toEqual(['Bb blues', 'Bb blues', 'Bb blues']);
  });
  it('not without coming back, nor over other chords, altered ones or a dark dial', () => {
    for (const t of ['| Ab7 | A7 | Dmaj7 |', '| C7 | D7 | C7 |', '| Abm7 | Am7 | Abm7 |', '| Ab7 | A7alt | Ab7 |', '| Ab7 | A7b9 | Ab7 |', '| Ab7 | A7sus | Ab7 |', '| N.C. | Dm7 |']) expect(names(t).every((x) => x === null), t).toBe(true);
    expect(names('| Ab7 | A7 | Ab7 |', 'dark')).toEqual([null, null, null]);
    expect(names('| Ab7 | A7 | Ab7 |', 'colour')[1]).toBe('Ab blues');
  });
});

describe('think: ways into the next chord', () => {
  const into = (sym: string, scale?: string) => { const c = parseChord(sym), w = waysInto(c, getScale(scale ?? recommendScale(c))); return w.ways.map((x) => notes(x.notes)); };
  it('land on its 3rd, spelled into it', () => {
    expect(into('Cmaj7')).toEqual(['F D# E', 'D D# E', 'F# F D# E']);
    expect(into('Cm7')).toEqual(['F D Eb', 'Db D Eb', 'F E D Eb']);
    expect(into('G7')).toEqual(['C A# B', 'A A# B', 'C# C A# B']);
    expect(into('G7sus')[0]).toBe('D B C');
  });
  it('in every key: no note twice running, the last the 3rd, the names the notes', () => {
    for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const q of ['', 'maj7', 'm7', 'm6', 'm7b5', 'dim7', '7', '7alt', '7sus', '7#5']) {
      const c = parseChord(root + q);
      for (const w of waysInto(c, getScale(recommendScale(c))).ways) {
        expect(mod(w.notes.at(-1)!.midi, 12)).toBe(mod(c.root.pc + c.third, 12));
        w.notes.forEach((n, i) => { expect(parseNote(n.name).pc, `${root}${q} ${n.name}`).toBe(mod(n.midi, 12)); if (i) expect(n.midi).not.toBe(w.notes[i - 1]!.midi); });
      }
    }
  });
});

describe('Darkest: minor chords turned altered', () => {
  const dark = (t: string, o: { loop?: boolean; keep?: boolean[] } = {}) => darken(parseChartText(t), { loop: false, ...o }).segments.map((s) => s.sym).join(' ');
  it('a minor 7th going up a 4th, not the ii of a V', () => {
    expect(dark('| Fm7 | Gm7 | Cm7 | F7 |')).toBe('Fm7 G7alt Cm7 F7');
    expect(dark('| Em7 | Am9 | Dm7 G7 | Cmaj7 |')).toBe('E7alt A7alt Dm7 G7 Cmaj7');
    expect(dark('| Dm7b5 | Gm7 | Fm7 | Bbm6 |')).toBe('Dm7b5 Gm7 F7alt Bbm6');
  });
  it('a held chord turns in its last bar; a slash bass after it is fine; round the form only when it loops', () => {
    expect(dark('| Cm7 | % | Fm7/C | Fm7 |')).toBe('Cm7 C7alt Fm7/C Fm7');
    expect(dark('| Cm7 | Gm7 |')).toBe('Cm7 Gm7');
    expect(dark('| Cm7 | Gm7 |', { loop: true })).toBe('Cm7 G7alt');
  });
  it("one chord for one, but not where the player picked a scale", () => {
    const c = parseChartText('|: Fm7 | Gm7 | Cm7 | F7 :|'), d = darken(c, { loop: true });
    expect(d.segments.map((s) => [s.index, s.startBeat, s.beats])).toEqual(c.segments.map((s) => [s.index, s.startBeat, s.beats]));
    expect(d.segments[1]!.added).toBe('dark');
    expect(d.form).toBe(c.form);
    expect(dark('| Fm7 | Gm7 | Cm7 |', { keep: [false, true, false] })).toBe('Fm7 Gm7 Cm7');
  });
});

describe("the dial's rules, as its card shows them", () => {
  it('each kind of chord at every setting', () => {
    expect(dialRows().map((r) => `${r.sym}: ${r.cells.map((c) => `${c.swap ?? c.mode} = ${c.parent}`).join(', ')}`)).toEqual([
      'Cmaj7: C Ionian = C major, C Ionian = C major, C Lydian ♯5 = A mel. min, C Harm. major = C harm. maj',
      'Fmaj7: F Lydian = C major, F Lydian = C major, F Lydian ♯5 = D mel. min, F Harm. major = F harm. maj',
      'Dm7: D Dorian = C major, D Mel. minor = D mel. min, D Dorian = C major, D Dorian = C major',
      'Am7: A Aeolian = C major, A Aeolian = C major, A Aeolian = C major, A7alt = Bb mel. min',
      'G7: G Mixolydian = C major, G Lydian ♭7 = D mel. min, G Altered = Ab mel. min, G Altered = Ab mel. min',
      'E7: E Phryg. dom. = A harm. min, E Lydian ♭7 = B mel. min, E Altered = F mel. min, E Altered = F mel. min',
      'Bm7b5: B Locrian ♮6 = A harm. min, B Locrian ♮6 = A harm. min, B Locrian ♮2 = D mel. min, B Super Locrian = C mel. min',
    ]);
  });
});

describe("the band's piano on the dial", () => {
  const syms = (t: string, dial: Dial) => { const c = parseChartText(t), sc = chartScales(c); return c.segments.map((s, i) => dialChord(s.chord, dialScale(s.chord, sc[i]!, dial, raises(c, i), oneScale(c, i, dial))).sym).join(' '); };
  it('Inside: a plain V into a minor chord gets its b9 and b13, and nothing else changes', () => {
    expect(syms('| Bm7b5 | E7 | Am7 | Dm7 | G7 | Cmaj7 |', 'mine')).toBe('Bm7b5 E7b9b13 Am7 Dm7 G7 Cmaj7');
    expect(syms('| Bbm7b5 | Bbm7b5/Ab | Eb7/G | Eb7 | Abm7 |', 'mine')).toBe('Bbm7b5 Bbm7b5/Ab Eb7b9b13/G Eb7b9b13 Abm7');
    expect(syms('| G13 | Cm7 | G9 | Cm7 | G7alt | Cm7 |', 'mine')).toBe('G13 Cm7 G9 Cm7 G7alt Cm7');
    const c = parseChartText('| G7 | Cm7 |'), sc = chartScales(c, { 0: { q: '7', scale: 'mixolydian' } });
    expect(dialChart(c, sc, 'mine')).toBe(c);
  });
  it('Inside: its voicings keep to the harmonic minor, in every key', () => {
    // but the walks, on a scale of their own, and three styles whose shapes on an altered dominant reach for the #9 or b5
    const own = ['lh-bite', 'wide-shell-4ths', 'wide-upper'];
    for (const d of Object.values(VOICING_DRILLS).filter((x) => !x.walk && !own.includes(x.id))) for (const k of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']) {
      const c = parseChartText(`| ${k}7b9b13 |`), root = c.segments[0]!.chord.root.pc;
      for (const v of suggestedVoicings(c, d, d.reach === 'wide' ? WIDE_RANGE : LH_RANGE, 'plan')) for (const m of v) expect(getScale('phrygian-dom').rels, `${d.id} ${k} ${v}`).toContain(mod(m - root, 12));
    }
  });
  it('writes the scale into a plain chord, and leaves a coloured one', () => {
    expect(syms('| Dm7 | G7 | Cmaj7 |', 'colour')).toBe('Dm7 G7#11 Cmaj7');
    expect(syms('| Dm7 | G7 | Cmaj7 |', 'dark')).toBe('Dm7 G7alt Cmaj7#5');
    expect([syms('| G9 | Cmaj7 |', 'colour'), syms('| G9 | Cmaj7 |', 'dark')]).toEqual(['G7#11 Cmaj7', 'G9 Cmaj7#5']); // a written 9 isn't altered
    expect(syms('| Dm7 | G7 | Cmaj7 |', 'darkest')).toBe('Dm7 G7alt Cmaj7');
    expect(syms('| Bm7b5 | E7 | Am7 |', 'colour')).toBe('Bm7b5 E7b9b13 Am7'); // a minor ii-V: harmonic minor
    expect(syms('| Am7 | E7 | Am7 |', 'colour')).toBe('Am7 E7#11 Am7'); // into a minor chord too
    expect(syms('| Bm7b5 | E7b9 | Am7 |', 'colour')).toBe('Bm7b5 E7b9 Am7');
    expect([syms('| Bm7b5 | E7 | Am7 |', 'darkest'), syms('| Bm7b5 | E7 | Am7 |', 'dark')]).toEqual(['Bm7b5(no11) E7alt Am7', 'Bm7b5 E7alt Am7']); // Super Locrian has no 11
    expect([syms('| Bm7b5/A |', 'darkest'), syms('| Bm7b5/E |', 'darkest'), syms('| Bm11b5 |', 'darkest')]).toEqual(['Bm7b5(no11)/A', 'Bm7b5/E', 'Bm11b5']);
    expect(syms('| G13 | G7b9 | Cmaj7#11 | N.C. |', 'dark')).toBe('G13 G7b9 Cmaj7#11 N.C.');
  });
  it('plays only notes of the scale shown, in every key, and follows the dial from the next chord', () => {
    for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']) for (const q of ['7', 'maj7', 'm7', 'm7b5']) for (const dial of ['colour', 'dark', 'darkest'] as Dial[]) {
      const c = parseChartText(`| ${root}${q} |`), sc = dialScale(c.segments[0]!.chord, chartScales(c)[0]!, dial, true);
      const v = createAutoComper({ chart: c, drill: getVoicingDrill(BAND_COMP_DRILL), range: BAND_COMP_RANGE, choruses: 1, suggest: 'plan', chord: (s) => dialChord(s.chord, sc) }).at(1)!;
      expect(v.notes.length).toBe(4);
      for (const m of v.notes) expect(sc.rels, `${root}${q} ${dial}`).toContain(mod(m - c.segments[0]!.chord.root.pc, 12));
    }
    let alt = false;
    const c = parseChartText('| G7 | C7 |'), p = createAutoComper({ chart: c, drill: getVoicingDrill(BAND_COMP_DRILL), range: BAND_COMP_RANGE, choruses: 1, suggest: 'plan', chord: (s) => (alt ? dialChord(s.chord, getScale('altered')) : s.chord) });
    const has = (beat: number, root: number, rel: number) => p.at(beat)!.notes.some((m) => mod(m - root, 12) === rel);
    expect(has(1, 7, 8)).toBe(false);
    alt = true;
    expect(has(5, 0, 8)).toBe(true);
  });
});

describe('the chart to voice on the dial', () => {
  const on = (t: string, dial: Dial, c = parseChartText(t)) => dialChart(c, chartScales(c), dial);
  const syms = (c: Chart) => c.segments.map((s) => s.sym + (s.added ? `:${s.added}` : '')).join(' ');
  it('colours plain chords and marks them; Inside is the chart itself', () => {
    const c = parseChartText('| Dm7 | G7 | Cmaj7 | % |');
    expect(dialChart(c, chartScales(c), 'mine')).toBe(c);
    expect(syms(on('| Dm7 | G7 | Cmaj7 | % |', 'colour'))).toBe('Dm7 G7#11:dial Cmaj7 Cmaj7');
    expect(syms(on('| Dm7 G7 | Cmaj7 |', 'dark'))).toBe('Dm7 G7alt:dial Cmaj7#5:dial');
    expect(on('| Dm7 G7 | Cmaj7 |', 'dark').segments.map((s) => s.startBeat)).toEqual([0, 2, 4]);
  });
  it('leaves the halves 13 → alt made, and colours a substitute under its own mark', () => {
    const o = { alt: 'alt', override: false, at: 'half', which: 'resolving', approach: 'off', loop: false } as const;
    const split = reharm(parseChartText('| Dm7 | G7 | Cmaj7 |'), { ...o, tension: true });
    expect(syms(on('', 'dark', split))).toBe(syms(split).replace('Cmaj7', 'Cmaj7#5:dial'));
    const sub = reharm(parseChartText('| Dm7 | G7 | Cmaj7 |'), { ...o, tension: false, domSub: 'tritone' });
    expect(syms(on('', 'colour', sub))).toBe('Dm7 Db7#11:sub Cmaj7');
  });
  it('a scale picked stands, in the chord too', () => {
    const c = parseChartText('| G7 | Cmaj7 |'), pick = (scale: string) => chartScales(c, pickScale({}, 0, c.segments[0]!, scale, 'none'));
    expect(syms(dialChart(c, pick('mixolydian'), 'dark'))).toBe('G7 Cmaj7#5:dial');
    expect(syms(dialChart(c, pick('altered'), 'colour'))).toBe('G7alt:dial Cmaj7');
  });
  it('Darkest: no style plays the 11 of a half-diminished chord, in any key', () => {
    for (const d of Object.values(VOICING_DRILLS)) for (const k of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']) {
      const c = on(`| ${k}m7b5 |`, 'darkest'), ch = c.segments[0]!.chord;
      expect(ch.no11).toBe(true);
      for (const how of ['plan', 'smoothest'] as const) for (const v of suggestedVoicings(c, d, d.reach === 'wide' ? WIDE_RANGE : LH_RANGE, how)) {
        for (const m of v) expect(getScale('super-locrian').rels, `${d.id} ${k}`).toContain(mod(m - ch.root.pc, 12));
      }
    }
  });
  it('every style with colours has a voicing for every chord, in every key', () => {
    for (const d of Object.values(VOICING_DRILLS)) for (const k of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']) for (const dial of ['colour', 'dark', 'darkest'] as Dial[]) {
      const c = on(`| ${k}maj7 | ${k}7 | ${k}m7 | ${k}m7b5 |`, dial);
      const v = suggestedVoicings(c, d, d.reach === 'wide' ? WIDE_RANGE : LH_RANGE, 'smoothest');
      v.forEach((notes, i) => expect(notes.length, `${d.id} ${c.segments[i]!.sym}`).toBeGreaterThan(1));
    }
  });
});
