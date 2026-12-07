// The comping session report: a chart of hand movement at every chord change, and a voice-leading
// detail for one change (mini keyboards: what you played vs the smoothest voicing). Pure: builds markup.
import { describe, spellIn, type Chord } from '../core/chords';
import { triadKeys, type AbForm, type Range } from '../core/voicings';
import type { VoicingEvent, VoiceMove } from '../core/voicingGrader';
import { abBadge, noteLbl, pretty } from './format';

/**
 * Chart colours, validated (dataviz validate_palette.js, dark, on the card surface #191d23):
 * base = the movement the smoothest voicing needed, extra = what you moved on top of that.
 */
export const REPORT_COLORS = { base: '#6f8fd0', extra: '#c98a35' };

type Played = Extract<VoicingEvent, { kind: 'voicing' }>;
const isPlayed = (e: VoicingEvent): e is Played => e.kind === 'voicing';
/** Semitones moved beyond the smoothest; re-voicing a held chord is never extra. */
const extraOf = (e: VoicingEvent) => (isPlayed(e) && e.move && !e.move.sameChord ? e.move.moved - e.move.best : 0);
const revoiced = (e: VoicingEvent) => isPlayed(e) && !!e.move?.sameChord && e.move.moved > 0;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The change to show first: the biggest extra move, else the last checked move, else the first change. */
export function defaultSelection(timeline: VoicingEvent[]): number {
  let pick = -1;
  timeline.forEach((e, i) => { if (extraOf(e) > 0 && (pick < 0 || extraOf(e) > extraOf(timeline[pick]))) pick = i; });
  if (pick >= 0) return pick;
  for (let i = timeline.length - 1; i >= 0; i--) { const e = timeline[i]; if (isPlayed(e) && e.move && !e.move.sameChord) return i; }
  return 0;
}

/** A round axis maximum and tick step for `max` semitones. */
export function axis(max: number): { top: number; step: number } {
  const step = max <= 8 ? 2 : max <= 20 ? 5 : 10;
  return { top: Math.max(step * 2, Math.ceil(max / step) * step), step };
}

const M = { l: 26, r: 6, t: 10, b: 24 };
const PLOT_H = 120;
export const MIN_SLOT = 10;

/** Legend entries for the marks that actually appear in this session. */
export function chartLegend(timeline: VoicingEvent[]): string {
  const items: string[] = [`<span><i class="sw" style="background:${REPORT_COLORS.base}"></i>smoothest possible move</span>`];
  if (timeline.some((e) => extraOf(e) > 0 && isPlayed(e) && !e.move!.planned)) items.push(`<span><i class="sw" style="background:${REPORT_COLORS.extra}"></i>extra you moved</span>`);
  if (timeline.some((e) => extraOf(e) > 0 && isPlayed(e) && e.move!.planned)) items.push('<span><i class="sw hatch"></i>extra, planning ahead</span>');
  if (timeline.some((e) => isPlayed(e) && e.verdict === 'wrong')) items.push('<span><b class="g wrong">×</b>wrong notes</span>');
  if (timeline.some((e) => isPlayed(e) && e.verdict === 'range')) items.push('<span><b class="g range">▲</b>out of range</span>');
  if (timeline.some(revoiced)) items.push(`<span><i class="sw revoice"></i>re-voiced, same chord</span>`);
  if (timeline.some((e) => e.kind === 'voicingHeld')) items.push('<span><b class="g held">–</b>held</span>');
  if (timeline.some((e) => e.kind === 'voicingMissed')) items.push('<span><b class="g missed">○</b>missed</span>');
  return items.join('');
}

