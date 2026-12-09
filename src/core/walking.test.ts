import { describe as suite, expect, it } from 'vitest';
import { createAutoWalk, walkSolo, WALK_HI, WALK_LO } from './autoLine';
import { parseChartText } from './chart';
import { getExercise } from './exercises';
import { createGrader, type GradeEvent } from './grader';
import { allKeysText } from './keys';
import { mod } from './notes';
import { notateSolo } from './notation';
import { ConstantTempoMap, StopGoTempoMap } from './tempoMap';
import { checkMove, getWalkDrill, isWalkDrill, mixId, parseMixId, parseSkipId, skipId, walkCtx, walkPhrases, walkSlots, walkTargetAt, walkWordSpans, WALK_DRILLS } from './walking';

const C251 = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
const SPLIT = parseChartText('| Dm7 G7 | Em7 A7 | Dm7 / / G7 | C6 |');

/** Feed `notes` (one per slot) to a grader and collect what it says. */
function grade(chart = C251, drill: string, notes: number[], choruses = 1, beats?: number[]) {
  const map = new ConstantTempoMap(0, 120);
  const g = createGrader({ chart, exerciseId: drill, tempoMap: map, tolerance: 0.08, choruses });
  const step = getWalkDrill(drill).step;
  const evs: GradeEvent[] = [];
  notes.forEach((n, i) => { const r = g.noteOn(n, map.beatToTime(beats?.[i] ?? i * step)); if (r) evs.push(r); });
  evs.push(...g.tick(1e9));
  return { g, evs };
}
const verdicts = (evs: GradeEvent[]) => evs.map((e) => (e.kind === 'note' ? e.verdict : e.kind));

suite('walking: where a slot falls', () => {
  it('a bar of one chord is one unit of four, leading to the next chord', () => {
    const c = walkCtx(C251, 3, 1);
    expect([c.chord.sym, c.next.sym, c.idx, c.count]).toEqual(['Dm7', 'G7', 3, 4]);
  });
  it('a chord held over two bars is a unit per bar, the first leading into the same chord', () => {
    const c = walkCtx(C251, 11, 1);
    expect([c.chord.sym, c.next.sym, c.idx, c.count]).toEqual(['Cmaj7', 'Cmaj7', 3, 4]);
  });
  it('the last bar leads round to the top of the form', () => {
    expect(walkCtx(C251, 15, 1).next.sym).toBe('Dm7');
  });
  it('two chords to a bar, and a chord on three beats', () => {
    expect(walkCtx(SPLIT, 1, 1)).toMatchObject({ idx: 1, count: 2 });
    expect(walkCtx(SPLIT, 2, 1)).toMatchObject({ idx: 0, count: 2 });
    expect(walkCtx(SPLIT, 10, 1)).toMatchObject({ idx: 2, count: 3 });
    expect(walkCtx(SPLIT, 11, 1)).toMatchObject({ idx: 0, count: 1 });
  });
  it('a two-feel counts half notes', () => {
    expect(walkCtx(C251, 2, 2)).toMatchObject({ idx: 1, count: 2 });
  });
});

suite('walking: what each beat asks for', () => {
  const roles = (id: string, chart = C251) => [0, 1, 2, 3].map((b) => walkTargetAt(getWalkDrill(id), chart, b).role);
  it('patterns by beat', () => {
    expect(roles('walk-1357')).toEqual(['R', '3', '5', '7']);
    expect(roles('walk-1235')).toEqual(['R', '9', '3', '5']);
    expect(roles('walk-chrom')).toEqual(['R', 'chord', 'chord', 'chrom']);
    expect(roles('walk-1357', SPLIT)).toEqual(['R', '5', 'R', '5']);
    expect(roles('walk-chrom', SPLIT)).toEqual(['R', 'chrom', 'R', 'chrom']);
  });
  it('approach notes surround the next root', () => {
    const t = walkTargetAt(getWalkDrill('walk-chrom'), C251, 3); // into G7
    expect(t.pcs.sort((a, b) => a - b)).toEqual([6, 8]);
    expect(walkTargetAt(getWalkDrill('walk-dom'), C251, 3).pcs).toEqual([2]); // D, the 5th of G7
  });
  it('the note after an approach resolves; others needn\'t', () => {
    expect(walkTargetAt(getWalkDrill('walk-chrom'), C251, 4).move).toBe('resolve');
    expect(walkTargetAt(getWalkDrill('walk-1357'), C251, 4).move).toBeUndefined();
  });
  it('a 7th on a 6 chord is its 6th', () => {
    const t = walkTargetAt(getWalkDrill('walk-1357'), SPLIT, 15);
    expect(t.pcs).toEqual([9]);
    expect(t.want).toBe('the 6th');
  });
});

