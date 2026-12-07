import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { parseChord, type Chord } from './chords';
import { ConstantTempoMap } from './tempoMap';
import { createVoicingGrader, type VoicingEvent } from './voicingGrader';
import {
  BEND_AT, bendableRules, candidateVoicings, checkVoicing, drillBaseId, drillIdFor, getVoicingDrill, LH_RANGE, movement, plannedVoicing,
  smoothest, strictnessOf, VOICING_DRILLS, WIDE_RANGE, type Range,
} from './voicings';

const LH: Range = { ...LH_RANGE, reach: 14 };
const rangeOf = (id: string) => (getVoicingDrill(id).reach === 'wide' ? WIDE_RANGE : LH);
const AUTUMN = '| Am7b5 | D7 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | G7 | Cm7 | F7 | Bbmaj7 | Bbmaj7 |';

/** Play one voicing per bar (60 bpm: a beat a second) and collect the graded voicings. */
function grade(text: string, drillId: string, voicings: number[][], range = rangeOf(drillId)): Extract<VoicingEvent, { kind: 'voicing' }>[] {
  const chart = parseChartText(text);
  const map = new ConstantTempoMap(0, 60);
  const g = createVoicingGrader({ chart, drillId, tempoMap: map, range });
  const out: VoicingEvent[] = [];
  voicings.forEach((v, i) => {
    const t = map.beatToTime(i * chart.bars[0].beats);
    v.forEach((n) => out.push(...g.noteOn(n, t)));
    out.push(...g.tick(t + 0.5));
    v.forEach((n) => g.noteOff(n));
  });
  out.push(...g.tick(1e6));
  return out.filter((e): e is Extract<VoicingEvent, { kind: 'voicing' }> => e.kind === 'voicing');
}

/** A seeded pick, so the "random" voicings are the same every run. */
function rng(seed: number) {
  return () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
}