/** Bars of semitones moved at each change: blue up to the smoothest, amber for the extra. Each change is a focusable group. */
export function movementChart(timeline: VoicingEvent[], minWidth: number): string {
  const n = Math.max(timeline.length, 1);
  const width = Math.max(minWidth, M.l + M.r + n * MIN_SLOT);
  const plotW = width - M.l - M.r;
  const slot = plotW / n;
  const barW = Math.max(3, Math.min(22, slot * 0.6));
  const maxMoved = Math.max(0, ...timeline.map((e) => (isPlayed(e) && e.move ? e.move.moved : 0)));
  const { top, step } = axis(maxMoved);
  const base = M.t + PLOT_H;
  const y = (v: number) => base - (v / top) * PLOT_H;
  const out: string[] = [];
  out.push(`<svg class="mvchart" width="${width}" height="${M.t + PLOT_H + M.b}" viewBox="0 0 ${width} ${M.t + PLOT_H + M.b}" role="img" aria-label="Semitones moved at each chord change">`);
  out.push(`<defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="${REPORT_COLORS.extra}" opacity=".35"/><rect width="2" height="5" fill="${REPORT_COLORS.extra}"/></pattern></defs>`);
  for (let v = 0; v <= top; v += step) {
    out.push(`<line class="grid" x1="${M.l}" x2="${width - M.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${M.l - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`);
  }
  timeline.forEach((e, i) => {
    const x0 = M.l + i * slot;
    const cx = x0 + slot / 2;
    const bx = cx - barW / 2;
    const prev = timeline[i - 1];
    if (prev && prev.change.chorus !== e.change.chorus) out.push(`<line class="chorus" x1="${x0}" x2="${x0}" y1="${M.t}" y2="${base}"/>`);
    const g: string[] = [`<rect class="hit" x="${x0}" y="${M.t}" width="${slot}" height="${PLOT_H + M.b}"/>`];
    if (isPlayed(e) && e.move?.sameChord) {
      const { moved } = e.move;
      if (moved > 0) g.push(`<rect class="revoice" x="${bx + 0.75}" y="${y(moved)}" width="${barW - 1.5}" height="${base - y(moved)}" rx="2" fill="none" stroke="${REPORT_COLORS.base}" stroke-width="1.5"/>`);
      else g.push(`<text class="g held" x="${cx}" y="${base - 3}" text-anchor="middle">–</text>`);
    } else if (isPlayed(e) && e.move) {
      const { best, moved, planned } = e.move;
      if (best > 0) g.push(`<rect x="${bx}" y="${y(best)}" width="${barW}" height="${base - y(best)}" rx="2" fill="${REPORT_COLORS.base}"/>`);
      else g.push(`<rect x="${bx}" y="${base - 2}" width="${barW}" height="2" rx="1" fill="${REPORT_COLORS.base}"/>`); // all held: nothing to move
      if (moved > best) {
        const top0 = y(best) - (best > 0 ? 2 : 0); // 2px surface gap between segments
        g.push(`<rect x="${bx}" y="${y(moved)}" width="${barW}" height="${Math.max(2, top0 - y(moved))}" rx="2" fill="${planned ? 'url(#hatch)' : REPORT_COLORS.extra}"/>`);
      }
      if (e.verdict === 'range') g.push(`<text class="g range" x="${cx}" y="${y(moved) - 4}" text-anchor="middle">▲</text>`);
    } else if (isPlayed(e)) {
      if (e.verdict === 'wrong') g.push(`<text class="g wrong" x="${cx}" y="${base - 3}" text-anchor="middle">×</text>`);
      else if (e.verdict === 'range') g.push(`<text class="g range" x="${cx}" y="${base - 3}" text-anchor="middle">▲</text>`);
      else g.push(`<circle class="g start" cx="${cx}" cy="${base - 5}" r="2.5"/>`); // first voicing: nothing to move from
    } else if (e.kind === 'voicingHeld') {
      g.push(`<text class="g held" x="${cx}" y="${base - 3}" text-anchor="middle">–</text>`);
    } else {
      g.push(`<text class="g missed" x="${cx}" y="${base - 3}" text-anchor="middle">○</text>`);
    }
    // x labels: chord names when there's room, otherwise bar numbers every 4 bars
    const bar = e.change.seg.bar;
    const newBar = !prev || prev.change.seg.bar !== bar || prev.change.chorus !== e.change.chorus;
    if (slot >= 34) g.push(`<text class="xl" x="${cx}" y="${base + 14}" text-anchor="middle">${esc(pretty(e.change.chord.sym))}</text>`);
    else if (newBar && bar % 4 === 0) g.push(`<text class="xl" x="${x0}" y="${base + 14}">${bar + 1}</text>`);
    out.push(`<g class="mv" data-i="${i}" tabindex="0">${g.join('')}</g>`);
  });
  out.push(`<line class="axis" x1="${M.l}" x2="${width - M.r}" y1="${base}" y2="${base}"/></svg>`);
  return out.join('');
}