suite('walking: moves', () => {
  it('a step is a half or whole step', () => {
    expect(checkMove('step', 50, 52, [4, 5]).ok).toBe(true);
    expect(checkMove('step', 50, 53, [4, 5]).ok).toBe(false);
    expect(checkMove('step', 50, 50, [2, 4]).ok).toBe(false);
  });
  it('an approach resolves by its step, the 5th by a 4th or 5th', () => {
    expect(checkMove('resolve', 44, 43, [7]).ok).toBe(true); // Ab to G
    expect(checkMove('resolve', 44, 55, [7]).ok).toBe(false); // Ab up to the G an octave away
    expect(checkMove('resolve', 38, 43, [7]).ok).toBe(true); // D up a 4th to G
    expect(checkMove('resolve', 38, 31, [7]).ok).toBe(true); // D down a 5th
    expect(checkMove('resolve', 38, 55, [7]).ok).toBe(false);
  });
});

suite('walking: grading', () => {
  it('a 1 3 5 + approach line is all good', () => {
    // D F A Ab | G B D Db | C E G B... C E G Db (back to D)
    const { evs, g } = grade(C251, 'walk-135a', [38, 41, 45, 44, 43, 47, 50, 49, 48, 52, 55, 49, 48, 52, 55, 37]);
    expect(verdicts(evs).every((v) => v === 'good')).toBe(true);
    expect(g.stats.vlChecked).toBe(3);
  });
  it('a wrong note says what was wanted', () => {
    const { evs } = grade(C251, 'walk-1357', [38, 40]);
    const e = evs[1];
    expect(e.kind === 'note' && e.verdict).toBe('wrong');
    expect(e.kind === 'note' && e.walk?.want).toBe('the 3rd');
  });
  it('an approach that leaps away from its resolution is flagged', () => {
    const { evs } = grade(C251, 'walk-chrom', [38, 41, 45, 44, 55]);
    expect(verdicts(evs).slice(0, 5)).toEqual(['good', 'good', 'good', 'good', 'vl']);
  });
  it('hints name the beat and point at the resolution', () => {
    const map = new ConstantTempoMap(0, 120);
    const g = createGrader({ chart: C251, exerciseId: 'walk-chrom', tempoMap: map, tolerance: 0.08 });
    for (let i = 0; i < 4; i++) g.noteOn([38, 41, 45, 44][i], map.beatToTime(i));
    const h = g.hintFor(map.beatToTime(3.6));
    expect(h.want).toMatch(/root/);
    expect(h.nearest).toEqual([43]);
  });
});

suite('walking: auto-play keeps every rule', () => {
  const charts = ['| Dm7 | G7 | Cmaj7 | Cmaj7 |', '| Cmaj7 A7 | Dm7 G7 | Em7 A7 | Dm7 / / G7 | C6 | Bm7b5 E7alt | Am7 | D7sus |', '3/4 | Fm7 | Bb7 | Ebmaj7 | Ab7#11 |'];
  for (const text of charts) {
    for (const d of WALK_DRILLS) {
      it(`${d.name}: ${text}`, () => {
        for (const keyText of allKeysText(text, 'C').split('\n')) {
          const chart = parseChartText(keyText);
          const line = createAutoWalk({ chart, drillId: d.id, choruses: 2 });
          const struck = line.between(0, chart.totalBeats * 2);
          const notes = struck.map((n) => n.midi);
          const { evs } = grade(chart, d.id, notes, 2, struck.map((n) => n.beat));
          const bad = evs.filter((e) => e.kind !== 'note' || e.verdict !== 'good');
          expect(bad.map((e) => `${e.kind === 'note' ? e.verdict : e.kind} ${e.slot.chord.sym} @${e.slot.beat}`), keyText).toEqual([]);
          for (const n of notes) { expect(n).toBeGreaterThanOrEqual(WALK_LO - 3); expect(n).toBeLessThanOrEqual(WALK_HI + 5); }
        }
      });
    }
  }
  it('walks, not repeats: a scale walk moves every beat', () => {
    const line = createAutoWalk({ chart: C251, drillId: 'walk-scale', choruses: 1 }).between(0, 16).map((n) => n.midi);
    for (let i = 1; i < line.length; i++) expect(line[i]).not.toBe(line[i - 1]);
  });
  it('every drill is an exercise', () => {
    for (const d of WALK_DRILLS) expect(getExercise(d.id).step).toBe(d.step);
    expect(mod(-1, 12)).toBe(11);
  });
});

