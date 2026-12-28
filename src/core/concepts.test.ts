import { describe, expect, it } from 'vitest';
import { CONCEPTS, exampleNotes } from './concepts';
import { MODULES } from './lessons';

const all = Object.entries(CONCEPTS).flatMap(([id, c]) => c.parts.flatMap(p => (p.ex ?? []).map(e => ({ id, e }))));

describe('concept pages', () => {
  it('has one for every module, and none for a module that is gone', () => {
    expect(Object.keys(CONCEPTS).sort()).toEqual(MODULES.map(m => m.id).sort());
  });
  it('every page explains, shows and warns', () => {
    for (const [id, c] of Object.entries(CONCEPTS)) {
      expect(c.lead.length, id).toBeGreaterThan(40);
      expect(c.parts.length, id).toBeGreaterThanOrEqual(3);
      expect(c.slips.length, id).toBeGreaterThanOrEqual(2);
    }
  });
  it('every example can be read, rises, and sits on the keyboard', () => {
    for (const { id, e } of all) {
      const { notes, labels, left } = exampleNotes(e), at = `${id} ${e.sym} ${e.notes}`;
      expect(labels.length, at).toBe(notes.length);
      expect(notes.length, at).toBeGreaterThanOrEqual(2);
      notes.slice(1).forEach((n, i) => expect(n, at).toBeGreaterThan(notes[i]!));
      expect(notes[0], at).toBeGreaterThanOrEqual(36);
      expect(notes[notes.length - 1], at).toBeLessThanOrEqual(84);
      if (e.line) expect(left, at).toBe(0);
    }
  });
  it('a chord marked as one hand fits a hand', () => {
    for (const { id, e } of all) {
      if (e.line) continue;
      const { notes, left } = exampleNotes(e), at = `${id} ${e.sym} ${e.notes}`;
      const rh = notes.slice(left);
      // Stacked 13ths and rolled 10ths are pictures, not handfuls.
      if (rh.length < 7 && e.notes !== 'R 5 3') expect(rh[rh.length - 1]! - rh[0]!, at).toBeLessThanOrEqual(14);
      if (left) expect(notes[left - 1]! - notes[0]!, at).toBeLessThanOrEqual(14);
    }
  });
  it('works the notes out from the degrees', () => {
    const n = (sym: string, notes: string, at: number) => exampleNotes({ sym, notes, cap: '', at });
    expect(n('Dm7', 'R 4 | b7 b3 5', 50)).toEqual({ notes: [50, 55, 60, 65, 69], labels: ['R', '4', 'b7', 'b3', '5'], left: 2 });
    expect(n('G7', 'R | 3+ b7', 43).notes).toEqual([43, 59, 65]);
    expect(() => n('C', 'R q', 48)).toThrow(/Unknown degree/);
  });
});