/** One line for the hover tooltip. */
export function tooltipText(e: VoicingEvent): string {
  const ab = isPlayed(e) && e.check.form ? ` ${abBadge(e.check.form)}` : '';
  const head = `<b>${esc(pretty(e.change.chord.sym))}</b> · bar ${e.change.seg.bar + 1}${e.change.chorus ? `, chorus ${e.change.chorus + 1}` : ''}${ab}`;
  if (e.kind === 'voicingHeld') return `${head}<br>held`;
  if (!isPlayed(e)) return `${head}<br>no voicing`;
  if (e.verdict === 'wrong') return `${head}<br>wrong notes`;
  if (!e.move) return `${head}<br>${e.verdict === 'range' ? 'out of range' : 'first voicing'}`;
  if (e.move.sameChord) return `${head}<br>${e.move.moved ? `re-voiced, moved ${e.move.moved}` : 'same voicing'}`;
  const { moved, best, planned } = e.move;
  const extra = moved - best;
  return `${head}<br>moved ${moved} · smoothest ${best}${extra > 0 ? ` · <b>+${extra}</b>${planned ? ' (planning ahead)' : ''}` : ''}`;
}

// ---------------------------------------------------------------- mini keyboards

const BLACK = new Set([1, 3, 6, 8, 10]);
const WW = 16; // white key width
const WH = 60;
const BW = 10;
const BH = 37;

/** A shared span for several voicings: at least two octaves, from a C or F to an E or B. */
export function keyboardSpan(voicings: number[][]): { lo: number; hi: number } {
  const all = voicings.flat();
  let lo = Math.min(...all) - 2;
  let hi = Math.max(...all) + 2;
  while (![0, 5].includes(lo % 12)) lo--;
  while (![4, 11].includes(hi % 12)) hi++;
  while (hi - lo < 23) { hi++; while (![4, 11].includes(hi % 12)) hi++; }
  return { lo, hi };
}

/**
 * A small keyboard: `on` keys filled (in `cls` colours), a dot on each key of `from` (where the hand came from).
 * `labels` prints a short label under a key (a chord function); `bad` keys are filled red (wrong notes).
 */
