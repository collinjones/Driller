import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { mod, parseNote } from './notes';
import { chartScales, getScale, localKey, recommendScale, scalesFor } from './scales';
import { DIALS, dialScale, keyRuns, thinkOf, waysInto, type Dial } from './think';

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
    ['C7', 'mixolydian', 'Gm', '5', '5 b7 9', 'V F major'],
    ['C7', 'lydian-dom', 'Gm', '5', '5 b7 9', 'IV G melodic minor'],
    ['C7sus', 'mixolydian', 'Bb', 'b7', 'b7 9 4', 'V F major'],
    ['C7alt', 'altered', 'Dbm', 'b9', 'b9 3 b13', 'VII Db melodic minor'],
    ['C13b9', 'half-whole', 'Dbdim7', 'b9', 'b9 3 5 b7', ' C Half-whole diminished'],
    ['C7#5', 'whole-tone', 'C+', 'R', 'R 3 b13', ' C Whole tone'],
    ['Cm7b5', 'locrian', 'Ebm', 'b3', 'b3 b5 b7', 'VII Db major'],
    ['Cm7b5', 'locrian-2', 'Ebm', 'b3', 'b3 b5 b7', 'VI Eb melodic minor'],
    ['A7b9', 'phrygian-dom', 'Bbdim7', 'b9', 'b9 3 5 b7', 'V D harmonic minor'],
  ])('%s over %s: %s from the %s', (sym, scale, shape, from, over, name) => {
    const t = think(sym, scale);
    expect([t.shape.sym, t.shape.label, labels(t.shape.notes), `${t.scale.step} ${t.scale.name}`]).toEqual([shape, from, over, name]);
  });

  it('a diminished 7th is the 7b9 a half step below', () => {
    expect(think('Cdim7').shape).toMatchObject({ sym: 'B7b9', interval: 'a half step down' });
  });

  it('G7b9 with half-whole picked: nothing in it to avoid', () => {
    const t = think('G7b9', 'half-whole');
    expect([t.shape.sym, t.mode.name, t.scale.own]).toEqual(['Abdim7', 'G Half-whole diminished', true]);
    expect(t.mode.notes.some((n) => n.tense)).toBe(false);
  });

  it('every altered V is one thought: the minor triad and melodic minor a half step up', () => {
    for (const s of ['G7b9', 'G7#9', 'G7b9b13', 'G7b9#11', 'G7alt']) { const t = think(s); expect([t.shape.sym, t.scale.name], s).toEqual(['Abm', 'Ab melodic minor']); expect(t.mode.notes.some((n) => n.name === 'C' || n.tense), s).toBe(false); }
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

  it('the shape\'s notes lead into the next chord: Bb minor into Dm, Bb falls to A, Db rises to D, F stays', () => {
    const t = think('A7alt', undefined, 'Dm7');
    expect(t.shape.sym).toBe('Bbm');
    expect(t.moves.map((m) => [m.to.name, m.by])).toEqual([['A', -1], ['D', 1], ['F', 0]]);
    expect(think('A7alt').moves).toEqual([]);
  });

  it('names a root as players do, and spells the shape from it', () => {
    expect(notes(think('Ab7alt').shape.notes)).toBe('A C E');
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
    expect(['F7alt', 'F7', 'G7b9', 'E7#9', 'C7b9#11'].map(c)).toEqual(['Gbm Db Db F Ab b13 R #9', 'Gbm Db Db F Ab b13 R #9', 'Abm Eb Eb G Bb b13 R #9', 'Fm C C E G b13 R #9', 'Dbm Ab Ab C Eb b13 R #9']);
  });

  it('the same notes from the shape\'s root, where that is a familiar scale', () => {
    expect(['Gbmaj7#11', 'G7', 'Am7b5', 'Dm7', 'G7alt'].map((s) => think(s).scale.also)).toEqual(['Bb natural minor', 'D Dorian', 'C Dorian', undefined, undefined]);
  });

  it('a ii-V-I is one parent, C major; in a minor key the V borrows melodic minor a half step up', () => {
    const parents = (text: string) => { const c = parseChartText(text), sc = chartScales(c); return c.segments.map((s, i) => { const t = thinkOf(s.chord, sc[i]!.scale, undefined, localKey(c, i)).scale; return `${t.step} ${t.short}`; }); };
    expect(parents('| Dm7 | G7 | Cmaj7 |')).toEqual(['II C major', 'V C major', 'I C major']);
    expect(parents('| Dm7b5 | G7b9 | Cm7 |')).toEqual(['II C nat. min', 'VII Ab mel. min', 'II Bb major']);
    expect(parents('| Dm7b5 | G7 | Cm7 |')).toEqual(['II C nat. min', 'VII Ab mel. min', 'II Bb major']);
    expect(parents('| Dm7b5 | G7alt | Cm(maj7) |')).toEqual(['II C nat. min', 'VII Ab mel. min', 'I C mel. min']);
    expect(parents('| Dm7 | Dm7 | Ebm7 | Dm7 |')).toEqual(['II C major', 'II C major', 'II Db major', 'II C major']);
  });

  it('over a minor ii-V-i: G minor, Bb minor, then F major', () => {
    const c = parseChartText('| Em7b5 | A7alt | Dm7 | Dm7 |'), sc = chartScales(c);
    expect(c.segments.map((s, i) => thinkOf(s.chord, sc[i]!.scale).shape.sym)).toEqual(['Gm', 'Bbm', 'F', 'F']);
  });
});