suite('walking: the line written out', () => {
  it('a note per slot, as the grader counts them, an octave up, each lasting to the next', () => {
    const line = createAutoWalk({ chart: C251, drillId: 'walk-scale', choruses: 2 }).between(0, 32);
    const solo = walkSolo(C251, 'walk-scale', 2, 12);
    expect(solo.firstOf(1)).toBe(16);
    expect(solo.firstOf(2)).toBe(32);
    for (let s = 0; s < 32; s++) {
      expect(solo.note(s).midi).toBe(line[s].midi + 12);
      expect(solo.note(s).beat).toBe(s);
      expect(solo.note(s).len).toBe(1);
    }
    expect(solo.indexAt(17.5)).toBe(17);
  });
  it('an approach note is written from the chord it leads into: A♭ into G7, in the bass clef\'s octave', () => {
    const solo = walkSolo(C251, 'walk-135a', 1, 12);
    const bars = notateSolo({ solo, chart: C251, fromBar: 0, bars: 1, total: solo.firstOf(1) });
    const p = bars[0].pieces.map((x) => x.pitch && `${x.pitch.letter}${x.pitch.acc}${x.pitch.octave}`);
    expect(p).toEqual(['d3', 'f3', 'a3', 'ab3']);
  });
  it('a two-feel is half notes', () => {
    const solo = walkSolo(C251, 'walk-two', 1);
    expect(solo.firstOf(1)).toBe(8);
    expect(solo.note(1)).toMatchObject({ beat: 2, len: 2 });
  });
});

suite('walking: triplets, pickups and the newer moves', () => {
  it('a last-beat triplet and a swung pickup are notes of their own', () => {
    expect(walkSlots(C251, getWalkDrill('walk-drop')).slice(0, 7).map((b) => +b.toFixed(3))).toEqual([0, 1, 2, 3, 3.333, 3.667, 4]);
    expect(walkSlots(C251, getWalkDrill('walk-pickup')).slice(0, 4).map((b) => +b.toFixed(3))).toEqual([0, 2, 3.667, 4]);
  });
  it('a drop is the note before an octave down; a chromatic run moves by half steps', () => {
    const drop = walkTargetAt(getWalkDrill('walk-drop'), C251, 3 + 1 / 3);
    expect(drop.move).toBe('drop');
    expect(checkMove('drop', 57, 45, drop.pcs).ok).toBe(true);
    expect(checkMove('drop', 57, 69, drop.pcs).ok).toBe(false);
    expect(walkTargetAt(getWalkDrill('walk-run'), C251, 3 + 2 / 3).move).toBe('half');
    expect(walkTargetAt(getWalkDrill('walk-dbl'), C251, 3).move).toBe('half');
  });
  it('an enclosure crosses the target: A♭ to F♯ around G, never A♭ to A', () => {
    const t = walkTargetAt(getWalkDrill('walk-enc'), C251, 3);
    expect(t.move).toBe('cross');
    expect(checkMove('cross', 44, 42, t.pcs).ok).toBe(true);
    expect(checkMove('cross', 45, 42, t.pcs).ok).toBe(true);
    expect(checkMove('cross', 42, 30, t.pcs).ok).toBe(false);
  });
  it('the 6th is the scale\'s: B on Dm7 (Dorian), the 6th of 1 3 6 5', () => {
    expect(walkTargetAt(getWalkDrill('walk-1365'), C251, 2).pcs).toEqual([11]);
  });
  it('octaves: the root an octave from the last note', () => {
    const t = walkTargetAt(getWalkDrill('walk-octaves'), C251, 1);
    expect(t.move).toBe('octave');
    expect(checkMove('octave', 38, 50, t.pcs).ok).toBe(true);
    expect(checkMove('octave', 38, 38, t.pcs).ok).toBe(false);
  });
  it('mixed: the same patterns each time, more than one of them', () => {
    const long = parseChartText('| Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Em7 | A7 | Dm7 | G7 | C6 | C6 |');
    const shapes = new Set(long.bars.map((b) => [0, 1, 2, 3].map((k) => walkTargetAt(getWalkDrill('walk-mix'), long, b.startBeat + k).role).join()));
    expect(shapes.size).toBeGreaterThan(4);
    expect(walkSlots(long, getWalkDrill('walk-mix'))).toEqual(walkSlots(long, getWalkDrill('walk-mix')));
  });
});

