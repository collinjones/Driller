// Think, drawn: a chord's tag on the chart (the degree it starts on, then the shape: ♭3 F) and the card it opens, which
// shows the working. Pure markup from core/think.
import type { Chord } from '../core/chords';
import type { KeyRun, Think, ThinkNote, ThinkShape, WayIn, WaysIn } from '../core/think';
import { noteLbl, pretty } from './format';
import { miniKeyboard } from './report';

const deg = (label: string): string => (label === 'maj7' ? '7' : pretty(label));

const triad = (s: ThinkShape) => (s.notes.length === 3 ? ' <small class="tri">triad</small>' : '');
const from = (s: ThinkShape) => (s.label === 'R' ? 'from root' : `from ${deg(s.label)}`);

/** The ♯11 itself, in the triad that holds it (an altered chord's colour triad doesn't). */
const s11 = (s: ThinkShape): string | undefined => s.notes.find((n) => n.label === '#11')?.name;
/** What a colour triad brings, the chord's root aside: "♯9 ♭13". */
const brings = (s: ThinkShape): string => s.notes.filter((n) => n.label !== 'R').map((n) => deg(n.label)).reverse().join(' ');
const colourTag = (s: ThinkShape): string => {
  const n = s11(s);
  return n ? `+ ${noteLbl(n)} <small>the ♯11<span class="tri">, in ${pretty(s.sym)} triad</span></small>`
    : `${pretty(s.sym)}${triad(s)} <small>${from(s)}<span class="tri">, for colour (${brings(s)})</span></small>`;
};

/** Under a chord's name, two phrases: what to play and where it starts ("Cm triad from b3"), and the scale to play, from
 *  the shape's own root where that is a familiar one ("play C Dorian (= G nat. min)"), else its parent and the chord it is there. `named`: a scale with no parent is on the chart already (the Modes switch), so it isn't said twice.
 *  `run`: under a bracket, which names the scale once for all its chords: only the note to start on ("start on D"). */
export function thinkTag(t: Think, named: boolean, run?: KeyRun | null): { html: string; title: string } {
  const parent = noteLbl(t.scale.short);
  const home = run ? `<small>start on</small> ${noteLbl(t.shape.root)}` : t.scale.own ? (named ? '' : `<small>play</small> ${parent}`)
    : t.scale.also ? `<small>play</small> ${noteLbl(t.scale.also).replace('natural minor', 'nat. min')} <small>(= ${parent})</small>`
      : `<small>play</small> ${parent}${t.scale.root === t.shape.root ? '' : ` <small>(${t.scale.step} chord)</small>`}`; // from the triad's own note: nothing to add
  return {
    html: `<div class="th-shape">${pretty(t.shape.sym)}${triad(t.shape)} <small>${from(t.shape)}</small></div>`
      + (t.colour ? `<div class="th-colour">${colourTag(t.colour)}</div>` : '') + (home && `<div class="th-scale">${home}</div>`),
    title: 'Open the Think card: the notes, and the way into the next chord',
  };
}

/** Notes in a row, each over what it is on the chord. */
const cells = (notes: ThinkNote[], cls: (n: ThinkNote) => string = () => ''): string =>
  `<div class="th-cells">${notes.map((n) => `<span class="${cls(n)}"><b>${noteLbl(n.name)}</b><i>${deg(n.label)}</i></span>`).join('')}</div>`;

/** The shape from middle C up, in root position, its degrees over the chord under the keys. */
function keyboard(s: ThinkShape): string {
  let m = 59;
  const labels: Record<number, string> = {};
  const on = s.notes.map((n) => {
    do m++; while (m % 12 !== n.pc);
    labels[m] = deg(n.label);
    return m;
  });
  return miniKeyboard(on, [], { lo: 60, hi: Math.max(83, m) }, 'you', { labels });
}

/** A way in on the keys, numbered in the order they're played. */
export const wayKeyboard = (w: WayIn): string =>
  miniKeyboard(w.notes.map((n) => n.midi), [], { lo: 60, hi: 83 }, 'you', { labels: Object.fromEntries(w.notes.map((n, k) => [n.midi, String(k + 1)])) });

