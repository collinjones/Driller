// A stitched solo's pieces and joins in words: the ribbon's labels and the card under each bar (where the piece is
// from, how its bar joins the one before, and why the search liked that join). Pure: no DOM.
import type { Chart } from '../core/chart';
import { describe, spellIn } from '../core/chords';
import { simpleName } from '../core/notes';
import type { FitMove, Join, Piece, TargetBar } from '../core/stitch';
import { fn } from './soloMessages';
import { noteLbl, pretty } from './format';

const ERA_NAMES: Record<string, string> = {
  BEBOP: 'Bebop', HARDBOP: 'Hard bop', POSTBOP: 'Post-bop', COOL: 'Cool', SWING: 'Swing', TRADITIONAL: 'Traditional', FUSION: 'Fusion', FREE: 'Free',
};
/** A WJD style as the player reads it: "Hard bop". */
export const eraName = (e: string): string => ERA_NAMES[e] ?? e.charAt(0) + e.slice(1).toLowerCase();

const INTERVALS = ['the same note', 'a half step', 'a whole step', 'a minor 3rd', 'a major 3rd', 'a 4th', 'a tritone', 'a 5th',
  'a minor 6th', 'a major 6th', 'a minor 7th', 'a major 7th', 'an octave'];

/** An interval in words: "a half step", "a 5th", "an octave and a 3rd" (above 12: a compound one, roughly). */
export function intervalWords(semis: number): string {
  const n = Math.abs(semis);
  if (n <= 12) return INTERVALS[n];
  // past an octave (a bar can be moved two or more): the octaves, then what's left
  const oct = Math.floor(n / 12), rest = n % 12;
  const octs = oct === 1 ? 'an octave' : `${oct} octaves`;
  return rest === 0 ? octs : `${octs} and ${INTERVALS[rest]}`;
}

/** A source bar: WJD counts a pickup as bar 0. */
const srcBar = (b: number) => (b <= 0 ? 'the pickup' : `bar ${b}`);
const srcBars = (p: Piece) => (p.src[0] === p.src[1] ? srcBar(p.src[0]) : `${p.src[0] <= 0 ? 'the pickup' : 'bars ' + p.src[0]}–${p.src[1]}`);

/** The ribbon's label where a piece starts: "Charlie Parker · Donna Lee" (a rest: none). */
export const pieceLabel = (p: Piece): string => (p.rest ? '' : (p.phrase ?? 1) > 1 ? `Phrase ${p.phrase}` : `${p.performer} · ${p.title}`);

/** The card's heading: "Charlie Parker – Donna Lee, bars 18–20". */
export const pieceHead = (p: Piece): string => (p.rest ? 'A bar of rest' : `${p.performer} – ${p.title}, ${p.phrase ? `phrase ${p.phrase}, ` : ''}${srcBars(p)}`);

/** Where the piece is from, beyond the heading: its era and the key it was moved from. */
export function pieceWords(p: Piece): string {
  if (p.rest) return `From ${p.performer}'s ${p.title}.`;
  const moved = p.tr === 0 ? "in the player's own key" : `moved ${p.tr > 0 ? 'up' : 'down'} ${intervalWords(p.tr)} from the player's key`;
  const FAM: Record<string, string> = { M: 'maj7', m: 'm7', '7': '7', s: '7sus', h: 'm7♭5', o: '°7', '+': '+7' };
  const over = p.over ? ` ${p.performer.split(' ').pop()} played it over ${noteLbl(simpleName(p.over.root))}${FAM[p.over.fam]}: the same notes as here.` : '';
  const cut = p.cut ? ` Its first ${p.cut[0]} beat${p.cut[0] > 1 ? 's' : ''} of ${p.cut[1]}: no ${p.cut[0]}-beat bar fitted better.` : '';
  return `${eraName(p.style)}, ${moved}.${over}${cut}`;
}

/**
 * How cell `t` of the solo joins the cell before it, in a line or a few. `cells`: the solo's cells, all choruses (a
 * cell per bar of up to 4 beats; longer bars have two or three).
 */
