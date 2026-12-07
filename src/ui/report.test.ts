import { describe, expect, it } from 'vitest';
import { parseChartText } from '../core/chart';
import { ConstantTempoMap } from '../core/tempoMap';
import { createVoicingGrader } from '../core/voicingGrader';
import { getVoicingDrill, LH_RANGE, voicingForm } from '../core/voicings';
import { abBadge } from './format';
import { axis, changeDetail, changeTip, chartLegend, defaultSelection, keyboardSpan, liveVoicingFigure, miniKeyboard, movementChart, tooltipText, voiceChips } from './report';

const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
function session(voicings: (number[] | null)[]) {
  const g = createVoicingGrader({ chart, drillId: 'lh-rootless-4', tempoMap: new ConstantTempoMap(0, 60), range: LH_RANGE });
  voicings.forEach((v, i) => {
    if (!v) return;
    v.forEach((n) => g.noteOn(n, i * 4));
    g.tick(i * 4 + 0.2);
    v.forEach((n) => g.noteOff(n));
  });
  g.tick(100);
  return g.summary().timeline;
}
// Dm7 A, G7 B (smoothest), Cmaj7 E G B D (5; E A B D was 3, but E G B D suits both bars of Cmaj7), bar 4 held
const tl = session([[53, 57, 60, 64], [53, 57, 59, 64], [52, 55, 59, 62]]);

describe('session report', () => {
  it('opens on the biggest extra move', () => {
    expect(defaultSelection(tl)).toBe(2);
    expect(defaultSelection(session([[53, 57, 60, 64], [53, 57, 59, 64]]))).toBe(1); // none extra: the last move
  });
  it('rounds the axis', () => {
    expect(axis(5)).toEqual({ top: 6, step: 2 });
    expect(axis(1)).toEqual({ top: 4, step: 2 });
    expect(axis(17)).toEqual({ top: 20, step: 5 });
  });
  it('draws one focusable group per change, stacking the extra above the smoothest', () => {
    const svg = movementChart(tl, 600);
    expect(svg.match(/<g class="mv"/g)).toHaveLength(4); // one per bar
    expect(svg).toContain('url(#hatch)'); // the +2, planning ahead
    expect(svg).toContain('class="g start"'); // the first chord has nothing to move from
    expect(svg).toContain('class="g held"'); // bar 4
    expect(chartLegend(tl)).toContain('extra, planning ahead');
    expect(chartLegend(tl)).toContain('held');
    expect(chartLegend(tl)).not.toContain('missed');
    expect(tooltipText(tl[3])).toContain('held');
    expect(changeDetail(tl[3], {})).toContain('held your voicing');
  });
  it('widens and labels with bar numbers when there are many changes', () => {
    const many = Array.from({ length: 30 }, () => tl).flat();
    expect(movementChart(many, 300)).toContain('width="' + (26 + 6 + 120 * 10) + '"'); // 10 px per change, scrolls
  });
  it('explains a change in the tooltip', () => {
    expect(tooltipText(tl[2])).toBe(`<b>Cmaj7</b> · bar 3 ${abBadge('A')}<br>moved 5 · smoothest 3 · <b>+2</b> (planning ahead)`);
    expect(tooltipText(tl[1])).toContain(abBadge('B')); // F A B E
    expect(tooltipText(tl[0])).toContain('first voicing');
  });
  it('shows both voicings on keyboards, with a chip per voice', () => {
    const html = changeDetail(tl[2], {});
    expect(html).toContain('You played');
    expect(html).toContain('Smoothest');
    expect(html).toContain('+2');
    expect(html.match(/<svg class="minikbd/g)).toHaveLength(2);
  });
  it('badges each voicing A or B', () => {
    const four = getVoicingDrill('lh-rootless-4');
    const e = tl[2], c = e.change.chord;
    const html = changeDetail(e, {}, (notes) => voicingForm(notes, c, four));
    // you: E G B D (A); smoothest: E A B D (A)
    expect(html).toContain(`You played ${abBadge('A')}`);
    expect(html).toContain(`Smoothest ${abBadge('A')}`);
    const tip = changeTip({ chord: c, bar: 2, played: e, suggested: [47, 50, 52, 57], from: [53, 57, 59, 64], held: false, form: (notes) => voicingForm(notes, c, four) });
    expect(tip).toContain(`Suggested ${abBadge('B')}`); // B D E A: the 7th at the bottom
  });
  it('names each voice move', () => {
    const e = tl[2];
    if (e.kind !== 'voicing' || !e.move) throw new Error('expected a move');
    expect(voiceChips(e.move.prev, e.notes, e.move.prevChord, e.change.chord)).toBe(
      '<span class="chip step">F3→E3 <b>−1</b></span><span class="chip step">A3→G3 <b>−2</b></span>' +
      '<span class="chip held">B3 held</span><span class="chip step">E4→D4 <b>−2</b></span>');
  });
  it('draws the live voicing: functions on the keys, where the hand came from, a chip per voice and the total', () => {
    const first = liveVoicingFigure(tl[0], LH_RANGE);
    expect([...first.matchAll(/class="fn[^"]*"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(['♭3', '5', '♭7', '9']); // F A C E over Dm7
    expect(first).not.toContain('class="from"'); // nothing to come from
    expect(first).not.toContain('chip');
    const moved = liveVoicingFigure(tl[2], LH_RANGE);
    expect(moved.match(/class="from"/g)).toHaveLength(4);
    expect(moved).toContain('B3 held');
    expect(moved).toContain('= 5 in total · smoothest 3');
    expect(liveVoicingFigure(tl[3], LH_RANGE)).toBe(''); // held: nothing new to draw
    // the keyboard covers the range, so it doesn't jump around from chord to chord
    const width = (s: string) => s.match(/width="(\d+)"/)![1];
    expect(width(first)).toBe(width(moved));
  });
  it('sizes mini keyboards from C or F to E or B, two octaves at least', () => {
    expect(keyboardSpan([[53, 57, 60, 64]])).toEqual({ lo: 48, hi: 71 });
    const svg = miniKeyboard([60], [59], { lo: 48, hi: 71 }, 'you');
    expect(svg.match(/class="w on"/g)).toHaveLength(1);
    expect(svg.match(/class="from"/g)).toHaveLength(1);
  });
});
