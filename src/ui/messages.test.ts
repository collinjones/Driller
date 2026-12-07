import { describe, expect, it } from 'vitest';
import { parseChartText } from '../core/chart';
import { createGrader } from '../core/grader';
import { ConstantTempoMap } from '../core/tempoMap';
import { createVoicingGrader } from '../core/voicingGrader';
import { getVoicingDrill, LH_RANGE } from '../core/voicings';
import { applyFormPicks } from '../core/formPicks';
import { abBadge } from './format';
import { messageFor, statBlocks, summaryParagraphs, voicingMessage, voicingRecipe, voicingStatBlocks, voicingSummaryParagraphs } from './messages';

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

describe('voicing messages', () => {
  const four = getVoicingDrill('lh-rootless-4');
  const vmap = new ConstantTempoMap(0, 60);
  const vg = () => createVoicingGrader({ chart, drillId: 'lh-rootless-4', tempoMap: vmap, range: LH_RANGE });
  const strike = (g: ReturnType<typeof vg>, notes: number[], t: number) => {
    notes.forEach((n) => g.noteOn(n, t));
    const evs = g.tick(t + 0.2);
    notes.forEach((n) => g.noteOff(n));
    return evs[0];
  };
  const msg = (e: Parameters<typeof voicingMessage>[0]) => voicingMessage(e, chart, four, LH_RANGE);

  it('a bend that counts says what it bent and saved; one that didn\'t, why not', () => {
    const g = vg();
    const ok = strike(g, [53, 57, 60, 64], 0); // Dm7 F A C E: right
    if (ok.kind !== 'voicing') throw new Error('no voicing');
    const bent = msg({ ...ok, bend: { bends: ['shape'], saved: 5, need: 4, ok: true, planned: false } });
    expect(bent.main).toContain('class="bent-tag"');
    expect(bent.sub).toContain('Broke a rule (another inversion) to save 5 semitones');
    expect(bent.log).toContain('broke: shape');
    const planned = msg({ ...ok, bend: { bends: ['root'], saved: 1, need: 4, ok: true, planned: true } });
    expect(planned.sub).toContain('Broke a rule (the root in): it sets up the next changes');
    const wrong = strike(vg(), [57, 60, 64, 65], 0); // A C E F: not an A or B shape
    if (wrong.kind !== 'voicing') throw new Error('no voicing');
    const short = msg({ ...wrong, bend: { bends: ['shape'], saved: 1, need: 4, ok: false, planned: false } });
    expect(short.tone).toBe('bad');
    expect(short.sub).toMatch(/^Breaking a rule \(another inversion\) counts only when it saves 4 semitones or more: this saved 1 semitone\. /);
    expect(msg({ ...wrong, bend: { bends: ['shape'], saved: null, need: 2, ok: false, planned: false } }).sub).toContain('there was nothing to move from');
  });

  it('spells out the recipe for a chord', () => {
    expect(voicingRecipe(chart.segments[1].chord, four)).toBe('4 notes. A: 3 · 13 · ♭7 · 9 (<b>B E F A</b>). B: ♭7 · 9 · 3 · 13 (<b>F A B E</b>). 5 also fits.');
    expect(voicingRecipe(chart.segments[1].chord, getVoicingDrill('lh-rootless-alt'))).toBe('4 notes. A: 3 · 13 · ♭7 · 9 (<b>B E F A</b>). B: ♭7 · 9 · 3 · 13 (<b>F A B E</b>). ♭9, ♯9, 5 and ♭13 also fit.');
    expect(voicingRecipe(chart.segments[1].chord, getVoicingDrill('lh-guide-pairs'))).toBe('Use the 3 and ♭7: <b>B</b> and <b>F</b>.');
    // shells, with a hand that reaches a 9th: the R·7·10 isn't offered
    const shells = getVoicingDrill('lh-shells-3');
    expect(voicingRecipe(chart.segments[1].chord, shells, { ...LH_RANGE, reach: 14 })).toBe('3 notes. R·3·7: R · 3 · ♭7 (<b>G B F</b>).');
    // two-note shells: R·10 is named as a 10th, and only offered to a hand that reaches one
    const two = getVoicingDrill('lh-shells-2');
    expect(voicingRecipe(chart.segments[1].chord, two, { ...LH_RANGE, reach: 16 })).toBe('2 notes. R·7: R · ♭7 (<b>G F</b>). R·10: R · 10 (<b>G B</b>). R·3: R · 3 (<b>G B</b>).');
    expect(voicingRecipe(chart.segments[1].chord, two, { ...LH_RANGE, reach: 14 })).toBe('2 notes. R·7: R · ♭7 (<b>G F</b>). R·3: R · 3 (<b>G B</b>).');
    expect(voicingRecipe(chart.segments[1].chord, shells)).toContain('R·7·10');
  });
  it('praises the smoothest move and follows the top note', () => {
    const g = vg();
    expect(msg(strike(g, [53, 57, 60, 64], 0)).main).toBe(`✓ Dm7 ${abBadge('A')}`);
    const m = msg(strike(g, [53, 57, 59, 64], 3.5)); // anticipated
    expect(m.tone).toBe('good');
    expect(m.sub).toBe('Smoothest move: 1 semitone in total, 3 notes held. Top note stays on E4.');
    expect(m.log).toContain('bar 1, beat 4&');
  });
  it('names a wrong note and a big move', () => {
    const g = vg();
    strike(g, [53, 57, 60, 64], 0);
    const big = msg(strike(g, [59, 64, 65, 69], 4));
    expect(big.tone).toBe('warn');
    expect(big.main).toBe(`~ Right notes, but not the closest move ${abBadge('A')}`); // B E F A: the 3rd at the bottom
    expect(big.sub).toContain(`Smoothest: ${abBadge('B')} <b>F3 A3 B3 E4</b> (1 semitone). The smoothest was the B form, not A.`);
    expect(big.log).toContain('B3 E4 F4 A4 · A');
    const wrong = msg(strike(g, [52, 55, 59, 60], 8));
    expect(wrong.main).toBe('✗ C is the root of Cmaj7');
    expect(msg(strike(g, [52, 55, 62, 71], 12)).main).toBe('✗ Right notes, but not an A or B shape'); // E G D B, spread; bar 4 (Cmaj7 again)
  });
  it('says when a voicing is wider than the hand', () => {
    const ninth = { ...LH_RANGE, reach: 14 };
    const shells = getVoicingDrill('lh-shells-3');
    const g = createVoicingGrader({ chart, drillId: 'lh-shells-3', tempoMap: vmap, range: ninth });
    const m = voicingMessage(strike(g, [50, 60, 65], 0), chart, shells, ninth); // D3 C4 F4: R·7·10 of Dm7, a 10th
    expect(m.main).toBe('~ Right notes, but wider than your hand');
    expect(m.sub).toContain('spans 15 semitones; your hand span is set to a 9th (14)');
  });
  it('summarises smoothness and the top line', () => {
    const g = vg();
    strike(g, [53, 57, 60, 64], 0);
    strike(g, [53, 57, 59, 64], 4);
    strike(g, [52, 57, 59, 62], 8);
    g.tick(100);
    const sum = g.summary();
    expect(voicingStatBlocks(sum)[0].value).toBe('100%');
    expect(voicingSummaryParagraphs(sum).paragraphs[0]).toBe('You found the smoothest move <b>2/2</b> times, and within 2 semitones of it <b>2/2</b>.');
    // F A C E (A), F A B E (B), E A B D (A)
    expect(voicingSummaryParagraphs(sum).paragraphs[1]).toBe(`You played <b>2</b> ${abBadge('A')} and <b>1</b> ${abBadge('B')} voicings, switching form 2 times.`);
  });
  it('leaves A/B out of drills that don\'t voice in it', () => {
    const pairs = getVoicingDrill('lh-guide-pairs');
    const g = createVoicingGrader({ chart, drillId: 'lh-guide-pairs', tempoMap: vmap, range: LH_RANGE });
    expect(voicingMessage(strike(g, [53, 60], 0), chart, pairs, LH_RANGE).main).not.toContain('class="ab');
  });
});

describe('a picked A/B form', () => {
  it('a voicing in the other form is wrong, and says which form was picked', () => {
    const whole = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
    const chart = applyFormPicks(parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |'), { 0: { sym: 'Dm7', form: 'A' } }, whole, whole);
    const g = createVoicingGrader({ chart, drillId: 'lh-rootless-4', tempoMap: new ConstantTempoMap(0, 60), range: LH_RANGE });
    [48, 52, 53, 57].forEach((n) => g.noteOn(n, 0)); // C E F A: the B form of Dm7
    const e = g.tick(0.2)[0];
    const m = voicingMessage(e, chart, getVoicingDrill('lh-rootless-4'), LH_RANGE);
    expect(m.main).toContain('you picked the A form here');
    expect(m.log).toContain('not the A form');
  });
});
