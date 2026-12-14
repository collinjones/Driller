// Lines · Licks' search: one box for everything. Every way the licks can be narrowed is a facet (a chord pattern, a
// player, a tune, an instrument, an era, a tempo, a length, where it lands, a word of vocabulary), each with the words
// it's found by. As the player types, the facets the words match are suggested; a query naming several things at once
// ("parker minor 251 enclosures fast") is read into all of them, whatever's left over searching players and tunes. Pure.
import { LANDINGS, LICK_CATEGORIES, type Landing, type LickFilter } from './lickBook';
import type { Word } from './stitch';
import type { WjdSolo } from './wjdSolos';

export type Facet =
  | { kind: 'cat'; value: string }
  | { kind: 'performer' | 'title' | 'instrument' | 'era'; value: string }
  | { kind: 'tempo' | 'bars'; value: number }
  | { kind: 'landing'; value: Landing }
  | { kind: 'word'; value: Word };
export type FacetKind = Facet['kind'];

/** How a facet's kind reads on its chip and in the suggestions. */
export const KIND_NAMES: Record<FacetKind, string> = {
  cat: 'Chords', performer: 'Player', title: 'Tune', instrument: 'Instrument', era: 'Era', tempo: 'Tempo', bars: 'Length',
  landing: 'Lands on', word: 'Has',
};

/** A facet, its label and the words it's found by (normalized: see `norm`). */
export interface SearchEntry { facet: Facet; label: string; words: string[] }