suite('walking: the techniques on the staff', () => {
  const words = (id: string, chart = C251) => walkWordSpans(chart, getWalkDrill(id), 0, walkSlots(chart, getWalkDrill(id)).length - 1)
    .slice(0, 3).map((w) => `${w.label}:${w.first}-${w.last}`);
  it('a bar\'s shape, and its approach with the note it leads into', () => {
    expect(words('walk-135a')).toEqual(['1 3 5:0-2', '½ approach:3-4', '1 3 5:4-6']);
    expect(words('walk-enc')).toEqual(['enclosure:2-4', 'enclosure:6-8', 'enclosure:10-12']);
    expect(words('walk-dbl')).toEqual(['double chromatic:2-4', 'double chromatic:6-8', 'double chromatic:10-12']);
    expect(words('walk-134')).toEqual(['3 4 ♯4:1-4', '3 4 ♯4:5-8', '3 4 ♯4:9-12']);
    expect(words('walk-1235')).toEqual(['1 2 3 5:0-3', '1 2 3 5:4-7', '1 2 3 5:8-11']);
    expect(words('walk-drop')).toEqual(['octave drop:3-6', 'octave drop:9-12', 'octave drop:15-18']);
    expect(words('walk-roots')).toEqual([]);
  });
  it('a window cuts a word at its edges', () => {
    const w = walkWordSpans(C251, getWalkDrill('walk-135a'), 2, 5).map((x) => `${x.label}:${x.first}-${x.last}`);
    expect(w).toEqual(['1 3 5:2-2', '½ approach:3-4', '1 3 5:4-5']);
  });
});

suite('walking: your own mix', () => {
  const long = parseChartText('| Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | Em7 | A7 | Dm7 | G7 | C6 | C6 |');
  const labels = (id: string) => walkWordSpans(long, getWalkDrill(id), 0, walkSlots(long, getWalkDrill(id)).length - 1).map((w) => w.word);
  it('only the moves picked, never the same bar twice running', () => {
    const id = mixId(['enc', 'dbl'], 3);
    expect(parseMixId(id)).toEqual({ moves: ['enc', 'dbl'], seed: 3, skipAt: 'each' });
    expect(parseMixId(mixId(['skip'], 4, 3))).toEqual({ moves: ['skip'], seed: 4, skipAt: 3 });
    expect(new Set(labels(id))).toEqual(new Set(['enclosure', 'chromatic']));
    const ws = labels(id);
    for (let i = 1; i < ws.length; i++) expect(ws[i]).not.toBe(ws[i - 1]);
  });
  it('another roll, another arrangement; the same roll, the same', () => {
    expect(labels(mixId(null, 2))).not.toEqual(labels(mixId(null, 3)));
    expect(labels(mixId(null, 2))).toEqual(labels(mixId(null, 2)));
    expect(isWalkDrill(mixId(['arp'], 9))).toBe(true);
    expect(isWalkDrill('walk-mix~~x')).toBe(false);
  });
  it('a mix walks, every note keeping its rules', () => {
    const id = mixId(['drop', 'run', 'enc', 'climb'], 5);
    const line = createAutoWalk({ chart: long, drillId: id, choruses: 1 }).between(0, long.totalBeats);
    const { evs } = grade(long, id, line.map((n) => n.midi), 1, line.map((n) => n.beat));
    expect(evs.filter((e) => e.kind !== 'note' || e.verdict !== 'good')).toEqual([]);
  });
});

