import { describe as suite, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { ConstantTempoMap } from './tempoMap';
import { chartChanges, createVoicingGrader, type VoicingEvent } from './voicingGrader';
import { suggestedVoicings } from './autoComp';
import {
  voicingTriad,
  candidateVoicings, checkVoicing, rootlessForm, shapeForm, voicesAB, voicingForm, colorTones, fixRange, lookahead, LH_RANGE_PRESETS, MIN_RANGE_SPAN, rootlessShapes, getVoicingDrill, LH_RANGE, movement, smoothest, startingVoicing,
} from './voicings';

const pairs = getVoicingDrill('lh-guide-pairs');
const four = getVoicingDrill('lh-rootless-4');
const ch = parseChord;

suite('colour tones', () => {
  it('follows the chord quality and its alterations', () => {
    expect(colorTones(ch('Dm7'))).toEqual([2, 7]); // 9, 5
    expect(colorTones(ch('Cmaj7'))).toEqual([2, 7, 9]); // 9, 5, 13
    expect(colorTones(ch('G7'))).toEqual([1, 2, 3, 7, 8, 9]); // nothing written: 9 5 13, or altered b9 #9 b13
    expect(colorTones(ch('G9'))).toEqual([1, 2, 3, 7, 8, 9]);
    expect(colorTones(ch('G13'))).toEqual([2, 7, 9]); // a written 13: natural
    expect(colorTones(ch('G7b9'))).toEqual([1, 7, 8, 9]); // b9 with either 13, or the 5
    expect(colorTones(ch('G7alt'))).toEqual([1, 3, 8]);
    expect(colorTones(ch('Am7b5'))).toEqual([5, 6]); // the 11 is its tension
    expect(colorTones(ch('G7sus4'))).toEqual([2, 7, 9]);
  });
  it('builds the A and B rootless shapes', () => {
    const g7 = rootlessShapes(ch('G7')).filter((s) => s.primary);
    expect(g7.map((s) => [s.name, s.rels])).toEqual([['A', [4, 9, 10, 2]], ['B', [10, 2, 4, 9]]]); // B E F A / F A B E
    expect(rootlessShapes(ch('G7alt'))[0].rels).toEqual([4, 8, 10, 3]); // B Eb F A#
  });
});

suite('checking a voicing', () => {
  const dm7 = ch('Dm7');
  it('accepts a rootless A voicing', () => {
    expect(checkVoicing([53, 57, 60, 64], dm7, four, LH_RANGE)).toMatchObject({ ok: true, inRange: true, shape: 'A' });
    expect(checkVoicing([48, 52, 53, 57], dm7, four, LH_RANGE)).toMatchObject({ ok: true, shape: 'B' }); // C E F A
  });
  it('applies low-interval limits: a 3rd may sit lower than a 2nd', () => {
    expect(checkVoicing([46, 50, 53, 57], ch('Gm7'), four, LH_RANGE)).toMatchObject({ ok: true, shape: 'A', inRange: true }); // Bb2 D3 F3 A3
    expect(checkVoicing([50, 52, 53, 57], ch('Bm7b5'), four, LH_RANGE)).toMatchObject({ ok: true, shape: 'A', muddy: true }); // D3 E3 F3 A3: a 2nd below Eb3
  });
  it('rejects the right notes in another arrangement', () => {
    expect(checkVoicing([53, 60, 64, 69], dm7, four, LH_RANGE)).toMatchObject({ ok: false, badShape: true, wrong: [] }); // F C E A
    expect(checkVoicing([53, 57, 60, 76], dm7, four, LH_RANGE)).toMatchObject({ ok: false, badShape: true }); // spread out
  });
  it('names wrong notes, missing guide tones, the wrong count and doubles', () => {
    expect(checkVoicing([50, 53, 57, 60], dm7, four, LH_RANGE)).toMatchObject({ ok: false, wrong: [50] }); // root
    expect(checkVoicing([52, 57, 60, 64], dm7, four, LH_RANGE)).toMatchObject({ ok: false, missing: [3] }); // no F
    expect(checkVoicing([53, 57, 60], dm7, four, LH_RANGE)).toMatchObject({ ok: false, count: 3 });
    expect(checkVoicing([53, 60, 64, 65], dm7, four, LH_RANGE)).toMatchObject({ ok: false, doubled: true });
    expect(checkVoicing([53, 55, 60, 64], dm7, four, LH_RANGE)).toMatchObject({ ok: false, wrong: [55] }); // the 11 isn't in a shape
  });
  it('flags voicings that leave the register or get muddy', () => {
    expect(checkVoicing([41, 45, 48, 52], dm7, four, LH_RANGE)).toMatchObject({ ok: true, inRange: false, below: [41, 45] });
    expect(checkVoicing([48, 50, 53, 57], ch('G7sus4'), four, LH_RANGE)).toMatchObject({ ok: true, shape: 'A', muddy: true, inRange: false }); // C3 D3 F3 A3
  });
});

suite('comping ranges', () => {
  it('offers playable presets', () => {
    for (const p of LH_RANGE_PRESETS) {
      expect(p.range.hi - p.range.lo).toBeGreaterThanOrEqual(MIN_RANGE_SPAN);
      expect(startingVoicing(ch('Dm7'), four, p.range)).not.toBeNull();
    }
  });
  it('widens a range that is too narrow from the other end', () => {
    expect(fixRange(48, 72, 'lo')).toEqual({ lo: 48, hi: 72 });
    expect(fixRange(60, 65, 'lo')).toEqual({ lo: 60, hi: 74 });
    expect(fixRange(60, 65, 'hi')).toEqual({ lo: 51, hi: 65 });
  });
  it('keeps suggestions inside a narrower range', () => {
    const r = { lo: 50, hi: 69 };
    for (const v of candidateVoicings(ch('G7'), four, r)) expect(v[0] >= 50 && v[3] <= 69).toBe(true);
  });
});

suite('voice leading', () => {
  it('measures movement voice by voice and counts held notes', () => {
    expect(movement([53, 57, 60, 64], [53, 57, 59, 64])).toEqual({ moved: 1, common: 3 });
    expect(movement([60, 65], [59, 65])).toEqual({ moved: 1, common: 1 });
    expect(movement([60, 65], [])).toBeNull();
    expect(movement([60, 65], [59])).toEqual({ moved: 7, common: 0 }); // 59 from 60 (1), 65 lands on 59 (6)
    // a 4-note voicing growing to 5: matched in order, the new note comes from its nearest neighbour
    expect(movement([53, 57, 60, 64], [53, 57, 59, 64, 67])).toEqual({ moved: 4, common: 3 });
  });
  it('finds the smoothest ii-V-I in guide-tone pairs: one note holds, one moves a half step', () => {
    const g7 = smoothest([60, 65], ch('G7'), pairs, LH_RANGE)!; // C4 F4 -> B3 F4
    expect(g7).toMatchObject({ moved: 1, voicings: [[59, 65]] });
    expect(smoothest([59, 65], ch('Cmaj7'), pairs, LH_RANGE)).toMatchObject({ moved: 1, voicings: [[59, 64]] });
  });
  it('alternates A and B through a ii-V-I, with the 7th resolving down', () => {
    expect(smoothest([53, 57, 60, 64], ch('G7'), four, LH_RANGE)).toMatchObject({ moved: 1, voicings: [[53, 57, 59, 64]] });
    // from F A B E, Cmaj7 A (E G B D) moves 5 and E A B D (13 for the 5) moves 3; G A B E is not a shape
    const c = smoothest([53, 57, 59, 64], ch('Cmaj7'), four, LH_RANGE)!;
    expect(c.voicings[0]).toEqual([52, 57, 59, 62]);
    expect(candidateVoicings(ch('Cmaj7'), four, LH_RANGE)).not.toContainEqual([55, 57, 59, 64]);
  });
  it('plans ahead: resets on Gm7 rather than get stuck at the bottom before F7', () => {
    const d7 = [48, 52, 54, 59]; // C3 E3 Gb3 B3
    const ahead = ['Cm7', 'F7', 'Bbmaj7', 'Ebmaj7'].map(ch);
    expect(smoothest(d7, ch('Gm7'), four, LH_RANGE)).toMatchObject({ moved: 7, voicings: [[46, 50, 53, 57]] }); // Bb2 D3 F3 A3
    const plan = lookahead(d7, ch('Gm7'), ahead, four, LH_RANGE);
    expect(plan.suggestion).toEqual([53, 57, 58, 62]); // F3 A3 Bb3 D4
    expect(plan.scoreOf([46, 50, 53, 57])).toBeGreaterThan(plan.bestScore + four.leeway); // the low one forces a jump at F7
  });
  it('only suggests voicings in range, under one hand', () => {
    const vs = candidateVoicings(ch('Cmaj7'), four, LH_RANGE);
    expect(vs.length).toBeGreaterThanOrEqual(4); // A and B, with the 5 or the 13
    for (const v of vs) {
      expect(v[0]).toBeGreaterThanOrEqual(LH_RANGE.lo);
      expect(v[3]).toBeLessThanOrEqual(LH_RANGE.hi);
      expect(v[3] - v[0]).toBeLessThanOrEqual(12);
      expect(checkVoicing(v, ch('Cmaj7'), four, LH_RANGE)).toMatchObject({ ok: true, inRange: true, badShape: false });
    }
  });
  it('starts with a standard voicing in the middle of the range', () => {
    expect(startingVoicing(ch('Dm7'), four, LH_RANGE)).toEqual([53, 57, 60, 64]); // F A C E, not F G C E
    const v = startingVoicing(ch('Dm7'), four, LH_RANGE)!;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    expect(Math.abs(mean - 58)).toBeLessThan(3);
  });
});

suite('voicing grader', () => {
  const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
  const map = new ConstantTempoMap(0, 60); // 1 beat = 1 s
  const make = (drillId = 'lh-rootless-4', choruses = 1) =>
    createVoicingGrader({ chart, drillId, tempoMap: map, range: LH_RANGE, choruses });
  /** Strike a voicing at `time`, optionally releasing every key first; returns the graded events. */
  function strike(g: ReturnType<typeof make>, notes: number[], time: number, releaseFirst: number[] = []): VoicingEvent[] {
    releaseFirst.forEach((n) => g.noteOff(n));
    const out: VoicingEvent[] = [];
    notes.forEach((n, i) => out.push(...g.noteOn(n, time + i * 0.01)));
    out.push(...g.tick(time + 0.2));
    return out;
  }
  const only = (evs: VoicingEvent[]) => { expect(evs).toHaveLength(1); return evs[0]; };

  it('makes every bar a change; the second bar of a held chord is a repeat', () => {
    expect(chartChanges(chart).map((c) => [c.start, c.end, c.seg.sym, c.repeat])).toEqual([
      [0, 4, 'Dm7', false], [4, 8, 'G7', false], [8, 12, 'Cmaj7', false], [12, 16, 'Cmaj7', true]]);
    expect(chartChanges(parseChartText('| Dm7 G7 | C |')).map((c) => [c.start, c.seg.sym])).toEqual([[0, 'Dm7'], [2, 'G7'], [4, 'C']]);
  });

  it('accepts holding a chord through its second bar, or re-voicing it', () => {
    const held = make();
    strike(held, [53, 57, 60, 64], 0);
    strike(held, [53, 57, 59, 64], 4, [53, 57, 60, 64]);
    strike(held, [52, 57, 59, 62], 8, [53, 57, 59, 64]);
    expect(held.hintFor(10).best).toEqual([52, 57, 59, 62]); // bar 4: keep it
    expect(held.tick(100).map((e) => e.kind)).toEqual(['voicingHeld']);
    expect(held.summary()).toMatchObject({ held: 1, missed: 0, played: 3, vlChecked: 2 });

    const re = make();
    strike(re, [53, 57, 60, 64], 0);
    strike(re, [53, 57, 59, 64], 4, [53, 57, 60, 64]);
    strike(re, [52, 57, 59, 62], 8, [53, 57, 59, 64]);
    const d = only(strike(re, [59, 62, 64, 67], 12, [52, 57, 59, 62])); // B D E G: a bigger move, same chord
    expect(d).toMatchObject({ verdict: 'good', first: true, move: { sameChord: true, ok: true, moved: 22 } });
    expect(re.hintFor(14).best).toEqual([59, 62, 64, 67]); // last change, already voiced: keep it
    re.tick(100);
    expect(re.summary()).toMatchObject({ played: 4, correct: 4, vlChecked: 2, held: 0 });
  });

  it('marks a hint for the next chord, once this one is voiced, as ahead', () => {
    const g = make();
    expect(g.hintFor(1)).toMatchObject({ chord: { sym: 'Dm7' }, ahead: false }); // nothing played: this chord
    strike(g, [53, 57, 60, 64], 0);
    expect(g.hintFor(1)).toMatchObject({ chord: { sym: 'G7' }, ahead: true }); // Dm7 voiced: G7 is next
    expect(g.hintFor(5)).toMatchObject({ chord: { sym: 'G7' }, ahead: false }); // G7 sounding, not yet voiced
  });

  it('the upcoming hint: the chord after the one sounding, the same whether this one is voiced or not', () => {
    const g = make();
    expect(g.upcomingFor(-1)).toMatchObject({ chord: { sym: 'Dm7' }, ahead: false, fromPrev: false }); // the count-in: the first chord
    const before = g.upcomingFor(1); // Dm7 sounding, not played yet: G7, led from the suggestion for Dm7
    expect(before).toMatchObject({ chord: { sym: 'G7' }, ahead: true, fromPrev: true });
    const sug = g.hintFor(1).best;
    strike(g, sug, 0); // play just what it suggested
    expect(g.upcomingFor(1).best).toEqual(before.best); // so G7's voicing stays put
    expect(g.upcomingFor(5)).toMatchObject({ chord: { sym: 'Cmaj7' }, ahead: true }); // G7 sounding: Cmaj7 next
    const shapes = suggestedVoicings(chart, getVoicingDrill('lh-rootless-4'), LH_RANGE, 'smoothest');
    expect(shapes[3]).toEqual(shapes[2]); // bar 4 holds Cmaj7: it leads back to the top's Dm7 best
    expect(g.upcomingFor(9)).toMatchObject({ chord: { sym: 'Cmaj7' }, last: true }); // so nothing new is coming
    expect(g.upcomingFor(13)).toMatchObject({ last: true }); // nothing after the last chord
  });

  it('the upcoming hint over a vamp: each bar\'s re-voicing, as the chart\'s shapes show it, then the next chord', () => {
    const vamp = parseChartText('| Dm7 | % | % | % | Ebm7 | % |');
    const drill = getVoicingDrill('lh-rootless-4');
    const g = createVoicingGrader({ chart: vamp, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE });
    const shapes = suggestedVoicings(vamp, drill, LH_RANGE, 'smoothest');
    expect(shapes[1].join()).not.toEqual(shapes[0].join()); // So What's Dm7 moves bar to bar
    for (const bar of [0, 1]) {
      const h = g.upcomingFor(bar * 4 + 1);
      expect(h).toMatchObject({ chord: { sym: 'Dm7' }, ahead: true });
      expect(h.best).toEqual(shapes[bar + 1]);
    }
    expect(shapes[3]).toEqual(shapes[2]); // the last bar holds: from there it's a half step to Ebm7
    expect(g.upcomingFor(9)).toMatchObject({ chord: { sym: 'Ebm7' }, ahead: true }); // so Ebm7 is next already
    expect(g.upcomingFor(13)).toMatchObject({ chord: { sym: 'Ebm7' }, ahead: true }); // the last Dm7 bar: Ebm7 next
  });

  it('grades a smooth ii-V-I with held common tones', () => {
    const g = make();
    const a = only(strike(g, [53, 57, 60, 64], 0.05));
    expect(a).toMatchObject({ kind: 'voicing', verdict: 'good', first: true, move: null });
    // keep F A E held, move C to B: only one new key goes down
    g.noteOff(60);
    const b = only(strike(g, [59], 4));
    expect(b).toMatchObject({ verdict: 'good', notes: [53, 57, 59, 64], move: { moved: 1, best: 1, common: 3, ok: true } });
    const c = only(strike(g, [52, 57, 59, 62], 8, [53, 57, 59, 64]));
    expect(c.kind === 'voicing' && c.move!.ok).toBe(true);
    expect(g.tick(100).map((e) => e.kind)).toEqual(['voicingHeld']); // bar 4: Cmaj7 held through
    expect(g.done()).toBe(true);
    expect(g.summary()).toMatchObject({ changes: 4, played: 3, correct: 3, vlChecked: 2, vlOk: 2, missed: 0, held: 1 });
    expect(g.summary().timeline.map((e) => (e.kind === 'voicing' ? e.move?.moved ?? null : e.kind))).toEqual([null, 1, 3, 'voicingHeld']);
  });

  it('waits for legato: old keys let go just after the new ones go down', () => {
    const g = make();
    strike(g, [53, 57, 60, 64], 0);
    expect(g.noteOn(59, 4)).toEqual([]); // B down while C is still held
    expect(g.tick(4.1)).toEqual([]); // 5 keys down: wait, C is on its way up
    g.noteOff(60); // C up 120 ms later
    const e = only(g.tick(4.2));
    expect(e).toMatchObject({ verdict: 'good', notes: [53, 57, 59, 64], move: { moved: 1 } });
    // but a held-over key that stays down is part of the voicing
    const h = make();
    strike(h, [53, 57, 60, 64], 0);
    h.noteOn(59, 4);
    expect(only(h.tick(4.5))).toMatchObject({ verdict: 'wrong', check: { count: 5 } });
  });

  it('counts an anticipation on the and of 4 for the next chord', () => {
    const g = make();
    strike(g, [53, 57, 60, 64], 0);
    const b = only(strike(g, [53, 57, 59, 64], 3.5, [53, 57, 60, 64]));
    expect(b.kind === 'voicing' && b.change.chord.sym).toBe('G7');
  });

  it('ignores re-striking the same voicing, and checks a re-voicing without voice-leading it', () => {
    const g = make();
    strike(g, [53, 57, 60, 64], 0);
    expect(strike(g, [53, 57, 60, 64], 1.5, [53, 57, 60, 64])).toEqual([]);
    const re = only(strike(g, [48, 52, 53, 57], 2.5, [53, 57, 60, 64])); // C E F A: the B shape
    expect(re).toMatchObject({ first: false, verdict: 'good', move: null, check: { shape: 'B' } });
    expect(g.stats).toMatchObject({ played: 1, revoiced: 1 });
  });

  it('flags a big move, a wrong note and a missed change', () => {
    const g = make();
    strike(g, [53, 57, 60, 64], 0);
    const far = only(strike(g, [59, 64, 65, 69], 4, [53, 57, 60, 64])); // B E F A: right notes, moved 23
    expect(far).toMatchObject({ verdict: 'vl', move: { best: 1, ok: false } });
    const wrong = only(strike(g, [52, 55, 59, 60], 8, [59, 64, 65, 69])); // C is the root
    expect(wrong).toMatchObject({ verdict: 'wrong', check: { wrong: [60] } });
    expect(g.summary()).toMatchObject({ played: 3, correct: 1, wrong: 1, vlChecked: 1, vlOk: 0 });
    const d = g.summary().timeline[1]; // the big move, with everything the report needs to show it
    expect(d).toMatchObject({ notes: [59, 64, 65, 69], change: { chartBeat: 4 }, move: { prev: [53, 57, 60, 64], moved: 23, best: 1, bestVoicing: [53, 57, 59, 64] } });
    expect(d.kind === 'voicing' && d.move?.prevChord.sym).toBe('Dm7');

    const g2 = make();
    expect(g2.tick(4).map((e) => e.kind)).toEqual(['voicingMissed']);
    expect(g2.summary().timeline.map((e) => e.kind)).toEqual(['voicingMissed']);
    const after = only(strike(g2, [53, 57, 59, 64], 4.1));
    expect(after).toMatchObject({ verdict: 'good', move: null }); // nothing to lead from
  });

  it('accepts a bigger move that sets up the next changes', () => {
    const autumn = parseChartText('| Am7b5 | D7 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7 |');
    const g = createVoicingGrader({ chart: autumn, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE });
    strike(g, [48, 51, 55, 59], 0); // Am7b5 C3 Eb3 G3 B3
    strike(g, [48, 52, 54, 59], 4, [48, 51, 55, 59]); // D7 C3 E3 Gb3 B3
    const reset = only(strike(g, [53, 57, 58, 62], 8, [48, 52, 54, 59])); // Gm7 up at F3
    expect(reset).toMatchObject({ verdict: 'good', move: { moved: 17, best: 7, ok: true, planned: true } });
    const stuck = createVoicingGrader({ chart: autumn, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE });
    strike(stuck, [48, 51, 55, 59], 0);
    strike(stuck, [48, 52, 54, 59], 4, [48, 51, 55, 59]);
    expect(only(strike(stuck, [46, 50, 53, 57], 8, [48, 52, 54, 59]))).toMatchObject({ verdict: 'good', move: { planned: false } }); // the closest is always fine
  });

  it('suggests exactly what it grades against, in either suggestion mode', () => {
    const autumn = parseChartText('| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |');
    const setup = () => {
      const g = createVoicingGrader({ chart: autumn, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE });
      strike(g, [51, 55, 58, 62], 0); // Cm7 Eb3 G3 Bb3 D4
      strike(g, [51, 55, 57, 62], 4, [51, 55, 58, 62]); // F7 Eb3 G3 A3 D4
      return g;
    };
    // Smoothest: following the suggestion is always the smoothest move
    const g1 = setup();
    const smooth = g1.hintFor(5, 'smoothest').best;
    const a = only(strike(g1, smooth, 8, [51, 55, 57, 62]));
    expect(a).toMatchObject({ verdict: 'good', move: { planned: false } });
    expect(a.kind === 'voicing' && a.move!.moved).toBe(a.kind === 'voicing' && a.move!.best);
    // Plan ahead: a slightly bigger move, credited as planning rather than as a less smooth choice
    const g2 = setup();
    const plan = g2.hintFor(5, 'plan').best;
    expect(plan).not.toEqual(smooth);
    const b = only(strike(g2, plan, 8, [51, 55, 57, 62]));
    expect(b).toMatchObject({ verdict: 'good', move: { planned: true, ok: true } });
    expect(b.kind === 'voicing' && b.move!.moved).toBeGreaterThan(b.kind === 'voicing' ? b.move!.best : 0);
  });

  it('gives an out-of-range voicing its own verdict', () => {
    const g = make();
    const low = only(strike(g, [41, 45, 48, 52], 0));
    expect(low).toMatchObject({ verdict: 'range', check: { ok: true, inRange: false } });
  });

  it('hints the smoothest next voicing, and a starting voicing before you play', () => {
    const g = make();
    expect(g.hintFor(-0.5).best).toEqual(startingVoicing(ch('Dm7'), four, LH_RANGE));
    strike(g, [53, 57, 60, 64], 0);
    const h = g.hintFor(1);
    expect(h.chord.sym).toBe('G7');
    expect(h.best).toEqual([53, 57, 59, 64]);
  });

  it('looks past the rest of a held chord to the next one, once it is voiced', () => {
    const long = parseChartText('| Dm7 | % | G7 | % | Cmaj7 |');
    const g = createVoicingGrader({ chart: long, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE });
    expect(g.hintFor(1).chord.sym).toBe('Dm7'); // nothing played yet
    strike(g, [53, 57, 60, 64], 0);
    expect(g.hintFor(1)).toMatchObject({ chord: { sym: 'G7' }, fromPrev: true }); // bar 1: skips the % bar
    expect(g.hintFor(1).best).toEqual([53, 57, 59, 64]);
    g.tick(5);
    expect(g.hintFor(5).chord.sym).toBe('G7'); // bar 2, still holding Dm7
    strike(g, [53, 57, 59, 64], 8, [53, 57, 60, 64]);
    expect(g.hintFor(9).chord.sym).toBe('Cmaj7');
    expect(g.hintFor(13).chord.sym).toBe('Cmaj7'); // G7 held through its second bar
  });

  it('grades guide-tone pairs strictly', () => {
    const g = make('lh-guide-pairs');
    strike(g, [60, 65], 0);
    expect(only(strike(g, [59, 65], 4, [60, 65]))).toMatchObject({ verdict: 'good' });
    expect(only(strike(g, [52, 59], 8, [59, 65]))).toMatchObject({ verdict: 'vl', move: { moved: 13, best: 1 } });
  });
});

suite('voicingTriad', () => {
  const drill = getVoicingDrill('wide-upper');
  it('names the upper structure on top of the tritone, with its keys', () => {
    // G7: B F | A C# E, the II triad
    const t = voicingTriad([59, 65, 69, 73, 76], parseChord('G7'), drill);
    expect(t).toEqual({ sym: 'A', degree: 'II', notes: [69, 73, 76] });
  });
  it('is null off the triad shapes', () => {
    expect(voicingTriad([53, 57, 60, 64], parseChord('Dm7'), drill)).toBeNull(); // rootless on a minor chord
    expect(voicingTriad([59, 65, 69, 73, 76], parseChord('G7'), getVoicingDrill('wide-drop2'))).toBeNull();
  });
});

suite('A/B forms', () => {
  const dm7 = ch('Dm7'), g7 = ch('G7'), c = ch('Cmaj7');
  it('reads the form off the notes: 3rd at the bottom is A, 7th is B', () => {
    expect(rootlessForm([53, 57, 60, 64], dm7)).toBe('A'); // F A C E
    expect(rootlessForm([48, 52, 53, 57], dm7)).toBe('B'); // C E F A
    expect(rootlessForm([57, 53, 64, 60], dm7)).toBe('A'); // any order
    expect(rootlessForm([47, 52, 53, 57], g7)).toBe('A'); // B E F A
    expect(rootlessForm([53, 57, 59, 64], g7)).toBe('B'); // F A B E
    expect(rootlessForm([50, 52, 53, 57], ch('Bm7b5'))).toBe('A'); // D E F A
    expect(rootlessForm([45, 50, 52, 53], ch('Bm7b5'))).toBe('B'); // A D E F
    expect(rootlessForm([52, 57, 59, 62], ch('C6'))).toBe('A'); // E A B D: the 6th stands in for the 7th
  });
  it('is neither for other voicings', () => {
    expect(rootlessForm([50, 53, 57, 60], dm7)).toBeNull(); // root in it
    expect(rootlessForm([53, 57, 60], dm7)).toBeNull(); // three notes
    expect(rootlessForm([53, 60, 64, 69], dm7)).toBeNull(); // spread past an octave
    expect(rootlessForm([57, 60, 64, 65], dm7)).toBeNull(); // the 5th at the bottom
    expect(rootlessForm([47, 50, 53, 56], ch('Bdim7'))).toBeNull(); // diminished: no A/B
  });
  it('names shapes and Root OK shapes', () => {
    expect(shapeForm('A')).toBe('A');
    expect(shapeForm('B + R')).toBe('B');
    expect(shapeForm('drop 2')).toBeNull();
    expect(shapeForm('')).toBeNull();
  });
  it('only where the drill voices in A/B', () => {
    expect(voicesAB(four, dm7)).toBe(true);
    expect(voicesAB(getVoicingDrill('lh-rootless-alt'), g7, c)).toBe(true);
    expect(voicesAB(getVoicingDrill('lh-rootless-4+root'), dm7)).toBe(true);
    expect(voicesAB(pairs, dm7)).toBe(false);
    expect(voicesAB(getVoicingDrill('lh-quartal'), dm7)).toBe(false);
    expect(voicesAB(four, ch('Bdim7'))).toBe(false);
    expect(voicingForm([53, 57, 60, 64], dm7, getVoicingDrill('lh-quartal'))).toBeNull();
  });
  it('rides on every check, right or wrong', () => {
    expect(checkVoicing([53, 57, 60, 64], dm7, four, LH_RANGE).form).toBe('A');
    expect(checkVoicing([48, 52, 53, 57], dm7, four, LH_RANGE).form).toBe('B');
    expect(checkVoicing([29, 33, 36, 40], dm7, four, LH_RANGE)).toMatchObject({ form: 'A', inRange: false }); // too low, still A
    expect(checkVoicing([48, 52, 53, 56], dm7, four, LH_RANGE)).toMatchObject({ ok: false, form: 'B' }); // G# for A: a wrong colour, still a B hand
    expect(checkVoicing([53, 57], dm7, pairs, LH_RANGE).form).toBeNull();
    const rootOk = getVoicingDrill('lh-rootless-4+root');
    expect(checkVoicing([50, 53, 57, 60], dm7, rootOk, LH_RANGE).form).toBe('A'); // D F A C: the root for the 9, an A
  });
});
