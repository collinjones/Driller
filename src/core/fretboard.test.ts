import { describe, expect, it } from 'vitest';
import { allSpots, BOX_FRETS, boxNear, fretMarker, handStep, neckBoxes, placeNote, rootFingering, scaleBoxes, scaleSpots, spotsOf, tabLine, type Hand } from './fretboard';
import { getInstrument, INSTRUMENTS } from './instrument';
import { keyScale } from './keyScales';

const bass = getInstrument('bass4'), bass5 = getInstrument('bass5'), guitar = getInstrument('guitar6');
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
    it('prefers the low frets for a note on two strings', () => {
      // A2 (45): the D string's 7th fret or the G string's 2nd: alone, the 2nd
      expect(tabLine(bass, [45])[0]).toEqual({ string: 3, fret: 2, midi: 45 });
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
    // D2 F2 A2 A♭2 | G2 B2 D3 D♭3 | C3 ...: G7's 1 3 5 is the open G, G4, G7 (the hand moves up while the open G
    // sounds), not a shift from the 1st fret to D5, and never D5 D9 G7
    const line = [38, 41, 45, 44, 43, 47, 50, 49, 48];
    const tab = tabLine(bass, line).map((sp) => S[sp!.string] + sp!.fret);
    expect(tab.slice(2, 7)).toEqual(['G2', 'G1', 'G0', 'G4', 'G7']);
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
});
