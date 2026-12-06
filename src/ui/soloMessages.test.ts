import { describe as suite, expect, it } from 'vitest';
import { parseChartText } from '../core/chart';
import type { SoloNote } from '../core/solo';
import { soloHintHtml, soloNoteName, soloRole, soloStatBlocks } from './soloMessages';

const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
const n = (beat: number, midi: number, fig: SoloNote['fig'], group: number, end = false): SoloNote => ({ beat, len: 0.5, midi, fig, group, end });

suite('solo words', () => {
  it('spells approach notes from their target, the rest from the chord', () => {
    const target = n(8, 64, 'target', 3); // E over Cmaj7
    expect(soloNoteName(n(7.5, 63, 'enc-above-below', 2), chart, target)).toBe('D♯4'); // below the target: a sharp
    expect(soloNoteName(n(7.5, 65, 'chr-above', 2), chart, n(8, 64, 'target', 3))).toBe('F4');
    expect(soloNoteName(n(7.5, 63, 'chr-above', 2), chart, n(8, 62, 'target', 3))).toBe('E♭4'); // above: a flat
    expect(soloNoteName(n(4.5, 68, 'dominant', 1), chart)).toBe('A♭4'); // the ♭9 of G7
  });

  it('says what each note does', () => {
    const target = n(8, 64, 'target', 3);
    expect(soloRole(target, chart)).toBe('the 3rd of Cmaj7');
    expect(soloRole(n(7.5, 63, 'enc-above-below', 2), chart, target)).toBe('enclosure (above, half step below) into E4 (3rd of Cmaj7)');
    expect(soloRole(n(4.5, 68, 'dominant', 1), chart)).toBe('dominant ♭9 arpeggio on G7');
    expect(soloRole(n(0, 72, 'target', 0), chart)).toBe('the ♭7th of Dm7');
    expect(soloRole(n(0, 62, 'target', 0), chart)).toBe('the root of Dm7');
    expect(soloRole(n(8, 71, 'target', 0), chart)).toBe('the major 7th of Cmaj7');
    expect(soloRole(n(0, 65, 'target', 0), chart)).toBe('the ♭3rd of Dm7');
  });

  it('hints the next note and the phrase', () => {
    const ahead = [n(7, 65, 'enc-above-below', 2), n(7.5, 63, 'enc-above-below', 2), n(8, 64, 'target', 3, true)];
    const html = soloHintHtml({ chord: chart.segAt(7).chord, next: ahead[0], ahead }, chart);
    expect(html).toBe('G7 · next: <b>F4</b>, enclosure (above, half step below) into E4 (3rd of Cmaj7) · <b>F4</b> D♯4 E4 ‖');
    expect(soloHintHtml({ chord: chart.segAt(0).chord, next: null, ahead: [] }, chart)).toBe('The solo is over.');
  });

  it('stat blocks', () => {
    const b = soloStatBlocks({ played: 9, missed: 1, correct: 8, octave: 1, wrong: 0, offbeat: 0, extras: 1, timing: [0.01, -0.01] });
    expect(b[0]).toEqual({ value: '80%', label: 'notes of the solo (of 10)' });
    expect(b[3].value).toBe('0 ms');
  });
});
