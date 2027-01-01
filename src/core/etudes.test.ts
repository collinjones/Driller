import { describe, expect, it } from 'vitest';
import { createEtudeGrader } from './etudeGrader';
import { cleanRules, ETUDE_CHOICES, ETUDE_DEFAULTS, etudeChart, etudeChords, etudeHits, etudeNotes, parseEtudes, putEtude, removeEtude, STARTER_ETUDE, type EtudeRules } from './etudes';
import { MAJOR_KEYS } from './keys';
import { midiName, mod } from './notes';
import { notateSolo } from './notation';
import { soloFromChoruses } from './solo';
import { ConstantTempoMap } from './tempoMap';

const names = (ns: number[]) => ns.map((n) => midiName(n).replace(/\d/, '')).join(' ');
const rules = (r: Partial<EtudeRules> = {}): EtudeRules => ({ ...ETUDE_DEFAULTS, ...r });

describe('inside / outside in 4ths', () => {
  const hits = etudeHits(STARTER_ETUDE, 'C');
  it('goes Cmaj7 to Fmaj7, then down a step, round to Cmaj7', () => {
    expect(etudeChart(STARTER_ETUDE, 'C').segments.map((s) => s.sym).join(' '))
      .toBe('Cmaj7 Fmaj7 Bm7b5 Em7 Am7 Dm7 G7 Cmaj7 Fmaj7 Bm7b5 Em7 Am7 Dm7 G7 Cmaj7');
  });
  it('starts in 1st inversion and keeps the hand position', () => {
    const chord = (i: number) => names([...hits[i * 2].rh, ...hits[i * 2 + 1].rh].sort((a, b) => a - b));
    expect([0, 1, 2, 3, 4, 5].map(chord)).toEqual(['E G B C', 'E F A C', 'D F A B', 'D E G B', 'C E G A', 'C D F A']);
  });
  it('the right hand plays outside while the left plays inside, then they swap', () => {
    expect(hits.slice(0, 4).map((h) => `${names(h.lh)} / ${names(h.rh)}`)).toEqual(['G B / E C', 'E C / G B', 'F A / E C', 'E C / F A']);
  });
  it('lands on the starting position, held for a bar: where it arrives, or back where it began', () => {
    const last = hits[hits.length - 1], top = etudeHits(rules({ ending: 'start' }), 'C');
    expect(last).toMatchObject({ beat: 28, len: 4, rhOutside: true, rh: hits[0].rh.map((m) => m - 12), lh: hits[0].lh.map((m) => m - 12) });
    expect(top[top.length - 1]).toMatchObject({ beat: 28, len: 4, rh: hits[0].rh, lh: hits[0].lh });
    expect(etudeHits(rules({ ending: 'none' }), 'C')).toHaveLength(28);
    const old = { id: 'inside-outside', name: 'A' };
    expect(parseEtudes([old, { ...old, id: 'b', name: 'B' }]).map((e) => e.ending)).toEqual(['land', 'none']);
  });
  it('is spelled in its key', () => {
    expect(etudeChart(STARTER_ETUDE, 'Ab').segments.slice(0, 4).map((s) => s.sym)).toEqual(['Abmaj7', 'Dbmaj7', 'Gm7b5', 'Cm7']);
  });
  it('is written as two notes a hit, a hand to a staff', () => {
    const chart = etudeChart(STARTER_ETUDE, 'C');
    const bars = notateSolo({ solo: soloFromChoruses([etudeNotes(hits, 'rh')], chart.totalBeats), chart, fromBar: 0, bars: 8, total: 58, key: 'C', chords: true });
    expect(bars[7].pieces).toMatchObject([{ dur: 'w', rest: false, more: [{}] }]);
    expect(bars.slice(0, 7).every((b) => b.pieces.length === 4 && b.pieces.every((p) => !p.rest && p.dur === 'q' && p.more?.length === 1))).toBe(true);
  });
});

it('every choice, in every key: diatonic, within the piano, both hands the same chord, hits filling the chart', () => {
  for (const inversion of ETUDE_CHOICES.inversion) for (const second of ETUDE_CHOICES.second) for (const shift of ETUDE_CHOICES.shift)
    for (const hits of ETUDE_CHOICES.hits) for (const step of ETUDE_CHOICES.step) for (const octave of ETUDE_CHOICES.octave) for (const ending of ETUDE_CHOICES.ending) for (const key of MAJOR_KEYS) {
      const r = rules({ inversion, second, shift, hits, step, octave, ending }), hs = etudeHits(r, key), chart = etudeChart(r, key);
      if (Math.abs(hs[hs.length - 1].beat + hs[hs.length - 1].len - chart.totalBeats) > 1e-9) throw new Error('length ' + JSON.stringify(r));
      for (const h of hs) {
        const all = [...h.lh, ...h.rh], tones = chart.segAt(h.beat).chord.tonePcs;
        if (!all.every((m) => m >= 21 && m <= 108 && tones.includes(mod(m, 12))) || new Set(all.map((m) => mod(m, 12))).size !== 4) throw new Error(`${key} ${h.beat} ${all} ${JSON.stringify(r)}`);
      }
    }
});

