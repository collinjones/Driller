// Small explanatory pictures for the setup wizard: mini keyboards, a timing window, rhythms. Pure: builds SVG markup.
// Colours come from classes styled in styles.css (.wa ...), so they follow the Lines / Comping accent.

export const ART_W = 120;
export const ART_H = 40;

const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const r1 = (n: number) => Math.round(n * 10) / 10;

const svg = (body: string, w = ART_W, h = ART_H) =>
  `<svg class="wa" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`;

/** Geometry of a mini keyboard from `lo` to `hi` (MIDI, whites at both ends) drawn `width` wide. */
export function keyGeometry(lo: number, hi: number, width: number): { ww: number; x: (m: number) => number } {
  let whites = 0;
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites++;
  const ww = width / whites;
  /** Centre of key m. */
  const x = (m: number) => {
    let i = 0;
    for (let k = lo; k < m; k++) if (!isBlack(k)) i++;
    return isBlack(m) ? i * ww : i * ww + ww / 2;
  };
  return { ww, x };
}

/**
 * A mini keyboard. `paint` names a class for each key ('' = plain): 'on' (accent), 'dim', 'rose' (a suggested note).
 * `labels` prints a short label on a key.
 */
export function keysBody(lo: number, hi: number, paint: (m: number) => string = () => '', opts: { y?: number; h?: number; width?: number; labels?: Record<number, string> } = {}): string {
  const { y = 0, h = ART_H, width = ART_W, labels = {} } = opts;
  const { ww, x } = keyGeometry(lo, hi, width);
  const whites: string[] = [];
  const blacks: string[] = [];
  const text: string[] = [];
  for (let m = lo; m <= hi; m++) {
    const cls = paint(m);
    if (isBlack(m)) {
      const bw = ww * 0.62;
      blacks.push(`<rect class="b ${cls}" x="${r1(x(m) - bw / 2)}" y="${y}" width="${r1(bw)}" height="${r1(h * 0.6)}"/>`);
    } else {
      whites.push(`<rect class="w ${cls}" x="${r1(x(m) - ww / 2)}" y="${y}" width="${r1(ww)}" height="${h}"/>`);
    }
    if (labels[m]) text.push(`<text class="kl" x="${r1(x(m))}" y="${y + h - 4}">${labels[m]}</text>`);
  }
  return whites.join('') + blacks.join('') + text.join('');
}

/** Timing ±: the window around the beat a note may land in (drawn to scale up to ±200 ms). */
export function artTiming(tolMs: number): string {
  const mid = ART_W / 2;
  const half = Math.min(1, tolMs / 200) * (ART_W / 2 - 6);
  return svg(
    `<rect class="track" x="0" y="12" width="${ART_W}" height="16" rx="4"/>`
    + `<rect class="zone" x="${r1(mid - half)}" y="12" width="${r1(2 * half)}" height="16"/>`
    + `<line class="beat" x1="${mid}" y1="6" x2="${mid}" y2="34"/>`
    + `<text class="cap" x="3" y="38" text-anchor="start">early</text><text class="cap" x="${ART_W - 3}" y="38" text-anchor="end">late</text>`
    + `<text class="cap" x="${mid}" y="7">±${tolMs}</text>`,
  );
}

const SPLIT_LO = 36, SPLIT_HI = 84; // C2..C6

/** Grade notes from: the graded keys lit, the rest dimmed, a line at the split. 0 = everything graded. */
export function artSplit(split: number): string {
  const { x, ww } = keyGeometry(SPLIT_LO, SPLIT_HI, ART_W);
  const at = r1(x(split) - ww / 2); // the left edge of the split key (always a white key: C or G)
  const line = split > 0 ? `<line class="mark" x1="${at}" y1="0" x2="${at}" y2="${ART_H}"/>` : '';
  return svg(keysBody(SPLIT_LO, SPLIT_HI, (m) => (split > 0 && m < split ? 'dim' : 'on')) + line);
}

