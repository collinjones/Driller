import { describe, expect, it } from 'vitest';
import { parseChartText } from '../core/chart';
import { createGrader } from '../core/grader';
import { ConstantTempoMap } from '../core/tempoMap';
import { messageFor, statBlocks, summaryParagraphs } from './messages';

const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
const map = new ConstantTempoMap(0, 120);
const grader = () => createGrader({ chart, exerciseId: 'guide-half', tempoMap: map, tolerance: 0.1 });

describe('messages', () => {
  it('names the note, its function and the chord', () => {
    const g = grader();
    const m = messageFor(g.noteOn(65, 0)!, 2, chart);
    expect(m.tone).toBe('good');
    expect(m.main).toBe('✓ F, the ♭3 of Dm7');
    expect(m.log).toContain('bar 1, beat 1');
  });
  it('says what was expected for a wrong note', () => {
    const g = grader();
    const m = messageFor(g.noteOn(69, 0)!, 2, chart);
    expect(m.tone).toBe('bad');
    expect(m.main).toBe('✗ A is the 5 of Dm7');
    expect(m.sub).toBe('Expected <b>F</b> (♭3) or <b>C</b> (♭7).');
  });
  it('explains a non-nearest move with spelled notes', () => {
    const g = grader();
    g.noteOn(72, 1); // C5 on beat 3 of Dm7
    const m = messageFor(g.noteOn(65, 2)!, 2, chart); // F4 on G7: correct pitch, but B4 was 1 semitone away
    expect(m.tone).toBe('warn');
    expect(m.sub).toContain('From <b>C5</b> the closest guide tone is <b>B4</b> (1 semitone). You moved 7.');
    expect(m.log).toContain('bar 2, beat 1');
  });
  it('reports bar and beat correctly in 3/4', () => {
    const waltz = parseChartText('3/4 | Dm7 | G7 |');
    const g = createGrader({ chart: waltz, exerciseId: 'chord-quarter', tempoMap: map, tolerance: 0.1 });
    expect(messageFor(g.noteOn(71, map.beatToTime(4))!, 1, waltz).log).toContain('bar 2, beat 2');
  });
  it('summarises timing tendencies', () => {
    const g = grader();
    [0, 1, 2, 3].forEach((b) => g.noteOn(65, map.beatToTime(b * 2) - 0.04));
    g.tick(100);
    const s = g.summary();
    expect(summaryParagraphs(s).paragraphs[0]).toContain('rushing');
    expect(statBlocks(s)[0].value).toBe('50%'); // 4 played of 8 targets
  });
});
