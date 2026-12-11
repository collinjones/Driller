// iReal Pro's chart format, read into the app's chart text (so the text stays the source of truth: the builder,
// transposing and key guessing all work on what comes out). Two ways in:
//  - a link or playlist (`irealb://…`, `irealbook://…`, as an export's HTML, a text file, or pasted): `parseIReal`
//  - a song's music string, unscrambled (`*A[T44C^7 |D-7 G7 Z`): `irealToChartText`
// The format: https://www.irealpro.com/ireal-pro-custom-chord-chart-protocol

export interface IRealSong {
  title: string;
  composer: string;
  style: string;
  /** The key it's written in, as the app spells keys ('Bb', 'Gm'); '' when iReal gives none we know. */
  key: string;
  /** Tempo from the song's own settings, 0 when unset. */
  bpm: number;
  /** The music string, unscrambled. */
  music: string;
}

export interface IRealPlaylist {
  name: string;
  songs: IRealSong[];
}

const LINK = /irealb(?:ook)?:\/\/[^"'\s<>\\{}]+/;

/** Does this text hold an iReal Pro link? */
export const hasIRealLink = (text: string): boolean => LINK.test(text);

/** iReal scrambles each run of 50 characters but the last, swapping two stretches end for end. */
function obfusc50(s: string): string {
  const n = s.split('');
  for (let i = 0; i < 5; i++) { n[49 - i] = s[i]; n[i] = s[49 - i]; }
  for (let i = 10; i < 24; i++) { n[49 - i] = s[i]; n[i] = s[49 - i]; }
  return n.join('');
}

/** A song's music as stored in an irealb link, made readable. */
export function unscramble(s: string): string {
  let out = '', rest = s;
  while (rest.length > 51) { out += obfusc50(rest.slice(0, 50)); rest = rest.slice(50); }
  return (out + rest).replace(/Kcl/g, '| x').replace(/LZ/g, ' |').replace(/XyQ/g, '   ');
}

/** "Bb", "A-" (minor) as the app spells keys: "Bb", "Am"; '' for anything else. */
const keyOf = (k: string): string => {
  const key = k.trim().replace(/-$/, 'm');
  return /^[A-G][b#]?m?$/.test(key) ? key : '';
};
/** "Days Of Wine And Roses, The" reads "The Days Of Wine And Roses". */
const titleOf = (t: string): string => t.trim().replace(/^(.*), (The|A|An)$/, '$2 $1');
/** iReal stores "Last First"; one word, or a list ("Rodgers-Hart"), is kept as it is. */
const composerOf = (c: string): string => {
  const w = c.trim().split(/\s+/);
  return w.length === 2 ? `${w[1]} ${w[0]}` : c.trim();
};

/** Every song in the first iReal link found in `text` (a link, an export's HTML, an .rtf around it…). Null if none. */
export function parseIReal(text: string): IRealPlaylist | null {
  // a link pasted on its own may carry raw spaces and braces ("irealbook://Deacon Blues=…{*A…"): its whole line;
  // inside a page or an export, a link ends where its quote or the next space does
  const m = /^\s*(irealb(?:ook)?:\/\/[^\n"'<>]+)/.exec(text)?.slice(1) ?? LINK.exec(text);
  if (!m) return null;
  const book = m[0].startsWith('irealbook');
  let body: string;
  try {
    body = decodeURIComponent(m[0].trim().replace(/^irealb(?:ook)?:\/\//, ''));
  } catch {
    return null;
  }
  const parts = body.split('===');
  const name = parts.length > 1 ? parts.pop()!.trim() : '';
  const songs: IRealSong[] = [];
  for (const part of parts) {
    const f = part.split('=');
    if (book) {
      // irealbook: title=composer=style=key=n=music
      if (f.length < 6) continue;
      songs.push({ title: titleOf(f[0]), composer: composerOf(f[1]), style: f[2], key: keyOf(f[3]), bpm: 0, music: f[5] });
    } else {
      // irealb: title=composer==style=key==1r34LbKcu7music=groove=bpm=repeats
      if (f.length < 7) continue;
      const music = f[6].includes('1r34LbKcu7') ? unscramble(f[6].split('1r34LbKcu7')[1]) : f[6];
      songs.push({ title: titleOf(f[0]), composer: composerOf(f[1]), style: f[3], key: keyOf(f[4]), bpm: +f[8] || 0, music });
    }
  }
  return songs.length ? { name: name || (songs.length === 1 ? songs[0].title : 'iReal Pro playlist'), songs } : null;
}

/** A playlist link found on a page: its name, how many songs, the link itself. */
export interface IRealLinkInfo { name: string; count: number; link: string }

/** Every iReal link in `text` (a web page listing playlists, such as irealpro.com's main playlists), in order, each read
 *  only as far as its name and song count; links that hold no songs are left out. */
export function irealLinks(text: string): IRealLinkInfo[] {
  const out: IRealLinkInfo[] = [];
  for (const m of text.matchAll(new RegExp(LINK.source, 'g'))) {
    const pl = parseIReal(m[0]);
    if (pl) out.push({ name: pl.name, count: pl.songs.length, link: m[0] });
  }
  return out;
}

// ---------------------------------------------------------------- the music string

/** iReal's chord: root, quality, an optional slash bass. */
const CHORD = /^([A-G][b#]?)((?:sus|alt|add|[+\-^\dhob#])*)(\*[^*]*\*)?(\/[A-G][#b]?)?/;

/** An iReal chord symbol in the app's spelling: C-7 → Cm7, C^7 → Cmaj7, Ch7 → Cm7b5, Co7 → Cdim7. */
export function irealChord(sym: string): string {
  const m = /^([A-G][b#]?)([^/]*)(\/.*)?$/.exec(sym);
  if (!m) return sym;
  let q = m[2];
  if (q === '5') q = ''; // a power chord: read as the triad
  else if (q === '2') q = 'add9';
  q = q
    .replace(/^-\^/, 'mMaj')
    .replace(/^-/, 'm')
    .replace(/^h(7)?/, (_x, _s) => 'm7b5')
    .replace(/^m7b59/, 'm9b5')
    .replace(/^o/, 'dim')
    .replace(/^\^$/, 'maj7')
    .replace(/\^/, 'maj')
    .replace(/^mMaj$/, 'mMaj7');
  return m[1] + q + (m[3] ?? '');
}

type Cell = { chord: string } | null; // a chord starting on this cell, or the one before going on

interface Bar {
  cells: Cell[];
  /** The bar again ("x"), or the two before again ("r"). */
  again?: 1 | 2;
  meter?: [number, number];
  start?: boolean;
  end?: number;
  ending?: number;
  close?: boolean;
  segno?: boolean;
  coda?: boolean;
  fine?: boolean;
  /** A D.C. or D.S. at this bar. */
  jump?: Jump;
  /** "<3x>": how many times the repeat around this bar plays. */
  times?: number;
  /** Holds the chord before on purpose (n, p): a bar even with no chord in it. */
  held?: boolean;
}

interface Jump { from: 'top' | 'segno'; to: 'coda' | 'fine' | 'end' | number }

/** A comment's instruction, if it has one. */
function readComment(text: string, bar: Bar): void {
  const t = text.replace(/^\*\d+/, '').trim();
  const dc = /\bD\.\s*C\./i.test(t), ds = /\bD\.\s*S\./i.test(t);
  if (dc || ds) {
    const end = /al\s+(\d)\w*\s+end/i.exec(t);
    bar.jump = { from: ds ? 'segno' : 'top', to: /al\s+coda/i.test(t) ? 'coda' : /al\s+fine/i.test(t) ? 'fine' : end ? +end[1] : 'end' };
  } else if (/^fine$/i.test(t)) bar.fine = true;
  const x = /^(\d+)\s*x$/i.exec(t);
  if (x && +x[1] >= 2) bar.times = Math.min(16, +x[1]);
}

/** The bars of a music string, as written. */
function readBars(music: string): Bar[] {
  const bars: Bar[] = [];
  let cur: Bar = { cells: [] };
  let pending: Partial<Bar> = {}; // markers seen before the bar they open
  let meter: [number, number] | undefined;
  let lastChord = '';
  const finish = () => {
    if (cur.cells.some(Boolean) || cur.again || cur.held) {
      bars.push(cur);
    } else {
      // markers alone: those opening a bar go to the next one, those closing one to the last
      const prev = bars[bars.length - 1];
      if (prev) {
        if (cur.end) prev.end = cur.end;
        if (cur.close) prev.close = true;
        if (cur.jump) prev.jump = cur.jump;
        if (cur.fine) prev.fine = true;
        if (cur.times) prev.times = cur.times;
      }
      for (const k of ['start', 'ending', 'segno', 'coda', 'meter'] as const) if (cur[k] !== undefined) (pending as Record<string, unknown>)[k] = cur[k];
    }
    cur = { cells: [], ...pending };
    pending = {};
  };
  let i = 0;
  while (i < music.length) {
    const ch = music[i];
    if (ch === '<') {
      const j = music.indexOf('>', i);
      readComment(music.slice(i + 1, j < 0 ? undefined : j), cur);
      i = j < 0 ? music.length : j + 1;
      continue;
    }
    if (ch === '(') { // an alternate chord, shown small: not played
      const j = music.indexOf(')', i);
      i = j < 0 ? music.length : j + 1;
      continue;
    }
    if (ch === 'T' && /^T\d\d/.test(music.slice(i, i + 3))) {
      const d = music.slice(i + 1, i + 3);
      meter = d === '12' ? [12, 8] : [+d[0], +d[1]];
      cur.meter = meter;
      i += 3;
      continue;
    }
    if (ch === '*') { i += 2; continue; } // a section mark (*A, *B, *V, *i)
    if (ch === 'N' && /\d/.test(music[i + 1] ?? '')) {
      const n = +music[i + 1];
      if (n > 0) cur.ending = n;
      i += 2;
      continue;
    }
    if ('|[]{}Z'.includes(ch)) {
      if (ch === '}') cur.end = cur.end ?? 2;
      if (ch === ']' || ch === 'Z') cur.close = true;
      finish();
      if (ch === '{') cur.start = true;
      i++;
      continue;
    }
    if (ch === 'x') { cur.again = 1; i++; continue; }
    if (ch === 'r') { cur.again = 2; i++; continue; }
    if (ch === 'S') { cur.segno = true; i++; continue; }
    if (ch === 'Q') { cur.coda = true; i++; continue; }
    if (ch === ' ' || ch === 'p' || ch === 'n') {
      // an empty cell holds the chord before; p (a slash) and n (no chord: held here) are cells too
      if (ch !== ' ') cur.held = true;
      cur.cells.push(null);
      i++;
      continue;
    }
    if (ch === 'W') { // an invisible root: the chord before over a new bass
      const b = /^W(\/[A-G][#b]?)?/.exec(music.slice(i))!;
      if (lastChord && b[1]) {
        const sym = lastChord.replace(/\/.*$/, '') + b[1];
        cur.cells.push({ chord: sym });
        lastChord = sym;
      } else cur.cells.push(null);
      i += b[0].length;
      continue;
    }
    const c = /[A-G]/.test(ch) ? CHORD.exec(music.slice(i)) : null;
    if (c) {
      const sym = irealChord(c[1] + c[2] + (c[4] ?? ''));
      cur.cells.push({ chord: sym });
      lastChord = sym;
      i += c[0].length;
      continue;
    }
    i++; // a comma, Y (space), f (fermata), U (end), s / l (chord size), anything else: nothing to play
  }
  finish();
  return bars;
}

/** Each bar's meter, carried on from the last one given (4/4 to begin). */
function meters(bars: Bar[]): [number, number][] {
  let m: [number, number] = [4, 4];
  return bars.map((b) => (m = b.meter ?? m));
}

/** The app's meter for iReal's: halves of an even x/8 (6/8 → 3/4), 2/2 and 3/2 in quarters, odd x/8 as x/4. */
function appMeter([n, d]: [number, number]): { beats: number; perCell: number } {
  if (d === 2) return { beats: n * 2, perCell: 1 };
  if (d === 8 && n % 2 === 0) return { beats: n / 2, perCell: 0.5 };
  return { beats: n, perCell: 1 };
}

/** A bar's chords in chart text: one token a beat with / holds when the chords aren't even. */
function barText(cells: Cell[], [n, d]: [number, number]): string {
  const { beats, perCell } = appMeter([n, d]);
  const units = d === 2 ? n * 2 : n; // cells a bar should have
  // each chord's cells: itself and the empty ones after it; empty cells before the first chord hold the last bar's
  const items: { chord: string | null; cells: number }[] = [];
  for (const c of cells) {
    if (c) items.push({ chord: c.chord, cells: 1 });
    else if (items.length) items[items.length - 1].cells++;
    else items.push({ chord: null, cells: 1 });
  }
  if (!items.some((it) => it.chord)) return Array(beats).fill('/').join(' ');
  if (items.length === 1) return items[0].chord!;
  let sizes = items.map((it) => it.cells);
  const total = sizes.reduce((a, b) => a + b, 0);
  if (total < units) {
    if (units % total === 0) sizes = sizes.map((s) => (s * units) / total);
    else for (let k = 0, add = units - total; add > 0; k = (k + 1) % sizes.length, add--) sizes[k]++;
  } else if (total > units) {
    // over-full: keep where each starts while they all start inside the bar
    let at = 0;
    const starts = sizes.map((s) => { const a = at; at += s; return a; });
    sizes = starts.every((s) => s < units) ? starts.map((s, k) => (k + 1 < starts.length ? starts[k + 1] : units) - s) : [];
  }
  const chords = items.filter((it) => it.chord).map((it) => it.chord!);
  const evenly = (): string => {
    if (chords.length > beats) throw new Error(`${chords.length} chords in a ${beats}-beat bar`);
    return chords.join(' ');
  };
  const inBeats = sizes.map((s) => s * perCell);
  const halves = (b: number) => Number.isInteger(b * 2);
  // a chord token is a beat, / holds a beat, "," half of one: a chord lasts a beat at least, the held lead whole beats
  const placeable = inBeats.length > 0 && inBeats.every((b, k) => halves(b) && (items[k].chord ? b >= 1 : b > 0 && Number.isInteger(b)));
  if (!placeable) return evenly();
  if (items[0].chord && inBeats.every((b) => b === inBeats[0] && Number.isInteger(b))) return evenly();
  const toks: string[] = [];
  items.forEach((it, k) => {
    const b = inBeats[k];
    toks.push(it.chord ?? '/');
    for (let j = 1; j < Math.floor(b); j++) toks.push('/');
    if (!Number.isInteger(b)) toks.push(',');
  });
  return toks.join(' ');
}

/** "r" bars and their copies, "x" kept as "%". Bars whose content is text, marks as read. */
interface OutBar extends Omit<Bar, 'cells'> { text: string; meterAt: [number, number] }

function contents(bars: Bar[]): OutBar[] {
  const ms = meters(bars);
  const out: OutBar[] = [];
  let before = false; // a chord written yet, to hold
  bars.forEach((b, k) => {
    const { cells, again, held: _h, ...marks } = b;
    if (!before) {
      // nothing to hold yet (an N.C. intro): empty cells before the first chord count as its own
      const first = cells.findIndex(Boolean);
      if (first < 0 && !again) {
        if (marks.start || marks.ending) Object.assign(bars[k + 1] ?? {}, { start: marks.start, ending: marks.ending });
        return;
      }
      if (first > 0) { cells[0] = cells[first]; cells[first] = null; }
    }
    if (again === 2 && out.length >= 2) {
      const [a, c] = out.slice(-2);
      const { end, close, jump, fine, times, ...opening } = marks;
      out.push({ ...opening, text: a.text, meterAt: ms[k] }, { end, close, jump, fine, times, text: c.text, meterAt: ms[k] });
    } else if (again) {
      if (!out.length) return;
      out.push({ ...marks, text: '%', meterAt: ms[k] });
    } else out.push({ ...marks, text: barText(cells, ms[k]), meterAt: ms[k] });
    before = true;
  });
  return out;
}

/** The ending each bar is in (undefined outside endings), the last ending of its set, and where the set starts. */
function endingsOf(bars: OutBar[]): { ending?: number; last?: number; set?: number }[] {
  const res: { ending?: number; last?: number; set?: number }[] = [];
  let cur: number | undefined;
  let runStart = -1;
  const closeRun = (to: number) => {
    const last = Math.max(...res.slice(runStart, to + 1).map((r) => r.ending ?? 0));
    for (let j = runStart; j <= to; j++) Object.assign(res[j], { last, set: runStart });
    cur = undefined;
  };
  bars.forEach((b, k) => {
    if (b.ending !== undefined) { if (cur === undefined) runStart = k; cur = b.ending; }
    else if (b.start) cur = undefined;
    res.push({ ending: cur });
    // a set runs on while the next bar opens another ending
    if (cur !== undefined && (b.close || b.end !== undefined) && bars[k + 1]?.ending === undefined) closeRun(k);
  });
  if (cur !== undefined) closeRun(res.length - 1); // still open at the end of the chart
  return res;
}

/**
 * Endings as the app writes them: every ending but the last closes the repeat (an ending closed by "]" or with no
 * repeat sign gets one), the last doesn't; three or more: |: … [1 … [2 … :| x3 [3 …
 */
function fixEndings(bars: OutBar[], jumpTo?: number): void {
  // "N1 … }" with no N2: the bars after the repeat are the 2nd ending
  let ends = endingsOf(bars);
  ends.forEach((e, k) => {
    if (e.ending === 1 && e.last === 1 && bars[k].end !== undefined && bars[k + 1] && bars[k + 1].ending === undefined) bars[k + 1].ending = 2;
  });
  ends = endingsOf(bars);
  const lastBarOf = (set: number, ending: number): number => {
    let at = -1;
    ends.forEach((e, k) => { if (e.set === set && e.ending === ending) at = k; });
    return at;
  };
  for (const set of new Set(ends.map((e) => e.set).filter((s): s is number => s !== undefined))) {
    // "D.C. al 3rd ending": the last ending is played after the D.C., not as a third time through the repeat
    const written = ends[set].last!;
    const last = jumpTo !== undefined && jumpTo === written && written >= 3 ? written - 1 : written;
    ends.forEach((e, k) => { if (e.set === set && (e.ending! >= last || last >= 3)) delete bars[k].end; });
    if (last < 2) continue;
    const closer = lastBarOf(set, last - 1);
    if (closer < 0) continue;
    bars[closer].end = last >= 3 ? last : (bars[closer].end ?? 2);
    delete bars[closer].close;
    for (let e = 1; e < last - 1; e++) { const x = lastBarOf(set, e); if (x >= 0) delete bars[x].close; }
  }
}

/** A repeat opened and never closed ("{" … "]"), or nested: its start is dropped. */
function fixRepeats(bars: OutBar[]): void {
  let open = -1;
  bars.forEach((b, k) => {
    if (b.start) { if (open >= 0) delete bars[open].start; open = k; }
    if (b.end !== undefined) open = -1;
  });
  if (open >= 0) delete bars[open].start;
}

/** The bars as played on a D.C. or D.S.: no repeats, the last ending of each set (or the one named), to the stop. */
function secondPass(bars: OutBar[], from: number, stop: (k: number, ending?: number) => boolean, take?: number): { bars: OutBar[]; to: number } {
  const ends = endingsOf(bars);
  const out: OutBar[] = [];
  let k = from;
  for (; k < bars.length; k++) {
    const e = ends[k];
    if (e.ending !== undefined && take && take > (e.last ?? 0)) {
      // the ending named is written later in the chart (after a bridge): skip these and go to it
      const to = ends.findIndex((x, j) => j > k && x.ending === take);
      if (to < 0) continue;
      k = to - 1;
      continue;
    }
    if (e.ending !== undefined && e.ending !== (take && take <= (e.last ?? 0) ? take : e.last)) continue;
    const { start: _s, end: _e, ending: _n, close: _c, times: _t, jump: _j, ...rest } = bars[k];
    out.push(rest);
    if (stop(k, e.ending)) break;
  }
  return { bars: out, to: k };
}

/**
 * The bars in playing order where the chart says so: a D.C. or D.S. written out (taking the last endings, to the
 * coda, the Fine or the ending named), a coda for the last chorus left off. What follows (a solo section) after.
 */
function arrange(bars: OutBar[]): OutBar[] {
  let jumpAt = bars.findIndex((b) => b.jump);
  const codas = bars.map((b, k) => (b.coda ? k : -1)).filter((k) => k >= 0);
  if (jumpAt < 0) {
    // a coda section after the form is played on the last chorus only: the form is what's practised
    if (codas.length >= 2) return bars.slice(0, codas[codas.length - 1]);
    return bars;
  }
  const jump = bars[jumpAt].jump!;
  // a D.C. written mid-line goes at the bar line ending it
  while (jumpAt + 1 < bars.length && bars[jumpAt].end === undefined && !bars[jumpAt].close && !bars[jumpAt + 1].start
    && bars[jumpAt + 1].ending === undefined && !bars[jumpAt + 1].coda) jumpAt++;
  const codaStart = codas.length && codas[codas.length - 1] > jumpAt ? codas[codas.length - 1] : -1;
  const toCoda = codas.length && codas[0] <= jumpAt ? codas[0] : -1;
  const main = bars.slice(0, jumpAt + 1);
  const segno = bars.findIndex((b) => b.segno);
  const from = jump.from === 'segno' && segno >= 0 && segno <= jumpAt ? segno : 0;
  const fine = bars.findIndex((b) => b.fine);
  const ends = endingsOf(bars);
  const stop = (k: number, ending?: number): boolean => {
    if (jump.to === 'coda' && toCoda >= 0) return k === toCoda || k >= jumpAt;
    if (jump.to === 'fine' && fine >= 0) return k === fine || k >= jumpAt;
    if (typeof jump.to === 'number') return (ending === jump.to && ends[k + 1]?.ending !== jump.to) || (k >= jumpAt && ending === undefined);
    return k >= jumpAt;
  };
  const again = secondPass(bars, from, stop, typeof jump.to === 'number' ? jump.to : undefined);
  main[main.length - 1] = { ...main[main.length - 1], close: true };
  if (jump.to === 'coda' && codaStart >= 0) return [...main, ...again.bars, ...bars.slice(codaStart)];
  const rest = bars.slice(Math.max(jumpAt, again.to) + 1);
  if (rest.length && again.bars.length) again.bars[again.bars.length - 1] = { ...again.bars[again.bars.length - 1], close: true };
  return [...main, ...again.bars, ...(rest.length ? arrange(rest) : [])];
}

/** A song's music string as the app's chart text. Throws if it holds nothing to play. */
export function irealToChartText(music: string): string {
  const bars = contents(readBars(music));
  if (!bars.length) throw new Error('No bars in this iReal chart');
  // the repeat count from a comment goes to the repeat it's in
  bars.forEach((b, k) => {
    if (!b.times) return;
    const end = bars.findIndex((x, j) => j >= k && x.end !== undefined);
    if (end >= 0) bars[end].end = b.times;
  });
  fixEndings(bars, (() => { const j = bars.find((b) => b.jump)?.jump; return typeof j?.to === 'number' ? j.to : undefined; })());
  fixRepeats(bars);
  const played = arrange(bars);
  const out: string[] = [];
  let meter = '';
  played.forEach((b, k) => {
    const { beats } = appMeter(b.meterAt);
    const m = `${beats}/4`;
    const toks: string[] = [];
    if (b.start) toks.push('|:');
    else if (k) {
      const prev = played[k - 1];
      if (prev.end === undefined && !prev.close) toks.push('|');
    }
    if (b.ending) toks.push(`[${b.ending}`);
    if (m !== meter) { toks.push(m); meter = m; }
    toks.push(b.text === '%' && k === 0 ? '/' : b.text);
    if (b.end !== undefined) toks.push(b.end > 2 ? `:| x${b.end}` : ':|');
    else if (b.close && k < played.length - 1) toks.push('||');
    out.push(toks.join(' '));
  });
  return out.join(' ');
}

/**
 * Is this chart text iReal's notation rather than the app's? Only marks the app never writes count (a time
 * signature like T44, a section *A, {…} repeats, N1 endings, <comments>, a final Z), so typing C-7 stays the app's.
 */
export function looksLikeIReal(text: string): boolean {
  if (hasIRealLink(text)) return true;
  return /\bT\d\d|\*[A-Za-z][[{]|[{}]|\bN[1-3]|<[^>]*>|\bZ\s*$/.test(text);
}