export function miniKeyboard(on: number[], from: number[], span: { lo: number; hi: number }, cls: 'you' | 'best', opts: { labels?: Record<number, string>; bad?: number[]; range?: { lo: number; hi: number }; group?: { notes: number[]; text: string }; left?: number[] } = {}): string {
  const { labels = {}, bad = [], range, group, left = [] } = opts;
  const xs = new Map<number, number>(); // each key's centre, for the bracket
  const outside = (m: number) => !!range && (m < range.lo || m > range.hi);
  const fill = (m: number) => (bad.includes(m) ? ' bad' : on.includes(m) ? ' on' + (left.includes(m) ? ' lh' : '') : '') + (outside(m) ? ' out' : '');
  const whites: number[] = [];
  for (let m = span.lo; m <= span.hi; m++) if (!BLACK.has(m % 12)) whites.push(m);
  const w = whites.length * WW + 1;
  const keys: string[] = [];
  const dots: string[] = [];
  const labs: { x: number; text: string }[] = [];
  const dot = (cx: number, cy: number) => dots.push(`<circle class="from" cx="${cx}" cy="${cy}" r="3.2"/>`);
  whites.forEach((m, i) => {
    const x = i * WW + 0.5;
    keys.push(`<rect class="w${fill(m)}" x="${x}" y="0.5" width="${WW}" height="${WH}" rx="2"/>`);
    if (m % 12 === 0) keys.push(`<text class="lab" x="${x + WW / 2}" y="${WH - 3}" text-anchor="middle">C${m / 12 - 1}</text>`);
    xs.set(m, x + WW / 2);
    if (labels[m]) labs.push({ x: x + WW / 2, text: labels[m] });
    if (from.includes(m)) dot(x + WW / 2, WH - 16);
  });
  for (let m = span.lo; m <= span.hi; m++) {
    if (!BLACK.has(m % 12)) continue;
    const x = (whites.indexOf(m - 1) + 1) * WW + 0.5 - BW / 2;
    keys.push(`<rect class="b${fill(m)}" x="${x}" y="0.5" width="${BW}" height="${BH}" rx="1.5"/>`);
    xs.set(m, x + BW / 2);
    if (labels[m]) labs.push({ x: x + BW / 2, text: labels[m] });
    if (from.includes(m)) dot(x + BW / 2, BH - 7);
  }
  // labels under the keys; one too close to the one before it drops to a second row
  labs.sort((a, b) => a.x - b.x);
  let lastX = -Infinity, lastRow = 1, rows = 0;
  const texts = labs.map((l) => {
    const row = l.x - lastX < 6 + 3.2 * l.text.length && lastRow === 0 ? 1 : 0;
    lastX = l.x; lastRow = row; rows = Math.max(rows, row + 1);
    return `<text class="fn" x="${l.x}" y="${WH + 12 + 11 * row}" text-anchor="middle">${l.text}</text>`;
  });
  // a bracket over some keys, named (an upper structure's triad): a band above the keyboard
  const gx = (group?.notes ?? []).map((m) => xs.get(m)).filter((x): x is number => x !== undefined);
  const top = gx.length ? 16 : 0;
  const bracket = gx.length ? (() => {
    const a = Math.min(...gx) - 4, b = Math.max(...gx) + 4;
    return `<g class="grp"><path d="M${a} ${top - 1}V${top - 5}H${b}V${top - 1}"/><text x="${(a + b) / 2}" y="${top - 7}" text-anchor="middle">${group!.text}</text></g>`;
  })() : '';
  const h = top + WH + 1 + (rows ? 4 + 11 * rows : 0); // a row (or two) under the keys for the functions
  const body = `${keys.join('')}${dots.join('')}${texts.join('')}`;
  return `<svg class="minikbd ${cls}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bracket}${top ? `<g transform="translate(0 ${top})">${body}</g>` : body}</svg>`;
}

/** One chip per voice, bottom to top: "F3→E3 −1", or "A3 held". */
export function voiceChips(prev: number[], next: number[], prevChord: Chord, chord: Chord): string {
  const a = [...prev].sort((x, y) => x - y);
  const b = [...next].sort((x, y) => x - y);
  return b.map((n, i) => {
    const d = n - a[i];
    const to = noteLbl(spellIn(n, chord));
    if (d === 0) return `<span class="chip held">${to} held</span>`;
    const size = Math.abs(d) <= 2 ? 'step' : 'leap';
    return `<span class="chip ${size}">${noteLbl(spellIn(a[i], prevChord))}→${to} <b>${d > 0 ? '+' : '−'}${Math.abs(d)}</b></span>`;
  }).join('');
}