describe('strictness', () => {
  it('ids: Strict is the drill as it was; the others carry their level', () => {
    expect(drillIdFor('lh-rootless-4')).toBe('lh-rootless-4');
    expect(drillIdFor('lh-rootless-4', 'flexible', { root: 'free' })).toBe('lh-rootless-4@flexible~root:free');
    expect(drillIdFor('lh-rootless-4', 'strict', { root: 'dial', form: 'keep' })).toBe('lh-rootless-4~form:keep');
    expect(drillIdFor('lh-quartal', 'loose', { root: 'free', shape: 'free' })).toBe('lh-quartal@loose~root:free'); // 4ths keep their shapes
    expect(getVoicingDrill('lh-rootless-4')).toBe(VOICING_DRILLS['lh-rootless-4']);
    const flex = getVoicingDrill('lh-rootless-4@flexible');
    expect(flex.strict).toBe(VOICING_DRILLS['lh-rootless-4']);
    expect(flex.bendAt).toBe(BEND_AT.flexible);
    expect(getVoicingDrill('lh-rootless-4@loose').bendAt).toBe(BEND_AT.loose);
    expect(getVoicingDrill('lh-rootless-4@flexible')).toBe(flex); // cached: the voicing caches stay warm
    expect(strictnessOf('lh-rootless-4@loose~root:free')).toBe('loose');
    expect(drillBaseId('lh-rootless-4@loose~root:free')).toBe('lh-rootless-4');
    expect(drillBaseId('lh-rootless-4+root')).toBe('lh-rootless-4'); // the old spelling of root:free
  });

  it('a looser drill keeps its own shapes first, then the bends, each tagged and priced', () => {
    const c = parseChord('Dm7');
    const own = VOICING_DRILLS['lh-rootless-4'].shapes!(c);
    const all = getVoicingDrill('lh-rootless-4@flexible').shapes!(c);
    expect(all.slice(0, own.length)).toEqual(own);
    const extra = all.slice(own.length);
    expect(new Set(extra.map((s) => s.bend))).toEqual(new Set(['root', 'shape']));
    expect(extra.every((s) => s.penalty === BEND_AT.flexible && !s.primary)).toBe(true);
    // stacking styles never bend their shapes
    const q = getVoicingDrill('lh-quartal@flexible').shapes!(c);
    expect(q.some((s) => s.bend === 'shape')).toBe(false);
    // Root OK on: the root is no bend
    expect(getVoicingDrill('lh-rootless-4@flexible~root:free').shapes!(c).some((s) => s.bend === 'root')).toBe(false);
  });

  it('another inversion of the right notes bends the shape: wrong at Strict, a bend at Flexible', () => {
    const c = parseChord('Dm7');
    const inv = [57, 60, 64, 65]; // A C E F: 5 7 9 3, not an A or B shape
    expect(checkVoicing(inv, c, getVoicingDrill('lh-rootless-4'), LH)).toMatchObject({ ok: false, badShape: true, bends: [] });
    expect(checkVoicing(inv, c, getVoicingDrill('lh-rootless-4@flexible'), LH)).toMatchObject({ ok: true, bends: ['shape'] });
  });

  it('a picked form: the other one bends it', () => {
    const c: Chord = { ...parseChord('Dm7'), form: 'A' };
    const b = [60, 64, 65, 69]; // C E F A: B form
    expect(checkVoicing(b, c, getVoicingDrill('lh-rootless-4'), LH)).toMatchObject({ ok: false, wrongForm: true });
    expect(checkVoicing(b, c, getVoicingDrill('lh-rootless-4@flexible'), LH)).toMatchObject({ ok: true, wrongForm: false, bends: ['form'] });
  });

  it('a resolving dominant left natural bends the alteration rule', () => {
    const g7 = parseChord('G7'), to = parseChord('Cmaj7');
    const natural = [53, 57, 59, 64]; // F A B E: 7 9 3 13
    expect(checkVoicing(natural, g7, getVoicingDrill('lh-rootless-alt'), LH, to).ok).toBe(false);
    expect(checkVoicing(natural, g7, getVoicingDrill('lh-rootless-alt@flexible'), LH, to)).toMatchObject({ ok: true, bends: ['alter'] });
  });

  it('every voicing Strict accepts, a looser drill accepts too, with no bend', () => {
    for (const id of Object.keys(VOICING_DRILLS)) {
      const range = rangeOf(id);
      for (const sym of ['Cmaj7', 'Dm7', 'G7', 'Bm7b5', 'F6', 'Ebdim7', 'A7b9']) {
        const c = parseChord(sym), next = parseChord('Cmaj7');
        for (const v of candidateVoicings(c, getVoicingDrill(id), range, next)) {
          for (const level of ['flexible', 'loose'] as const) {
            expect(checkVoicing(v, c, getVoicingDrill(`${id}@${level}`), range, next), `${id} ${sym} ${v}`).toMatchObject({ ok: true, bends: [] });
          }
        }
      }
    }
  });

  it('grading: a voicing Strict grades good stays good at Flexible and Loose (any drill, random valid voicings)', () => {
    for (const id of Object.keys(VOICING_DRILLS)) {
      const range = rangeOf(id), chart = parseChartText(AUTUMN), rand = rng(7);
      const vs = chart.bars.map((b) => {
        const c = chart.segAt(b.startBeat).chord;
        const all = candidateVoicings(c, getVoicingDrill(id), range);
        return all[Math.floor(rand() * all.length)];
      });
      const strict = grade(AUTUMN, id, vs);
      for (const level of ['flexible', 'loose'] as const) {
        const loose = grade(AUTUMN, `${id}@${level}`, vs);
        strict.forEach((e, i) => {
          if (e.verdict !== 'good') return;
          expect(loose[i].verdict, `${id}@${level} bar ${i + 1}`).toBe('good');
          expect(loose[i].bend, `${id}@${level} bar ${i + 1}`).toBeNull(); // nothing bent
        });
      }
    }
  });

  it('a bend counts when it saves enough; one that doesn\'t is graded as the drill as written grades it', () => {
    const flex = getVoicingDrill('lh-rootless-4@flexible'), strict = getVoicingDrill('lh-rootless-4');
    // look for a move to a bent voicing that saves a lot, and one that saves nothing (a tritone away: room to save)
    const from = parseChord('Dm7');
    let pays: { to: string; prev: number[]; v: number[]; saved: number } | null = null;
    let short: { to: string; prev: number[]; v: number[]; saved: number } | null = null;
    for (const to of ['G7', 'Abmaj7', 'Db7', 'Bm7', 'Ebmaj7']) {
      const c = parseChord(to);
      for (const prev of candidateVoicings(from, strict, LH, c)) {
        const kept = smoothest(prev, c, strict, LH);
        if (!kept) continue;
        for (const v of candidateVoicings(c, flex, LH)) {
          if (!checkVoicing(v, c, flex, LH).bends.length) continue;
          const saved = kept.moved - movement(prev, v)!.moved;
          if (!pays && saved >= BEND_AT.flexible) pays = { to, prev, v, saved };
          if (!short && saved < 0) short = { to, prev, v, saved };
        }
      }
    }
    expect(pays, 'a bend that saves 4').toBeTruthy();
    expect(short, 'a bend that saves nothing').toBeTruthy();
    const [, good] = grade(`| Dm7 | ${pays!.to} |`, 'lh-rootless-4@flexible', [pays!.prev, pays!.v]);
    expect(good.verdict).toBe('good');
    expect(good.bend).toMatchObject({ ok: true, saved: pays!.saved, need: BEND_AT.flexible });
    expect(good.move).toMatchObject({ ok: true, moved: movement(pays!.prev, pays!.v)!.moved });
    const [, bad] = grade(`| Dm7 | ${short!.to} |`, 'lh-rootless-4@flexible', [short!.prev, short!.v]);
    expect(bad.bend).toMatchObject({ ok: false });
    expect(bad.verdict).toBe(grade(`| Dm7 | ${short!.to} |`, 'lh-rootless-4', [short!.prev, short!.v])[1].verdict);
    expect(bad.check.ok).toBe(false);
    // at Strict the same paying voicing is wrong
    expect(grade(`| Dm7 | ${pays!.to} |`, 'lh-rootless-4', [pays!.prev, pays!.v])[1].verdict).toBe('wrong');
  });

  it('with nothing to move from, a bend has nothing to save: the first chord is graded as written', () => {
    const [first] = grade('| Dm7 | G7 |', 'lh-rootless-4@loose', [[57, 60, 64, 65]]);
    expect(first.bend).toMatchObject({ ok: false, saved: null });
    expect(first.verdict).toBe('wrong');
  });

  it('suggestions bend only where it pays: every planned voicing through a tune grades good, and some bend at Loose', () => {
    let bent = 0;
    for (const id of ['lh-rootless-4', 'lh-rootless-alt', 'lh-shells-3']) {
      for (const level of ['flexible', 'loose'] as const) {
        const drill = getVoicingDrill(`${id}@${level}`), chart = parseChartText(AUTUMN);
        const chords = chart.bars.map((b) => chart.segAt(b.startBeat).chord);
        let prev: number[] | null = null;
        const vs = chords.map((_, i) => (prev = plannedVoicing(prev, chords.slice(i, i + 5), drill, LH)!));
        const evs = grade(AUTUMN, drill.id, vs);
        evs.forEach((e, i) => expect(e.verdict, `${drill.id} bar ${i + 1}: ${e.bend ? JSON.stringify(e.bend) : ''}`).toBe('good'));
        bent += evs.filter((e) => e.bend?.ok).length;
      }
    }
    expect(bent).toBeGreaterThan(0);
  });
});

