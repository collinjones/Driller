import { describe, expect, it } from 'vitest';
import { createAutoComper, explainSuggestion, suggestedVoicings, type AutoVoicing } from './autoComp';
import { barHits, COMP_RHYTHMS, type Rhythm } from './compRhythms';
import type { CustomRhythm } from './customRhythms';
import { parseChartText } from './chart';
import { ConstantTempoMap } from './tempoMap';
import { chartChanges, createVoicingGrader, type Suggest, type VoicingEvent } from './voicingGrader';
import { checkVoicing, getVoicingDrill, LH_RANGE, plannedVoicing, REPEAT_REACH, soundCost, voicingForm, WIDE_RANGE } from './voicings';

const AUTUMN = '| Am7b5 | D7 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7 G7 |';

describe('auto-play', () => {
  for (const suggest of ['plan', 'smoothest'] as Suggest[]) {
    it(`plays the voicing the hints suggest (${suggest}), and every one grades as good`, () => {
      const chart = parseChartText(AUTUMN);
      const drillId = 'lh-rootless-4';
      const map = new ConstantTempoMap(0, 60); // 1 beat = 1 s
      const auto = createAutoComper({ chart, drill: getVoicingDrill(drillId), range: LH_RANGE, choruses: 2, suggest });
      const g = createVoicingGrader({ chart, drillId, tempoMap: map, range: LH_RANGE, choruses: 2 });
      const played = auto.between(0, chart.totalBeats * 2);
      expect(played.map((v) => v.beat).slice(0, 9)).toEqual([0, 4, 8, 12, 16, 20, 24, 28, 30]);
      const events: VoicingEvent[] = [];
      let compared = 0;
      for (const v of played) {
        const t = map.beatToTime(v.beat);
        // just before a new chord, the hint is for it (on a held bar the hints already look past it)
        const hint = g.hintFor(t - 0.7, suggest);
        if (v.c > 0 && hint.chord.sym === chart.segAt(v.beat % chart.totalBeats).sym && hint.chord !== chart.segAt((v.beat - 1) % chart.totalBeats).chord) {
          expect(hint.best, `change ${v.c}`).toEqual(v.notes);
          compared++;
        }
        v.notes.forEach((n) => events.push(...g.noteOn(n, t)));
        events.push(...g.tick(t + 0.2));
        v.notes.forEach((n) => g.noteOff(n));
      }
      expect(compared).toBe(15); // every new chord after the first, both choruses
      events.push(...g.tick(1e6));
      const verdicts = events.filter((e) => e.kind === 'voicing').map((e) => e.kind === 'voicing' && e.verdict);
      expect(verdicts.length).toBe(played.length);
      expect(verdicts.every((v) => v === 'good')).toBe(true);
      expect(events.some((e) => e.kind === 'voicingMissed')).toBe(false);
    });
  }

  it('re-voices a chord held over a bar line near its first voicing, and stops before the next change', () => {
    const auto = createAutoComper({ chart: parseChartText(AUTUMN), drill: getVoicingDrill('lh-shells-3'), range: LH_RANGE, choruses: 1, suggest: 'plan' });
    const [, , gm, gm2] = auto.between(0, 16);
    expect(gm2.notes.length).toBe(gm.notes.length);
    expect(gm2.notes.every((n, i) => Math.abs(n - gm.notes[i]) <= REPEAT_REACH)).toBe(true);
    expect(gm.beat + gm.dur).toBeLessThan(gm2.beat);
    expect(auto.at(13.5)).toEqual(gm2);
    expect(auto.at(15.95)).toBeNull(); // let go before the next change
    expect(auto.between(0, 1e9).length).toBe(9); // one chorus: it ends
  });

  it('loops forever without running out', () => {
    const auto = createAutoComper({ chart: parseChartText('| Dm7 | G7 | Cmaj7 |'), drill: getVoicingDrill('lh-guide-pairs'), range: LH_RANGE, choruses: Infinity, suggest: 'smoothest' });
    const far = auto.between(1200, 1212);
    expect(far.map((v) => v.beat)).toEqual([1200, 1204, 1208]);
    expect(far.every((v) => v.notes.length === 2)).toBe(true);
  });

  // the built-ins, and a busy one of the player's own (every eighth, held chords across the bar line)
  const busy: CustomRhythm = { id: 'busy', name: 'Busy', bars: [[1, 1, 1, 1, 1, 1, 1, 2], [2, 1, 0, 2, 1, 1, 0, 2]] };
  for (const { id, rhythm } of [...COMP_RHYTHMS.map((r) => ({ id: r.id as string, rhythm: r.id as Rhythm })), { id: 'custom', rhythm: busy as Rhythm }]) {
    it(`strikes in the ${id} rhythm: no overlaps, every change voiced, all good`, () => {
      const chart = parseChartText(AUTUMN);
      const drillId = 'lh-rootless-4';
      const map = new ConstantTempoMap(0, 120);
      const auto = createAutoComper({ chart, drill: getVoicingDrill(drillId), range: LH_RANGE, choruses: 2, suggest: 'plan', rhythm: () => rhythm });
      const g = createVoicingGrader({ chart, drillId, tempoMap: map, range: LH_RANGE, choruses: 2 });
      // asked for in windows, as the transport does
      const hits: AutoVoicing[] = [];
      for (let b = 0; b < chart.totalBeats * 2; b += 0.5) hits.push(...auto.between(b, b + 0.5));
      hits.forEach((h, i) => { if (i) expect(h.beat, `${id} strike ${i}`).toBeGreaterThan(hits[i - 1].beat + hits[i - 1].dur); });
      expect(new Set(hits.map((h) => h.c)).size).toBe(18);
      const events: VoicingEvent[] = [];
      for (const h of hits) {
        const t = map.beatToTime(h.beat);
        h.notes.forEach((n) => events.push(...g.noteOn(n, t)));
        events.push(...g.tick(t + 0.09));
        events.push(...g.tick(map.beatToTime(h.beat + h.dur)));
        h.notes.forEach((n) => g.noteOff(n));
      }
      events.push(...g.tick(1e6));
      const firsts = events.filter((e) => e.kind === 'voicing' && e.first);
      expect(firsts.length).toBe(18);
      const bad = events.filter((e) => e.kind !== 'voicing' || e.verdict !== 'good')
        .map((e) => `${e.kind} ${e.change.c} ${e.change.chord.sym} ${e.kind === 'voicing' ? `${e.verdict} ${e.notes} @${e.beat.toFixed(2)} first=${e.first}` : ''}`);
      expect(bad).toEqual([]);
      expect(auto.at(hits[3].beat + 0.05)).toEqual(hits[3]);
    });
  }

  it('pushes a chord onto the "and" of 4 before it (swung, or straight in Brazilian)', () => {
    expect(barHits('push', 0, 4).map((h) => h.at)).toEqual([2, 3 + 2 / 3]);
    expect(barHits('push', 0, 4, 'brazilian')[1].at).toBe(3.5);
    const auto = createAutoComper({ chart: parseChartText('| Dm7 | G7 |'), drill: getVoicingDrill('lh-shells-3'), range: LH_RANGE, choruses: 1, suggest: 'plan', rhythm: () => 'push' });
    // Dm7 has nothing before it: struck on 1, then 3; G7 pushed onto the "and" of 4 of bar 1, then its 3
    expect(auto.between(0, 8).map((v) => [v.c, +v.beat.toFixed(2)])).toEqual([[0, 0], [0, 2], [1, 3.67], [1, 6]]);
  });

  it('pushes into the next chord when a strike lands just before it (two chords to a bar)', () => {
    const auto = createAutoComper({ chart: parseChartText('| Dm7 G7 | Cmaj7 |'), drill: getVoicingDrill('lh-shells-3'), range: LH_RANGE, choruses: 1, suggest: 'plan', rhythm: () => 'charleston' });
    expect(auto.between(0, 8).map((v) => [v.c, +v.beat.toFixed(2)])).toEqual([[0, 0], [1, 1.67], [2, 4], [2, 5.67]]);
  });

  describe('bossa: two bars, straight eighths, 1 &2 4 | 2 &3', () => {
    const run = (text: string) => createAutoComper({
      chart: parseChartText(text), drill: getVoicingDrill('lh-shells-3'), range: LH_RANGE, choruses: 1, suggest: 'plan', rhythm: () => 'bossa', feel: 'brazilian',
    }).between(0, 16).map((v) => [v.c, v.beat]);

    it('runs the whole pattern over a chord held for two bars', () => {
      expect(run('| Dm7 | Dm7 | G7 | G7 |')).toEqual([[0, 0], [0, 1.5], [0, 3], [1, 5], [1, 6.5], [2, 8], [2, 9.5], [2, 11], [3, 13], [3, 14.5]]);
    });

    it('keeps its place across a chord a bar: the second bar\'s chord comes in on 2', () => {
      expect(run('| Dm7 | G7 | Cmaj7 | A7 |')).toEqual([[0, 0], [0, 1.5], [0, 3], [1, 5], [1, 6.5], [2, 8], [2, 9.5], [2, 11], [3, 13], [3, 14.5]]);
    });

    it('lines up with the drums\' clave', () => {
      expect([0, 1].map((b) => barHits('bossa', b, 4).map((h) => h.at))).toEqual([[0, 1.5, 3], [1, 2.5]]);
    });
  });
});

