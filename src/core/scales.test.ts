import { describe as suite, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { chartScales, fits, getScale, localKey, parsePicks, pentatonicOf, pickScale, quality, recommendScale, scaleLabels, scaleNames, scalesFor } from './scales';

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
    expect(r('G7', 'Cm7')).toBe('altered');
    expect(r('Db7', 'Cmaj7')).toBe('lydian-dom');
    expect(r('G7alt')).toBe('altered');
    expect(r('G13b9')).toBe('half-whole');
    // one scale for every altered V: melodic minor a half step up
    for (const s of ['G7b9', 'G7#9', 'G7b9b13', 'G7b9#11', 'G7b9#9']) { expect(r(s), s).toBe('altered'); expect(scalesFor(parseChord(s)).map((x) => x.id), s).toContain('altered'); }
    expect(scalesFor(parseChord('G7b9')).map((x) => x.id)).toEqual(expect.arrayContaining(['phrygian-dom', 'half-whole']));
    expect(r('G7sus4b9')).toBe('phrygian');
    expect(r('Cm6')).toBe('melodic-minor');
    expect(r('C#dim7')).toBe('whole-half');
    expect(r('G7sus')).toBe('mixolydian');
  });

  it('reads the key from the cadences, so IV is Lydian and iii Phrygian', () => {
    expect(rec('| Dm7 | G7 | Cmaj7 | Cmaj7 |')).toEqual(['dorian', 'mixolydian', 'ionian', 'ionian']);
    // Autumn Leaves: Ebmaj7 is bVI of G minor; Gm7 the minor tonic
    expect(rec('| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |'))
      .toEqual(['dorian', 'mixolydian', 'ionian', 'lydian', 'locrian', 'altered', 'dorian', 'dorian']);
    expect(rec('| Cmaj7 | Fmaj7 | Em7 | Am7 | Dm7 G7 | Cmaj7 |')).toEqual(['ionian', 'lydian', 'phrygian', 'aeolian', 'dorian', 'mixolydian', 'ionian']);
    expect(localKey(parseChartText('| Dm7 G7 | Cmaj7 | Gm7 C7 | Fmaj7 |'), 3)).toEqual({ tonic: 5, minor: false });
  });

  it("goes by the song's key where no cadence is near", () => {
    const eb = { tonic: 3, minor: false }, ids = (t: string, home?: typeof eb) => chartScales(parseChartText(t), {}, home).map((c) => c.scale.id);
    // Cm7 is the vi of Eb: with nothing to say so, the last chord made it Fm's
    expect(ids('| Cm7 | Fm7/C | Fm7 |')).toEqual(['dorian', 'dorian', 'dorian']);
    expect(ids('| Cm7 | Fm7/C | Fm7 |', eb)).toEqual(['aeolian', 'dorian', 'dorian']);
    // a cadence near says more than the song's key: a bridge's own
    expect(ids('| Dm7 | G7 | Cmaj7 | Am7 | Dm7 | G7 | Cmaj7 |', eb)[3]).toBe('aeolian');
    expect(localKey(parseChartText('| Cm7 | Fm7 | Am7b5 | D7 | Gm7 |'), 0, eb)).toEqual({ tonic: 7, minor: true });
    // but a V into the key's own vi or ii isn't a new key: G7 round the repeat into Cm7
    const loop = '|: Cm7 | Fm7/C | Fm7 | Gm7 | Abmaj7 | Bb7 | Ebmaj7 | G7alt :|';
    expect(ids(loop)[0]).toBe('dorian');
    expect(ids(loop, eb).slice(0, 4)).toEqual(['aeolian', 'dorian', 'dorian', 'phrygian']);
    expect(ids('| Ebmaj7 | C7 | Fm7 | Bb7 |', eb)[2]).toBe('dorian');
    // eight bars off is near, nine isn't
    const far = (bars: number) => localKey(parseChartText(`| Cm7 |${' Fm7 |'.repeat(bars - 2)} D7 | Gmaj7 |`), 0, eb).tonic;
    expect([far(8), far(9)]).toEqual([7, 3]);
  });

  it('the parallel key, where a chord and one beside it are at home there and foreign to the key the cadence says', () => {
    // Windows' last line: the next V is F#7 to Bm, back at the top, but these are IV iii ii of B major
    const c = parseChartText('| Bm7 | C#m7b5 | F#7 | Bm7 | Emaj7 | D#m7 | C#m7 | C7#11 |');
    expect(chartScales(c).slice(4).map((x) => x.scale.id)).toEqual(['lydian', 'phrygian', 'dorian', 'lydian-dom']);
    expect([0, 4, 5, 6, 7].map((i) => localKey(c, i).minor)).toEqual([true, false, false, false, true]);
    // borrowed chords come in company: two from C minor, one on its own stays as it was
    const C = { tonic: 0, minor: false };
    expect(localKey(parseChartText('| Cmaj7 | Ebmaj7 | Abmaj7 | G7 |'), 2, C).minor).toBe(true);
    expect(localKey(parseChartText('| Cmaj7 | Abmaj7 | G7 |'), 1, C).minor).toBe(false);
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
    // the suggestion itself, picked over what Think's dial says there (Lydian augmented): it's kept
    picks = pickScale({}, 2, chart.segments[2], 'ionian', 'lydian-aug');
    expect(chartScales(chart, picks)[2]).toMatchObject({ scale: { id: 'ionian' }, overridden: true });
  });

  it('cleans stored picks', () => {
    expect(parsePicks({ a: { 1: { q: 'm7', scale: 'aeolian' }, x: { q: 'm7', scale: 'aeolian' }, 2: { q: 'm7', scale: 'nope' } }, b: 3 }))
      .toEqual({ a: { 1: { q: 'm7', scale: 'aeolian' } } });
    expect(parsePicks(null)).toEqual({});
  });
});

