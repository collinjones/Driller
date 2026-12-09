import { describe as suite, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { chartScales, fits, getScale, localKey, parsePicks, pickScale, quality, recommendScale, scaleLabels, scaleNames, scalesFor } from './scales';

const rec = (text: string) => chartScales(parseChartText(text)).map((c) => c.scale.id);

suite('chord scales', () => {
  it('spells from the chord root', () => {
    expect(scaleNames(getScale('dorian'), parseChord('Dbm7'))).toEqual(['Db', 'Eb', 'Fb', 'Gb', 'Ab', 'Bb', 'Cb']);
    expect(scaleNames(getScale('altered'), parseChord('G7alt'))).toEqual(['G', 'Ab', 'A#', 'B', 'C#', 'Eb', 'F']);
    expect(scaleNames(getScale('whole-half'), parseChord('Bdim7'))).toEqual(['B', 'C#', 'D', 'E', 'F', 'G', 'Ab', 'A#']);
  });

  it('labels each degree against the major scale', () => {
    expect(scaleLabels(getScale('dorian'))).toEqual(['1', '2', 'b3', '4', '5', '6', 'b7']);
    expect(scaleLabels(getScale('altered'))).toEqual(['1', 'b2', '#2', '3', '#4', 'b6', 'b7']);
    expect(scaleLabels(getScale('whole-half'))).toEqual(['1', '2', 'b3', '4', 'b5', 'b6', 'bb7', '7']);
  });

  it('knows which scales fit a chord', () => {
    expect(fits(getScale('dorian'), parseChord('Dm7'))).toBe(true);
    expect(fits(getScale('mixolydian'), parseChord('Dm7'))).toBe(false);
    // a plain dominant may be altered; a written tension must be in the scale
    expect(fits(getScale('altered'), parseChord('G7'))).toBe(true);
    expect(fits(getScale('mixolydian'), parseChord('G7b9'))).toBe(false);
    expect(fits(getScale('half-whole'), parseChord('G13b9'))).toBe(true);
    expect(fits(getScale('altered'), parseChord('G13'))).toBe(false);
    expect(scalesFor(parseChord('Cmaj7'), 'lydian')[0].id).toBe('lydian');
  });

  it('suggests by quality and tensions', () => {
    const r = (sym: string, next?: string) => recommendScale(parseChord(sym), { next: next ? parseChord(next) : undefined });
    expect(r('Cmaj7')).toBe('ionian');
    expect(r('Cmaj7#11')).toBe('lydian');
    expect(r('Dm7', 'G7')).toBe('dorian');
    expect(r('Bm7b5')).toBe('locrian');
    expect(r('G7', 'Cmaj7')).toBe('mixolydian');
    expect(r('G7', 'Cm7')).toBe('phrygian-dom');
    expect(r('Db7', 'Cmaj7')).toBe('lydian-dom');
    expect(r('G7alt')).toBe('altered');
    expect(r('G13b9')).toBe('half-whole');
    expect(r('G7b9')).toBe('phrygian-dom');
    expect(r('Cm6')).toBe('melodic-minor');
    expect(r('C#dim7')).toBe('whole-half');
    expect(r('G7sus')).toBe('mixolydian');
  });

  it('reads the key from the cadences, so IV is Lydian and iii Phrygian', () => {
    expect(rec('| Dm7 | G7 | Cmaj7 | Cmaj7 |')).toEqual(['dorian', 'mixolydian', 'ionian', 'ionian']);
    // Autumn Leaves: Ebmaj7 is bVI of G minor; Gm7 the minor tonic
    expect(rec('| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |'))
      .toEqual(['dorian', 'mixolydian', 'ionian', 'lydian', 'locrian', 'phrygian-dom', 'aeolian', 'aeolian']);
    expect(rec('| Cmaj7 | Fmaj7 | Em7 | Am7 | Dm7 G7 | Cmaj7 |')).toEqual(['ionian', 'lydian', 'phrygian', 'aeolian', 'dorian', 'mixolydian', 'ionian']);
    expect(localKey(parseChartText('| Dm7 G7 | Cmaj7 | Gm7 C7 | Fmaj7 |'), 3)).toEqual({ tonic: 5, minor: false });
  });

  it("keeps the player's pick while the chord's quality is the same, in any key", () => {
    const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
    const choices = chartScales(chart);
    let picks = pickScale({}, 2, chart.segments[2], 'lydian', choices[2].suggested);
    expect(picks).toEqual({ 2: { q: 'maj7', scale: 'lydian' } });
    const inF = chartScales(parseChartText('| Gm7 | C7 | Fmaj7 | Fmaj7 |'), picks);
    expect(inF[2].scale.id).toBe('lydian');
    expect(inF[2].overridden).toBe(true);
    expect(inF[2].pcs).toContain(11); // B natural over F
    // a different chord there now: the pick is ignored
    expect(chartScales(parseChartText('| Dm7 | G7 | Cm7 | Cm7 |'), picks)[2].scale.id).not.toBe('lydian');
    // picking the suggestion again clears it
    picks = pickScale(picks, 2, chart.segments[2], 'ionian', 'ionian');
    expect(picks).toEqual({});
    expect(quality('Bbm7b5')).toBe('m7b5');
  });

  it('cleans stored picks', () => {
    expect(parsePicks({ a: { 1: { q: 'm7', scale: 'aeolian' }, x: { q: 'm7', scale: 'aeolian' }, 2: { q: 'm7', scale: 'nope' } }, b: 3 }))
      .toEqual({ a: { 1: { q: 'm7', scale: 'aeolian' } } });
    expect(parsePicks(null)).toEqual({});
  });
});
