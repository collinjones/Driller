import { describe as suite, expect, it } from 'vitest';
import { describe, parseChord, spellIn } from './chords';
import { midiName, parseNote, spell } from './notes';
import { nearestTargets } from './exercises';
import { parseChartText, splitBeats } from './chart';
import { presetChartText, PRESETS, CYCLE_KEYS } from './presets';

const names = (sym: string) => parseChord(sym).members.map((m) => m.name).join(' ');
const guides = (sym: string) => parseChord(sym).guide.map((m) => m.name).join(' ');

suite('notes', () => {
  it('spells intervals from a root', () => {
    expect(spell(parseNote('Db'), 7, 10)).toBe('Cb');
    expect(spell(parseNote('F#'), 3, 4)).toBe('A#');
    expect(spell(parseNote('B'), 7, 9)).toBe('Ab');
  });
  it('names MIDI notes', () => {
    expect(midiName(60)).toBe('C4');
    expect(midiName(70)).toBe('Bb4');
  });
});

suite('chords', () => {
  it.each([
    ['Dm7', 'D F A C', 'F C'],
    ['G7', 'G B D F', 'B F'],
    ['Cmaj7', 'C E G B', 'E B'],
    ['Db7', 'Db F Ab Cb', 'F Cb'],
    ['Dm7b5', 'D F Ab C', 'F C'],
    ['Bdim7', 'B D F Ab', 'D Ab'],
    ['C6', 'C E G A', 'E A'],
    ['Cm6', 'C Eb G A', 'Eb A'],
    ['G7alt', 'G B Db Eb F', 'B F'],
    ['C7sus4', 'C F G Bb', 'F Bb'],
    ['B7', 'B D# F# A', 'D# A'],
    ['CmMaj7', 'C Eb G B', 'Eb B'],
    ['C-7', 'C Eb G Bb', 'Eb Bb'],
    ['CΔ7', 'C E G B', 'E B'],
  ])('%s', (sym, tones, guide) => {
    expect(names(sym)).toBe(tones);
    expect(guides(sym)).toBe(guide);
  });

  it('rejects nonsense', () => {
    expect(() => parseChord('H7')).toThrow();
    expect(() => parseChord('Cqq')).toThrow();
  });

  it('describes non-chord tones by function', () => {
    const g7 = parseChord('G7');
    expect(describe(69, g7).label).toBe('9');
    expect(describe(68, g7)).toMatchObject({ label: 'b9', name: 'Ab' });
    expect(describe(75, g7)).toMatchObject({ label: 'b13', name: 'Eb' });
    expect(describe(70, g7)).toMatchObject({ label: '#9', name: 'A#' });
  });

  it('spells octaves correctly across B/C', () => {
    expect(spellIn(71, parseChord('Db7'))).toBe('Cb5');
    expect(spellIn(72, parseChord('C#7'))).toBe('B#4');
    expect(spellIn(64, parseChord('Cmaj7'))).toBe('E4');
  });
});

suite('voice leading', () => {
  it('finds the nearest guide tone', () => {
    const g7 = parseChord('G7').guidePcs;
    expect(nearestTargets(72, g7)).toEqual({ distance: 1, notes: [71] }); // C5 -> B4
    expect(nearestTargets(65, g7)).toEqual({ distance: 0, notes: [65] }); // F4 common tone
  });
  it('returns both notes on a tie', () => {
    // from D4: guide tones of A7 are C# and G -> C#4 (1 down) vs ... E? use Bb7 (D, Ab): D is common
    expect(nearestTargets(62, [1, 3]).notes).toEqual([61, 63]);
  });
});

suite('chart text', () => {
  it('splits beats', () => {
    expect(splitBeats(4, 1)).toEqual([4]);
    expect(splitBeats(4, 3)).toEqual([2, 1, 1]);
    expect(splitBeats(3, 2)).toEqual([2, 1]);
  });

  it('parses bars, splits and %', () => {
    const c = parseChartText('| Dm7 G7 | Cmaj7 | % |');
    expect(c.totalBeats).toBe(12);
    expect(c.segments.map((s) => [s.sym, s.startBeat, s.beats])).toEqual([
      ['Dm7', 0, 2], ['G7', 2, 2], ['Cmaj7', 4, 4], ['Cmaj7', 8, 4],
    ]);
    expect(c.segAt(13).sym).toBe('Dm7'); // wraps into the next chorus
  });

  it('supports time signatures', () => {
    const c = parseChartText('3/4 | Cm7 | F7 | 4/4 | Bbmaj7 |');
    expect(c.bars.map((b) => [b.startBeat, b.beats])).toEqual([[0, 3], [3, 3], [6, 4]]);
    expect(c.barAt(4)).toMatchObject({ beatInBar: 1 });
    expect(c.barAt(4).bar.index).toBe(1);
  });

  it('reports errors', () => {
    expect(() => parseChartText('')).toThrow(/empty/);
    expect(() => parseChartText('| C7 D7 E7 F7 G7 |')).toThrow(/5 chords/);
    expect(() => parseChartText('| % |')).toThrow();
  });
});

suite('presets', () => {
  it('every preset parses in every key', () => {
    for (const p of PRESETS) {
      for (const k of [undefined, 'all', ...CYCLE_KEYS]) expect(() => parseChartText(presetChartText(p.id, k))).not.toThrow();
    }
  });
  it('transposes with key-appropriate spelling', () => {
    expect(presetChartText('251-long', 'Gb')).toBe('| Abm7 | Db7 | Gbmaj7 | Gbmaj7 |');
    expect(presetChartText('251-long', 'B')).toBe('| C#m7 | F#7 | Bmaj7 | Bmaj7 |');
    expect(presetChartText('blues', 'F')).toContain('| Bdim7 |');
  });
});

suite('a ♭13 beside a ♭5', () => {
  it('is a ♭13, not a ♯5 (G on Bm7♭5, A♭ on C7♭5); a written ♯5 stays one', () => {
    expect(describe(67, parseChord('Bm7b5'))).toMatchObject({ label: 'b13', name: 'G' });
    expect(describe(68, parseChord('C7b5'))).toMatchObject({ label: 'b13', name: 'Ab' });
    expect(describe(68, parseChord('C+')).label).toBe('#5');
  });
});