it('the second chord moves the hand as little as it can', () => {
  for (const second of [1, 2, 3, 4, 5] as const) for (const inversion of ETUDE_CHOICES.inversion) {
    const [a, b] = etudeChords(rules({ second, inversion }));
    expect(Math.max(...a.steps.map((x, i) => Math.abs(x - b.steps[i])))).toBeLessThanOrEqual(1);
  }
});

describe('the saved list', () => {
  it('starts with the exercise, and stays empty once it is deleted', () => {
    expect(parseEtudes(null)).toEqual([STARTER_ETUDE]);
    expect(parseEtudes(removeEtude([STARTER_ETUDE], STARTER_ETUDE.id))).toEqual([]);
  });
  it('round-trips, keeps names apart, and mends bad rules', () => {
    const two = putEtude([STARTER_ETUDE], { ...STARTER_ETUDE, id: 'b', note: ' loose wrist ', hits: 4 });
    expect(two[1]).toMatchObject({ name: 'Inside / outside in 4ths (2)', note: 'loose wrist', hits: 4 });
    expect(parseEtudes(JSON.parse(JSON.stringify(two)))).toEqual(two);
    expect(putEtude(two, { ...two[1], name: 'Other' }).map((e) => e.name)).toEqual(['Inside / outside in 4ths', 'Other']);
    expect(cleanRules({ hits: 99, step: 'x' })).toEqual(ETUDE_DEFAULTS);
  });
});

describe('grading', () => {
  const chart = etudeChart(STARTER_ETUDE, 'C'), hits = etudeHits(STARTER_ETUDE, 'C');
  const make = (startBeat = 0) => createEtudeGrader({ chart, hits, tempoMap: new ConstantTempoMap(0, 60), swing: 0.5, tolerance: 0.15, startBeat });
  const play = (g: ReturnType<typeof make>, i: number, notes = [...hits[i].lh, ...hits[i].rh], late = 0) => notes.map((n) => g.noteOn(n, hits[i].beat + late)).pop();
  it('all of it right', () => {
    const g = make();
    hits.forEach((_, i) => { g.tick(hits[i].beat - 0.2); expect(play(g, i)).toMatchObject({ verdict: 'good', done: true }); });
    g.tick(99);
    expect(g.stats).toMatchObject({ slots: 29, played: 29, correct: 29, missed: 0 });
    expect(g.done()).toBe(true);
  });
  it('the hands in other octaves count, but not the wrong way round', () => {
    const g = make(), h = hits[0];
    expect(play(g, 0, [...h.lh.map((n) => n - 12), ...h.rh])).toMatchObject({ verdict: 'good', done: true });
    expect(play(g, 1, [...hits[1].lh.map((n) => n + 12), ...hits[1].rh.map((n) => n - 12)])).toMatchObject({ verdict: 'wrong', slip: 'swapped' });
    expect(play(g, 2, [...hits[2].lh, hits[2].rh[0] - 12, hits[2].rh[1] + 12])).toMatchObject({ slip: 'shape' });
  });
  it('wrong, missing and off-beat notes', () => {
    const g = make();
    expect(g.noteOn(61, 0)).toMatchObject({ verdict: 'wrong' });
    expect(play(g, 0)).toMatchObject({ verdict: 'good', done: true });
    expect(g.noteOn(hits[1].rh[0], 1.4)).toMatchObject({ kind: 'etudeOffbeat' });
    expect(g.tick(1.5)).toMatchObject([{ kind: 'etudeMissed', missing: [...hits[1].lh, ...hits[1].rh] }]);
    expect(g.stats).toMatchObject({ slots: 2, played: 1, correct: 0, missed: 1, wrong: 1, offbeat: 1 });
  });
  it('the hint is the hit under way, then the next; and where it was started', () => {
    const g = make(4);
    expect(g.hintFor(4).hit).toBe(hits[4]);
    play(g, 4);
    expect(g.hintFor(4.05).hit).toBe(hits[5]);
  });
});
