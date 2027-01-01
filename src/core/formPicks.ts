// The player's A/B picks for a progression: which voicing form each chord takes (A, the 3rd under the 7th; B, the
// 7th under the 3rd). Kept by the chord's position in the whole chart, with its symbol, so an edit that changes
// the chord there drops the pick. Applied to a chart by marking its chords (`Chord.form`): suggestions, plans,
// hints, Auto-play and grading all read it from there. Pure.
import type { Chart } from './chart';
import type { AbForm } from './voicings';

/** One pick: the chord written there when it was made, and its form. */
export interface FormPick { sym: string; form: AbForm }
/** Picks by segment index in the whole chart (as written, before any loop or practice chords). */
export type FormPicks = Record<number, FormPick>;

/** Set (or clear, with null) the pick for segment `index`, whose chord is `sym`. */
export function pickForm(picks: FormPicks, index: number, sym: string, form: AbForm | null): FormPicks {
  const out = { ...picks };
  if (form) out[index] = { sym, form };
  else delete out[index];
  return out;
}

/** Stored picks, cleaned: bad entries dropped. */
export function parseFormPicks(raw: unknown): Record<string, FormPicks> {
  const out: Record<string, FormPicks> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [prog, picks] of Object.entries(raw as Record<string, unknown>)) {
    if (!picks || typeof picks !== 'object') continue;
    const clean: FormPicks = {};
    for (const [i, p] of Object.entries(picks as Record<string, unknown>)) {
      const q = p as Partial<FormPick> | null;
      if (/^\d+$/.test(i) && q && typeof q.sym === 'string' && (q.form === 'A' || q.form === 'B')) clean[+i] = { sym: q.sym, form: q.form };
    }
    if (Object.keys(clean).length) out[prog] = clean;
  }
  return out;
}

/**
 * The whole-chart index of each of a chart's segments: the written chord (in `written`, the same bars before any
 * practice chords, starting at whole-chart segment `offset`) sounding where it starts. 13 → alt's halves both map to
 * the dominant they split; an approach chord (added before a change) or a substitute (another chord) maps to none.
 */
export function writtenIndexes(chart: Chart, written: Chart, offset = 0): (number | null)[] {
  return chart.segments.map((s) => (s.added === 'approach' || s.added === 'sub' || s.added === 'dark' || s.added === 'passing' ? null : written.segAt(s.startBeat).index + offset));
}

/**
 * Mark the picked forms on a chart's chords, in place (a chart is built fresh from its text each time). `written`:
 * the chart as written (a loop's bars, from whole-chart segment `offset`), for where each chord came from; `whole`:
 * the whole chart, where a pick whose chord has changed since is ignored.
 */
export function applyFormPicks(chart: Chart, picks: FormPicks | undefined, written: Chart, whole: Chart, offset = 0): Chart {
  if (!picks) return chart;
  const idx = writtenIndexes(chart, written, offset);
  chart.segments.forEach((seg, j) => {
    const i = idx[j];
    const p = i !== null ? picks[i] : undefined;
    if (p && whole.segments[i!]?.sym === p.sym) seg.chord = { ...seg.chord, form: p.form };
  });
  return chart;
}
