import { describe, expect, it } from 'vitest';
import { KEY_SCALES, keyScale } from './keyScales';
import { addNote, identifyScale, TAKE_GAP } from './scaleId';

const name = (m: { tonic: number; scale: { id: string } }) => `${m.tonic} ${m.scale.id}`;
/** The scale up an octave from C3 or above. */
const up = (id: string, tonic: number) => [...keyScale(id).semis, 12].map((s) => 48 + tonic + s);

describe('identifyScale', () => {
  it('names every scale, from every root, played up an octave, down, or up and back', () => {
    for (const s of KEY_SCALES) for (let t = 0; t < 12; t++) {
      const run = up(s.id, t), down = [...run].reverse();
      for (const notes of [run, down, [...run, ...down]]) expect(name(identifyScale(notes)!.best), `${t} ${s.id}`).toBe(`${t} ${s.id}`);
    }
  });
  it('names them stopping short of the octave', () => {
    for (const s of KEY_SCALES) expect(name(identifyScale(up(s.id, 2).slice(0, -1))!.best), s.id).toBe(`2 ${s.id}`);
  });
  it('lists the same notes from other roots: the modes', () => {
    const r = identifyScale(up('dorian', 2))!;
    expect(r.same.map(name)).toEqual(['4 phrygian', '5 lydian', '7 mixolydian', '9 minor', '11 locrian', '0 major']);
    expect(identifyScale(up('pent-minor', 9))!.same.map(name)).toContain('0 pent-major');
  });
  it('waits for four different notes', () => {
    expect(identifyScale([])).toBeNull();
    expect(identifyScale([60, 62, 64, 72, 60])).toBeNull();
  });
  it('unfinished: says what is missing and which notes would settle it', () => {
    const r = identifyScale([60, 62, 63, 65, 67])!; // C D E♭ F G
    expect(r.best.tonic).toBe(0);
    expect(r.best.missing).toHaveLength(2);
    expect(r.same).toEqual([]);
    expect([r.best, ...r.also].map(name)).toEqual(expect.arrayContaining(['0 minor', '0 dorian']));
    expect(r.open).toEqual([{ degree: 6, semis: [8, 9] }, { degree: 7, semis: [10, 11] }]);
  });
  it('a wrong note along the way is named as outside, not taken for another scale', () => {
    const r = identifyScale([60, 62, 64, 65, 66, 67, 69, 71, 72])!; // C major with an F♯
    expect(name(r.best)).toBe('0 major');
    expect(r.best.extra).toEqual([6]);
  });
  it('the root is where it starts and ends, wherever the lowest note is', () => {
    expect(name(identifyScale([62, 64, 65, 67, 69, 71, 72, 74, 72, 71, 69, 67, 65, 64, 62, 60, 62])!.best)).toBe('2 dorian');
  });
});

describe('addNote', () => {
  it('a long silence starts another take', () => {
    let t = addNote({ notes: [], at: -Infinity }, 60, 0);
    t = addNote(t, 62, TAKE_GAP);
    expect(t.notes).toEqual([60, 62]);
    expect(addNote(t, 64, 2 * TAKE_GAP + 1).notes).toEqual([64]);
  });
});