export function joinWords(j: Join, t: number, cells: readonly TargetBar[], chart: Chart, piece: Piece): string[] {
  const nBars = chart.bars.length, total = cells.length;
  const out: string[] = [];
  /** Cell k as the chart names it: "bar 3", "chorus 2, bar 1", and in a bar of two or three cells "bar 3, beat 4". */
  const barName = (k: number) => {
    const b = cells[k].bar, first = cells.findIndex((x) => x.bar === b);
    const where = b >= nBars ? `chorus ${Math.floor(b / nBars) + 1}, bar ${(b % nBars) + 1}` : `bar ${b + 1}`;
    return cells[first + 1]?.bar === b ? `${where}, beat ${cells[k].start - cells[first].start + 1}` : where;
  };
  switch (j.kind) {
    case 'start': out.push('The solo starts here.'); break;
    case 'continues': out.push(`Continues the source as played: ${srcBar(piece.src[0] + (t - piece.first))} follows ${srcBar(piece.src[0] + (t - piece.first) - 1)}.`); break;
    case 'rest': out.push(`A bar of rest after ${barName(t - 1)}.`); break;
    case 'breath': out.push(`A new phrase from a new source, after a rest: an easy join.`); break;
    case 'splice': {
      const T = chart.totalBeats;
      const at = j.at ?? t * 4;
      const c = chart.segAt(at % T).chord;
      const step = j.to! - j.from!;
      const to = noteLbl(spellIn(j.to!, c)), from = noteLbl(spellIn(j.from!, chart.segAt(Math.max(0, at - 0.5) % T).chord));
      const way = step === 0 ? `stays on ${to}` : `goes from ${from} ${step > 0 ? 'up' : 'down'} ${intervalWords(step)} to ${to}`;
      out.push(`Spliced mid-phrase: the line ${way}, the ${fn(describe(j.to!, c).label)} of ${pretty(c.sym)}.`);
      if (Math.abs(step) <= 2) out.push('Smooth: a step or less across the join.');
      else if (Math.abs(step) > 4) out.push('A leap across the join: the search allows it at a price.');
      if (j.lick && j.lick.players >= 2) out.push(`A ${j.lick.notes}-note lick runs across the join: ${j.lick.players} players in the database use it.`);
      break;
    }
  }
  if (j.kind !== 'continues' && j.sameNext && t + 1 < total) {
    out.push(`Its source went on to the same next chord as here (${pretty(chart.segAt(cells[t + 1].start % chart.totalBeats).sym)}), so it leads where this bar goes.`);
  }
  return out;
}

/**
 * The notes of a cell moved to fit the chord scale, in a line: "Moved to fit G7alt (Altered): D → D♯, B → C."
 * `scaleName(segment)`: the scale in use on a chart segment. Several chords: each its own. Pure.
 */
/** A note moved to fit the scale, on the score: what it was played as. `beat`: chart-local. Pure. */
export function movedWords(from: number, to: number, beat: number, chart: Chart, scaleName: (seg: number) => string): string {
  const seg = chart.segAt(beat), c = seg.chord;
  const name = (p: number) => noteLbl(spellIn(p, c)).replace(/-?\d+$/, '');
  return `Played as ${name(from)}; moved to ${name(to)} to fit ${pretty(seg.sym)} (${scaleName(seg.index)}).`;
}

export function fitWords(moves: readonly FitMove[], chart: Chart, scaleName: (seg: number) => string): string {
  if (!moves.length) return '';
  const T = chart.totalBeats;
  const by = new Map<number, string[]>();
  for (const m of moves) {
    const seg = chart.segAt(m.at % T), c = seg.chord;
    const list = by.get(seg.index) ?? [];
    const name = (p: number) => noteLbl(spellIn(p, c)).replace(/-?\d+$/, '');
    list.push(`${name(m.from)} → ${name(m.to)}`);
    by.set(seg.index, list);
  }
  return [...by].map(([i, l]) => `Moved to fit ${pretty(chart.segments[i].sym)} (${scaleName(i)}): ${l.join(', ')}.`).join('\n');
}