describe('suggested voicings (the chart\'s hover)', () => {
  const chart = parseChartText(AUTUMN);
  const drill = getVoicingDrill('lh-rootless-4');
  it('with nothing played, are what auto-play plays in the first chorus', () => {
    for (const suggest of ['plan', 'smoothest'] as Suggest[]) {
      const auto = createAutoComper({ chart, drill, range: LH_RANGE, choruses: Infinity, suggest });
      const changes = chartChanges(chart);
      const want = changes.map((ch) => auto.between(ch.start, ch.start + 0.01)[0]?.notes ?? auto.at(ch.start)!.notes);
      expect(suggestedVoicings(chart, drill, LH_RANGE, suggest)).toEqual(want);
    }
  });
  it('lead on from what was played, and move near it over a repeated chord', () => {
    const first = suggestedVoicings(chart, drill, LH_RANGE, 'plan');
    const mine = first[1].map((n) => n - 5); // the hand somewhere else
    const other = suggestedVoicings(chart, drill, LH_RANGE, 'plan', (i) => (i === 1 ? mine : undefined));
    expect(other[2]).toEqual(plannedVoicing(mine, chartChanges(chart).slice(2, 7).map((c) => c.seg.chord), drill, LH_RANGE));
    const near = (v: number[], home: number[]) => v.length === home.length && v.every((n, i) => Math.abs(n - home[i]) <= REPEAT_REACH);
    expect(near(other[3], other[2])).toBe(true); // Gm7 over the bar line: re-voiced near it (or held)
    const gm = other[2];
    const mineGm = [gm[0] + 1, ...gm.slice(1)];
    const fromRepeat = suggestedVoicings(chart, drill, LH_RANGE, 'plan', (i) => (i === 2 ? mineGm : undefined));
    expect(near(fromRepeat[3], mineGm)).toBe(true); // a repeat moves on from what you played
  });
});