describe('each rule\'s own mode: dial, keep, free', () => {
  const c = parseChord('Dm7');
  const inv = [57, 60, 64, 65]; // A C E F: another inversion
  it('which rules a drill has', () => {
    expect(bendableRules('lh-rootless-alt')).toEqual(['root', 'shape', 'form', 'alter']);
    expect(bendableRules('lh-rootless-4')).toEqual(['root', 'shape', 'form']);
    expect(bendableRules('lh-quartal')).toEqual(['root']);
    expect(bendableRules('lh-guide-pairs')).toEqual([]);
  });
  it('keep: never bends, even at Loose', () => {
    const d = getVoicingDrill('lh-rootless-4@loose~shape:keep');
    expect(d.bendKinds).toEqual(['root', 'form']);
    expect(checkVoicing(inv, c, d, LH)).toMatchObject({ ok: false, badShape: true });
    expect(getVoicingDrill('lh-rootless-4@loose~root:keep,shape:keep,form:keep')).toBe(VOICING_DRILLS['lh-rootless-4']); // nothing left to bend
  });
  it('free: the drill as the player has it, at any strictness, never graded as a bend', () => {
    for (const id of ['lh-rootless-4~shape:free', 'lh-rootless-4@flexible~shape:free']) {
      const d = getVoicingDrill(id);
      expect(checkVoicing(inv, c, d, LH), id).toMatchObject({ ok: true, bends: [] });
    }
    expect(getVoicingDrill('lh-rootless-4@flexible~shape:free').strict!.id).toBe('lh-rootless-4~shape:free');
    // a free root is the old Root OK
    expect(checkVoicing([52, 55, 59, 60], parseChord('Cmaj7'), getVoicingDrill('lh-rootless-4~root:free'), LH)).toMatchObject({ ok: true, bends: [] });
  });
  it('free form: the A/B picks don\'t bind', () => {
    const a: Chord = { ...c, form: 'A' };
    const b = [60, 64, 65, 69]; // C E F A: B form
    expect(checkVoicing(b, a, getVoicingDrill('lh-rootless-4~form:free'), LH)).toMatchObject({ ok: true, wrongForm: false, bends: [] });
  });
  it('free alteration: a resolving dominant may stay natural, the rules say so', () => {
    const d = getVoicingDrill('lh-rootless-alt~alter:free');
    expect(d.alterResolving).toBe(false);
    expect(checkVoicing([53, 57, 59, 64], parseChord('G7'), d, LH, parseChord('Cmaj7'))).toMatchObject({ ok: true, bends: [] });
  });
  it('a free rule is suggested only where it saves movement: the textbook shapes stay first', () => {
    const d = getVoicingDrill('lh-rootless-4~shape:free,root:free');
    expect(d.shapes!(c).slice(0, VOICING_DRILLS['lh-rootless-4'].shapes!(c).length)).toEqual(VOICING_DRILLS['lh-rootless-4'].shapes!(c));
    expect(d.shapes!(c).filter((s) => !s.primary).every((s) => (s.odd ?? 1) >= 1)).toBe(true);
  });
});
