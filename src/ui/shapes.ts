// The voicing shape drawn under each chord on the chart: a small keyboard with the suggested voicing's keys lit,
// its guide tones (3rd and 7th; 6th on 6 chords, 4th on sus) in their own colour.
// Each keyboard shows only the voicing's keys and a little either side; keys are the same size on every chord.
// Pure: builds markup.
import { describe, spellIn, type Chord } from '../core/chords';
import { abBadge, noteLbl, pretty } from './format';

const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlack = (m: number) => BLACK.has(((m % 12) + 12) % 12);

/**
 * The keys a voicing's keyboard shows: its notes and at most 2 semitones either side, ending on white keys (a black
 * key never sits next to another, so one semitone in from a black edge is white).
 */
export function shapeSpan(notes: number[]): { lo: number; hi: number } {
  if (!notes.length) return { lo: 60, hi: 64 };
  let lo = Math.min(...notes) - 2, hi = Math.max(...notes) + 2;
  if (isBlack(lo)) lo++;
  if (isBlack(hi)) hi--;
  return { lo, hi };
}

/** A guide tone of the chord: its 3rd or 7th (the 6th on a 6 chord, the 4th on a sus chord). */
export function isGuideTone(midi: number, chord: Chord): boolean {
  const role = describe(midi, chord).member?.role;
  return role === 'third' || role === 'seventh';
}

/** A white key's width and the keyboard's height, in px; black keys' size. */
const W = 11, H = 32, BW = 7, BH = 19;
/** The band above the keys for a triad's bracket and name, px. */
const TOP = 15;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The keyboard's markup, and a hover title naming the notes bottom to top. Empty notes: nothing to draw. */
/**
 * `triad`: an upper structure's triad in the voicing, bracketed over its keys with its name (A over A C♯ E on G7). `form`: a rootless voicing's A or B, badged at the top right.
 */
export function shapeKeys(notes: number[], chord: Chord, held = false, triad?: { sym: string; degree: string; notes: number[] } | null, form?: 'A' | 'B' | null): { html: string; title: string } {
  if (!notes.length) return { html: '', title: '' };
  const span = shapeSpan(notes);
  const on = new Set(notes);
  const cls = (m: number, base: 'w' | 'b') => !on.has(m) ? base : isGuideTone(m, chord) ? `${base} on g` : `${base} on`;
  const whites: number[] = [];
  for (let m = span.lo; m <= span.hi; m++) if (!isBlack(m)) whites.push(m);
  const x = new Map(whites.map((m, i) => [m, i * W]));
  let body = '';
  for (const m of whites) body += `<rect class="${cls(m, 'w')}" x="${x.get(m)}" y="0" width="${W}" height="${H}"/>`;
  for (let m = span.lo + 1; m < span.hi; m++) {
    if (isBlack(m)) body += `<rect class="${cls(m, 'b')}" x="${x.get(m - 1)! + W - BW / 2}" y="0" width="${BW}" height="${BH}"/>`;
  }
  // the triad's bracket: a band above the keys, over the triad's keys' centres
  const cx = (m: number) => isBlack(m) ? x.get(m - 1)! + W : x.get(m)! + W / 2;
  const tx = (triad?.notes ?? []).filter((m) => m >= span.lo && m <= span.hi).map(cx);
  const top = tx.length ? TOP : 0;
  const width = whites.length * W;
  let bracket = '';
  if (tx.length) {
    const a = Math.max(1, Math.min(...tx) - 3), b = Math.min(width - 1, Math.max(...tx) + 3);
    bracket = `<g class="grp"><path d="M${a} ${top - 1}V${top - 4}H${b}V${top - 1}"/><text x="${(a + b) / 2}" y="${top - 6}" text-anchor="middle">${esc(pretty(triad!.sym))}</text></g>`;
  }
  // a rootless voicing's form, A or B, as a badge at the keyboard's top right
  const html = abBadge(form) + `<svg viewBox="0 0 ${width} ${H + top}" width="${width}" height="${H + top}" aria-hidden="true">${bracket}<g transform="translate(0 ${top})">${body}</g></svg>`;
  const names = [...notes].sort((a, b) => a - b).map((n) => noteLbl(spellIn(n, chord))).join(' ');
  const tri = triad ? ` · ${pretty(triad.sym)} triad (${triad.degree}) on top: ${triad.notes.map((n) => noteLbl(spellIn(n, chord))).join(' ')}` : '';
  const ab = form ? ` · ${form} voicing (${form === 'A' ? '3rd' : '7th'} at the bottom)` : '';
  return { html, title: (held ? 'Held from the chord before: ' : 'Suggested voicing: ') + names + ab + tri };
}