/** Comping range: the keys a voicing should sit in (C2–C6, further up for a two-hand range that goes higher). */
export function artRange(lo: number, hi: number): string {
  return svg(keysBody(SPLIT_LO, Math.max(SPLIT_HI, hi), (m) => (m >= lo && m <= hi ? 'on' : 'dim')));
}

/**
 * Hands together: the left hand's keys (below the split) and the right hand's run (split up to the top), a line
 * at the split. With `captions` (the wizard): "LH" over the left hand's keys, and "RH" over the run with an arrow
 * both ways, since the run turns around at both ends.
 */
export function artRunHands(lhLo: number, split: number, top: number, captions = true): string {
  // zoomed to the hands: from the C at or below the left hand's lowest note to a white key just past the top
  const lo = lhLo - (((lhLo % 12) + 12) % 12), hi = isBlack(top + 2) ? top + 3 : top + 2;
  const { x, ww } = keyGeometry(lo, hi, ART_W);
  const y = captions ? 12 : 0;
  const keys = keysBody(lo, hi, (m) => (m >= lhLo && m < split ? 'lh' : m >= split && m <= top ? 'on' : 'dim'), { y, h: ART_H - y });
  const at = r1(x(split) - ww / 2); // the split is always a white key
  const line = `<line class="mark split" x1="${at}" y1="${y}" x2="${at}" y2="${ART_H}"/>`;
  if (!captions) return svg(keys + line);
  const a = r1(x(split) - ww / 2 + 1), b = r1(x(top) + ww / 2 - 1), mid = r1((a + b) / 2);
  const lhMid = r1((x(lhLo) - ww / 2 + at) / 2);
  const arrow = `<path class="brace" d="M${a} 6 H${r1(mid - 9)} M${r1(mid + 9)} 6 H${b} M${r1(a + 3)} 3.5 L${a} 6 L${r1(a + 3)} 8.5 M${r1(b - 3)} 3.5 L${b} 6 L${r1(b - 3)} 8.5"/>`;
  return svg(keys + line + arrow
    + `<text class="cap hand-cap lh" x="${lhMid}" y="9">LH</text><text class="cap hand-cap rh" x="${mid}" y="9">RH</text>`);
}

/** Hand span: the widest stretch, bottom to top note, with a bracket over it. */
export function artSpan(semis: number): string {
  const lo = 48, hi = 67; // C3..G4
  const { x } = keyGeometry(lo, hi, ART_W);
  const a = x(lo), b = x(lo + semis);
  return svg(
    keysBody(lo, hi, (m) => (m === lo || m === lo + semis ? 'rose' : m > lo && m < lo + semis ? 'on' : ''), { y: 12, h: 28 })
    + `<path class="brace" d="M${r1(a)} 10 V4 H${r1(b)} V10"/>`,
  );
}

/** Show targets: the chord's notes dotted, the suggested ones filled and labelled (Cmaj7 guide tones here), as the keyboard draws them. */
export function artTargets(comping: boolean): string {
  const lo = 48, hi = 71;
  const labels: Record<number, string> = comping ? { 52: '3', 55: '5', 59: '7', 62: '9' } : { 64: '3', 71: '7' };
  const { x } = keyGeometry(lo, hi, ART_W);
  const dots = [48, 52, 55, 59, 60, 64, 67, 71].filter((m) => !labels[m])
    .map((m) => `<circle class="tgt" cx="${r1(x(m))}" cy="${ART_H - 6}" r="2"/>`).join('');
  return svg(keysBody(lo, hi, (m) => (labels[m] ? 'rose' : ''), { labels }) + dots);
}