/** The detail for one change. `message` is the feedback text shown when there's no move to compare. */
export function changeDetail(e: VoicingEvent, message: { main?: string; sub?: string }, form?: (notes: number[]) => AbForm | null): string {
  const ab = (notes: number[]) => { const f = form?.(notes); return f ? ` ${abBadge(f)}` : ''; };
  const c = e.change.chord;
  const where = `bar ${e.change.seg.bar + 1}${e.change.chorus ? `, chorus ${e.change.chorus + 1}` : ''}`;
  if (e.kind === 'voicingHeld') {
    return `<div class="rd-head"><b>${esc(pretty(c.sym))}</b> · ${where}</div>` +
      `<div class="rd-kbds"><figure><figcaption>Held${ab(e.notes)}</figcaption>${miniKeyboard(e.notes, [], keyboardSpan([e.notes]), 'you')}</figure></div>` +
      '<p class="rd-note">Same chord as the bar before: you held your voicing through it.</p>';
  }
  if (!isPlayed(e)) return `<div class="rd-head"><b>${esc(pretty(c.sym))}</b> · ${where}</div><p class="rd-note">No voicing was played on this change.</p>`;
  const m: VoiceMove | null = e.move;
  if (!m) {
    const span = keyboardSpan([e.notes]);
    return `<div class="rd-head"><b>${esc(pretty(c.sym))}</b> · ${where}</div>` +
      `<div class="rd-kbds"><figure><figcaption>You played${e.check.form ? ` ${abBadge(e.check.form)}` : ''}</figcaption>${miniKeyboard(e.notes, [], span, 'you')}</figure></div>` +
      `<p class="rd-note">${message.main ?? ''}${message.sub ? ` <span>${message.sub}</span>` : ''}</p>`;
  }
  if (m.sameChord) {
    const sp = keyboardSpan([m.prev, e.notes]);
    return `<div class="rd-head"><b>${esc(pretty(c.sym))}</b> · ${where} <span class="from">same chord</span><span class="badge ok">${m.moved ? 're-voiced' : 'same voicing'}</span></div>` +
      `<div class="rd-kbds"><figure><figcaption>You played${e.check.form ? ` ${abBadge(e.check.form)}` : ''} <span>${m.moved} semitone${m.moved === 1 ? '' : 's'}</span></figcaption>` +
      `${miniKeyboard(e.notes, m.prev, sp, 'you')}<div class="chips">${voiceChips(m.prev, e.notes, m.prevChord, c)}</div></figure></div>` +
      '<p class="rd-key"><i class="from-dot"></i> your voicing in the bar before. Re-voicing a held chord is always fine.</p>';
  }
  const extra = m.moved - m.best;
  const span = keyboardSpan([m.prev, e.notes, m.bestVoicing]);
  const badge = extra > 0 ? `<span class="badge${m.planned ? ' planned' : ''}">+${extra}${m.planned ? ' · planning ahead' : ''}</span>` : '<span class="badge ok">smoothest</span>';
  const fig = (title: string, notes: number[], cls: 'you' | 'best', moved: number, f: AbForm | null | undefined) =>
    `<figure><figcaption>${title}${f ? ` ${abBadge(f)}` : ''} <span>${moved} semitone${moved === 1 ? '' : 's'}</span></figcaption>` +
    `${miniKeyboard(notes, m.prev, span, cls)}<div class="chips">${voiceChips(m.prev, notes, m.prevChord, c)}</div></figure>`;
  const same = m.bestVoicing.join() === e.notes.join();
  return `<div class="rd-head"><b>${esc(pretty(c.sym))}</b> · ${where} <span class="from">from ${esc(pretty(m.prevChord.sym))}</span>${badge}</div>` +
    `<div class="rd-kbds">${fig('You played', e.notes, 'you', m.moved, e.check.form)}${same ? '' : fig('Smoothest', m.bestVoicing, 'best', m.best, form?.(m.bestVoicing))}</div>` +
    `<p class="rd-key"><i class="from-dot"></i> where your hand came from</p>`;
}

/**
 * The live picture of one voicing, under the feedback text: the keys you played labelled with their function
 * (wrong notes red), dots where your hand came from, and one chip per voice adding up to the total move.
 * The keyboard covers the drill's range (and anything played outside it), so it stays put from chord to chord.
 */
