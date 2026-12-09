import { describe, expect, it } from 'vitest';
import { allSpots, BOX_FRETS, boxNear, explainTab, fretMarker, handStep, neckBoxes, placeNote, rootFingering, scaleBoxes, scaleSpots, spotsOf, tabLine, type Hand } from './fretboard';
import { getInstrument, INSTRUMENTS } from './instrument';
import { allKeysText } from './keys';
import { keyScale } from './keyScales';
import { createAutoWalk } from './autoLine';
import { parseChartText } from './chart';
import { presetChartText } from './presets';

const bass = getInstrument('bass4'), bass5 = getInstrument('bass5'), guitar = getInstrument('guitar6');
/** The notes that start a chord (or a bar of one held on), as the app passes them to `tabLine`. */
const changesOf = (chart: ReturnType<typeof parseChartText>, ns: readonly { beat: number }[]) => ns.map((n) => {
  const T = chart.totalBeats, b = ((n.beat % T) + T) % T, at = (x: number) => Math.abs(x) < 1e-6;
  return at(b - chart.segAt(b).startBeat) || at(b - chart.barAt(b).bar.startBeat);
});
const major = keyScale('major').semis;

describe('fretboard', () => {
  it('has a spot for every string and fret', () => {
    expect(allSpots(bass)).toHaveLength(4 * 21);
    expect(allSpots(guitar)[0]).toEqual({ string: 0, fret: 0, midi: 40 });
  });
  it('finds every place a note is played', () => {
    // E2 on a 4-string: E string 12, A 7, D 2 (below the G string's open note)
    expect(spotsOf(bass, 40).map((s) => [s.string, s.fret])).toEqual([[0, 12], [1, 7], [2, 2]]);
    expect(spotsOf(bass, 27)).toEqual([]); // below the open E
    expect(spotsOf(bass5, 23)).toEqual([{ string: 0, fret: 0, midi: 23 }]); // the low B
    for (const inst of INSTRUMENTS.filter((i) => i.strings.length)) for (let m = inst.lo; m <= inst.hi; m++) expect(spotsOf(inst, m).length).toBeGreaterThan(0);
  });
  it('a box per scale note, a fret below where it falls on the lowest string', () => {
    const boxes = scaleBoxes(bass, 0, major); // C major on E A D G
    expect(boxes).toHaveLength(7);
    expect(boxes[0]).toEqual({ lo: 7, hi: 11, deg: 0 }); // C at fret 8
    expect(boxes[2]).toEqual({ lo: 0, hi: 4, deg: 2 }); // E: the open position
    expect(boxes[3]).toEqual({ lo: 0, hi: 4, deg: 3 }); // F at fret 1
    for (const b of boxes) expect(b.hi - b.lo + 1).toBe(BOX_FRETS);
  });
  it('a 5-string\'s boxes are a 4-string\'s, found on the E string, with the low B under them', () => {
    expect(bass5.strings[bass5.anchor]).toBe(28);
    expect(guitar.strings[guitar.anchor]).toBe(40);
    for (let tonic = 0; tonic < 12; tonic++) expect(scaleBoxes(bass5, tonic, major)).toEqual(scaleBoxes(bass, tonic, major));
    const spots = scaleSpots(bass5, 0, major, scaleBoxes(bass5, 0, major)[0]);
    // C major's first box, frets 7–11: on the B string, G (fret 8) and A (fret 10)
    expect(spots.filter((s) => s.string === 0).map((s) => [s.fret, s.deg + 1])).toEqual([[8, 5], [10, 6]]);
  });
  it('in a box, the scale\'s notes and only them', () => {
    const box = scaleBoxes(bass, 0, major)[0];
    const spots = scaleSpots(bass, 0, major, box);
    expect(spots.every((s) => s.fret >= 7 && s.fret <= 11)).toBe(true);
    expect(spots.every((s) => major.includes(s.midi % 12))).toBe(true);
    // the box's Cs: E string fret 8 and D string fret 10
    expect(spots.filter((s) => s.deg === 0).map((s) => [s.string, s.fret])).toEqual([[0, 8], [2, 10]]);
    // the whole neck: every note of the scale, everywhere
    expect(scaleSpots(bass, 0, major, null)).toHaveLength(allSpots(bass).filter((s) => major.includes(s.midi % 12)).length);
  });
  it('every position up the neck, each on its own frets, lowest first', () => {
    // C major on a 4-string (20 frets): E and F both start at the nut, once; an octave up while the box fits
    expect(neckBoxes(bass, 0, major).map((b) => b.lo)).toEqual([0, 2, 4, 6, 7, 9, 11, 12, 14, 16]);
    expect(neckBoxes(bass5, 0, major).map((b) => b.lo)).toEqual([0, 2, 4, 6, 7, 9, 11, 12, 14, 16]); // 20 frets too
    for (const inst of [bass, bass5, guitar]) for (let t = 0; t < 12; t++) {
      const boxes = neckBoxes(inst, t, major);
      expect(new Set(boxes.map((b) => b.lo)).size).toBe(boxes.length);
      expect(boxes.every((b) => b.hi <= inst.frets)).toBe(true);
    }
  });
  it('a wider box: the same starting frets, as far up as it fits', () => {
    const wide = neckBoxes(bass, 0, major, 8);
    expect(wide.every((b) => b.hi - b.lo === 7 && b.hi <= bass.frets)).toBe(true);
    expect(wide.map((b) => b.lo)).toEqual([0, 2, 4, 6, 7, 9, 11, 12]); // 14 and 16 would run off a 20-fret neck
    const spots = scaleSpots(bass, 0, major, wide[4]); // frets 7–14: more of C major under the hand
    expect(spots.length).toBeGreaterThan(scaleSpots(bass, 0, major, neckBoxes(bass, 0, major)[4]).length);
    expect(scaleBoxes(bass, 0, major, 12)[0]).toEqual({ lo: 7, hi: 18, deg: 0 });
  });
  it('keeps the hand where it was when the key changes; -1 opens on the tonic\'s box', () => {
    const boxes = neckBoxes(bass, 7, major); // G major
    expect(boxNear(boxes, -1, scaleBoxes(bass, 7, major)[0]).lo).toBe(2); // G at fret 3
    expect(boxNear(boxes, 8, scaleBoxes(bass, 7, major)[0]).lo).toBe(boxes.reduce((a, b) => Math.abs(b.lo - 8) < Math.abs(a.lo - 8) ? b : a).lo);
  });
  it('marks frets as a neck does', () => {
    expect([0, 3, 4, 5, 7, 9, 12, 15, 24].map(fretMarker)).toEqual([0, 1, 0, 1, 1, 1, 2, 1, 2]);
  });

  describe('tabLine', () => {
    const bass = getInstrument('bass4');
    it('plays every note where it sounds', () => {
      const line = [36, 40, 43, 45, 47, 48, 41, 38, 31, 33];
      const tab = tabLine(bass, line);
      tab.forEach((sp, i) => expect(sp && bass.strings[sp.string] + sp.fret).toBe(line[i]));
    });
    it('keeps the hand in one position through a scale', () => {
      // C major from C2 (A string, 3rd fret): all within frets 2-5, no shifts up the neck
      const tab = tabLine(bass, [36, 38, 40, 41, 43, 45, 47, 48]);
      const frets = tab.map((sp) => sp!.fret).filter((f) => f > 0);
      expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(3);
    });
    it('a note off the neck has no place, and the rest still do', () => {
      const tab = tabLine(bass, [36, 20, 38]);
      expect(tab[1]).toBeNull();
      expect(tab[0]).not.toBeNull();
      expect(tab[2]).not.toBeNull();
    });
    it('a note on two strings in the middle of the neck goes on the thicker one; high up, the lower frets', () => {
      // A2 (45): the D string's 7th fret or the G string's 2nd: alone, the D string (walking lines sit on the warmer strings)
      expect(tabLine(bass, [45])[0]).toEqual({ string: 2, fret: 7, midi: 45 });
      // D3 (50): G7 or D12: the 7th, not up at the 12th
      expect(tabLine(bass, [50])[0]).toEqual({ string: 3, fret: 7, midi: 50 });
    });
  });
  it('fingers a scale from its root on the low E string, a fret below it, five frets', () => {
    const f = rootFingering(bass, 0, major); // C major: C at fret 8
    expect(f.box).toEqual({ lo: 7, hi: 11, deg: 0 });
    expect(f.root).toEqual({ string: 0, fret: 8, midi: 36 });
    // B at fret 7 on the E string sounds under the root
    expect(f.spots.filter((s) => s.low).map((s) => [s.string, s.fret])).toEqual([[0, 7]]);
    expect(f.spots.every((s) => s.fret >= 7 && s.fret <= 11)).toBe(true);
    // a 5-string: the same, its low B left out (all under the root)
    expect(rootFingering(bass5, 0, major).spots.every((s) => s.string >= 1)).toBe(true);
    expect(rootFingering(bass, 4, major).box).toEqual({ lo: 0, hi: 4, deg: 0 }); // E: open position
  });
  describe('the hand', () => {
    const bass = getInstrument('bass4');
    // play a line live, one note at a time from a hand (or none), as the neck does: [string, fret] of each
    const live = (midis: number[], from: Hand | null = null) => {
      let hand = from;
      return midis.map((m) => { const p = placeNote(bass, m, hand)!; hand = p.hand; return [p.spot.string, p.spot.fret]; });
    };
    const at = (string: number, fret: number) => handStep(null, { string, fret, midi: bass.strings[string] + fret }).hand;
    it('reaches four frets without moving', () => {
      const h = at(0, 8); // C on the E string's 8th
      expect([h.lo, h.hi]).toEqual([5, 8]); // index anywhere from 5 (pinky on the 8th) to 8
      // G next: the A string's 10th (in reach, the next string), not the D string's 5th (in reach, a string skipped)
      expect(live([43], h)).toEqual([[1, 10]]);
      expect(handStep(h, { string: 2, fret: 5, midi: 43 }).cost).toBeLessThan(1); // also in reach: no shift (a shift costs more than 1)
      expect(handStep(h, { string: 1, fret: 12, midi: 45 }).cost).toBeGreaterThan(1); // a fret past the pinky: a shift
      expect(handStep(h, { string: 1, fret: 13, midi: 46 }).cost).toBeGreaterThan(handStep(h, { string: 1, fret: 12, midi: 45 }).cost); // further: a bigger one
    });
    it('an open string leaves the hand where it is', () => {
      // at the 7th fret, an open A, then E: the A string's 7th (where the hand is), not the D string's 2nd
      expect(live([33, 40], at(1, 9))).toEqual([[1, 0], [1, 7]]);
    });
    it('narrows where the hand can be, and shifts the least it must', () => {
      const h = handStep(at(0, 5), { string: 1, fret: 5, midi: 38 }).hand; // A then D, both on the 5th
      expect(handStep(h, { string: 0, fret: 8, midi: 36 }).cost).toBeLessThan(1); // C on the 8th: index on 5, pinky on 8
      expect(handStep(h, { string: 0, fret: 9, midi: 37 }).cost).toBeGreaterThan(0.5); // C♯ on the 9th: a shift
      // the further, the dearer
      expect(handStep(h, { string: 0, fret: 12, midi: 40 }).cost).toBeGreaterThan(handStep(h, { string: 0, fret: 10, midi: 38 }).cost);
    });
    it('a walking line stays in one position till it must move, and live play agrees with the tab', () => {
      // Dm7 G7: D F A C | G B, all in reach from the A string's 5th; then D3 is out of that position's reach
      const line = [38, 41, 45, 48, 43, 47, 50, 53, 48];
      const got = live(line);
      const first = got.slice(0, 6).map(([, f]) => f).filter((f) => f > 0);
      expect(Math.max(...first) - Math.min(...first)).toBeLessThan(4);
      // the tab, planned over the whole line, moves the hand no more than playing it note by note does
      const shifts = (ps: number[][]) => ps.reduce((n, [, f], i) => n + (i && f > 0 && Math.abs(f - (ps[i - 1][1] || f)) > 3 ? 1 : 0), 0);
      expect(shifts(tabLine(bass, line).map((sp) => [sp!.string, sp!.fret]))).toBeLessThanOrEqual(shifts(got));
    });
  });
  it('a walking line crosses to the next string rather than leap along one (ii–V–I, 1 3 5 + approach)', () => {
    const bass = getInstrument('bass4'), S = 'EADG';
    // D2 F2 A2 A♭2 | G2 B2 D3 D♭3 | C3 ...: from the A on, one position (A2 A♭2 G2 B2 D3 on D7 D6 D5 G4 G7, or the
    // open G with the hand moving up while it rings): never a shift from the 1st fret to D5, never D5 D9 G7
    const line = [38, 41, 45, 44, 43, 47, 50, 49, 48];
    const tab = tabLine(bass, line).map((sp) => S[sp!.string] + sp!.fret);
    expect(tab.slice(4, 7)).not.toContain('D9');
    const held = tabLine(bass, line).slice(2, 7).map((sp) => sp!.fret).filter((f) => f > 0);
    expect(Math.max(...held) - Math.min(...held)).toBeLessThan(4);
    // and no fret-at-a-time creep: the G7 bar stays in one position
    const frets = tabLine(bass, line).slice(4).map((sp) => sp!.fret).filter((f) => f > 0);
    expect(Math.max(...frets) - Math.min(...frets)).toBeLessThan(4);
  });
  it('a fret past the reach is a shift, not a cheap stretch', () => {
    const h = handStep(null, { string: 2, fret: 5, midi: 43 }).hand; // index anywhere 2–5
    const past = handStep(h, { string: 2, fret: 9, midi: 47 }); // a fret past the pinky: B2 on the D string
    const over = handStep(h, { string: 3, fret: 4, midi: 47 }); // the same B2 on the next string, in reach
    expect(past.cost).toBeGreaterThan(over.cost + 1);
    // the next string over beats a leap along the same one, both in reach
    expect(handStep(h, { string: 3, fret: 4, midi: 47 }).cost).toBeLessThan(handStep(h, { string: 2, fret: 8, midi: 46 }).cost + 0.3);
  });
  it('an open string lets the hand move while it rings, but a move still costs by how far: no leaps from it', () => {
    const low = handStep(null, { string: 3, fret: 1, midi: 44 }).hand; // G string 1st: index there
    const open = handStep(low, { string: 3, fret: 0, midi: 43 });
    expect(open.hand.free).toBe(true);
    const near = handStep(open.hand, { string: 3, fret: 4, midi: 47 }); // B2 in reach of the 1st position
    const far = handStep(open.hand, { string: 2, fret: 9, midi: 47 }); // the same B2, 5 positions up
    expect(far.cost - near.cost).toBeGreaterThan(1);
    // settled anywhere that reaches it: the open G, then G4 and G7 from the 4th position, no shift
    expect(handStep(near.hand, { string: 3, fret: 7, midi: 50 }).cost).toBeLessThan(1); // no shift: a shift costs more than 1
  });
  it('walking lines over real changes: the hand moves where the line leaps (or an open string rings), never between notes a step apart', () => {
    const S = 'EADG', broken: string[] = [];
    for (const inst of [bass, getInstrument('bass5')]) {
      for (const [pre, key] of [['blues', 'F'], ['rhythm-a', 'Bb'], ['autumn', undefined], ['251-long', 'C'], ['251-long', 'Eb'], ['251-minor', 'A'], ['251-short', 'all']] as const) {
        const chart = parseChartText(key === 'all' ? allKeysText('| Dm7 G7 | Cmaj7 |', 'C') : presetChartText(pre, key));
        for (const drill of ['walk-135a', 'walk-1357', 'walk-chrom', 'walk-scale', 'walk-1235']) {
          const ns = createAutoWalk({ chart, drillId: drill, choruses: 1 }).between(-1, chart.totalBeats);
          const changes = changesOf(chart, ns), midis = ns.map((n) => n.midi);
          const steps = explainTab(inst, tabLine(inst, midis, changes), changes);
          steps.forEach((st, i) => {
            const was = i ? steps[i - 1] : null;
            if (!st || !was || st.sp.fret === 0 || was.sp.fret === 0 || st.pos === was.pos) return;
            // an approach and its target, a scale run: under the fingers
            if (Math.abs(midis[i] - midis[i - 1]) <= 2) broken.push(`${inst.id} ${pre} ${drill} #${i}: ${was.sp.fret}@${was.pos} → ${st.sp.fret}@${st.pos}`);
          });
        }
      }
    }
    expect(broken).toEqual([]);
    // F7 to Bbmaj7 (the ii–V–I in B♭, 1 3 5 + approach): F7 played where the line is going (A on D7, not G2 at the
    // nut end with a shift to come), B♭ a fret up under the next finger, the D in the same position
    const all = parseChartText(allKeysText('| Dm7 G7 | Cmaj7 |', 'C'));
    const ns = createAutoWalk({ chart: all, drillId: 'walk-135a', choruses: 1 }).between(-1, all.totalBeats);
    const tab = tabLine(bass, ns.map((n) => n.midi), changesOf(all, ns)).map((sp) => S[sp!.string] + sp!.fret);
    const bb = ns.findIndex((n) => Math.abs(n.beat - 20) < 1e-6);
    expect(tab.slice(bb - 1, bb + 2).join(' ')).toBe('D7 D8 G7');
    // across every Mixed patterns line through it: no F7 that has the hand at the 2nd only to leave for the 5th on B♭
    for (let seed = 1; seed <= 40; seed++) {
      const mix = createAutoWalk({ chart: all, drillId: `walk-mix~~${seed}`, choruses: 1 }).between(-1, all.totalBeats);
      const ch = changesOf(all, mix), st = explainTab(bass, tabLine(bass, mix.map((n) => n.midi), ch), ch);
      const near = mix.map((_, i) => i).filter((i) => mix[i].beat >= 18 && mix[i].beat < 21 && st[i] && st[i]!.sp.fret > 0);
      const ps = near.map((i) => st[i]!.pos);
      expect(Math.max(...ps) - Math.min(...ps), `seed ${seed}: ${ps.join(' ')}`).toBeLessThan(3);
    }
  });
  it('keeps the hand in place: crossing strings and stretching rather than moving, and up the neck frets what it can', () => {
    const S = 'EADG';
    const bars = (text: string, drill: string) => {
      const chart = parseChartText(text), ns = createAutoWalk({ chart, drillId: drill, choruses: 1 }).between(-1, chart.totalBeats);
      const tab = tabLine(bass, ns.map((n) => n.midi), changesOf(chart, ns)).map((sp) => S[sp!.string] + sp!.fret);
      return Array.from({ length: tab.length / 4 }, (_, b) => tab.slice(b * 4, b * 4 + 4).join(' '));
    };
    // A7's 1 2 3 5 (A B C# E): one position from its root
    expect(bars('| Em7 | A7 | Dm7 | G7 | Cmaj7 | Fmaj7 |', 'walk-1235')[1]).toBe('D7 D9 G6 G9');
    // Cmaj7's 1 2 3 5 (C D E G): in the 7th position, the G on the A string under the hand (not 5-7-9 then the open G)
    expect(bars('| Am7 | D7 | Gmaj7 | Cmaj7 | F#m7b5 | B7 | Em7 | Em7 |', 'walk-1235')[3]).toBe('D10 G7 G9 A10');
    // the blues in C: C7's 1 2 3 5 after a C on G5 (once G5 G7 G9 G0: a shift on beat 3 and the open G under a hand at the 6th)
    const blues = bars(presetChartText('blues', 'C'), 'walk-1235');
    expect(blues[6]).toMatch(/^D10 (G7|D12) G9 A10$/); // one position either way: the D under the hand
    // after an open G, Cmaj7's 1 2 3 5 again: a 4-fret shift mid-chord (G5 then G7 G9) costs more than moving while the G rings
    expect(bars('| Dm7 | G7 | Cmaj7 | Cmaj7 |', 'walk-1235')[3]).not.toBe('G5 G7 G9 G0');
    const ii = [50, 53, 57, 45, 44, 43, 47, 50, 50, 49, 48, 52, 57, 55, 60, 62, 64, 55, 55].map((m) => m - 12);
    const tabII = tabLine(bass, ii, ii.map((_, i) => [0, 5, 10, 14, 18].includes(i))).map((sp) => S[sp!.string] + sp!.fret);
    expect(tabII.slice(14, 18).join(' ')).toBe('D10 G7 G9 A10');
    // Bm7 walking down (B D D' C | B A A A# | B): never the whole hand down to G2 for the A; the A's on the D string,
    // the hand in one place through both bars
    const bm = [35, 38, 50, 48, 47, 45, 45, 46, 47], bmCh = bm.map((_, i) => [0, 4, 8].includes(i));
    const tabBm = tabLine(bass, bm, bmCh);
    expect(tabBm.slice(5, 8).map((sp) => S[sp!.string] + sp!.fret).join(' ')).toBe('D7 D7 D8');
    expect(new Set(explainTab(bass, tabBm, bmCh).map((x) => x!.pos)).size).toBe(1);
  });
  it('the pinky stretches only for a note the hand has nowhere else in its position (guitar: G and B a 3rd apart)', () => {
    const guitar = getInstrument('guitar6');
    let stretched = 0;
    for (const [pre, key] of [['blues', 'F'], ['autumn', undefined], ['251-long', 'C'], ['rhythm-a', 'Bb']] as const) {
      const chart = parseChartText(presetChartText(pre, key));
      for (const drill of ['walk-135a', 'walk-1357', 'walk-chrom', 'walk-scale', 'walk-1235']) {
        const ns = createAutoWalk({ chart, drillId: drill, choruses: 1 }).between(-1, chart.totalBeats);
        for (const inst of [bass, guitar]) {
          const midis = ns.map((n) => n.midi + (inst === guitar ? 24 : 0)), changes = changesOf(chart, ns);
          explainTab(inst, tabLine(inst, midis, changes), changes).forEach((st, i) => {
            if (!st || st.sp.fret - st.pos < 4) return; // a stretch: the pinky past the hand's four frets
            stretched++;
            const inPlace = spotsOf(inst, midis[i]).filter((o) => o.fret > 0 && o.fret >= st.pos && o.fret < st.pos + 4);
            expect(inPlace, `${pre} ${drill} #${i}`).toEqual([]);
          });
        }
      }
    }
    expect(stretched).toBeGreaterThan(0);
  });
  it('the hand settles up only where it is free to (a leap, an open string), never under a step, never past where it goes next', () => {
    const bad: string[] = [];
    for (const [pre, key] of [['blues', 'F'], ['rhythm-a', 'Bb'], ['autumn', undefined], ['251-long', 'E']] as const) {
      const chart = parseChartText(presetChartText(pre, key));
      for (const drill of ['walk-135a', 'walk-1357', 'walk-chrom', 'walk-scale', 'walk-1235']) {
        const ns = createAutoWalk({ chart, drillId: drill, choruses: 1 }).between(-1, chart.totalBeats);
        const ch = changesOf(chart, ns), st = explainTab(bass, tabLine(bass, ns.map((n) => n.midi), ch), ch);
        st.forEach((x, i) => {
          const was = i ? st[i - 1] : null;
          if (!x || !was || !was.pos || x.pos === was.pos) return;
          // every note under the fingers (the pinky's stretch at most)
          if (x.sp.fret && (x.sp.fret < x.pos || x.sp.fret > x.pos + 4)) bad.push(`${pre} ${drill} #${i}: fret ${x.sp.fret} at ${x.pos}`);
          // a step under the hand: it only moves there if the plan shifts it
          if (was.sp.fret && Math.abs(x.sp.midi - was.sp.midi) <= 2 && x.pos > was.pos && x.sp.fret <= was.pos + 4 && x.sp.fret >= was.pos) bad.push(`${pre} ${drill} #${i}: settled under a step`);
        });
      }
    }
    expect(bad).toEqual([]);
  });
  it('lets the hand settle up as the low frets fall behind: the index on the lowest fret still to come, not of the bars before', () => {
    // C | E G# E | D# G# B# | C# E B# (5-string, 3/4, as tabbed: A3 | A7 D6 A7 | A6 D6 G5 | G6 G9 D10): over
    // Emaj7/D# the hand is at the 5th (A6 D6 G5), not left at a fret it needed bars before
    const b5 = getInstrument('bass5'), at = (s: number, f: number, m: number) => ({ string: s, fret: f, midi: m });
    const tab = [at(2, 3, 36), at(2, 7, 40), at(3, 6, 44), at(2, 7, 40), at(2, 6, 39), at(3, 6, 44), at(4, 5, 48), at(4, 6, 49), at(4, 9, 52), at(3, 10, 48)];
    const ch = tab.map((_, i) => i === 0 || (i - 1) % 3 === 0);
    const st = explainTab(b5, tab, ch);
    expect(st.slice(4, 7).map((x) => x!.pos)).toEqual([5, 5, 5]);
    expect(st.slice(4, 7).map((x) => x!.finger)).toEqual([2, 2, 1]);
  });
  it('on a 5-string, the low B is an extension: low notes in the low positions, not on the B up the neck', () => {
    // Bbm7b5 | Bbm7b5/Ab | Eb7/G | Eb7 | Abm7 | Abm7/Gb | Db7/F | Db7 (3/4): once the whole line sat at the 8th on the
    // B and E strings (B11 E9 B10 | … | A10 E11 B8 E10), the hand where a player keeps it at the 3rd
    const b5 = getInstrument('bass5');
    const bars = [[34, 37, 33], [32, 44, 46, 44], [43, 39, 31, 38], [39, 51, 39], [44, 47, 43], [42, 47, 42], [41, 41, 38], [37]];
    const midis = bars.flat(), ch = bars.flatMap((b) => b.map((_, i) => i === 0));
    const st = explainTab(b5, tabLine(b5, midis, ch), ch);
    expect(st.filter((x) => x!.sp.string === 0)).toEqual([]); // nothing on the B: every note is on the E or above
    expect(st[9]!.sp).toEqual({ string: 1, fret: 3, midi: 31 }); // G1 on E3
    expect(Math.max(...st.map((x) => x!.pos))).toBeLessThan(6);
  });
  it('an open string up the neck costs more than fretting the note in position', () => {
    const up = { lo: 7, hi: 7, string: 2, fret: 9 };
    const open = handStep(up, { string: 3, fret: 0, midi: 43 }); // G2 on the open G, hand at the 7th
    const fretted = handStep(up, { string: 1, fret: 10, midi: 43 }); // the same G2 on the A string's 10th
    expect(open.cost).toBeGreaterThan(fretted.cost);
  });
});