/** Suggest: three chords' voicings; the smoothest move looks one chord ahead, the plan several (dashed). */
export function artSuggest(mode: 'plan' | 'smoothest'): string {
  const cols = [14, 46, 78, 110];
  const ys = [[10, 18, 26], [12, 20, 28], [11, 19, 27], [13, 21, 29]];
  const dots = cols.flatMap((cx, i) => ys[i].map((y) => `<circle class="${i === 0 ? 'dot now' : 'dot'}" cx="${cx}" cy="${y}" r="3"/>`)).join('');
  const link = (i: number, cls: string) => ys[i].map((y, v) => `<line class="${cls}" x1="${cols[i] + 4}" y1="${y}" x2="${cols[i + 1] - 4}" y2="${ys[i + 1][v]}"/>`).join('');
  const lines = mode === 'smoothest' ? link(0, 'path') : link(0, 'path') + link(1, 'path ahead') + link(2, 'path ahead');
  return svg(lines + dots + `<text class="cap" x="${mode === 'smoothest' ? 30 : 62}" y="39">${mode === 'smoothest' ? 'next chord' : 'a few chords ahead'}</text>`);
}

/** Stop & go: the band plays, waits at the new chord (pause) until the voicing lands, then goes on. */
export function artStopGo(): string {
  const beats = [8, 20, 32, 44].map((x) => `<circle class="dot" cx="${x}" cy="16" r="3"/>`).join('');
  const after = [92, 104, 116].map((x) => `<circle class="dot" cx="${x}" cy="16" r="3"/>`).join('');
  return svg(
    `<line class="track-line" x1="0" y1="16" x2="${ART_W}" y2="16"/>` + beats + after
    + `<rect class="pause" x="58" y="8" width="4" height="16" rx="1"/><rect class="pause" x="66" y="8" width="4" height="16" rx="1"/>`
    + `<path class="brace" d="M54 30 H76"/><text class="cap" x="64" y="39">until you voice it</text>`,
  );
}

/** Walking bass: a note on every beat; off = the two-feel, two notes a bar. */
export function artWalking(on: boolean): string {
  const xs = on ? [12, 40, 68, 96] : [12, 68];
  const len = on ? 20 : 48;
  const ys = on ? [26, 22, 18, 14] : [24, 16];
  const notes = xs.map((x, i) => `<rect class="note" x="${x}" y="${ys[i]}" width="${len}" height="6" rx="3"/>`).join('');
  return svg(`<line class="track-line" x1="4" y1="34" x2="${ART_W - 4}" y2="34"/>` + notes + `<text class="cap" x="${ART_W / 2}" y="9">${on ? '4 to the bar' : '2 to the bar'}</text>`);
}

/** Feel: swing pairs (long-short) or even Brazilian eighths. */
export function artFeel(feel: string): string {
  const bars: string[] = [];
  for (let i = 0; i < 4; i++) {
    const x = 6 + i * 28;
    if (feel === 'swing') {
      bars.push(`<rect class="note" x="${x}" y="16" width="16" height="8" rx="3"/><rect class="note soft" x="${x + 18}" y="16" width="7" height="8" rx="3"/>`);
    } else {
      bars.push(`<rect class="note" x="${x}" y="16" width="11" height="8" rx="3"/><rect class="note soft" x="${x + 14}" y="16" width="11" height="8" rx="3"/>`);
    }
  }
  return svg(bars.join(''));
}

/** Lines: one note at a time, a melodic path. */
export function artLines(): string {
  const pts = [[10, 30], [28, 22], [46, 26], [64, 14], [82, 18], [100, 10], [114, 16]];
  return svg(`<polyline class="path" points="${pts.map((p) => p.join(',')).join(' ')}"/>` + pts.map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="3.5"/>`).join(''));
}

/** Invented solo: two phrases of uneven notes, high and low, a breath between them. */
export function artSolo(): string {
  const a = [[8, 26], [16, 20], [22, 22], [30, 12], [36, 16], [44, 10], [52, 18]];
  const b = [[70, 28], [76, 22], [84, 24], [90, 14], [100, 8], [112, 16]];
  const line = (pts: number[][]) => `<polyline class="path" points="${pts.map((p) => p.join(',')).join(' ')}"/>` + pts.map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="2.8"/>`).join('');
  return svg(line(a) + line(b));
}

