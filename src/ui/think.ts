// Think, drawn: a chord's tag on the chart (the degree it starts on, then the shape: ♭3 F) and the card it opens, which
// shows the working. Pure markup from core/think.
import type { Chord } from '../core/chords';
import { DIALS, dialRows, scaleStart, type Dial } from '../core/think';
import type { KeyRun, OneBlues, ScaleStart, Think, ThinkNote, ThinkShape, Way, WayIn, WaysIn } from '../core/think';
import { noteLbl, pretty } from './format';
import { miniKeyboard } from './report';

const deg = (label: string): string => (label === 'maj7' ? '7' : pretty(label));

const triad = (s: ThinkShape) => (s.notes.length === 3 ? ' <small class="tri">triad</small>' : '');
const from = (s: ThinkShape) => (s.label === 'R' ? 'from root' : `from ${deg(s.label)}`);

/** The ♯11 itself, in the triad that holds it (an altered chord's colour triad doesn't). */
const s11 = (s: ThinkShape): string | undefined => s.notes.find((n) => n.label === '#11')?.name;
/** What a colour triad brings, the chord's root aside: "♯9 ♭13". */
const brings = (s: ThinkShape): string => s.notes.filter((n) => n.label !== 'R').map((n) => deg(n.label)).reverse().join(' ');
/** A shape's notes over the chord: "3 5 7". */
const degs = (s: ThinkShape): string => s.notes.map((n) => deg(n.label)).join(' ');
const colourTag = (s: ThinkShape): string => {
  const n = s11(s);
  return n ? `+ ${noteLbl(n)} <small>the ♯11<span class="tri">, in ${pretty(s.sym)} triad</span></small>`
    : `${pretty(s.sym)}${triad(s)} <small>${from(s)}<span class="tri">, for colour (${brings(s)})</span></small>`;
};

/** An interval by its number: 4th, 2nd, ♭3rd (on a phone 4, 2, ♭3). */
const nth = (label: string): string => `${pretty(label)}<span class="tri">${/2$/.test(label) ? 'nd' : /3$/.test(label) ? 'rd' : 'th'}</span>`;

/** A band's name where there's no room for all of it: "F maj", "D♭ mel". */
export const shortBand = (label: string): string => pretty(label.replace(/ major$/, ' maj').replace(/ nat\. min$/, ' min').replace(/ mel\. min$/, ' mel').replace(/ harm\. min$/, ' harm'));

/** On a band, how far its scale is from the one before: "♭2nd ↑". */
export const moveText = (w: Way): string => `${pretty(w.by)}${/2$/.test(w.by) ? 'nd' : /3$/.test(w.by) ? 'rd' : 'th'} ${w.down ? '↓' : '↑'}`;

/** Under a chord's name, what to play and where it starts ("Cm triad from b3"): the band above names the scale and its notes. Then
 *  how far from the chord's root the scale's own is, the shorter way ("4th ↑": C major over G7; "2nd ↓" over Dm7), and the one blues scale over the stretch, where there is one. */
