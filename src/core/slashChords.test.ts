// Slash chords (Emaj7/D#): the bass note stands in for the root wherever a bass or a root-holding voicing plays it.
import { describe as suite, expect, it } from 'vitest';
import { createAutoWalk } from './autoLine';
import { suggestedVoicings } from './autoComp';
import { segmentEvents } from './backing';
import { parseChartText } from './chart';
import { bassPc, bassRel, parseChord } from './chords';
import { fromTemplate, specDrill, type VoicingSpec } from './customVoicings';
import { mod } from './notes';
import { getScale, recommendScale } from './scales';
import { drillIdFor, getVoicingDrill, LH_RANGE, slashShape } from './voicings';
import { walkScalePcs, walkTarget } from './walking';

const pcs = (ms: number[]) => ms.map((m) => mod(m, 12));
const D_SHARP = 3, C = 0, E = 4;

suite('slash chords', () => {
  it('reads the bass after the slash, and only when it differs from the root', () => {
    const c = parseChord('Emaj/D#');
    expect(c.type).toBe('maj7');
    expect(c.bass?.name).toBe('D#');
    expect(bassPc(c)).toBe(D_SHARP);
    expect(bassRel(c)).toBe(11);
    expect(parseChord('Emaj7').bass).toBeUndefined();
    expect(parseChord('C/C').bass).toBeUndefined();
    expect(bassPc(parseChord('Emaj7'))).toBe(E);
  });

  it("the band's bass plays the slash bass, walks up the chord from it, and leads into the next one's", () => {
    const chart = parseChartText('| Emaj7/D# | C/E | D/C |');
    const bassOf = (i: number) => {
      const seg = chart.segments[i];
      return segmentEvents(seg, seg.startBeat, chart, true, false).filter((e) => e.instrument === 'bass').map((e) => e.midi!);
    };
    // D# G# B, then a half step either side of C/E's bass, E
    expect(pcs(bassOf(0)).slice(0, 3)).toEqual([D_SHARP, 8, 11]);
    expect([3, 5]).toContain(pcs(bassOf(0))[3]);
    // E G C, then a half step either side of D/C's bass, C
    expect(pcs(bassOf(1)).slice(0, 3)).toEqual([E, 7, C]);
    expect([11, 1]).toContain(pcs(bassOf(1))[3]);
    expect(pcs(bassOf(2))[0]).toBe(C);
    // a two-feel: the bass, then the chord's 5th
    const two = segmentEvents(chart.segments[0], 0, chart, false, false).map((e) => e.midi!);
    expect(pcs(two)).toEqual([D_SHARP, 11]);
  });

  it("the scale holds the bass: a bass the chord's own scale lacks changes the mode", () => {
    expect(recommendScale(parseChord('Emaj7/D#'))).toBe('ionian');
    expect(recommendScale(parseChord('D/C'))).toBe('mixolydian');
    expect(recommendScale(parseChord('C/F#'))).toBe('lydian');
    for (const sym of ['D/C', 'C/F#', 'Dm7/G', 'Bb/Ab']) {
      const c = parseChord(sym);
      expect(getScale(recommendScale(c)).rels, sym).toContain(bassRel(c));
      expect(walkScalePcs(c), sym).toContain(bassPc(c));
    }
  });

  it('walking drills land on the slash bass and lead into the next chord\'s', () => {
    const c = parseChord('Emaj7/D#'), next = parseChord('C#m7');
    expect(walkTarget('R', { chord: c, next }).pcs).toEqual([D_SHARP]);
    expect(walkTarget('R', { chord: c, next }).want).toBe('the bass note (D#)');
    expect(walkTarget('8', { chord: c, next }).pcs).toEqual([D_SHARP]);
    expect(walkTarget('chord', { chord: c, next }).pcs).toContain(D_SHARP);
    expect(walkTarget('chrom', { chord: next, next: c }).pcs.sort()).toEqual([2, 4]);
    // Auto-play's line: every chord's first note is its bass
    const chart = parseChartText('| Emaj7 | Emaj7/D# | C#m7 | D/C |');
    const line = createAutoWalk({ chart, drillId: 'walk-roots', choruses: 1 }).between(0, chart.totalBeats);
    expect(pcs(chart.segments.map((s) => line.find((n) => n.beat === s.startBeat)!.midi))).toEqual([E, D_SHARP, 1, C]);
  });

  it('a shape holding the root puts the slash bass on the bottom; rootless shapes are left alone', () => {
    const c = parseChord('Emaj7/D#'), d = parseChord('D/C');
    expect(slashShape({ name: 'R·3·7', rels: [0, 4, 11], primary: true }, c).rels).toEqual([11, 4, 0]);
    expect(slashShape({ name: 'R·3·6', rels: [0, 4, 9], primary: true }, d).rels).toEqual([10, 4, 9]);
    expect(slashShape({ name: '3 5 R 9', rels: [4, 7, 0, 2], primary: true }, d).rels).toEqual([10, 4, 7, 2]);
    expect(slashShape({ name: 'A', rels: [4, 7, 11, 2], primary: true }, c).rels).toEqual([4, 7, 11, 2]);
    expect(slashShape({ name: 'R·10', rels: [0, 4], primary: true, gaps: [1] }, d).gaps).toEqual([1]);
  });

  it('root-holding styles voice the slash bass on the bottom; the root option does too', () => {
    const chart = parseChartText('| Emaj7 | Emaj7/D# | C#m7 | D/C | C/E |');
    const bottoms = (id: string) => suggestedVoicings(chart, getVoicingDrill(id), LH_RANGE, 'plan').map((v) => mod(Math.min(...v), 12));
    for (const id of ['lh-shells-2', 'lh-shells-3', drillIdFor('lh-rootless-4', 'strict', { root: 'free' })]) {
      const b = bottoms(id);
      expect([b[1], b[3], b[4]], id).toEqual([D_SHARP, C, E]);
    }
  });

  suite('your own voicings (Mine)', () => {
    const c = parseChord('Emaj7/D#');
    const mine = (t: string, patch: Partial<VoicingSpec> = {}) => specDrill({ ...fromTemplate('t', t), ...patch });
    const ok = (d: ReturnType<typeof mine>, v: number[]) => !!d.match!(v, c);

    it('a root the rules place is the slash bass, the chord\'s own root taking the bass\'s role', () => {
      const shell = mine('shell'); // root on the bottom, 3rd and 7th
      for (const sh of shell.shapes!(c)) expect(sh.rels[0], sh.name).toBe(11);
      expect(ok(shell, [51, 52, 56])).toBe(true); // D# E G#
      expect(ok(shell, [52, 56, 63])).toBe(false); // E G# D#: the root, not the bass, on the bottom
      for (const sym of ['C/E', 'D/C']) {
        const x = parseChord(sym);
        for (const sh of shell.shapes!(x)) expect(sh.rels[0], `${sym} ${sh.name}`).toBe(bassRel(x));
      }
    });

    it('the root somewhere: the bass anywhere; the root without its bass is named', () => {
      const d = mine('rootless', { root: 'in' });
      expect(ok(d, [56, 59, 63, 64])).toBe(true); // G# B D# E
      for (const sh of d.shapes!(c)) expect(sh.rels).toContain(11);
      expect(d.whyNot!([52, 56, 59, 66], c)).toMatch(/the root is the bass, D#/);
    });

    it('the root optional: rootless voicings read as the chord, rooted ones from the bass', () => {
      const d = mine('rootless', { root: 'any' });
      expect(ok(d, [56, 59, 63, 66])).toBe(true); // G# B D# F#: rootless, the D# its 7th
      expect(d.whyNot!([56, 59, 63, 66], c)).toBeNull();
      expect(d.whyNot!([52, 56, 59, 66], c)).toMatch(/the root is the bass/);
    });

    it('a bass that is the chord\'s own tone is an inversion: Mu\'s Gadd9/B is B | A D G, the 3rd under 9 5 R', () => {
      const mu = mine('mu');
      for (const [sym, bottom] of [['Gadd9/B', 4], ['G/B', 4], ['Fadd9/A', 4], ['Aadd9/C#', 4]] as const) {
        const x = parseChord(sym);
        const shapes = mu.shapes!(x);
        expect(shapes.length, sym).toBeGreaterThan(0);
        for (const sh of shapes) expect(sh.rels[0], `${sym} ${sh.name}`).toBe(bottom); // the bass, never the root, on the bottom
        expect(shapes[0].name, sym).toBe('3·9·5·R');
      }
      const g = parseChord('Gadd9/B');
      expect(mu.match!([47, 57, 62, 67], g)).toMatchObject({ name: '3·9·5·R', primary: true }); // B | A D G
      // a reading the rules took before still counts when played, though it isn't suggested
      const d = mine('rootless', { root: 'in' });
      expect(d.match!([56, 59, 63, 64], c)).toBeTruthy(); // G# B D# E on Emaj7/D#
      for (const sh of d.shapes!(c)) expect(sh.rels[0], sh.name).toBe(11); // suggested with the D# on the bottom
    });

    it('rootless rules ignore the slash', () => {
      const d = mine('rootless'), plain = parseChord('Emaj7');
      expect(d.shapes!(c).map((sh) => sh.rels.join())).toEqual(d.shapes!(plain).map((sh) => sh.rels.join()));
    });
  });
});
