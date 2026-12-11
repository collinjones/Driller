// Reading a real solo's rhythm as a listener (and a transcriber) hears it. The Weimar Jazz Database gives each note
// a place in its beat, read beat by beat (2, 3, 4… parts); an even stream played a little late can come out as
// sixteenths in one beat and triplets in the next. Here the notes' real onsets decide where they can: a run of evenly
// spaced notes is one rhythm (triplets, sixteenths), its constant lateness the player laying back. Elsewhere
// the database's place stands, and swing is read as eighths: a beat whose only note off the beat is two-thirds through
// it (a swung "and"), with none a third through, has that note on the "and".

/** A note's place in beats (as the database or the solo writes it) and when it sounded (beats; the same if exact). */
export interface Onset { grid: number; at: number }

export interface ReadRhythm {
  /** Each note's written place, in beats. */
  at: number[];
  /** The beats read as swung eighths (their two-thirds is the "and"): a note's end there moves the same way. */
  swung: Set<number>;
  /** Each note's run of even notes (-1: none), and each run's spacing (beats). */
  run: number[];
  spacing: number[];
  /** The beats read in triplets, as written: a note a third or two-thirds through them (not a swung "and"). */
  triplet: Set<number>;
}

const EPS = 1e-6;
/**
 * The spacings an even run is read at: sixteenths and triplet eighths, where the database's beat-by-beat reading goes
 * wrong. Eighths it reads well (swing is read as eighths below); a run of them would only pull an anticipated note
 * onto the grid.
 */
const SPACINGS = [1 / 4, 1 / 3];
/** A gap counts as the run's spacing within this share of it. */
const GAP_TOL = 0.15; // tight enough that a gap can't be both: sixteenths .21–.29 of a beat, triplets .28–.38
/** The fewest notes heard as an even run. */
const MIN_RUN = 4;
/** How late (beats) a run may sit behind its grid and still be laid back, and how early ahead of it. */
const LAG = { late: 0.25, early: 0.1 };

const third = (f: number) => Math.abs(f - 1 / 3) < 0.04;
const twoThirds = (f: number) => Math.abs(f - 2 / 3) < 0.04;

