import { describe as suite, expect, it } from 'vitest';
import { createAutoSolo } from './autoLine';
import { parseChartText } from './chart';
import { ALL_DEVICES, mixOf, type Mix, approachesInto, bebopPcs, FIGURE_DEVICE, flowNotes, type Device } from './licks';
import { mod } from './notes';
import { parseChord } from './chords';
import { chartScales } from './scales';
import { createSolo, soloFromChoruses, type SoloNote, type SoloOptions } from './solo';
import { familyOf, readWords } from './stitch';
import { getSoloStyle, SOLO_STYLES, type SoloStyle } from './soloStyles';
import { createSoloGrader, swungBeat, type SoloEvent } from './soloGrader';
import { ConstantTempoMap } from './tempoMap';
import { SWING } from './backing';

const CHART = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 | Em7 A7 | Dm7 G7 | Cm7 F7 | Bbmaj7 Eb7 | Am7b5 | D7alt | Gm7 | Gm7 |');
const opts = (x: Partial<SoloOptions> = {}): SoloOptions => ({ chart: CHART, scales: chartScales(CHART), devices: ALL_DEVICES, seed: 1, lo: 58, hi: 84, ...x });
const map = new ConstantTempoMap(0, 120);

suite('licks', () => {
  it('approach cells surround or slide into the target', () => {
    const C = [0, 2, 4, 5, 7, 9, 11];
    const cells = Object.fromEntries(approachesInto(64, C, ALL_DEVICES).map((c) => [c.fig, c.notes]));
    expect(cells['enc-above-below']).toEqual([65, 63]); // F D# -> E
    expect(cells['enc-chromatic']).toEqual([65, 63]);
    expect(cells['enc-three']).toEqual([65, 62, 63]); // F D D# -> E
    expect(cells['dbl-chr-below']).toEqual([62, 63]);
    expect(cells['chr-above']).toEqual([65]);
    // into C, the scale tone below is B, a half step: the three-note enclosure would repeat it, so it's left out
    expect(approachesInto(60, C, ALL_DEVICES).some((c) => c.fig === 'enc-three')).toBe(false);
    expect(approachesInto(64, C, ['chromatic']).every((c) => FIGURE_DEVICE[c.fig] === 'chromatic')).toBe(true);
  });

  it('bebop scales add the passing tone', () => {
    const mixo = [7, 9, 11, 0, 2, 4, 5];
    expect(bebopPcs(parseChord('G7'), mixo).sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 6, 7, 9, 11]); // F#
    // from the root on the beat, coming down: chord tones stay on the beats (G F E D on beats, F# C B A between)
    const down = [67, ...flowNotes('bebop', 67, 8, -1, 8, { chord: parseChord('G7'), pcs: mixo })];
    expect(down.filter((_, i) => i % 2 === 0)).toEqual([67, 65, 62, 59, 55]);
  });

  it('pivot arpeggios: up the chord, every second note of four dropped an octave', () => {
    const Cmaj7 = { chord: parseChord('Cmaj7'), pcs: [0, 2, 4, 5, 7, 9, 11] };
    expect(flowNotes('pivot', 59, 4, 1, 4, Cmaj7)).toEqual([60, 52, 55, 59]); // C, the E below, G B
    expect(flowNotes('pivot', 72, 4, -1, 4, Cmaj7)).toEqual([71, 79, 76, 72]); // B, the G above, E C
  });

  it('1-2-3-5 groups', () => {
    expect(flowNotes('digital', 59, 8, 1, 8, { chord: parseChord('Cmaj7'), pcs: [0, 2, 4, 5, 7, 9, 11] })).toEqual([60, 62, 64, 67, 64, 65, 67, 71]);
  });
});