const chartThinks = (text: string, dial: Dial = 'mine') => {
  const c = parseChartText(text), sc = chartScales(c);
  return { c, ts: c.segments.map((s, i) => thinkOf(s.chord, dialScale(s.chord, sc[i]!, dial), undefined, localKey(c, i), dial)) };
};

describe('think: the dial, from inside to dark', () => {
  const plays = (text: string, dial: Dial) => chartThinks(text, dial).ts.map((t) => t.scale.short);
  it('a major ii-V-I', () => {
    const t = '| Dm7 | G7 | Cmaj7 |';
    expect(plays(t, 'mine')).toEqual(['C major', 'C major', 'C major']);
    expect(plays(t, 'colour')).toEqual(['C major', 'D mel. min', 'G major']);
    expect(plays(t, 'dark')).toEqual(['C major', 'Ab mel. min', 'A mel. min']);
    expect(chartThinks(t, 'colour').ts.map((x) => x.colour?.sym)).toEqual([undefined, 'A', 'D']);
    expect(chartThinks(t, 'dark').ts[2]!.shape.sym).toBe('E'); // E G# B
  });
  it('a minor ii-V-i', () => {
    const t = '| Dm7b5 | G7b9 | Cm7 |';
    expect(plays(t, 'mine')).toEqual(['C nat. min', 'Ab mel. min', 'Bb major']);
    expect(plays(t, 'colour')).toEqual(['F mel. min', 'Ab mel. min', 'Bb major']);
  });
  it('a written colour, a slash bass and the player\'s own pick stand', () => {
    expect(plays('| G13 | Cmaj7 |', 'dark')[0]).toBe('C major');
    expect(plays('| G7#11 | Cmaj7 |', 'dark')[0]).toBe('D mel. min');
    expect(plays('| Cmaj7/F | Dm7 |', 'colour')[0]).toBe(plays('| Cmaj7/F | Dm7 |', 'mine')[0]);
    const c = parseChartText('| G7 | Cmaj7 |'), picked = chartScales(c, { 0: { q: '7', scale: 'whole-tone' } })[0]!;
    for (const d of DIALS) expect(dialScale(c.segments[0]!.chord, picked, d.id).id).toBe('whole-tone');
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
    expect(runs('| Dm7 | G7 | Cmaj7 |', 'dark')).toEqual([null, null, null]);
  });
  it('not one chord held, nor N.C.', () => {
    expect(runs('| Dm7 | Dm7 | Dm7 |')).toEqual([null, null, null]);
    expect(runs('| N.C. | G7 | Cmaj7 |')).toEqual([null, '[C major', 'C major]']);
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