/** Comping: stacked voicings, one per chord. */
export function artComping(): string {
  const stacks = [[30, 22, 14], [28, 20, 12, 6], [31, 23, 15], [29, 21, 13]];
  return svg(stacks.map((ys, i) => ys.map((y) => `<rect class="note" x="${10 + i * 28}" y="${y}" width="18" height="6" rx="2"/>`).join('')).join(''));
}

/** Lines · Runs: a run up the scale and back down, step by step. */
export function artRuns(): string {
  const ys = [32, 28, 24, 20, 16, 12, 8, 12, 16, 20, 24, 20, 16];
  const pts = ys.map((y, i) => [8 + i * 8.8, y]);
  return svg(`<polyline class="path" points="${pts.map((p) => p.join(',')).join(' ')}"/>` + pts.map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="2.6"/>`).join(''));
}

/** Hands together: a run climbing and falling over a voicing per chord. */
export function artTogether(): string {
  const pts = [[8, 18], [20, 14], [32, 10], [44, 6], [56, 10], [68, 14], [80, 18], [92, 14], [104, 10], [114, 6]];
  const stacks = [[34, 28], [33, 27], [34, 28], [32, 26]];
  return svg(`<polyline class="path" points="${pts.map((p) => p.join(',')).join(' ')}"/>`
    + pts.map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="2.6"/>`).join('')
    + stacks.map((ys, i) => ys.map((y) => `<rect class="note" x="${8 + i * 28}" y="${y}" width="18" height="5" rx="2"/>`).join('')).join(''));
}

/** A right hand seen from above, palm down (thumb on the left), in a 36×40 box; `mirror` makes it a left hand. */
export function hand(x: number, mirror: boolean, cls: string): string {
  const fingers = [[9, 8], [14.4, 4], [19.8, 5.5], [25.2, 10]] // index, middle, ring, pinky: x, top
    .map(([fx, top]) => `<rect x="${fx}" y="${top}" width="4.6" height="${22 - top}" rx="2.3"/>`).join('');
  const body = `<rect x="8.6" y="16" width="21.4" height="21" rx="6"/>${fingers}`
    + '<rect x="6" y="16" width="5.2" height="17" rx="2.6" transform="rotate(-32 8.6 32)"/>';
  const t = mirror ? `translate(${x + 36} 0) scale(-1 1)` : `translate(${x} 0)`;
  return `<g class="hand ${cls}" transform="${t}">${body}</g>`;
}

export const HANDS_W = 84;

/** Hands: the left hand lit with the right greyed out, or both lit. */
export function artHands(hands: 'left' | 'wide' | 'right'): string {
  return svg(hand(2, true, hands === 'right' ? 'off' : 'on') + hand(46, false, hands === 'left' ? 'off' : 'on'), HANDS_W, ART_H);
}

/**
 * A comping rhythm, bar by bar on an eighth-note grid: a short block for a stab, a long one for a held chord
 * (it rings to the next strike or the bar's end), with the beat numbers underneath.
 */
export function artRhythm(bars: readonly (readonly (0 | 1 | 2)[])[]): string {
  const cell = 16, gap = 8, barW = 8 * cell;
  const w = bars.length * barW + (bars.length - 1) * gap, h = 28;
  const out: string[] = [];
  bars.forEach((bar, b) => {
    const x0 = b * (barW + gap);
    out.push(`<rect class="track" x="${x0}" y="4" width="${barW}" height="12" rx="3"/>`);
    for (let k = 0; k < 8; k += 2) out.push(`<text class="cap" x="${r1(x0 + k * cell + cell / 2)}" y="${h - 1}">${k / 2 + 1}</text>`);
    bar.forEach((st, k) => {
      if (!st) return;
      let len = 1;
      if (st === 2) while (k + len < 8 && !bar[k + len]) len++;
      const x = x0 + k * cell + 1.5;
      out.push(`<rect class="note${st === 2 ? ' held' : ''}" x="${r1(x)}" y="5.5" width="${r1(len * cell - (st === 2 ? 3 : 5))}" height="9" rx="2.5"/>`);
    });
  });
  return svg(out.join(''), w, h);
}