describe('A/B picks on a repeated chord', () => {
  // each bar's pick stands alone: a chord over two bars can be A in one and B in the other
  const drill = getVoicingDrill('lh-rootless-4');
  for (const suggest of ['plan', 'smoothest'] as Suggest[]) {
    it(`re-voices the second bar in its own picked form (${suggest})`, () => {
      const chart = parseChartText('| Dm7 | Dm7 | G7 | Cmaj7 |');
      const plain = suggestedVoicings(chart, drill, LH_RANGE, suggest);
      expect(plain[1].every((n, i) => Math.abs(n - plain[0][i]) <= REPEAT_REACH)).toBe(true); // no pick: re-voiced near it
      const first = voicingForm(plain[0], chart.segments[0].chord, drill)!;
      const other = first === 'A' ? 'B' : 'A';
      chart.segments[1].chord = { ...chart.segments[1].chord, form: other };
      const picked = suggestedVoicings(chart, drill, LH_RANGE, suggest);
      expect(picked[0]).toEqual(plain[0]); // the first bar untouched
      expect(voicingForm(picked[1], chart.segments[1].chord, drill)).toBe(other);
      const auto = createAutoComper({ chart, drill, range: LH_RANGE, choruses: 1, suggest });
      const bar2 = auto.between(4, 8).find((v) => v.beat === 4)!;
      expect(voicingForm(bar2.notes, chart.segments[1].chord, drill)).toBe(other);
    });
  }

  it('grades holding the first bar\'s form through a bar picked the other way as missed, not held', () => {
    const chart = parseChartText('| Dm7 | Dm7 | G7 | Cmaj7 |');
    const plain = suggestedVoicings(chart, drill, LH_RANGE, 'plan');
    const first = voicingForm(plain[0], chart.segments[0].chord, drill)!;
    chart.segments[1].chord = { ...chart.segments[1].chord, form: first === 'A' ? 'B' : 'A' };
    const map = new ConstantTempoMap(0, 60);
    const g = createVoicingGrader({ chart, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE, choruses: 1 });
    const events: VoicingEvent[] = [];
    plain[0].forEach((n, i) => events.push(...g.noteOn(n, 0.01 + i * 0.005)));
    events.push(...g.tick(8.5));
    expect(events.some((e) => e.kind === 'voicingMissed' && e.change.c === 1)).toBe(true);
    expect(events.some((e) => e.kind === 'voicingHeld')).toBe(false);
  });
});

