// "Why this voicing?": a chord's suggested voicing beside the smoothest one and the runners-up, each with what it
// costs, part by part, as the suggestion weighs it (core/voicings `explainVoicing`). Pure: builds markup.
import { spellIn, type Chord } from '../core/chords';
import { shapeForm, type AbForm, type Bend, type RuleException, type VoicingWhy, type WhyOption, type WhyParts } from '../core/voicings';
import { abBadge, noteLbl, pretty } from './format';
import { shapeKeys, voicedSymbol } from './shapes';

type Part = keyof WhyParts;

/** Rows shown before "Show more": the suggestion, the smoothest move, the next best. */
export const WHY_SHOWN = 3;

/** Each cost, in the order the bars stack them: a word on the bar's legend, its colour, and a hover line. */
export const WHY_PARTS: { id: Part; word: string; colour: string; tip: string }[] = [
  { id: 'move', word: 'Move', colour: '#6f8fd0', tip: 'Semitones the hand moves from the voicing before' },
  { id: 'top', word: 'Top', colour: '#5cc4d6', tip: 'The top note leaps more than a whole step' },
  { id: 'ahead', word: 'Ahead', colour: '#c48cec', tip: 'The cheapest way on through the next few changes, from here' },
  { id: 'register', word: 'Register', colour: '#7fbf7a', tip: 'Sits away from where this style lives on the piano' },
  { id: 'centre', word: 'Place', colour: '#7fbf7a', tip: 'A first voicing: how far from where this style lives, and how spread out' },
  { id: 'rough', word: 'Rough', colour: '#d9785f', tip: 'Half steps or minor 9ths inside the voicing' },
  { id: 'colour', word: 'Colour', colour: '#e0a630', tip: 'A less usual shape, or colours that suit the next chord less' },
  { id: 'bend', word: 'Break', colour: '#ff6fae', tip: 'Breaks a preference rule: your strictness allows it, at this price' },
];

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const num = (x: number) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));

/** The parts in which `o` costs more than `best`, biggest first ("Ahead +6"); and where it's cheaper. */
export function whyNot(o: WhyOption, best: WhyOption): { worse: [Part, number][]; better: [Part, number][] } {
  const d = WHY_PARTS.map(({ id }): [Part, number] => [id, o.parts[id] - best.parts[id]]);
  return {
    worse: d.filter(([, x]) => x > 0.25).sort((a, b) => b[1] - a[1]),
    better: d.filter(([, x]) => x < -0.25).sort((a, b) => a[1] - b[1]),
  };
}

const word = (p: Part) => WHY_PARTS.find((w) => w.id === p)!.word;

/** How the suggestion ranks, in a few words (the chip at the top). */
function modeChip(why: VoicingWhy, ahead: number): { text: string; tip: string } {
  if (why.mode === 'start') return { text: 'Fresh start', tip: 'Nothing to move from: the best-sounding voicing near where this style sits, compact; if the chord lasts one bar, how well it leads on counts too' };
  if (why.mode === 'smoothest') return { text: 'Smoothest', tip: 'Suggest: Smoothest. The least movement wins; how it sounds only breaks ties' };
  return { text: `Best · ${ahead} ahead`, tip: `Suggest: Best voicing. Movement plus sound, now and through the next ${ahead} changes: the lowest total wins` };
}

function exceptionChip(ex: RuleException | null): string {
  if (!ex) return '';
  const text = ex.kind === 'register' ? `Range +${ex.by}` : 'Muddy bottom';
  const tip = ex.kind === 'register'
    ? `No voicing keeping every rule fits your range here: it stretches ${ex.by} semitone${ex.by === 1 ? '' : 's'} at each end`
    : 'No voicing keeping every rule fits your range here: a muddy low interval is allowed';
  return `<span class="wy-chip warn" data-tip="${esc(tip)}">${text}</span>`;
}

export interface WhyCardInput {
  chord: Chord;
  why: VoicingWhy;
  /** The voicing before it (null at a start). */
  from: number[] | null;
  /** The same chord as the change before, held over: nothing was chosen. */
  held: boolean;
  /** The same chord as the change before, re-voiced: moved to another good voicing near it, for variety. */
  varied?: boolean;
  /** The chart shows what you played here, not the suggestion. */
  yours: boolean;
  /** How many changes the plan looks at. */
  ahead: number;
  form: (notes: number[]) => AbForm | null;
  triad: (notes: number[]) => { sym: string; degree: string; notes: number[] } | null;
  bends: (notes: number[]) => readonly Bend[];
  /** The card's heading after the chord's name (default: "why this voicing"). */
  head?: string;
  /** Rows to show at most. */
  max?: number;
  /** Show every row; else the first `WHY_SHOWN`, the rest behind "Show more". */
  all?: boolean;
}

/**
 * The card: what decided (mode, how many voicings keep the rules, any exception), then the suggestion, the smoothest
 * move and the runners-up, each on a keyboard with a bar of its costs and the parts where it loses to the suggestion.
 */