suite('walking: skip notes', () => {
  // Dm7: D2 (38), F2 (41) on 2, then the skip on the swung "and" of 2 (1⅔), a chord tone on 3, a half step into G7
  const beats = [0, 1, 1 + 2 / 3, 2, 3];
  it('skip note: beat 2 again on its "and"; anything else is flagged', () => {
    expect(walkSlots(C251, getWalkDrill('walk-skip')).slice(0, 5)).toEqual(beats);
    expect(verdicts(grade(C251, 'walk-skip', [38, 41, 41, 45, 44], 1, beats).evs).slice(0, 5)).toEqual(['good', 'good', 'good', 'good', 'good']);
    expect(verdicts(grade(C251, 'walk-skip', [38, 41, 53, 45, 44], 1, beats).evs)[2]).toBe('vl');
  });
  it('octave skip: beat 2 an octave up or down on its "and"', () => {
    expect(verdicts(grade(C251, 'walk-octskip', [38, 41, 53, 45, 44], 1, beats).evs).slice(0, 5)).toEqual(['good', 'good', 'good', 'good', 'good']);
    expect(verdicts(grade(C251, 'walk-octskip', [38, 41, 29, 45, 44], 1, beats).evs)[2]).toBe('good');
    expect(verdicts(grade(C251, 'walk-octskip', [38, 41, 41, 45, 44], 1, beats).evs)[2]).toBe('vl');
  });
  it('octave leap through a note: beat 2, a chord tone, beat 2 an octave away', () => {
    expect(verdicts(grade(C251, 'walk-leap', [38, 41, 45, 53, 54], 1, beats).evs).slice(0, 5)).toEqual(['good', 'good', 'good', 'good', 'good']);
    expect(verdicts(grade(C251, 'walk-leap', [38, 41, 45, 50, 54], 1, beats).evs)[3]).toBe('vl');
    expect(checkMove('oct2', 45, 53, Array.from({ length: 12 }, (_, i) => i), 41)).toMatchObject({ ok: true, nearest: [29, 53] });
  });
  it('auto-play leaps through a note between, on the side its octave fits', () => {
    const line = createAutoWalk({ chart: C251, drillId: 'walk-leap', choruses: 1 }).between(0, 4).map((n) => n.midi);
    expect(Math.abs(line[3] - line[1])).toBe(12);
    expect(Math.min(line[1], line[3]) < line[2] && line[2] < Math.max(line[1], line[3])).toBe(true);
  });
  it('the staff names each skip', () => {
    for (const [id, word] of [['walk-skip', 'skip'], ['walk-octskip', 'octskip'], ['walk-leap', 'leap']]) {
      const spans = walkWordSpans(C251, getWalkDrill(id), 0, 4);
      expect(spans[0]).toMatchObject({ word, first: 1, last: id === 'walk-leap' ? 3 : 2 });
      expect(spans[1]).toMatchObject({ word: 'chromatic', target: false });
    }
  });
  it('in your mix', () => {
    const d = getWalkDrill(mixId(['skip', 'leap'], 3));
    const slots = walkSlots(C251, d);
    for (let bar = 0; bar < 4; bar++) {
      const roles = slots.filter((b) => b >= bar * 4 && b < bar * 4 + 4).map((b) => walkTargetAt(d, C251, b).role);
      expect(roles.some((r) => r === 'again' || r === 'between'), roles.join()).toBe(true);
    }
    // the dice put the skips on more than one beat
    const ands = new Set(slots.filter((b) => b % 1).map((b) => Math.floor(b % 4)));
    expect(ands.size).toBeGreaterThan(1);
  });
  it('your mix puts its skips where you say', () => {
    for (const at of [1, 2, 3] as const) {
      const ands = walkSlots(C251, getWalkDrill(mixId(['skip', 'octskip', 'leap'], 2, at))).filter((b) => b % 1).map((b) => Math.floor(b % 4));
      expect(new Set(ands)).toEqual(new Set([at - 1]));
    }
  });
  it('the skip on the "and" of 1, 2 or 3, or a beat each bar', () => {
    expect(parseSkipId('walk-leap~3')).toEqual({ id: 'walk-leap', at: 3 });
    expect(parseSkipId('walk-skip')).toEqual({ id: 'walk-skip', at: 2 });
    expect(skipId('walk-skip', 2)).toBe('walk-skip');
    expect(isWalkDrill('walk-octskip~each')).toBe(true);
    expect(walkSlots(C251, getWalkDrill('walk-octskip~1')).slice(0, 5)).toEqual([0, 2 / 3, 1, 2, 3]);
    expect(walkSlots(C251, getWalkDrill('walk-octskip~3')).slice(0, 5)).toEqual([0, 1, 2, 2 + 2 / 3, 3]);
    // the leap from beat 3 lands its octave on 4, in place of the approach
    const d = getWalkDrill('walk-leap~3');
    expect(walkSlots(C251, d).slice(0, 5).map((b) => walkTargetAt(d, C251, b).role)).toEqual(['R', 'chord', 'chord', 'between', 'oct2']);
    const each = walkSlots(C251, getWalkDrill('walk-skip~each')).filter((b) => b % 1).map((b) => Math.floor(b % 4));
    expect(new Set(each).size).toBeGreaterThan(1);
  });
  it('auto-play keeps every rule, the skip on any beat, in all keys', () => {
    for (const id of ['walk-skip~1', 'walk-octskip~3', 'walk-leap~1', 'walk-leap~3', 'walk-leap~each']) {
      for (const keyText of allKeysText('| Cmaj7 A7 | Dm7 G7 | Em7 A7 | Dm7 / / G7 | C6 | Bm7b5 E7alt | Am7 | D7sus |', 'C').split('\n')) {
        const chart = parseChartText(keyText);
        const struck = createAutoWalk({ chart, drillId: id, choruses: 2 }).between(0, chart.totalBeats * 2);
        const { evs } = grade(chart, id, struck.map((n) => n.midi), 2, struck.map((n) => n.beat));
        expect(evs.filter((e) => e.kind !== 'note' || e.verdict !== 'good').map((e) => e.kind === 'note' ? e.verdict : e.kind), id + ' ' + keyText).toEqual([]);
      }
    }
  });
});

