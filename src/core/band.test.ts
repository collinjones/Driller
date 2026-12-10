import { describe, expect, it } from 'vitest';
import { createAutoComper } from './autoComp';
import { createAutoWalk } from './autoLine';
import { BAND_COMP_DRILL, BAND_COMP_RANGE, BAND_WALK, bandRhythm } from './band';
import { parseChartText } from './chart';
import { getVoicingDrill, LOW_INTERVAL_LIMITS } from './voicings';
import { parseMixId, WALK_MOVES } from './walking';

const AUTUMN = '| Am7b5 | D7 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7 G7 |';
const RHYTHM = '| Cmaj7 | Am7 | Dm7 | G7 | Em7 | A7 | Dm7 | G7 |';

describe("Play's band", () => {
  const comper = (text: string, choruses = 2) => createAutoComper({
    chart: parseChartText(text), drill: getVoicingDrill(BAND_COMP_DRILL), range: BAND_COMP_RANGE, choruses, suggest: 'plan',
    rhythm: () => bandRhythm('swing'), feel: 'swing', vary: true,
  });

  it('comps in four-note voicings, E3 to E5, never muddy', () => {
    for (const text of [AUTUMN, RHYTHM, '| Bb7 | Eb7 | Bb7 | Bb7 | Eb7 | Eo7 | Bb7 | G7 | Cm7 | F7 | Bb7 G7 | Cm7 F7 |', '| Ebmaj7 | Abmaj7 | Dbmaj7 | Gbmaj7 | Bmaj7 | Emaj7 | Amaj7 | Dmaj7 |']) for (const v of comper(text).between(0, 96)) {
      expect(v.notes.length).toBe(4);
      expect(Math.min(...v.notes)).toBeGreaterThanOrEqual(BAND_COMP_RANGE.lo);
      expect(Math.max(...v.notes)).toBeLessThanOrEqual(BAND_COMP_RANGE.hi);
      const [a, b] = [...v.notes].sort((x, y) => x - y);
      expect(a, `${v.notes} at beat ${v.beat}`).toBeGreaterThanOrEqual(LOW_INTERVAL_LIMITS[b - a] ?? 0);
      expect(a).toBeGreaterThanOrEqual(52); // E3: nothing lower
    }
  });

  it('varies its rhythm from bar to bar and chorus to chorus', () => {
    const auto = comper(RHYTHM, 4);
    const bars = 8, beats = 32;
    const shape = (chorus: number) => Array.from({ length: bars }, (_, k) => auto.between(chorus * beats + k * 4, chorus * beats + k * 4 + 4).map((v) => (v.beat % 4).toFixed(2)).join());
    expect(new Set(shape(0)).size).toBeGreaterThan(2); // not one figure over and over
    expect(shape(1)).not.toEqual(shape(0)); // the next chorus isn't a copy
  });

  it('plays the bossa pattern in a Brazilian feel', () => {
    expect(bandRhythm('brazilian')).toBe('bossa');
  });

  it('walks with every device in Walking\'s vocabulary, in the bass\'s register', () => {
    expect(parseMixId(BAND_WALK)!.moves).toEqual(WALK_MOVES.map((m) => m.id));
    const chart = parseChartText(AUTUMN);
    const notes = createAutoWalk({ chart, drillId: BAND_WALK, choruses: 4 }).between(0, chart.totalBeats * 4);
    expect(notes.length).toBeGreaterThanOrEqual(chart.totalBeats * 4); // a note a beat at least (skips add some)
    for (const n of notes) { expect(n.midi).toBeGreaterThanOrEqual(23); expect(n.midi).toBeLessThanOrEqual(55); }
  });
});
