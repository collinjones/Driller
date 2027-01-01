// The drills made for the course: walks (4ths, drop 2, upper structures in minor 3rds), Monk's half steps, and the
// runs of four, five and six notes and of whole modes.
import { describe as suite, expect, it } from 'vitest';
import { suggestedVoicings } from './autoComp';
import { createAutoRun } from './autoLine';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { mod } from './notes';
import { CYCLE_KEYS, ONE_CHORDS, presetChartText } from './presets';
import { getRunDrill, nextRun, startRun } from './runs';
import { chartScales, recommendScale, runScale, scaleNames } from './scales';
import { checkVoicing, getVoicingDrill, isWalkStep, LH_RANGE, WIDE_RANGE, WIDE_RANGE_PRESETS } from './voicings';

const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const spell = (v: number[]) => v.map((m) => NAMES[m % 12]).join(' ');
const chart = (p: string, key?: string) => parseChartText(presetChartText(p, key));
const shown = (id: string, p: string, key?: string) => {
  const d = getVoicingDrill(id);
  return suggestedVoicings(chart(p, key), d, d.reach === 'wide' ? WIDE_RANGE : LH_RANGE, 'plan');
};

suite('voicings that walk', () => {
  it('4ths up the scale: three notes from the root on minor, five from the 3rd', () => {
    expect(shown('lh-fourths-scale', 'one-minor', 'D').slice(0, 4).map(spell)).toEqual(['D G C', 'E A D', 'F B E', 'G C F']);
    expect(shown('wide-fourths-scale', 'one-major', 'C').slice(0, 3).map(spell)).toEqual(['E A D G C', 'F B E A D', 'G C F B E']);
  });
  it('drop 2 inversions put each chord tone on top in turn', () => {
    expect(shown('wide-drop2-inv', 'one-maj6').slice(0, 5).map((v) => spell(v).split(' ').at(-1))).toEqual(['C', 'E', 'G', 'A', 'C']);
    expect(spell(shown('wide-drop2-inv', 'one-m6')[0]!)).toBe('A Eb G C');
  });
  it('drop 2 inversions of every chord the picker offers: all four, a step a bar, in every key and range', () => {
    const d = getVoicingDrill('wide-drop2-inv');
    for (const k of ONE_CHORDS) for (const key of CYCLE_KEYS) for (const { range } of WIDE_RANGE_PRESETS) {
      const c = chart(k.preset, key), chord = c.segments[0]!.chord, v = suggestedVoicings(c, d, range, 'plan'), at = `${key}${k.quality}`;
      expect(chord.sym.endsWith(k.quality), at).toBe(true);
      expect(new Set(v.map((x) => x.at(-1)! % 12)).size, at).toBe(4);
      v.forEach((x, i) => {
        // the second voice from the top of a close voicing, down an octave
        const close = [x[1]!, x[2]!, x[0]! + 12, x[3]!];
        expect(close.every((n, j) => !j || n > close[j - 1]!) && close[3]! - close[0]! < 12, `${at} ${x}`).toBe(true);
        expect(checkVoicing(x, chord, d, range).ok, `${at} ${x}`).toBe(true);
        if (i) expect(isWalkStep(v[i - 1]!, x, chord, d, range), `${at} bar ${i + 1}`).toBe(true);
      });
    }
  });
  it('drop 2 up the scale: the 6th chord and its V7♭9 as a diminished chord, by turns', () => {
    const v = shown('wide-drop2-scale', 'one-maj6');
    expect(v.slice(0, 9).map((x) => NAMES[x.at(-1)! % 12])).toEqual(['C', 'D', 'E', 'F', 'G', 'Ab', 'A', 'B', 'C']);
    v.forEach((x, i) => expect([...new Set(x.map((n) => n % 12))].sort((a, b) => a - b), `bar ${i + 1}`).toEqual(i % 2 ? [2, 5, 8, 11] : [0, 4, 7, 9]));
  });
  it('upper structures in minor 3rds stay in one diminished scale', () => {
    const v = shown('wide-upper-thirds', 'one-b9');
    expect(v[1]!.map((n, i) => n - v[0]![i]!)).toEqual([3, 3, 3, 3, 3]);
    for (const x of v) for (const n of x) expect([0, 1, 3, 4, 6, 7, 9, 10]).toContain(n % 12);
  });
  it('take one step a bar in every key', () => {
    for (const [id, p] of [['lh-fourths-scale', 'one-minor'], ['wide-fourths-scale', 'one-major'], ['wide-drop2-inv', 'one-maj6'], ['wide-drop2-scale', 'one-m6'], ['wide-upper-thirds', 'one-b9']] as const) {
      const d = getVoicingDrill(id), range = d.reach === 'wide' ? WIDE_RANGE : LH_RANGE;
      for (const k of CYCLE_KEYS) {
        const v = shown(id, p, k), c = chart(p, k).segments[0]!.chord;
        for (let i = 1; i < v.length; i++) expect(isWalkStep(v[i - 1]!, v[i]!, c, d, range), `${id} ${k} bar ${i + 1}`).toBe(true);
      }
    }
  });
});