export function thinkTag(t: Think, blues?: OneBlues | null, scale?: ScaleStart | null): { html: string; title: string } {
  return {
    html: `<div class="th-shape">${pretty(t.shape.sym)}${triad(t.shape)} <small>${from(t.shape)}</small></div>`
      + (t.colour ? `<div class="th-colour">${colourTag(t.colour)}</div>` : '')
      + (scale ? `<div class="th-scale">${scale.label === 'R' ? 'root' : `${nth(scale.way.by)} ${scale.way.down ? '↓' : '↑'}`}</div>` : '')
      + (blues ? `<div class="th-blues"><small>or</small> ${noteLbl(blues.name)}</div>` : ''),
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

/** What each setting of the dial means, in a line and the rules it adds. */
const DIAL_WORDS: Record<Dial, [string, string]> = {
  mine: ['Play the scale of the key you\'re in.', 'Dm7, G7 and Cmaj7 are all in C major, so play C major over all three. A dominant going to a minor chord takes that chord\'s harmonic minor: E7 to Am7 is A minor with a G♯, E7\'s 3rd, and is voiced as E7♭9♭13. With its II before it (Bm7♭5 E7), one scale over both. One written with tension (E7♭9, E7alt) is altered: over it, play F melodic minor, the melodic minor scale a half step above the E.'],
  colour: ['Swap the notes that clash.', 'A note clashes when it sits a half step above a chord tone: F over Cmaj7 rubs against the E. Major chords get the ♯11 for the 4th where it is a note of the key: in C, F and A♭ do, but C at home keeps its F, to pass through. Dominants get the ♯11 too, wherever they go. Only one written with tension (E7♭9, E7alt) is altered. A II and its V are one scale, the II\'s melodic minor: Cm7 and F7 are both C melodic minor, whose B is F7\'s ♯11 (over Cm7, pass through it). Other minor 7ths keep the key\'s own scale, so a long stretch in one key stays one scale. Half-diminished chords get the 9th for the ♭9, which rubs against the root, but a minor II V (Bm7♭5 E7 to Am7) is one scale here too, A harmonic minor.'],
  dark: ['Colourful, with more tension.', 'Every dominant is altered (♭9 ♯9 ♭13), wherever it goes: here the rub is wanted, as it pulls to the next chord. Major chords also get a ♯5.'],
  darkest: ['Darker chords, too.', 'A minor 7th going up a 4th becomes an altered dominant (Gm7 → Cm7 turns G7alt), unless it is the II before a V. Held over several bars, only its last bar turns. The band plays the new chord. Major 7ths get a ♭6 (harmonic major): pass through it. Half-diminished chords get Super Locrian, the altered scale\'s notes: its E♭ over Bm7♭5 rubs against the D, so the voicings there leave out the 11, E.'],
};

/** The dial explained: each setting's rules, then every kind of chord at all three, the setting in use lit. */
export function dialCard(dial: Dial): string {
  const on = (d: Dial) => (d === dial ? ' class="on"' : '');
  return '<div class="th-card th-dial"><section><h4>How far from the key?</h4><dl>'
    + DIALS.map((d) => `<div${on(d.id)}><dt>${d.name}</dt><dd><b>${DIAL_WORDS[d.id][0]}</b> ${DIAL_WORDS[d.id][1]}</dd></div>`).join('') + '</dl></section>'
    + `<section><table><thead><tr><th></th>${DIALS.map((d) => `<th${on(d.id)}>${d.name}</th>`).join('')}</tr></thead><tbody>`
    + dialRows().map((r) => `<tr><th><b>${pretty(r.sym)}${r.to && ` → ${pretty(r.to)}`}</b><small>${r.kind}</small></th>${r.cells.map((c) => `<td${on(c.dial)}><b${c.same ? ' class="same"' : ''}>${noteLbl(c.parent)}</b><small>${c.swap ? `as ${pretty(c.swap)}` : noteLbl(c.mode)}</small></td>`).join('')}</tr>`).join('')
    + '</tbody></table></section><section><h5>At every setting</h5><ul><li>On Play and Lines, the band\'s piano plays the setting\'s colours: G7 with a ♯11 on Colourful, altered on Dark, and with a ♭9 and ♭13 on Inside where it goes to a minor chord.</li><li>In Comping, and in Together under Targets, those are the chords you play, and what is graded. The chart shows them in teal. Shells and guide tones have no colours, so they stay as written, and so do the halves 13 → alt makes.</li><li>A minor 7th and its V back and forth, never resolving (B♭m7 E♭7 B♭m7 E♭7), are one scale past Inside: the minor chord\'s melodic minor. Over the minor chord, pass through its major 7th.</li><li>A scale you picked yourself stays.</li><li>Notes written in the chord stay: a 7♯11 keeps its ♯11.</li><li>Sus, diminished, augmented and minor 6th chords don\'t change.</li><li>Runs, Solo and Walking play the chart\'s own scales and the chords as written.</li></ul></section></div>';
}

function readingHtml(): string {
  return '<details class="th-read"><summary>Related reading</summary><p>Think is our own way of organising standard jazz theory. These cover the ideas near it.</p><ul>'
    + READING.map((r) => `<li>${r.url ? `<a href="${r.url}" target="_blank" rel="noopener">${r.title}</a>` : `<b>${r.title}</b>`} <span>${r.by.replace('&', '&amp;')}</span><p>${r.why}</p></li>`).join('') + '</ul></details>';
}

/** One blues scale over the whole stretch: its notes as they sit on this chord, and the note that lets the change show. */
function bluesHtml(b: OneBlues, c: Chord): string {
  const tense = new Set(b.notes.filter((n) => n.tense).map((n) => n.pc));
  return `<section class="th-one"><h5>Or one scale over ${pretty(b.home)} and ${pretty(b.upper)}</h5><h4>${noteLbl(b.name)}</h4><p>${b.why === 'sub' ? `${pretty(b.upper)} stands in for the V of ${pretty(b.home)}, so it all sits on ${pretty(b.home)}` : `Both are chords of a ${noteLbl(b.name)}, so its scale goes over both`}</p>`
    + cells(b.notes, (n) => (tense.has(n.pc) ? 'tense' : n.pc === b.aim.pc ? 'in' : ''))
    + (tense.size ? '<p class="th-key"><span class="tense">pass through, don\'t land</span></p>' : '')
    + `<p class="th-same">To let the change show, end on ${noteLbl(b.aim.name)}, the 3rd of ${pretty(c.sym)}${b.aimIn ? '' : ' (not in the scale: add it)'}</p></section>`;
}

/** The card: the shape on the keys, the chord's scale with the shape's notes and the tense ones coloured, and the way into the next chord. */
export function thinkCard(t: Think, c: Chord, next: Chord | undefined, piano: boolean, run?: KeyRun | null, ways?: WaysIn, play = true, blues?: OneBlues | null): string {
  const shape = new Set(t.shape.notes.map((n) => n.pc)), colour = new Set(t.colour?.notes.map((n) => n.pc)), tense = new Set(t.mode.notes.filter((n) => n.tense).map((n) => n.pc));
  const cls = (n: ThinkNote) => [shape.has(n.pc) ? 'in' : '', colour.has(n.pc) ? 'colour' : '', t.colour && s11(t.colour) && n.label === '#11' ? 'star' : '', tense.has(n.pc) ? 'tense' : ''].join(' ').trim();
  const start = t.shape.label === 'R' ? 'from the root' : `from the ${deg(t.shape.label)}, ${t.shape.interval}`;
  const { also, own } = t.scale, root = noteLbl(t.mode.name);
  // the scale's notes from the shape's root, where the tag says to start; a scale with no parent from the chord's
  const at = !own ? t.mode.notes.findIndex((n) => n.pc === t.shape.notes[0]!.pc) : 0;
  const notes = [...t.mode.notes.slice(at), ...t.mode.notes.slice(0, at)];
  const same = !own && t.mode.name !== t.scale.name ? `<p class="th-same">From the chord's root it's ${root}</p>` : '';
  const home = scaleStart(c, t, run);
  const far = home && (home.label === 'R' ? `. It starts on the chord's own root` : `. Its root, ${noteLbl(home.root)}, is the ${pretty(home.label)}: ${home.interval} from ${noteLbl(c.root.name)}`);
  const [scaleName, scaleWhy] = own ? [root, '']
    // the scale as the band names it, then what it's called from the shape's root
    : [noteLbl(run && run.label !== t.scale.short ? run.label : t.scale.name), `${pretty(c.sym)} is its ${home?.step ?? t.scale.step} chord${far}${also ? `. From ${noteLbl(t.shape.root)} it's called ${noteLbl(also)}` : ''}`];
  return `<div class="th-card${ways ? ' two' : ''}"><div><section><h5>Aim for, in your lines</h5><h4>${pretty(t.shape.name)}</h4><p>${start}</p>${piano ? keyboard(t.shape) : cells(t.shape.notes)}</section>`
    + (t.colour ? `<section>${s11(t.colour) ? `<h5>For colour</h5><h4>${pretty(t.colour.name)}</h4><p>from the ${deg(t.colour.label)}. It holds the ♯11, ${noteLbl(s11(t.colour)!)}</p>`
      : `<h5>Or, for colour</h5><h4>${pretty(t.colour.name)}</h4><p>from the ${deg(t.colour.label)}: ${brings(t.colour)}. The one to voice over a shell, which has the 3rd</p>`}${piano ? keyboard(t.colour) : cells(t.colour.notes)}</section>` : '')
    + `<section><h5>Play this scale</h5><h4>${scaleName}</h4>${scaleWhy && `<p>${scaleWhy}</p>`}${cells(notes, cls)}`
    + `<p class="th-key"><span class="in">${pretty(t.shape.sym)}: aim for (${degs(t.shape)})</span>${t.colour ? `<span class="colour">${pretty(t.colour.sym)}: for colour (${degs(t.colour)})</span>` : ''}${tense.size ? '<span class="tense">pass through, don\'t land</span>' : ''}</p>${same}</section>${blues ? bluesHtml(blues, c) : ''}</div><div>`
    + (next && t.moves.length ? `<section><h5>Then, into ${pretty(next.sym)}</h5><div class="th-moves">${t.moves.map((m) =>
      `<span><b>${noteLbl(m.from.name)}</b> ${m.by === 0 ? 'stays' : `${m.by < 0 ? '↘' : '↗'} <b>${noteLbl(m.to.name)}</b>`} <i>${deg(m.to.label)}</i></span>`).join('')}</div></section>` : '')
    + (next && ways ? waysHtml(ways, next, play, piano) : '') + '</div></div>' + readingHtml();
}