suite('invented solo', () => {
  it('is the same for the same seed, and another for another', () => {
    const a = createSolo(opts()).chorus(0);
    expect(createSolo(opts()).chorus(0)).toEqual(a);
    expect(createSolo(opts({ seed: 2 })).chorus(0)).not.toEqual(a);
  });

  it('sits on eighths and triplets, in order, in range, and phrases breathe', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const notes = createSolo(opts({ seed })).chorus(0);
      expect(notes.length).toBeGreaterThan(20);
      let repeats = 0;
      notes.forEach((n, i) => {
        expect(Math.abs(n.beat * 6 - Math.round(n.beat * 6))).toBeLessThan(1e-6);
        expect(n.midi).toBeGreaterThanOrEqual(56);
        expect(n.midi).toBeLessThanOrEqual(86);
        const next = notes[i + 1];
        if (next) {
          expect(n.beat + n.len).toBeLessThanOrEqual(next.beat + 1e-9);
          expect(next.beat).toBeGreaterThan(n.beat);
          if (next.midi === n.midi && !n.end) repeats++;
        }
      });
      expect(repeats, `seed ${seed}`).toBeLessThanOrEqual(2);
      expect(notes.filter((n) => n.end).length).toBeGreaterThanOrEqual(2);
      expect(notes[notes.length - 1].beat + notes[notes.length - 1].len).toBeLessThanOrEqual(CHART.totalBeats);
    }
  });

  it('lands on a chord tone on the beat at every chord change it plays through', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const notes = createSolo(opts({ seed })).chorus(0);
      for (const n of notes) {
        if (n.fig !== 'target') continue;
        const on = n.at ?? n.beat; // anticipated: half a beat early, on the "and"
        expect(on % 1).toBe(0);
        if (n.at !== undefined) expect(n.beat).toBe(n.at - 0.5);
        const c = CHART.segAt(on).chord;
        const ninth = chartScales(CHART)[CHART.segAt(on).index].pcs[1];
        expect([...c.tonePcs, ninth]).toContain(mod(n.midi, 12));
      }
      const byBeat = new Map(notes.map((n) => [n.beat, n]));
      for (const seg of CHART.segments) {
        const at = byBeat.get(seg.startBeat);
        const before = byBeat.get(seg.startBeat - 0.5);
        if (at && before && !before.end) expect(at.fig, `seed ${seed} beat ${seg.startBeat}`).toBe('target');
      }
    }
  });

  it('an approach cell leads straight into its target', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const notes = createSolo(opts({ seed })).chorus(0);
      notes.forEach((n, i) => {
        if (!n.fig.startsWith('enc-') && !n.fig.startsWith('chr-') && !n.fig.startsWith('dbl-')) return;
        let j = i;
        while (notes[j].group === n.group) j++;
        const t = notes[j];
        expect(t.fig).toBe('target');
        expect(t.beat).toBe(notes[j - 1].beat + 0.5);
        if (t.at !== undefined) expect(t.beat).toBe(t.at - 0.5); // anticipated: the cell came early with it
        if (n.fig === 'chr-below') expect(n.midi).toBe(t.midi - 1);
        if (n.fig === 'dbl-chr-above') expect(notes[j - 1].midi).toBe(t.midi + 1);
      });
    }
  });

  it('uses only the devices that are on', () => {
    const only: Device[] = ['chromatic'];
    for (let seed = 1; seed <= 10; seed++) {
      const notes = createSolo(opts({ seed, devices: only })).chorus(0);
      for (const n of notes) {
        const d = FIGURE_DEVICE[n.fig];
        expect(d === null || only.includes(d)).toBe(true);
        expect(n.grace).toBeUndefined();
        expect(n.leap).toBeUndefined();
        expect(n.at).toBeUndefined();
        expect(n.len === 0.5 || n.end).toBe(true); // no space: every note an eighth but the phrase's last
      }
    }
    const all = Array.from({ length: 20 }, (_, s) => createSolo(opts({ seed: s + 1 })).chorus(0)).flat();
    for (const d of ALL_DEVICES.filter((x) => x !== 'grace' && x !== 'space' && x !== 'syncopation' && x !== 'displace')) expect(all.some((n) => FIGURE_DEVICE[n.fig] === d), d).toBe(true);
    expect(all.some((n) => n.grace !== undefined)).toBe(true);
    expect(all.some((n) => n.leap !== undefined)).toBe(true); // an octave leap
    expect(all.some((n) => n.at !== undefined)).toBe(true); // an anticipated phrase end
    expect(all.some((n) => n.len === 1 && !n.end)).toBe(true); // a quarter note
  });

  it('a stronger device is used more; strength 0 is off', () => {
    const count = (mix: Partial<Mix>, pred: (n: SoloNote) => boolean) => Array.from({ length: 15 }, (_, s) =>
      createSolo(opts({ seed: s + 1, mix: mixOf({ bebop: 0.5, arpeggio: 0.5, ...mix }) })).chorus(0)).flat().filter(pred).length;
    const enc = (n: SoloNote) => n.fig.startsWith('enc-');
    expect(count({ enclosure: 1 }, enc)).toBeGreaterThan(count({ enclosure: 0.15 }, enc) * 1.5);
    expect(count({ enclosure: 0 }, enc)).toBe(0);
    const trip = (n: SoloNote) => n.fig === 'triplet';
    expect(count({ triplets: 1 }, trip)).toBeGreaterThan(count({ triplets: 0.2 }, trip) * 2);
    const bebop = (n: SoloNote) => n.fig === 'bebop';
    expect(count({ bebop: 1, arpeggio: 0.1 }, bebop)).toBeGreaterThan(count({ bebop: 0.1, arpeggio: 1 }, bebop) * 2);
  });

  it('syncopation: bars of rhythm, long notes on the "and", held over the beat', () => {
    const notes = Array.from({ length: 15 }, (_, s) => createSolo(opts({ seed: s + 1, mix: mixOf({ bebop: 0.5, syncopation: 1 }) })).chorus(0)).flat();
    const longAnds = notes.filter((n) => !n.end && Math.abs((n.beat % 1) - 0.5) < 1e-9 && n.len >= 1);
    expect(longAnds.length).toBeGreaterThan(10);
    const none = Array.from({ length: 15 }, (_, s) => createSolo(opts({ seed: s + 1, mix: mixOf({ bebop: 0.5 }) })).chorus(0)).flat();
    expect(none.every((n) => n.end || n.len === 0.5)).toBe(true);
  });

  it('triplets: three notes in a beat, the middle one a turn or a passing note; grace notes a half step below', () => {
    const all = Array.from({ length: 20 }, (_, s) => createSolo(opts({ seed: s + 1 })).chorus(0));
    let trips = 0;
    for (const notes of all) {
      notes.forEach((n, i) => {
        if (n.fig === 'triplet') {
          trips++;
          const a = notes[i - 1], b = notes[i + 1];
          expect(n.beat - a.beat).toBeCloseTo(1 / 3);
          expect(b.beat - n.beat).toBeCloseTo(1 / 3);
          expect(n.midi).not.toBe(a.midi);
          expect(n.midi).not.toBe(b.midi);
          expect(Math.abs(n.midi - a.midi)).toBeLessThanOrEqual(3);
        }
        if (n.grace !== undefined) expect(n.grace).toBe(n.midi - 1);
      });
    }
    expect(trips).toBeGreaterThan(5);
  });

  it('4ths: stacks of three in the scale, perfect where it can, each stack back the other way', () => {
    const dorian = [2, 4, 5, 7, 9, 11, 0];
    // from C: D G C up, a step back to B, then down B F (the scale's tritone: no F#) C
    expect(flowNotes('fourths', 60, 6, 1, 6, { chord: parseChord('Dm7'), pcs: dorian })).toEqual([62, 67, 72, 71, 65, 60]);
    const notes = Array.from({ length: 15 }, (_, s) => createSolo(opts({ seed: s + 1, mix: mixOf({ fourths: 1 }) })).chorus(0)).flat();
    const fourths = notes.filter((n) => n.fig === 'fourths');
    expect(fourths.length).toBeGreaterThan(30);
    expect(createSolo(opts({ mix: mixOf({ fourths: 0, bebop: 0.5 }) })).chorus(0).some((n) => n.fig === 'fourths')).toBe(false);
  });

  it('octave leaps: a chord tone or 9th of a flow figure, out an octave and on by step; targets and cells never move', () => {
    const base = mixOf({ enclosure: 0.5, bebop: 0.5, arpeggio: 0.5 });
    let leaps = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const plain = createSolo(opts({ seed, mix: base })).chorus(0);
      const notes = createSolo(opts({ seed, mix: { ...base, displace: 1 } })).chorus(0);
      expect(notes.map((n) => [n.beat, n.fig])).toEqual(plain.map((n) => [n.beat, n.fig])); // same line, same rhythm
      notes.forEach((n, i) => {
        if (n.leap === undefined) { expect(n.midi).toBe(plain[i].midi); return; }
        leaps++;
        expect(n.midi - plain[i].midi).toBe(12 * n.leap);
        expect(n.fig === 'target' || /^(enc|chr|dbl)-/.test(n.fig) || !!n.end).toBe(false);
        expect(n.midi).toBeGreaterThanOrEqual(58);
        expect(n.midi).toBeLessThanOrEqual(84);
        if (notes[i - 1].leap !== undefined) return; // the second of a pair: it steps on from the first
        const seg = CHART.segAt(n.beat);
        expect([...seg.chord.tonePcs, chartScales(CHART)[seg.index].pcs[1]], `seed ${seed}`).toContain(mod(n.midi, 12)); // the leap lands on the harmony
        expect(Math.abs(n.midi - notes[i - 1].midi)).toBeGreaterThanOrEqual(8); // a real leap
      });
    }
    expect(leaps).toBeGreaterThan(15);
  });

  it('a style leans its way: Coltrane all 1-2-3-5s and pentatonics, Kelly the blues and space', () => {
    const count = (style: SoloStyle, pred: (n: SoloNote) => boolean) => Array.from({ length: 15 }, (_, s) =>
      createSolo(opts({ seed: s + 1, style, mix: style.mix })).chorus(0)).flat().filter(pred).length;
    const trane = getSoloStyle('coltrane'), kelly = getSoloStyle('kelly'), mix = getSoloStyle('mix');
    expect(count(trane, (n) => n.fig === 'digital' || n.fig === 'pentatonic')).toBeGreaterThan(count(mix, (n) => n.fig === 'digital' || n.fig === 'pentatonic'));
    expect(count(trane, (n) => n.fig === 'triplet' || n.grace !== undefined || n.fig === 'blues')).toBe(0);
    expect(count(kelly, (n) => n.fig === 'blues')).toBeGreaterThan(count(mix, (n) => n.fig === 'blues'));
    expect(count(kelly, (n) => n.grace !== undefined)).toBeGreaterThan(count(mix, (n) => n.grace !== undefined));
    expect(count(kelly, (n) => !!n.end)).toBeGreaterThan(count(getSoloStyle('powell'), (n) => !!n.end)); // more, shorter phrases
    for (const st of SOLO_STYLES) expect(Object.keys(st.mix).sort()).toEqual([...ALL_DEVICES].sort());
  });

  it('Barry Harris pivots: his solos zigzag up the chord, and the word reader hears it', () => {
    const harris = getSoloStyle('harris'), mix = getSoloStyle('mix');
    const solos = (style: SoloStyle) => Array.from({ length: 15 }, (_, s) => createSolo(opts({ seed: s + 1, style, mix: style.mix })).chorus(0)).flat();
    const pivots = (ns: SoloNote[]) => ns.filter((n) => n.fig === 'pivot').length;
    const h = solos(harris);
    expect(pivots(h)).toBeGreaterThan(10);
    expect(pivots(h)).toBeGreaterThan(pivots(solos(mix)));
    // what it plays as a pivot, the real bars' word reader reads as one (it knows chord families, not alterations: D7alt's ♭5 and ♯5 aren't its tones)
    for (let seed = 1; seed <= 15; seed++) {
      const ns = createSolo(opts({ seed, style: harris, mix: harris.mix })).chorus(0);
      const read = readWords(ns.map((n) => ({ grid: n.at ?? n.beat, pitch: n.midi, dur: n.len, bar: 0 })), (n) => {
        const c = CHART.segAt(Math.max(0, n.grid)).chord;
        return [c.root.pc, familyOf(c)];
      });
      // each pivot figure (a run of its notes) is heard as one: three of its notes at least
      for (let i = 0; i < ns.length; i++) {
        if (ns[i].fig !== 'pivot' || ns[i - 1]?.fig === 'pivot' || CHART.segAt(ns[i].beat).sym.includes('alt')) continue;
        let j = i;
        while (ns[j + 1]?.fig === 'pivot' && ns[j + 1].group === ns[i].group) j++;
        const heard = read.slice(i, j + 1).filter((r) => r.words.includes('pivot')).length;
        expect(heard, `seed ${seed} notes ${i}-${j}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('repeats its chorus to learn it, or makes a new one each time', () => {
    const same = createSolo(opts());
    const r = (b: number) => Math.round(b * 6);
    expect(same.chorus(1).map((n) => [r(n.beat - CHART.totalBeats), n.midi])).toEqual(same.chorus(0).map((n) => [r(n.beat), n.midi]));
    const fresh = createSolo(opts({ fresh: true }));
    expect(fresh.chorus(1).map((n) => n.midi)).not.toEqual(fresh.chorus(0).map((n) => n.midi));
    expect(fresh.note(fresh.firstOf(1))).toEqual(fresh.chorus(1)[0]);
    expect(fresh.indexAt(-1)).toBe(-1);
  });
});

/** Feed an auto line to the grader at its own times. */
function feedAuto(solo: ReturnType<typeof createSolo>, choruses: number, startBeat = 0): { evs: SoloEvent[]; g: ReturnType<typeof createSoloGrader> } {
  const g = createSoloGrader({ chart: CHART, solo, tempoMap: map, swing: SWING, tolerance: 0.1, choruses, startBeat });
  const evs: SoloEvent[] = [];
  for (const n of createAutoSolo(solo, CHART, choruses, SWING).between(startBeat, CHART.totalBeats * choruses)) {
    const r = g.noteOn(n.midi, map.beatToTime(n.beat));
    if (r) evs.push(r);
    evs.push(...g.tick(map.beatToTime(n.beat) + 0.01));
  }
  evs.push(...g.tick(1e9));
  return { evs, g };
}

suite('solo grader', () => {
  it('auto-play is graded right, note for note, over two choruses (and from a later start)', () => {
    for (const fresh of [false, true]) {
      const solo = createSolo(opts({ fresh, seed: 3 }));
      const { evs, g } = feedAuto(solo, 2);
      const graded = evs.filter((e) => e.kind !== 'soloGrace'); // grace notes come too, ungraded
      expect(graded.every((e) => e.kind === 'solo' && e.verdict === 'good'), graded.map((e) => e.kind).join()).toBe(true);
      expect(g.stats.graces).toBe(evs.length - graded.length);
      expect(g.stats.correct).toBe(solo.firstOf(2));
      expect(g.done()).toBe(true);
    }
    const { evs, g } = feedAuto(createSolo(opts()), 1, 16);
    expect(evs.every((e) => (e.kind === 'solo' && e.verdict === 'good') || e.kind === 'soloGrace')).toBe(true);
    expect(g.stats.correct).toBe(createSolo(opts()).chorus(0).filter((n) => n.beat >= 16).length);
  });

  it('a fast run, many notes in half a beat (a real solo\'s): each note graded right, none taken for its neighbour', () => {
    // twelve notes an eighth of a beat apart, as a player played them (their own timing: `feel`)
    const run: SoloNote[] = Array.from({ length: 12 }, (_, k) => ({ beat: 4 + k / 8, len: 1 / 8, midi: 72 - k, fig: 'scale' as const, group: 1, feel: 0.01, held: 0.12 }));
    const solo = soloFromChoruses([[{ beat: 0, len: 1, midi: 60, fig: 'target', group: 0, feel: 0 }, ...run, { beat: 8, len: 2, midi: 59, fig: 'target', group: 2, feel: 0, end: true }]], CHART.totalBeats);
    const g = createSoloGrader({ chart: CHART, solo, tempoMap: map, swing: SWING, tolerance: 0.1 });
    const evs: SoloEvent[] = [];
    for (const n of createAutoSolo(solo, CHART, 1, SWING).between(-1, CHART.totalBeats)) {
      const r = g.noteOn(n.midi, map.beatToTime(n.beat)); if (r) evs.push(r);
      evs.push(...g.tick(map.beatToTime(n.beat) + 0.01));
    }
    evs.push(...g.tick(1e9));
    expect(g.stats.correct).toBe(14);
    expect([g.stats.missed, g.stats.offbeat, g.stats.wrong, g.stats.extras]).toEqual([0, 0, 0, 0]);
  });

  it('grades octaves, wrong notes, misses and notes in a rest', () => {
    const solo = createSolo(opts());
    const g = createSoloGrader({ chart: CHART, solo, tempoMap: map, swing: SWING, tolerance: 0.1 });
    const n0 = solo.note(0), n1 = solo.note(1), n2 = solo.note(2);
    const t = (s: number) => map.beatToTime(swungBeat(solo.note(s).beat, SWING));
    expect(g.noteOn(n0.midi + 12, t(0))).toMatchObject({ kind: 'solo', verdict: 'octave' });
    expect(g.noteOn(n1.midi + 1, t(1) + 0.02)).toMatchObject({ kind: 'solo', verdict: 'wrong' });
    expect(g.noteOn(n1.midi, t(1) + 0.03)).toMatchObject({ kind: 'soloExtra' });
    const missed = g.tick(t(2) + 0.5);
    expect(missed[0]).toMatchObject({ kind: 'soloMissed' });
    expect(missed[0].slot.sn).toEqual(n2);
    // the first phrase's held last note, then a rest: a note well after it is in the rest
    const notes = solo.chorus(0);
    const end = notes.findIndex((n) => n.end);
    const restAt = notes[end].beat + notes[end].len + 1;
    if (restAt + 0.75 < notes[end + 1].beat) {
      expect(g.noteOn(60, map.beatToTime(restAt))).toMatchObject({ kind: 'soloOffbeat', rest: true });
    }
    expect(g.stats).toMatchObject({ octave: 1, wrong: 1, extras: 1 });
    expect(g.summary().worstFigs.length).toBeGreaterThan(0);
  });

  it('a grace note before its note is welcome, not graded; leaving it out costs nothing', () => {
    let seed = 1, solo = createSolo(opts());
    const graced = () => { for (let s = 0; s < solo.firstOf(1); s++) if (solo.note(s).grace !== undefined) return s; return -1; };
    while (graced() < 1) solo = createSolo(opts({ seed: ++seed }));
    const s = graced();
    const g = createSoloGrader({ chart: CHART, solo, tempoMap: map, swing: SWING, tolerance: 0.1 });
    const n = solo.note(s);
    const at = map.beatToTime(swungBeat(n.beat, SWING));
    for (let k = 0; k < s; k++) g.noteOn(solo.note(k).midi, map.beatToTime(swungBeat(solo.note(k).beat, SWING)));
    expect(g.noteOn(n.grace!, at - 0.04)).toMatchObject({ kind: 'soloGrace' });
    expect(g.noteOn(n.midi, at)).toMatchObject({ kind: 'solo', verdict: 'good' });
    expect(g.stats).toMatchObject({ graces: 1, extras: 0, offbeat: 0, correct: s + 1 });
  });

  it('hints the next note and the rest of its phrase', () => {
    const solo = createSolo(opts());
    const g = createSoloGrader({ chart: CHART, solo, tempoMap: map, swing: SWING, tolerance: 0.1 });
    const h = g.hintFor(-1);
    expect(h.next).toEqual(solo.note(0));
    expect(h.ahead[h.ahead.length - 1].end || h.ahead.length === 8).toBe(true);
  });
});