export function liveVoicingFigure(e: VoicingEvent, range: Range): string {
  if (!isPlayed(e)) return '';
  const c = e.change.chord;
  const m = e.move;
  const prev = m ? m.prev : [];
  const span = keyboardSpan([[range.lo, range.hi], e.notes, prev]);
  const labels: Record<number, string> = {};
  for (const n of e.notes) labels[n] = fnLabel(describe(n, c).label);
  const kbd = miniKeyboard(e.notes, prev, span, 'you', { labels, bad: e.check.wrong, group: triadGroup(triadKeys(e.notes, e.check.shape, c)) });
  if (!m || prev.length !== e.notes.length) return `<div class="lv-fig">${kbd}</div>`;
  const total = `<span class="chip total">= ${m.moved} in total${m.sameChord ? '' : m.moved <= m.best ? ' · smoothest' : ` · smoothest ${m.best}`}</span>`;
  return `<div class="lv-fig">${kbd}<div class="chips">${voiceChips(prev, e.notes, m.prevChord, c)}${total}</div></div>`;
}

type Triad = { sym: string; degree: string; notes: number[] };
/** An upper structure's triad as a keyboard's bracket: "A (II)" over A C♯ E. */
export const triadGroup = (t: Triad | null): { notes: number[]; text: string } | undefined =>
  t ? { notes: t.notes, text: `${pretty(t.sym)} (${pretty(t.degree)})` } : undefined;

/** A function label short enough for a key: "♭7", "Δ7". */
export const fnLabel = (label: string) => (label === 'maj7' ? 'Δ7' : pretty(label));

/**
 * The chart's hover card for one change: what you last played there (if anything), and the suggested voicing,
 * leading from `from` (the voicing of the change before: yours if you played it). Keys carry their function.
 */
export function changeTip(o: { chord: Chord; bar: number; played?: VoicingEvent; suggested: number[]; from: number[]; held: boolean; triad?: (notes: number[]) => Triad | null; form?: (notes: number[]) => AbForm | null }): string {
  const { chord, played, suggested, from } = o;
  const mine = played && played.kind !== 'voicingMissed' ? played.notes : [];
  const shown = [mine, suggested, from].filter((v) => v.length);
  const span = keyboardSpan(shown.length ? shown : [[48, 60]]);
  const kbd = (notes: number[], cls: 'you' | 'best', bad: number[] = []) => {
    const labels: Record<number, string> = {};
    for (const n of notes) labels[n] = fnLabel(describe(n, chord).label);
    return miniKeyboard(notes, from, span, cls, { labels, bad, group: triadGroup(o.triad?.(notes) ?? null) });
  };
  const names = (notes: number[]) => notes.map((n) => noteLbl(spellIn(n, chord))).join(' ');
  const ab = (notes: number[]) => { const f = o.form?.(notes); return f ? ` ${abBadge(f)}` : ''; };
  let html = `<div class="ct-head"><b>${esc(pretty(chord.sym))}</b> · bar ${o.bar + 1}</div>`;
  if (played) {
    const verdict = (tooltipText(played).split('<br>')[1] ?? '') + ab(mine);
    const chorus = played.change.chorus ? ` <span>chorus ${played.change.chorus + 1}</span>` : '';
    html += mine.length
      ? `<figure><figcaption>You played${chorus} · ${verdict}</figcaption>${kbd(mine, 'you', played.kind === 'voicing' ? played.check.wrong : [])}<div class="ct-notes">${names(mine)}</div></figure>`
      : `<p class="ct-none">You played nothing here${chorus}.</p>`;
  }
  if (suggested.length && suggested.join() !== mine.join()) {
    const cap = o.held ? 'Suggested: hold the voicing from the bar before' : from.length ? 'Suggested' : 'Suggested to start';
    html += `<figure><figcaption>${cap}${ab(suggested)}</figcaption>${kbd(suggested, 'best')}<div class="ct-notes">${names(suggested)}</div></figure>`;
  } else if (suggested.length) html += '<p class="ct-none">That was the suggested voicing.</p>';
  if (from.length) html += '<p class="rd-key"><i class="from-dot"></i> the voicing before it</p>';
  return html;
}
