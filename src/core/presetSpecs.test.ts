import { describe, expect, it } from 'vitest';
import { parseChord } from './chords';
import { chordTable, settle, specConflict, specDrill } from './customVoicings';
import { PRESET_SPECS, presetNote, presetSpec } from './presetSpecs';
import { candidateVoicings, checkVoicing, VOICING_DRILLS } from './voicings';

const ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const QUALITIES = ['maj7', '7', 'm7', 'm7b5', '6', 'dim7', '7b9', '7alt', '7#11', 'm9', 'maj9', '13', '7sus', 'm6', 'mMaj7', '7b13', '7#9', 'm11', 'maj7#11', '7#5', '9', '13b9', '69'];

/**
 * Where a copy knowingly differs (each also says so in the builder: `differs`) from its preset, by chord type, and why: the player's call before step 3 runs the
 * preset from its spec. Rootless: minor's 13 only where written (the preset lets mMaj7 take it), and the copy's 7alt
 * may take the ♭5 (both altered 5ths are the same tone to the rules; the preset takes only the ♭13).
 */
const KNOWN: Record<string, string[]> = {
  'lh-rootless-4': ['mMaj7', '7alt'],
  'lh-rootless-alt': ['mMaj7', '7alt'],
  'wide-basie': ['mMaj7', '7alt'],
  'wide-bossa': ['mMaj7', '7alt'],
  // drop 2 plays a dominant's written #11 / b13 (the preset ignores them) and may put b13 in the 5th's place
  'wide-drop2': ['7b9', '7alt', '7#11', '7b13'],
  // the stacked presets also take close position on mMaj7, where no stack holds both guide tones
  'lh-quartal': ['mMaj7'],
  'wide-herbie': ['mMaj7'],
};

describe('preset specs', () => {
  it('every built-in drill has rules to copy', () => {
    expect(Object.keys(PRESET_SPECS).sort()).toEqual(Object.keys(VOICING_DRILLS).sort());
  });

  it('each copy is sound as written: no conflict, and the builder opens it unchanged', () => {
    for (const id of Object.keys(PRESET_SPECS)) {
      const { spec } = presetSpec(id, 'x')!;
      expect(specConflict(spec), id).toBeNull();
      expect(settle(spec, 'open').spec, id).toEqual(spec);
      expect(spec.hands === 2, id).toBe(VOICING_DRILLS[id].reach === 'wide');
      for (const sym of ['Dm7', 'G7', 'Cmaj7']) expect(chordTable(spec, parseChord(sym)).fallback, `${id} ${sym}`).toBe(false);
    }
  });

  it('is named after its preset, and says what it lacks', () => {
    const r = presetSpec('lh-rootless-4', 'x')!;
    expect(r.spec.name).toBe('Rootless A/B (copy)');
    const up = presetSpec('wide-upper', 'x')!;
    expect(presetNote('wide-upper', up.missing)).toMatch(/a triad in the right hand/);
    expect(presetNote('lh-quartal', [], presetSpec('lh-quartal', 'x')!.differs)).toMatch(/the same rules, except that on a minor-major 7th/);
    expect(presetNote('lh-guide-pairs', [])).toMatch(/the same rules/);
  });

  // a copy that lacks nothing but register grades exactly as its preset: the same voicings, both ways, in every key
  const exact = Object.entries(PRESET_SPECS).filter(([, p]) => p.missing.every((m) => m === 'register')).map(([id]) => id);
  it.each(exact)('%s: the copy grades as the preset', (id) => {
    const pre = VOICING_DRILLS[id];
    const copy = specDrill(presetSpec(id, 'x')!.spec);
    const range = pre.reach === 'wide' ? { lo: 45, hi: 84 } : { lo: 46, hi: 72 };
    for (const r of ROOTS) for (const q of QUALITIES.filter((x) => !KNOWN[id]?.includes(x))) {
      const c = parseChord(r + q), next = parseChord(ROOTS[(ROOTS.indexOf(r) + 5) % 12] + 'maj7');
      for (const v of candidateVoicings(c, pre, range, next)) expect(checkVoicing(v, c, copy, range, next).ok, `${c.sym} ${v}`).toBe(true);
      for (const v of candidateVoicings(c, copy, range, next)) expect(checkVoicing(v, c, pre, range, next).ok, `${c.sym} ${v}`).toBe(true);
    }
  });
});