/** What's struck, and when (ms), to hear a way in: this chord held under it, the next one landing with its last note. */
export function heardWay(w: WayIn, c: Chord, next: Chord, tempo: number): { notes: number[]; at: number; ms: number }[] {
  const step = Math.max(150, Math.min(400, 30000 / tempo)), n = w.notes.length - 1;
  const shell = (x: Chord) => { const r = 40 + ((x.root.pc - 40) % 12 + 12) % 12; return [r, ...x.guidePcs.map((pc) => 52 + ((pc - 52) % 12 + 12) % 12)]; };
  const start = step * 2; // the chord first, to hear what it leaves
  return [
    { notes: shell(c), at: 0, ms: start + n * step - 20 },
    ...w.notes.slice(0, n).map((x, k) => ({ notes: [x.midi], at: start + k * step, ms: step - 15 })),
    { notes: [...shell(next), w.notes[n]!.midi], at: start + n * step, ms: 1300 },
  ];
}

/** The ways into the next chord: each a button to hear and see it; without `play` (the band's on) only to see. */
function waysHtml(w: WaysIn, next: Chord, play: boolean, piano: boolean): string {
  return `<section class="th-ways"><h5>Ways in</h5><h4>Land on ${noteLbl(w.target.name)}</h4><p>the ${deg(w.target.label)} of ${pretty(next.sym)}, on beat 1</p>`
    + (piano ? `<div class="th-way-kbd">${wayKeyboard(w.ways[0]!)}</div>` : '')
    + w.ways.map((x, k) => `<button type="button" class="th-way" data-way="${k}" aria-pressed="${k === 0}"><span>${play ? '▶ ' : ''}${x.notes.map((n, i) => (i === x.notes.length - 1 ? `<b>${noteLbl(n.name)}</b>` : noteLbl(n.name))).join(' ')}</span><small>${x.name}, ${x.from}</small></button>`).join('') + '</section>';
}

/**
 * Where to read more, and what each has to do with Think. Think is the player's own system (soloing-system.md) on standard
 * jazz theory, checked against Levine; the others are related, not its source, and the card says so.
 */
const READING: { title: string; by: string; url?: string; why: string }[] = [
  { title: 'The Jazz Piano Book', by: 'Mark Levine (Sher Music)', why: 'The book we checked against: think key, not chord, and the triad a whole step up for the ♯11.' },
  { title: 'Chord-Scale Theory', by: 'Open Music Theory', url: 'https://viva.pressbooks.pub/openmusictheory/chapter/chord-scale-theory/', why: 'Free chapter: chords and their parent scales, and what critics say.' },
  { title: 'Glossary of terms', by: 'Berklee', url: 'https://college.berklee.edu/academics/undergraduate/core-music-curriculum/glossary-terms', why: 'Free: what Berklee means by a chord scale.' },
  { title: 'Tension and Resolution', by: 'Ed Saindon, Berklee', url: 'https://www.berklee.edu/news/tension-and-resolution', why: 'Free article: building lines from tense notes and resolving them.' },
  { title: 'The Berklee Book of Jazz Harmony', by: 'Mulholland & Hojnacki', url: 'https://berkleepress.com/theory-ear-training/the-berklee-book-of-jazz-harmony/', why: 'Book: harmony as Berklee teaches it, with notes to avoid.' },
  { title: 'Lydian Chromatic Concept', by: 'George Russell', url: 'https://georgerussell.com/lydian-chromatic-concept', why: 'His official site. The dial borrows the idea of going from inside the key to outside it; its settings are ours.' },
];

function readingHtml(): string {
  return '<details class="th-read"><summary>Related reading</summary><p>Think is our own way of organising standard jazz theory. These cover the ideas near it.</p><ul>'
    + READING.map((r) => `<li>${r.url ? `<a href="${r.url}" target="_blank" rel="noopener">${r.title}</a>` : `<b>${r.title}</b>`} <span>${r.by.replace('&', '&amp;')}</span><p>${r.why}</p></li>`).join('') + '</ul></details>';
}