suite('half-step voicings', () => {
  it('three notes, a half step at the bottom, one set per chord', () => {
    expect(shown('lh-bite', '251-long').map(spell)).toEqual(['E F A', 'E F A', 'B C E', 'B C E']);
    expect(shown('lh-bite', '251-alt').slice(0, 3).map(spell)).toEqual(['G Ab C', 'Bb B Eb', 'D Eb G']);
    const d = getVoicingDrill('lh-bite');
    for (const low of [55, 64]) expect(checkVoicing([low, low + 1, low + 4], parseChord('G7b9'), d, LH_RANGE).ok, String(low)).toBe(true);
    expect(checkVoicing([57, 58, 61], parseChord('G7b9'), d, LH_RANGE).ok).toBe(false);
  });
});

suite('runs of fewer notes', () => {
  const notes = (id: string, sym: string, tonic = 0) => {
    const c = parseChartText(sym), sc = runScale(getRunDrill(id).notes, chartScales(c)[0]!, c.segments[0]!.chord, tonic);
    return `${sc.scale.title}: ${scaleNames(sc.scale, c.segments[0]!.chord).join(' ')}`;
  };
  it('minor 6th: the one each chord takes', () => {
    expect(notes('run-minor6', 'Dm7')).toBe('D minor 6th: D F A B');
    expect(notes('run-minor6', 'G7')).toBe('D minor 6th: D F A B');
    expect(notes('run-minor6', 'Dm7b5')).toBe('F minor 6th: F Ab C D');
    expect(notes('run-minor6', 'G7alt')).toBe('Ab minor 6th: Ab B Eb F');
    expect(notes('run-minor6', 'Cmaj7')).toBe('A minor 6th: A C E F#');
    expect(notes('run-minor6', 'C13b9')).toBe('C minor 6th: C Eb G A');
  });
  it('blues: one scale over every chord', () => {
    const c = chart('blues', 'F');
    for (const [i, s] of chartScales(c).entries()) expect(runScale('blues', s, c.segments[i]!.chord, 5).pcs.slice().sort((a, b) => a - b), c.segments[i]!.sym).toEqual([0, 3, 5, 8, 10, 11]);
  });
  it('leaves the scale alone where there is none to take', () => {
    expect(notes('run-minor6', 'C7#5')).toMatch(/^undefined: C D E F# Ab Bb$/);
  });
});

suite('up one mode, down the next', () => {
  const run = (key: string, lo = 62, hi = 86) => {
    const c = chart('one-major', key), l = createAutoRun({ chart: c, drillId: 'run-modes', scales: chartScales(c), lo, hi, turn: 'change', start: 1, step: 0.5, swing: 0.5, choruses: 1 });
    return l.between(0, c.totalBeats).map((n) => n.midi);
  };
  it('a bar each: up from C, down from D, up from E…', () => {
    const n = run('C', 60, 96);
    expect(n.slice(0, 8)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
    expect(n.slice(8, 16)).toEqual([74, 72, 71, 69, 67, 65, 64, 62]);
    expect(n.slice(16, 18)).toEqual([64, 65]);
  });
  it('stays in the range in every key, always a step, and starts on every note of the scale', () => {
    for (const k of CYCLE_KEYS) {
      const n = run(k), tonic = parseChord(k + 'maj7').root.pc;
      expect(Math.min(...n), k).toBeGreaterThanOrEqual(62);
      expect(Math.max(...n), k).toBeLessThanOrEqual(86);
      n.slice(1).forEach((x, i) => expect(Math.abs(x - n[i]!), `${k} note ${i + 2}`).toBeLessThanOrEqual(2));
      expect(new Set(n.filter((_, i) => i % 8 === 0).map((x) => mod(x - tonic, 12))).size, k).toBeGreaterThanOrEqual(5);
    }
  });
});

suite('scales for the course\'s chords', () => {
  it('each chord of a key takes its own mode', () => {
    expect(chartScales(chart('diatonic', 'C')).map((s) => s.scale.id)).toEqual(['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian', 'ionian']);
  });
  it('a sus ♭9 chord is Phrygian, a 7♯5 whole tone', () => {
    expect(recommendScale(parseChord('G7sus4b9'))).toBe('phrygian');
    expect(recommendScale(parseChord('G7#5'))).toBe('whole-tone');
    expect(recommendScale(parseChord('G7alt'))).toBe('altered');
  });
});

suite('linking scales', () => {
  it('each chord carries on with the next note up of its own scale, from any first note', () => {
    const c = chart('25-25'), sc = chartScales(c);
    expect(c.segments.map((s) => s.sym)).toEqual(['Em7b5', 'A13b9', 'Cm7', 'F7']);
    let st = startRun(69, 1, c.segments[0]!.sym); // A over E half-diminished
    const out = [st.note];
    for (let b = 1; b < 16; b++) {
      const s = c.segAt(b);
      st = nextRun(st, { pcs: sc[s.index]!.pcs, sym: s.sym, group: [0], turn: 'edges', lo: 60, hi: 96 });
      out.push(st.note);
    }
    expect(out).toEqual([69, 70, 72, 74, 75, 76, 78, 79, 81, 82, 84, 86, 87, 89, 91, 93]);
  });
});