suite('walking: the line as phrases', () => {
  it('a phrase per chord in a bar, its notes and techniques', () => {
    const ps = walkPhrases(SPLIT, getWalkDrill('walk-135a'));
    expect(ps.map((p) => [p.bar, p.start, p.beats, p.chord.sym])).toEqual([[0, 0, 2, 'Dm7'], [0, 2, 2, 'G7'], [1, 4, 2, 'Em7'], [1, 6, 2, 'A7'], [2, 8, 3, 'Dm7'], [2, 11, 1, 'G7'], [3, 12, 4, 'C6']]);
    expect(ps.map((p) => p.last - p.first + 1).reduce((a, b) => a + b)).toBe(walkSlots(SPLIT, getWalkDrill('walk-135a')).length);
    const c = walkPhrases(C251, getWalkDrill('walk-135a'))[0];
    expect([c.first, c.last, c.words.map((w) => w.word)]).toEqual([0, 3, ['arpeggio', 'chromatic']]);
  });
});

suite('walking: stop & go', () => {
  /** walk-roots on C251 at 60 bpm (1 beat = 1 s), the clock waiting at each beat as the session would hold it. */
  function setup() {
    const clock = { t: 0 };
    const map = new StopGoTempoMap(0, 60, () => clock.t, 0);
    const g = createGrader({ chart: C251, exerciseId: 'walk-roots', tempoMap: map, tolerance: 0.08, stopGo: true });
    let wait = g.waitBeat();
    const TOL = 0.08; // the session holds once the beat's window has passed
    map.hold(wait! + TOL);
    /** play at time t, then release and re-hold as the session does when the waited beat moves on */
    const play = (midi: number, t: number) => {
      clock.t = t;
      const r = g.noteOn(midi, t);
      if (g.waitBeat() !== wait) { map.release(); wait = g.waitBeat(); if (wait !== null) map.hold(wait + TOL); }
      return r;
    };
    return { clock, map, g, play, waitBeat: () => wait };
  }

  it('waits on a beat till its note is played right: a late note is on time, a wrong one is graded and it waits on', () => {
    const { map, g, play, waitBeat } = setup();
    expect(waitBeat()).toBe(0);
    expect(map.stoppedAt(5)).toBe(true);
    const wrong = play(41, 5); // F over Dm7: not the root
    expect(wrong?.kind === 'note' && wrong.verdict).toBe('wrong');
    expect(waitBeat()).toBe(0); // still waiting
    expect(g.tick(20)).toEqual([]); // never missed
    const right = play(38, 7); // D, long after the beat: it was waited for
    expect(right?.kind === 'note' && [right.verdict, right.dev, right.slot.beat]).toEqual(['good', 0, 0]);
    expect(waitBeat()).toBe(1);
    expect(map.stoppedAt(7.5)).toBe(false); // the band goes on from the note
    expect(map.stoppedAt(8)).toBe(true); // and waits again at beat 1
  });

  it('never stops when each note is played in time', () => {
    const { map, play } = setup();
    for (let b = 0; b < 4; b++) expect(play(38, b + 0.05)).toMatchObject({ kind: 'note', verdict: 'good', dev: expect.closeTo(0.05) }); // a little late
    expect(map.beatToTime(4)).toBe(4); // no time lost
  });

  it('is done (no wait) after the last note', () => {
    const { play, waitBeat } = setup();
    const roots = [38, 38, 38, 38, 43, 43, 43, 43, 36, 36, 36, 36, 36, 36, 36, 36];
    roots.forEach((m, i) => play(m, i + 0.01));
    expect(waitBeat()).toBeNull();
  });
});