describe('why this voicing', () => {
  const chart = parseChartText(AUTUMN);
  const cases: [string, typeof LH_RANGE][] = [['lh-rootless-4', LH_RANGE], ['lh-shells-3', LH_RANGE], ['lh-rootless-4@loose', LH_RANGE], ['wide-spread', WIDE_RANGE], ['wide-drop2@flexible', WIDE_RANGE]];
  for (const [id, range] of cases) {
    for (const suggest of ['plan', 'smoothest'] as Suggest[]) {
      it(`ranks the suggestion first on every change (${id}, ${suggest})`, () => {
        const drill = getVoicingDrill(id);
        const all = suggestedVoicings(chart, drill, range, suggest);
        all.forEach((v, k) => {
          const { why, held, varied, from } = explainSuggestion(chart, drill, range, suggest, k, all);
          if (held) { expect(v).toEqual(from); return; }
          if (varied) { expect(v.length).toBe(from!.length); return; } // a repeated chord re-voiced near the bar before
          expect(why.mode).toBe(k === 0 ? 'start' : suggest);
          expect(why.options[0].v).toEqual(v);
          expect(why.count).toBe(why.options.length);
          if (k > 0) {
            const s = why.options[why.smoothest];
            // nothing moves less (bends counted as the movement they must save)
            expect(Math.min(...why.options.map((o) => o.moved + o.parts.bend))).toBeCloseTo(s.moved + s.parts.bend);
            if (suggest === 'smoothest') expect(why.smoothest).toBe(0);
          }
          // the parts add up to what the plan scores (ignoring ties, the suggestion scores least)
          if (why.mode === 'plan') for (const o of why.options) expect(o.score).toBeGreaterThanOrEqual(why.options[0].score - 1e-9);
        });
      });
    }
  }
  it('breaks the sound cost into parts that add up to it', () => {
    const drill = getVoicingDrill('lh-rootless-4');
    const all = suggestedVoicings(chart, drill, LH_RANGE, 'plan');
    const { why } = explainSuggestion(chart, drill, LH_RANGE, 'plan', 1, all);
    const ch = chartChanges(chart)[1].seg.chord, next = chartChanges(chart)[2].seg.chord;
    for (const o of why.options.slice(0, 5)) {
      const p = o.parts;
      expect(p.register + p.rough + p.colour + p.bend).toBeCloseTo(soundCost(o.v, ch, drill, LH_RANGE, next));
    }
  });
});