/** The card: the shape on the keys, the chord's scale with the shape's notes and the tense ones coloured, and the way into the next chord. */
export function thinkCard(t: Think, c: Chord, next: Chord | undefined, piano: boolean, run?: KeyRun | null, ways?: WaysIn, play = true): string {
  const shape = new Set(t.shape.notes.map((n) => n.pc)), colour = new Set(t.colour?.notes.map((n) => n.pc)), tense = new Set(t.mode.notes.filter((n) => n.tense).map((n) => n.pc));
  const cls = (n: ThinkNote) => [shape.has(n.pc) ? 'in' : '', colour.has(n.pc) ? 'colour' : '', t.colour && s11(t.colour) && n.label === '#11' ? 'star' : '', tense.has(n.pc) ? 'tense' : ''].join(' ').trim();
  const start = t.shape.label === 'R' ? 'from the root' : `from the ${deg(t.shape.label)}, ${t.shape.interval}`;
  const { also, own } = t.scale, root = noteLbl(t.mode.name);
  // the scale's notes from where it starts: the shape's root when it's named from there, else the chord's
  const at = run || also || t.scale.root === t.shape.root ? t.mode.notes.findIndex((n) => n.pc === t.shape.notes[0]!.pc) : 0;
  const notes = [...t.mode.notes.slice(at), ...t.mode.notes.slice(0, at)];
  const same = !own && t.mode.name !== t.scale.name ? `<p class="th-same">From the chord's root it's ${root}</p>` : '';
  const [scaleName, scaleWhy] = own ? [root, '']
    // under a bracket: the scale as it names it, then the note to start on and what it's called from there
    : run ? [noteLbl(run.label === t.scale.short ? t.scale.name : run.label), `start on ${noteLbl(t.shape.root)}, like the triad${also ? `. From there it's called ${noteLbl(also)}` : ''}`]
      : also ? [noteLbl(also), `from the ${deg(t.shape.label)}, like the triad. Same notes as ${noteLbl(t.scale.name)} (${pretty(c.sym)} is its ${t.scale.step} chord)`]
        : [noteLbl(t.scale.name), `${pretty(c.sym)} is its ${t.scale.step} chord`];
  return `<div class="th-card${ways ? ' two' : ''}"><div><section><h5>Aim for, in your lines</h5><h4>${pretty(t.shape.name)}</h4><p>${start}</p>${piano ? keyboard(t.shape) : cells(t.shape.notes)}</section>`
    + (t.colour ? `<section>${s11(t.colour) ? `<h5>Add the ♯11</h5><h4>${noteLbl(s11(t.colour)!)}</h4><p>on its own, or in the ${pretty(t.colour.name)}, from the ${deg(t.colour.label)}</p>`
      : `<h5>Or, for colour</h5><h4>${pretty(t.colour.name)}</h4><p>from the ${deg(t.colour.label)}: ${brings(t.colour)}. The one to voice over a shell, which has the 3rd</p>`}${piano ? keyboard(t.colour) : cells(t.colour.notes)}</section>` : '')
    + `<section><h5>Play this scale</h5><h4>${scaleName}</h4>${scaleWhy && `<p>${scaleWhy}</p>`}${cells(notes, cls)}`
    + `<p class="th-key"><span class="in">${pretty(t.shape.sym)}</span>${t.colour ? `<span class="colour">${pretty(t.colour.sym)} triad</span>` : ''}${tense.size ? '<span class="tense">pass through, don\'t land</span>' : ''}</p>${same}</section></div><div>`
    + (next && t.moves.length ? `<section><h5>Then, into ${pretty(next.sym)}</h5><div class="th-moves">${t.moves.map((m) =>
      `<span><b>${noteLbl(m.from.name)}</b> ${m.by === 0 ? 'stays' : `${m.by < 0 ? '↘' : '↗'} <b>${noteLbl(m.to.name)}</b>`} <i>${deg(m.to.label)}</i></span>`).join('')}</div></section>` : '')
    + (next && ways ? waysHtml(ways, next, play, piano) : '') + '</div></div>' + readingHtml();
}