/** How spread out a set of lags is (their standard deviation): a steady player behind or ahead is small. */
const spread = (xs: readonly number[]) => {
  const m = xs.reduce((a, x) => a + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
};

/**
 * Where a run, `d` apart, is written: its first note on a step of its own kind (triplets on the beat's thirds,
 * sixteenths and eighths on its quarters, so a line of eighths may run on the "e"s), the placement agreeing best with
 * the database's places (its beat tracking is sound even where single beats are misread), each note in its own beat
 * there, inside its neighbours, with
 * a steady lateness the player could mean. Null: no placement holds, or the database's places explain the onsets as
 * well (their lateness as steady), so they stand.
 */
function placeRun(ns: readonly Onset[], d: number, after: number, before: number): number[] | null {
  const step = d === 1 / 3 ? 1 / 3 : 1 / 4;
  const keep = spread(ns.map((x) => x.at - x.grid));
  let best: { pos: number[]; agree: number; cost: number } | null = null;
  for (let p0 = Math.ceil((ns[0].grid - 0.5) / step) * step; p0 < ns[0].grid + 0.5; p0 += step) {
    const pos = ns.map((_, m) => p0 + m * d);
    if (pos[0] <= after + EPS || pos[pos.length - 1] >= before - EPS) continue;
    // each note stays in the beat the database puts it in (its beat tracking is sound; never into the next bar)
    if (pos.some((x, m) => Math.floor(x + EPS) !== Math.floor(ns[m].grid + EPS))) continue;
    const lags = ns.map((x, m) => x.at - pos[m]);
    const lag = lags.reduce((a, x) => a + x, 0) / lags.length;
    if (lag > LAG.late || lag < -LAG.early || lags.some((x) => Math.abs(x - lag) > 0.3 * d)) continue;
    if (spread(lags) > 0.6 * keep) continue; // no clearer than the database's reading
    const agree = pos.reduce((a, x, m) => a + Math.abs(x - ns[m].grid), 0), cost = lag >= 0 ? lag : 1.5 * -lag;
    if (!best || agree < best.agree - EPS || (agree < best.agree + EPS && cost < best.cost)) best = { pos, agree, cost };
  }
  return best?.pos ?? null;
}

/** Each note's written place: even runs from the real onsets, the rest as given, swing as eighths. Pure. */
export function readRhythm(ns: readonly Onset[]): ReadRhythm {
  const n = ns.length;
  const at = ns.map((x) => x.grid);
  const run = ns.map(() => -1);
  const spacing: number[] = [];
  for (let i = 0; i < n - 1;) {
    // the longest run of even gaps from note i, at any spacing
    let pick: { d: number; j: number } | null = null;
    for (const d of SPACINGS) {
      let j = i;
      while (j + 1 < n && Math.abs(ns[j + 1].at - ns[j].at - d) <= GAP_TOL * d) j++;
      if (j - i + 1 >= MIN_RUN && (!pick || j > pick.j)) pick = { d, j };
    }
    const placed = pick && placeRun(ns.slice(i, pick.j + 1), pick.d, i > 0 ? at[i - 1] : -Infinity, pick.j + 1 < n ? ns[pick.j + 1].grid : Infinity);
    if (pick && placed) {
      const r = spacing.length;
      spacing.push(pick.d);
      for (let m = i; m <= pick.j; m++) { at[m] = placed[m - i]; run[m] = r; }
      i = pick.j + 1;
    } else i++;
  }
  // swing: a beat (of notes outside runs) whose only notes off the beat are two-thirds through it
  const offs = new Map<number, { fs: number[]; inRun: boolean }>();
  at.forEach((x, k) => {
    const b = Math.floor(x + EPS), f = x - b;
    const o = offs.get(b) ?? { fs: [], inRun: false };
    if (f > EPS) o.fs.push(f);
    if (run[k] >= 0) o.inRun = true;
    offs.set(b, o);
  });
  const swung = new Set([...offs].filter(([, o]) => !o.inRun && o.fs.length && o.fs.every(twoThirds) && !o.fs.some(third)).map(([b]) => b));
  at.forEach((x, k) => { const b = Math.floor(x + EPS); if (swung.has(b) && twoThirds(x - b)) at[k] = b + 0.5; });
  const triplet = new Set(at.filter((x) => { const f = x - Math.floor(x + EPS); return third(f) || twoThirds(f); }).map((x) => Math.floor(x + EPS)));
  return { at, swung, run, spacing, triplet };
}

/** A note's end, read with the beats as swung eighths: two-thirds through a swung beat is its "and". Pure. */
export function unswingEnd(x: number, swung: ReadonlySet<number>): number {
  const b = Math.floor(x + EPS);
  return swung.has(b) && twoThirds(x - b) ? b + 0.5 : x;
}

/** The note is written in a triplet: its beat, as written, is read in triplets. */
export function inTriplet(r: ReadRhythm, k: number): boolean {
  return r.triplet.has(Math.floor(r.at[k] + EPS));
}

// ------------------------------------------------------------------ laying back

/**
 * How far behind the beat a player sits, note by note (beats; 0 where they don't, clearly). A laid-back player
 * (Miles, Konitz, Lacy, Mulligan…) puts their downbeats a fifth of a beat or more after the band's, so WJD writes
 * plain swung eighths as sixteenth syncopations (2.75 3.25 3.75 for 3 & 4 &). Read per block of `LAY_BLOCK` beats
 * over `span` beats either side, from one source (`src`): the shift L and swing s that put the most notes near a
 * beat or its swung "and", kept where it fits clearly better (`LAY_GATE`) than the database's beats give or take a
 * usual push or drag (in a source that lays back as a whole; elsewhere a block must be clearer still,
 * `LAY_GATE_ALONE`); a block without enough to tell takes the whole source's. Pure.
 */
export function layBack(ns: readonly { at: number; src?: number }[], span = LAY_SPAN): number[] {
  const out = ns.map(() => 0);
  const bySrc = new Map<number, number[]>();
  ns.forEach((n, k) => { const g = bySrc.get(n.src ?? 0); if (g) g.push(k); else bySrc.set(n.src ?? 0, [k]); });
  for (const idx of bySrc.values()) {
    const ats = idx.map((k) => ns[k].at);
    const whole = lagIn(ats);
    const blocks = new Map<number, number>();
    for (const k of idx) {
      const blk = Math.floor(ns[k].at / LAY_BLOCK);
      if (!blocks.has(blk)) {
        const c = (blk + 0.5) * LAY_BLOCK;
        const near = ats.filter((x) => Math.abs(x - c) <= span + LAY_BLOCK / 2);
        blocks.set(blk, whole ? lagIn(near) || whole : lagIn(near, LAY_GATE_ALONE)); // alone, a block must be clearer
      }
      out[k] = blocks.get(blk)!;
    }
  }
  return out;
}
/** Beats either side of a block its lay-back is read over. */
export const LAY_SPAN = 8;
/** A block's length (beats), the fewest notes to tell, how much better a lay-back must fit. */
const LAY_BLOCK = 4, LAY_MIN = 12, LAY_GATE = 1.25, LAY_GATE_ALONE = 1.5;

function lagIn(xs: readonly number[], gate = LAY_GATE): number {
  if (xs.length < LAY_MIN) return 0;
  const cost = (L: number, s: number) => {
    let c = 0;
    for (const x of xs) { const f = x - L - Math.floor(x - L); c += Math.min(f, Math.abs(f - s), 1 - f, 0.12); }
    return c;
  };
  const best = (lo: number, hi: number) => {
    let b = { c: Infinity, L: 0 };
    for (let Li = lo; Li <= hi; Li++) for (let si = 50; si <= 72; si += 2) { const c = cost(Li / 100, si / 100); if (c < b.c - 1e-9) b = { c, L: Li / 100 }; }
    return b;
  };
  const any = best(-5, 30), near = best(-5, 5);
  return any.L >= 0.06 && near.c >= gate * any.c ? any.L : 0;
}

/**
 * Where a note played at `at` (beats, against the band's beats) is written, its player `lag` beats behind the beat:
 * on a beat if it falls from just before it to the lag (and a little) after it; on the "and" from a little before
 * straight to a hard swing laid back too (soloists keep their off-beats near the band's while their downbeats drag);
 * else a triplet or a sixteenth if it's nearer one, plain eighths first. Pure.
 */
export function layBackPlace(at: number, lag: number): number {
  const k0 = Math.floor(at);
  const places: [number, number, number, number][] = [
    [0, -0.06, lag + 0.1, 0], [0.5, 0.42, 0.72 + lag / 2, 0], [1 / 3, 1 / 3, 1 / 3, 0.08], [0.25, 0.25, 0.25, 0.1], [0.75, 0.75, 0.75, 0.1],
  ];
  let best = { cost: Infinity, x: at };
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    for (const [x, lo, hi, pen] of places) {
      const d = at < k + lo ? k + lo - at : at > k + hi ? at - (k + hi) : 0;
      if (d + pen < best.cost - 1e-9) best = { cost: d + pen, x: k + x };
    }
  }
  return best.x;
}