/** Lower case, accents off, ♭ ♯ ø ° spelled out, split into words of letters, digits and #. */
export function norm(t: string): string[] {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/♭/g, 'b').replace(/♯/g, '#').replace(/ø/g, ' half diminished ').replace(/°/g, ' diminished ').replace(/['’]/g, '')
    .split(/[^a-z0-9#]+/).filter(Boolean);
}

/** Words that say nothing about which licks: dropped from a query. */
const FILLER = new Set(['the', 'a', 'an', 'of', 'in', 'by', 'over', 'with', 'from', 'lick', 'licks', 'and', 'played', 'show', 'me', 'some', 'for']);

const LAND_WORDS: Record<Landing, string> = {
  R: 'lands on the root r 1 tonic', 3: 'lands on the 3 3rd third b3', 5: 'lands on the 5 5th fifth', 7: 'lands on the 7 7th seventh b7',
  9: 'lands on the 9 9th ninth b9 #9 tension', other: 'lands on another note other 11 13',
};
const TEMPO_WORDS = ['ballad slow', 'medium mid', 'up fast uptempo quick', 'burning very fast blazing'];
const BAR_WORDS = ['1 bar one short', '2 bars two', '3 bars three or more long'];

/**
 * Everything the box can find: the patterns, the words of vocabulary, where licks land, the tempo bands, lengths, eras,
 * instruments, and every player and tune in the solos given. `names` gives the words', eras' and instruments' names.
 */
export function searchIndex(solos: readonly WjdSolo[], names: {
  words: readonly (readonly [Word, string])[]; eras: readonly (readonly [string, string])[]; tempos: readonly string[];
  instrument(code: string): string;
}): SearchEntry[] {
  const out: SearchEntry[] = [];
  const add = (facet: Facet, label: string, ...words: string[]) => out.push({ facet, label, words: norm(words.join(' ')) });
  for (const c of LICK_CATEGORIES) add({ kind: 'cat', value: c.id }, c.name, c.name, c.shows, c.also ?? '', c.group);
  for (const [w, name] of names.words) add({ kind: 'word', value: w }, name, name, w);
  for (const l of LANDINGS) add({ kind: 'landing', value: l }, l === 'other' ? 'Other' : l === 'R' ? 'Root' : l, LAND_WORDS[l]);
  names.tempos.forEach((label, i) => add({ kind: 'tempo', value: i }, label, label, TEMPO_WORDS[i] ?? ''));
  [1, 2, 3].forEach((b, i) => add({ kind: 'bars', value: b }, b === 3 ? '3+ bars' : `${b} bar${b > 1 ? 's' : ''}`, BAR_WORDS[i]));
  for (const [id, name] of names.eras) add({ kind: 'era', value: id }, name, name, id);
  const seen = new Set<string>();
  for (const s of solos) {
    if (!seen.has('i:' + s.instrument)) { seen.add('i:' + s.instrument); add({ kind: 'instrument', value: s.instrument }, names.instrument(s.instrument), names.instrument(s.instrument), s.instrument); }
    if (!seen.has('p:' + s.performer)) { seen.add('p:' + s.performer); add({ kind: 'performer', value: s.performer }, s.performer, s.performer); }
    if (!seen.has('t:' + s.title)) { seen.add('t:' + s.title); add({ kind: 'title', value: s.title }, s.title, s.title); }
  }
  return out;
}

/** Which kinds come first among equally good matches: the patterns, then the vocabulary, then the rest. */
const KIND_RANK: Record<FacetKind, number> = { cat: 7, word: 6, landing: 5, tempo: 4, bars: 4, era: 4, instrument: 4, performer: 3, title: 2 };

/** How well the query's words match an entry: each must start one of its words (a whole word scores more); 0: no match. */
function score(q: readonly string[], e: SearchEntry): number {
  if (!q.length) return 0;
  let s = 0;
  for (const w of q) {
    let best = 0;
    for (const x of e.words) {
      if (x === w) { best = 3; break; }
      if (x.startsWith(w)) best = Math.max(best, w.length >= 2 || /\d/.test(w) ? 1 : 0.5);
    }
    if (!best) return 0;
    s += best;
  }
  // most of the entry's words named: "ii v i" is the ii-V-I before the ii-V that moves on
  return s + q.length / Math.max(q.length, e.words.length) + KIND_RANK[e.facet.kind] / 100;
}

export interface Suggestion { facet: Facet; label: string; count: number }

/**
 * The facets the query's words match, best first, those with nothing to show left out (a pattern always shows, with its
 * count). `count`: how many licks the facet would leave (the app's: the list as it is, with this added).
 */
export function suggest(index: readonly SearchEntry[], query: string, count: (f: Facet) => number, limit = 8): Suggestion[] {
  const q = norm(query).filter((w) => !FILLER.has(w));
  if (!q.length) return [];
  const scored: { e: SearchEntry; s: number; n: number }[] = [];
  for (const e of index) {
    const s = score(q, e);
    if (!s) continue;
    const n = count(e.facet);
    if (!n && e.facet.kind !== 'cat') continue;
    scored.push({ e, s, n });
  }
  scored.sort((a, b) => b.s - a.s || b.n - a.n || a.e.label.localeCompare(b.e.label));
  return scored.slice(0, limit).map(({ e, n }) => ({ facet: e.facet, label: e.label, count: n }));
}

/**
 * A query read into facets, left to right: at each word, the longest run of words that names a facet (the best of
 * those it names); a word that names nothing is left as text. One facet of each kind, but words of vocabulary add up.
 */
export function interpret(index: readonly SearchEntry[], query: string): { facets: Facet[]; rest: string } {
  const q = norm(query).filter((w) => !FILLER.has(w));
  const facets: Facet[] = [], rest: string[] = [];
  const have = (f: Facet) => facets.some((x) => x.kind === f.kind && (f.kind !== 'word' || x.value === f.value));
  for (let i = 0; i < q.length;) {
    let took = 0;
    for (let j = q.length; j > i && !took; j--) {
      const span = q.slice(i, j);
      let best: SearchEntry | null = null, bs = 0;
      for (const e of index) {
        if (have(e.facet)) continue;
        // a run of words must each be whole words of the entry, but the last may be a start ("parke", "enclos")
        const whole = span.slice(0, -1).every((w) => e.words.includes(w));
        if (!whole) continue;
        const s = score(span, e);
        if (s > bs) { bs = s; best = e; }
      }
      // a lone short word is too weak to stand for a facet unless it's whole ("up", "r" are; "pa" isn't)
      if (best && (span.length > 1 || span[0].length >= 3 || best.words.includes(span[0]))) { facets.push(best.facet); took = j - i; }
    }
    if (!took) { rest.push(q[i]); took = 1; }
    i += took;
  }
  return { facets, rest: rest.join(' ') };
}

/** The filter and pattern with a facet set (a word added to those it must have). */
export function applyFacet(f: LickFilter, cat: string, x: Facet): { filter: LickFilter; cat: string } {
  if (x.kind === 'cat') return { filter: f, cat: x.value };
  if (x.kind === 'word') return { filter: { ...f, words: [...new Set([...(f.words ?? []), x.value])] }, cat };
  return { filter: { ...f, [x.kind]: x.value }, cat };
}

/** The facets a filter and pattern hold, in the order their chips show ('' : every pattern, none). */
export function facetsOf(f: LickFilter, cat: string): Facet[] {
  const out: Facet[] = [];
  if (cat) out.push({ kind: 'cat', value: cat });
  if (f.performer) out.push({ kind: 'performer', value: f.performer });
  if (f.title) out.push({ kind: 'title', value: f.title });
  if (f.instrument) out.push({ kind: 'instrument', value: f.instrument });
  if (f.era) out.push({ kind: 'era', value: f.era });
  if (f.tempo !== undefined) out.push({ kind: 'tempo', value: f.tempo });
  if (f.bars) out.push({ kind: 'bars', value: f.bars });
  if (f.landing) out.push({ kind: 'landing', value: f.landing });
  for (const w of f.words ?? []) out.push({ kind: 'word', value: w });
  return out;
}

/** The filter without a facet (a pattern taken away: every pattern). */
export function dropFacet(f: LickFilter, cat: string, x: Facet): { filter: LickFilter; cat: string } {
  if (x.kind === 'cat') return { filter: f, cat: '' };
  const next: LickFilter = { ...f };
  if (x.kind === 'word') { next.words = (f.words ?? []).filter((w) => w !== x.value); if (!next.words.length) delete next.words; }
  else delete (next as Record<string, unknown>)[x.kind];
  return { filter: next, cat };
}