suite('modal charts and pentatonics', () => {
  const ids = (t: string) => chartScales(parseChartText(t)).map((c) => c.scale.id);
  it('a chart of minor chords alone is Dorian throughout; a minor key ends Dorian too: no b6 against the 5th', () => {
    expect(new Set(ids('| Dm7 | Dm7 | Ebm7 | Dm7 |'))).toEqual(new Set(['dorian']));
    expect(ids('| Dm7b5 | G7b9 | Cm7 |')[2]).toBe('dorian');
    expect(ids('| Fm7 | Dbmaj7 | Fm7 |')[2]).toBe('dorian');
    // held into a new key, it stays one chord
    expect(ids('| Dm7b5 | G7 | Cm7 | Cm7 | Fm7 | Bb7 | Ebmaj7 |').slice(2, 4)).toEqual(['dorian', 'dorian']);
  });
  const penta = (t: string) => { const c = parseChartText(t); return chartScales(c).map((x, i) => pentatonicOf(x, c.segments[i]!.chord)); };
  it('one pentatonic, on the 5th of the key, over a whole ii-V-I', () => {
    const p = penta('| Dm7 | G7 | Cmaj7 |');
    for (const x of p) { expect([...x.pcs].sort((a, b) => a - b)).toEqual([2, 4, 7, 9, 11]); expect(x.scale.title).toBe('G major pentatonic'); }
  });
  it('stays inside every scale it is cut from, and leaves the rest whole', () => {
    const c = parseChartText('| Dm7b5 | G7alt | Cm(maj7) | F7#11 | Bbmaj7#11 | G7b9 |');
    const all = chartScales(c), cut = all.map((x, i) => pentatonicOf(x, c.segments[i]!.chord));
    cut.forEach((x, i) => expect(all[i]!.pcs).toEqual(expect.arrayContaining(x.pcs)));
    expect(cut.map((x) => x.pcs.length)).toEqual([5, 5, 5, 5, 5, 5]);
    expect(cut[1]!.scale.title).toBe('Db major pentatonic');
  });
});
