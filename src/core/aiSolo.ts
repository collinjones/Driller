// Stitched solos: a solo built from real bars of the Weimar Jazz Database (each chart bar gets a real bar played over
// the same harmony, transposed, joined smoothly, shared jazz vocabulary favoured), served by a local Python server
// (JazzSoloGenerator: `python -m src.server`).
// This module is pure: it builds the request from a chart and turns the reply into a `Solo`, so the rest of the app
// (auto-play, swing, grading, hints) treats it like an invented solo. Fetching lives in `fetchLearnedSolo`.
import type { Chart } from './chart';
import type { Solo, SoloNote } from './solo';

export const LEARNED_SOLO_URL = 'http://127.0.0.1:8770';

/** Choruses asked for at most; longer sessions loop them. */
export const LEARNED_MAX_CHORUSES = 2;

export interface LearnedSoloRequest {
  bars: { beats: number; chords: { sym: string; start: number; beats: number }[] }[];
  tempo: number;
  choruses: number;
  seed: number;
  lo: number;
  hi: number;
  feel: string;
  nCand: number;
}

/** One note as the server sends it: chart-global, straight beats. */
export interface LearnedNote {
  beat: number;
  len: number;
  midi: number;
  vel?: number;
  phrase: number;
  end?: boolean;
  onChordTone?: boolean;
}

export function learnedSoloRequest(
  chart: Chart,
  o: { tempo: number; choruses: number; seed: number; lo: number; hi: number; feel: string; nCand?: number },
): LearnedSoloRequest {
  return {
    bars: chart.bars.map((b) => ({ beats: b.beats, chords: b.segments.map((s) => ({ sym: s.sym, start: s.startBeat, beats: s.beats })) })),
    tempo: o.tempo,
    choruses: Math.max(1, Math.min(LEARNED_MAX_CHORUSES, Number.isFinite(o.choruses) ? o.choruses : LEARNED_MAX_CHORUSES)),
    seed: o.seed, lo: o.lo, hi: o.hi, feel: o.feel, nCand: o.nCand ?? 16,
  };
}

/** The server's notes, split into choruses (chart-local beats), as invented-solo notes. */
export function learnedChoruses(notes: readonly LearnedNote[], totalBeats: number, choruses: number): SoloNote[][] {
  const out: SoloNote[][] = Array.from({ length: choruses }, () => []);
  for (const n of notes) {
    const k = Math.floor(n.beat / totalBeats + 1e-9);
    if (k < 0 || k >= choruses) continue;
    out[k].push({
      beat: n.beat - k * totalBeats, len: n.len, midi: n.midi,
      // the server doesn't name figures: a chord tone on the beat reads as a target, the rest as line
      fig: n.onChordTone ? 'target' : 'scale',
      group: n.phrase, ...(n.end && { end: true }),
    });
  }
  return out;
}

/** A `Solo` over ready-made choruses (chart-local notes); past the last chorus it starts again from the first. */
export function soloFromChoruses(made: readonly SoloNote[][], totalBeats: number): Solo {
  if (!made.length) throw new Error('A learned solo needs at least one chorus');
  const T = totalBeats;
  const local = (k: number) => made[k % made.length];
  const starts: number[] = [0];
  const firstOf = (k: number) => {
    while (starts.length <= k) starts.push(starts[starts.length - 1] + local(starts.length - 1).length);
    return starts[k];
  };
  const at = (k: number, n: SoloNote): SoloNote => ({ ...n, beat: n.beat + k * T });
  return {
    chorus: (k) => local(k).map((n) => at(k, n)),
    firstOf,
    note(s) {
      if (!made.some((c) => c.length)) throw new Error('This learned solo has no notes');
      let k = 0;
      while (firstOf(k + 1) <= s) k++;
      return at(k, local(k)[s - firstOf(k)]);
    },
    indexAt(beat) {
      const k = Math.max(0, Math.floor(beat / T));
      const notes = local(k);
      let i = -1;
      for (let j = 0; j < notes.length; j++) if (notes[j].beat + k * T <= beat + 1e-9) i = j;
      if (i >= 0) return firstOf(k) + i;
      for (let j = k - 1; j >= 0; j--) if (local(j).length) return firstOf(j) + local(j).length - 1;
      return -1;
    },
    totalBeats: T,
  };
}

/** Ask the local server for a learned solo. Throws with a readable message when it isn't running or refuses. */
export async function fetchLearnedSolo(req: LearnedSoloRequest, url = LEARNED_SOLO_URL): Promise<LearnedNote[]> {
  let res: Response;
  try {
    res = await fetch(url + '/solo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
  } catch {
    throw new Error(`The stitched-solo server isn't running at ${url}. Start it in JazzSoloGenerator: python -m src.server`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `The stitched-solo server answered ${res.status}`);
  return body.notes as LearnedNote[];
}