describe('a chord repeated over bars moves between good voicings', () => {
  const near = (v: number[], home: number[]) => v.length === home.length && v.every((n, i) => Math.abs(n - home[i]) <= REPEAT_REACH);
  it('So What: 8 bars of Dm7 wave through several So What voicings, every one keeping the rules, near the first', () => {
    const chart = parseChartText('Dm7 | % | % | % | % | % | % | %');
    const drill = getVoicingDrill('wide-so-what');
    const v = suggestedVoicings(chart, drill, WIDE_RANGE, 'plan');
    const chord = chart.segments[0].chord;
    expect(new Set(v.map((x) => x.join())).size).toBeGreaterThanOrEqual(3);
    for (const x of v) {
      expect(near(x, v[0])).toBe(true);
      expect(checkVoicing(x, chord, drill, WIDE_RANGE).ok).toBe(true);
    }
    expect(suggestedVoicings(chart, drill, WIDE_RANGE, 'plan')).toEqual(v); // the same every time
  });

  it('rootless voicings answer a bar with its neighbour (the other form, or an inversion) and come back', () => {
    const chart = parseChartText('Dm7 | % | % | % | G7 | Cmaj7');
    const drill = getVoicingDrill('lh-rootless-4');
    const v = suggestedVoicings(chart, drill, LH_RANGE, 'plan');
    expect(v[1].join()).not.toBe(v[0].join()); // bar 2 moves
    expect(v[2]).toEqual(v[0]); // bar 3 comes home
    for (const x of v.slice(0, 4)) expect(near(x, v[0])).toBe(true);
  });

  it('its last bar takes the voicing that leads on best, however many bars it lasts; a one-bar opening looks on too', () => {
    const drill = getVoicingDrill('lh-rootless-alt');
    for (const suggest of ['plan', 'smoothest'] as const) for (const bars of [2, 3, 4, 5]) {
      const v = suggestedVoicings(parseChartText(`Bm7 | ${'% | '.repeat(bars - 1)}G#m7b5 | C#7 | F#m7`), drill, LH_RANGE, suggest);
      expect([v[bars - 1], v[bars]], `${suggest} ${bars}`).toEqual([[57, 61, 62, 66], [59, 61, 62, 66]]); // A C# D F# to B C# D F#: one note moves
    }
    expect(suggestedVoicings(parseChartText('Bm7 | G#m7b5 | C#7 | F#m7'), drill, LH_RANGE, 'plan')[0]).toEqual([57, 61, 62, 66]);
    expect(suggestedVoicings(parseChartText('Bm7 | % | % | % | G#m7b5'), drill, LH_RANGE, 'plan')[0]).toEqual([50, 54, 57, 61]); // four bars to go: the best-sounding one
  });

  it('Auto-play comps the same voicings the chart shows', () => {
    const chart = parseChartText('Dm7 | % | % | % | Ebm7 | % | % | %');
    const drill = getVoicingDrill('wide-so-what');
    const shown = suggestedVoicings(chart, drill, WIDE_RANGE, 'plan');
    const comper = createAutoComper({ chart, drill, range: WIDE_RANGE, choruses: 1, suggest: 'plan' });
    const played = chartChanges(chart).map((c) => comper.at(c.start + 0.5)?.notes ?? []);
    expect(played).toEqual(shown);
  });
});