export function whyCard(o: WhyCardInput): { html: string; rows: number[][] } {
  const { chord, why, from } = o;
  const names = (v: number[]) => v.map((n) => noteLbl(spellIn(n, chord))).join(' ');
  const sym = (v: number[]) => {
    const s = voicedSymbol(v, chord);
    return s ? `<span class="wy-sym" data-tip="The chord these notes make over ${esc(chord.root.name)}">${esc(pretty(s))}</span>` : '';
  };
  let html = `<div class="ct-head"><b>${esc(pretty(chord.sym))}</b> · ${esc(o.head ?? 'why this voicing')}</div>`;
  if (o.held) {
    html += `<p class="wy-note">Same chord as the bar before: the voicing carries over${from ? ` (${names(from)})` : ''}.</p>`;
    return { html, rows: [] };
  }
  if (o.varied) {
    html += `<p class="wy-note">Same chord as the bar before${from ? ` (${names(from)})` : ''}: re-voiced, to another good voicing near it, so a chord held for bars keeps moving: up a step and back, down and back (another inversion, the other A/B form, the shape up or down the scale). Its last bar takes the one that leads best into the next chord. Holding it counts too.</p>`;
    return { html, rows: [] };
  }
  if (!why.options.length) {
    html += '<p class="wy-note">No voicing of this drill fits here.</p>';
    return { html, rows: [] };
  }
  const mode = modeChip(why, o.ahead);
  html += '<div class="wy-chips">'
    + `<span class="wy-chip" data-tip="${esc(mode.tip)}">${mode.text}</span>`
    + `<span class="wy-chip" data-tip="Voicings of this drill that keep its rules here, in your range: the suggestion is the best of them">${why.count} keep the rules</span>`
    + exceptionChip(why.exception)
    + (from ? `<span class="wy-chip from" data-tip="The voicing before it, which this one moves from">from ${esc(names(from))}</span>` : '')
    + '</div>';
  if (o.yours) html += '<p class="wy-note">The chart shows what you played here. The suggestion was:</p>';
  // the rows: the suggestion, the smoothest move, then the next best
  const max = o.max ?? 5;
  const pick = [0];
  if (why.smoothest > 0) pick.push(why.smoothest);
  for (let i = 1; pick.length < max && i < why.options.length; i++) if (!pick.includes(i)) pick.push(i);
  const rows = pick.map((i) => why.options[i]);
  const best = rows[0];
  const parts = WHY_PARTS.filter((p) => rows.some((r) => r.parts[p.id] > 0.05));
  const top = Math.max(1, ...rows.map((r) => parts.reduce((a, p) => a + r.parts[p.id], 0)));
  const W = 120;
  // the key to the bars' colours, before the bars
  html += '<div class="wy-legend">' + parts.map((p) => `<span data-tip="${esc(p.tip)}"><i style="background:${p.colour}"></i>${p.word}</span>`).join('') + '</div>';
  html += rows.map((r, j) => {
    if (j >= WHY_SHOWN && !o.all) return '';
    const i = pick[j];
    const tags = [
      i === 0 ? '<span class="wy-tag best">Suggested</span>' : '',
      i === why.smoothest ? '<span class="wy-tag smooth" data-tip="Moves the least from the voicing before">Smoothest</span>' : '',
      r.shape && !shapeForm(r.shape) ? `<span class="wy-tag">${esc(pretty(r.shape))}</span>` : '', // an A/B shape's name is its badge
      o.form(r.v) ? abBadge(o.form(r.v)) : '',
      r.bent ? '<span class="wy-tag bent" data-tip="Breaks a preference rule, as your strictness allows">breaks a rule</span>' : '',
    ].join('');
    const kbd = shapeKeys(r.v, chord, false, o.triad(r.v), null, undefined, undefined, o.bends(r.v)) /* its own keys only, the names give the register: one span for all ran to three octaves */.html;
    const total = parts.reduce((a, p) => a + r.parts[p.id], 0);
    const bar = parts.map((p) => {
      const x = r.parts[p.id];
      return x > 0.05 ? `<i style="width:${(W * x) / top}px;background:${p.colour}" data-tip="${p.word}: ${num(x)}. ${esc(p.tip)}"></i>` : '';
    }).join('');
    const moved = why.mode === 'start' ? '' : `<span class="wy-moved" data-tip="Semitones moved from the voicing before">${num(r.moved)} st</span>`;
    let verdict = '';
    if (i > 0) {
      const { worse, better } = whyNot(r, best);
      const loses = worse.slice(0, 2).map(([p, x]) => `${word(p)} +${num(x)}`).join(', ');
      const wins = better.slice(0, 1).map(([p, x]) => `saves ${num(-x)} on ${word(p)}`).join('');
      verdict = why.mode === 'smoothest' && i !== why.smoothest && r.moved + r.parts.bend > best.moved + best.parts.bend
        ? `moves ${num(r.moved + r.parts.bend - best.moved - best.parts.bend)} more`
        : (wins ? `${wins}, but ` : '') + (loses ? `costs ${loses}` : 'a tie, ranked lower');
    }
    return `<div class="wy-row${i === 0 ? ' on' : ''}" data-row="${j}">`
      + `<div class="wy-kbd shape">${kbd}</div>`
      + `<div class="wy-body"><div class="wy-head">${tags}</div>`
      + `<div class="wy-notes">${sym(r.v)}${esc(names(r.v))} ${moved}</div>`
      + `<div class="wy-bar"><span class="wy-stack">${bar}</span><b data-tip="${why.mode === 'smoothest' ? 'Total cost' : 'Total cost: the suggestion has the lowest'}">${num(total)}</b></div>`
      + (verdict ? `<div class="wy-why">${esc(verdict)}</div>` : '')
      + `</div><button type="button" class="wy-play" data-play="${j}" title="Hear it">▶</button></div>`;
  }).join('');
  const more = rows.length - WHY_SHOWN;
  if (more > 0) html += `<button type="button" class="wy-more" data-more aria-expanded="${!!o.all}">${o.all ? 'Show fewer' : `Show ${more} more`}<i aria-hidden="true">${o.all ? '▴' : '▾'}</i></button>`;
  if (why.mode === 'smoothest') html += '<p class="wy-note">Ranked by movement (breaks count as movement); the rest only breaks ties.</p>';
  return { html, rows: rows.map((r) => r.v) };
}
