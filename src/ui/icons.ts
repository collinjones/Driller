// Small line icons for the sidebar and header (16×16, drawn in currentColor). Pure: builds SVG markup.
// Elements carrying data-icon="name" are filled with fillIcons().

const P = (d: string) => `<path d="${d}"/>`;
/** A filled notehead, tilted as engraved. */
const head = (cx: number, cy: number, ry: number) =>
  `<ellipse class="fill" cx="${cx}" cy="${cy}" rx="${+(Math.max(ry * 1.45, 1.7)).toFixed(2)}" ry="${ry}" transform="rotate(-20 ${cx} ${cy})"/>`;
/**
 * n notes as a chord on a staff: five light lines, heads stacked in thirds in its spaces (one below, four inside,
 * one above: room for six), touching as engraved, the chord centred. `x0`–`x1`: where the staff runs.
 */
const STAFF = 2.5, LINE0 = 3;                                      // line spacing, top line
function chord(n: number, cx = 8, x0 = 2.2, x1 = 13.8): string {
  const f = (v: number) => +v.toFixed(2);
  let out = '';
  for (let l = 0; l < 5; l++) out += `<path d="M${x0} ${LINE0 + l * STAFF}H${x1}" stroke-width=".55" stroke-opacity=".45"/>`;
  const ry = 1.2, rx = 2.15, first = Math.floor((6 - n) / 2);       // spaces counted from the bottom
  for (let i = 0; i < n; i++) {
    const cy = f(LINE0 + 4 * STAFF + STAFF / 2 - (first + i) * STAFF);
    out += `<ellipse class="fill" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(-16 ${cx} ${cy})"/>`;
  }
  return out;
}
/** A flat sign: its stem's foot on (x, cy), the bowl's centre on cy. */
function flat(x: number, cy: number): string {
  const f = (v: number) => +v.toFixed(2);
  return `<path d="M${x} ${f(cy - 4)}V${f(cy + 1.3)}C${f(x + 2.9)} ${f(cy + 0.1)} ${f(x + 2.5)} ${f(cy - 2)} ${x} ${f(cy - 0.5)}" stroke-width="1.1"/>`;
}
/** An open hand (a right hand, thumb on its left): Hand span, and twice for Together. */
const HAND = 'M5.2 14.2C3.6 12.8 2.6 11 2.6 9V7.6a1 1 0 0 1 2 0V9M4.6 9V3.8a1 1 0 0 1 2 0V8M6.6 8V2.8a1 1 0 0 1 2 0V8M8.6 8V3.4a1 1 0 0 1 2 0V9M10.6 9V5.6a1 1 0 0 1 2 0V10c0 2-.8 3.2-1.8 4.2';
/** A Roman V, on the left. */
const V = P('M1.6 3.4 4.4 12.6 7.2 3.4');

const ICONS = {
  /** Drill, Targets: what you're aiming at. */
  target: '<circle cx="8" cy="8" r="6.3"/><circle cx="8" cy="8" r="3.2"/><circle class="fill" cx="8" cy="8" r="1"/>',
  /** Lines: a melody, three eighth notes rising under one beam. */
  melody: head(3.6, 12.4, 1.35) + head(8, 10.6, 1.35) + head(12.4, 8.8, 1.35)
    + P('M5.3 12V4.4M9.7 10.2V2.9M14.1 8.4V1.6') + '<path class="fill" d="M5.3 3.6 14.1 .9v2.2L5.3 5.8z"/>',
  /** Mixer, the melody's reverb: a sound and its echoes fading out across a room. */
  reverb: '<circle class="fill" cx="3.4" cy="8" r="1.3"/>' + P('M6 5.2a4 4 0 0 1 0 5.6')
    + '<path d="M8.6 3a7 7 0 0 1 0 10" stroke-opacity=".7"/><path d="M11.2 1.2a9.5 9.5 0 0 1 0 13.6" stroke-opacity=".4"/>',
  /** Comping: a chord on a staff, three notes stacked on one stem. */
  chordStem: chord(3, 7, 1.4, 14.6) + P('M9.05 11.9V1.4'),
  /** Together: the Hand icon twice, the left hand its mirror, thumbs in. */
  hands: `<path transform="matrix(-.7 0 0 .7 9.32 2.4)" d="${HAND}"/><path transform="matrix(.7 0 0 .7 6.68 2.4)" d="${HAND}"/>`,
  /** Runs: a running shoe. */
  shoe: P('M1.6 6.2c1.4.2 2.6-.4 3.4-1.6l.8-1.2 1.6.8-.6 1.4c1.4 1 3 1.6 4.8 1.8 1.4.2 2.8 1 2.8 2.6v1.6H1.6z') + P('M1.6 11.6h13.2v1.6H1.6z') + P('M7.4 6.6l1.4-.4M8.6 7.6l1.4-.4'),
  /** Walking: a figure mid-stride. */
  walk: '<g transform="translate(.4 0) scale(.125)"><path class="fill" d="M67.9,22.6c5.7,0.4,10.8-3.8,11.3-9.7c0.4-5.7-3.8-10.8-9.7-11.3c-5.7-0.4-10.8,3.8-11.3,9.7C57.8,17.1,62.2,22.2,67.9,22.6"/><path class="fill" d="M59,26.9c2-1.5,4.5-2.3,7.3-2.2c3.5,0.3,6.6,2.5,8.3,5.1l10.5,20.9l14.3,10c1.2,1,2,2.5,1.9,4.1c-0.1,2.6-2.5,4.5-5.1,4.2 c-0.7,0-1.5-0.3-2.2-0.7L78.6,57.8c-0.4-0.4-0.9-0.9-1.2-1.5l-4-7.8l-4.7,20.8l18.6,22c0.4,0.7,0.7,1.5,0.9,2.2l5,26.5 c0,0.6,0,1,0,1.5c-0.3,4-3.7,6.7-7.6,6.6c-3.2-0.3-5.6-2.6-6.4-5.6l-4.7-24.7L59.4,81l-3.5,16.1c-0.1,0.7-1.2,2.3-1.5,2.9L40,124.5 c-1.5,2.2-3.8,3.7-6.6,3.4c-4-0.3-6.9-3.7-6.6-7.6c0.1-1.2,0.6-2.2,1-3.1l13.5-22.5L52.5,45l-7.3,5.9l-4,17.7c-0.4,2.2-2.6,4.1-5,4 c-2.6-0.1-4.5-2.5-4.4-5.1c0-0.1,0-0.4,0.1-0.6l4.5-20.6c0.3-0.9,0.7-1.6,1.5-2.2L59,26.9z"/></g>',
  /** Generate solo: an idea, a light bulb. */
  bulb: P('M8 1.8a4.4 4.4 0 0 0-2.6 8c.6.5.9 1 .9 1.7v.5h3.4v-.5c0-.7.3-1.2.9-1.7A4.4 4.4 0 0 0 8 1.8z') + P('M6.3 13.6h3.4M6.9 15h2.2'),
  /** Changes: a row of bars. */
  bars: P('M1.5 4.5h13M1.5 11.5h13M1.5 4.5v7M6 4.5v7M10 4.5v7M14.5 4.5v7'),
  /** Time: a metronome. */
  metronome: P('M5.6 2.2h4.8L13 14H3z') + P('M8 11.2 11.6 4') + '<circle class="fill" cx="8" cy="11.2" r="1.1"/>',
  /** Playing: piano keys. */
  keys: '<rect x="1.5" y="2.5" width="13" height="11" rx="1"/>' + P('M5.8 8.5v5M10.2 8.5v5')
    + '<rect class="fill" x="4.5" y="2.5" width="2.6" height="6"/><rect class="fill" x="8.9" y="2.5" width="2.6" height="6"/>',
  /** Monitor's Key: a key signature, three flats on a staff (B♭ E♭ A♭, as in treble clef). */
  keysig: [4, 6.5, 9, 11.5, 14].map((y) => `<path d="M1.2 ${y}H14.8" stroke-width=".55" stroke-opacity=".45"/>`).join('')
    + flat(3.6, 9) + flat(7.4, 5.25) + flat(11.2, 10.25),
  /** Auto-play: play. */
  play: '<circle cx="8" cy="8" r="6.3"/><path class="fill" d="M6.6 5.2v5.6L11 8z"/>',
  /** Mixer: faders. */
  /** Bass guitar: an offset body with two horns, a long neck, the head with its pegs on one side; on the diagonal. */
  bass: '<g transform="translate(8 8) rotate(45) scale(.8) translate(-8 -7.6)" stroke-width="1.7"><path d="M7.2 10.4C6.8 9.6 6.2 8.4 5.3 8.4 4.4 8.4 4.3 10 4.6 11.4 4.8 12.4 3.6 13.4 3.8 15 4 16.8 6 17.6 8 17.6S12.2 16.8 12.2 15C12.2 13.6 11.2 12.8 11.4 11.6 11.6 10.6 11.6 9.6 10.9 9.6 10.2 9.6 9.4 10.4 8.8 10.8"/><path d="M8 0V12.2"/><path class="fill" d="M7.1 .4 7.3-2.8H9L8.9.4z"/><path stroke-width="1.4" d="M9 -2.2h1.3M9 -.8h1.3"/></g>',
  /** Guitar: a waisted body, a soundhole, a short neck and its head; on the diagonal, as the bass. */
  guitar: '<g transform="translate(8 8) rotate(45) scale(.84) translate(-8 -8.9)" stroke-width="1.7"><path d="M8 7.6C10.6 7.6 11.4 9 11 10.4 10.8 11.2 10.3 11.5 10.6 12 12.4 12.8 12.6 14.6 12.2 15.6 11.6 17 10 17.6 8 17.6S4.4 17 3.8 15.6C3.4 14.6 3.6 12.8 5.4 12 5.7 11.5 5.2 11.2 5 10.4 4.6 9 5.4 7.6 8 7.6z"/><path d="M8 2.6V10.2"/><rect class="fill" x="6.9" y=".2" width="2.2" height="3.2" rx=".6"/><circle cx="8" cy="11.4" r="1.1" stroke-width="1.4"/></g>',
  drums: '<ellipse cx="8" cy="8.6" rx="5.8" ry="1.9"/>' + P('M2.2 8.6v3.8a5.8 1.9 0 0 0 11.6 0V8.6') + '<path class="thin" d="M5 10.3v3.5M8 10.5v3.9M11 10.3v3.5"/>' + P('M3.4 1.6 8.6 6.2M12.6 1.6 7.4 6.2'),
  sliders: P('M3 2v12M8 2v12M13 2v12') + '<rect class="fill" x="1.3" y="8.6" width="3.4" height="2.4" rx=".6"/><rect class="fill" x="6.3" y="4" width="3.4" height="2.4" rx=".6"/><rect class="fill" x="11.3" y="7" width="3.4" height="2.4" rx=".6"/>',
  pencil: P('M10.6 2.4l3 3-8.2 8.2H2.4v-3z') + P('M9 4l3 3'),
  /** Save: a bookmark with a plus. */
  save: P('M4 1.8h8v12.4l-4-3-4 3z') + P('M8 4.6v4M6 6.6h4'),
  /** Rename: a text field, a cursor standing in it. */
  rename: P('M6.2 4H3.4a1.8 1.8 0 0 0-1.8 1.8v4.4A1.8 1.8 0 0 0 3.4 12h2.8M9.8 4h2.8a1.8 1.8 0 0 1 1.8 1.8v4.4a1.8 1.8 0 0 1-1.8 1.8H9.8')
    + P('M8 1.6v12.8M6.6 1.6h2.8M6.6 14.4h2.8'),
  copy: '<rect x="5.2" y="5.2" width="8.8" height="8.8" rx="1.4"/>' + P('M10.8 5.2V3.4A1.4 1.4 0 0 0 9.4 2H3.4A1.4 1.4 0 0 0 2 3.4v6a1.4 1.4 0 0 0 1.4 1.4h1.8'),
  trash: P('M2.5 4.2h11M6 4.2V2.4h4v1.8M3.9 4.2l.8 9.8h6.6l.8-9.8M6.7 6.6v5M9.3 6.6v5'),
  fold: P('M4.5 2.2 8 5.7l3.5-3.5M4.5 13.8 8 10.3l3.5 3.5M2.5 8h11'),
  sidebar: P('M2.5 3h11v10h-11zM6 3v10M3.8 5.5h1M3.8 7.5h1'),
  unfold: P('M4.5 5.7 8 2.2l3.5 3.5M4.5 10.3 8 13.8l3.5-3.5M2.5 8h11'),
  plus: P('M8 3v10M3 8h10'),
  /** Tuning fork. */
  fork: P('M5.4 1.6v5.2a2.6 2.6 0 0 0 5.2 0V1.6M8 9.4v5'),
  /** Plug: an input's lead. */
  plug: P('M5.5 1.8v3M10.5 1.8v3M3.8 4.8h8.4v2.6a4.2 4.2 0 0 1-8.4 0zM8 11.6v2.8'),
  /** Ear: what's heard. */
  ear: P('M4.4 6.2a3.6 3.6 0 1 1 7.2 0c0 2-1.6 2.6-2.2 3.8-.5 1-.6 2.4-1.8 3.2-1 .6-2.4.2-2.8-.8') + P('M6.4 6.4a1.6 1.6 0 1 1 3 .8'),
  /** Chart builder: a grid of beats. */
  /** iReal Pro songs: an open book of charts. */
  book: P('M8 4.2C6.4 3 4.2 2.8 1.8 3.4v9.4c2.4-.6 4.6-.4 6.2.8 1.6-1.2 3.8-1.4 6.2-.8V3.4C11.8 2.8 9.6 3 8 4.2zM8 4.2v9.4'),
  grid: '<rect x="1.5" y="3" width="13" height="10" rx="1"/>' + P('M1.5 8h13M4.75 3v10M8 3v10M11.25 3v10'),
  /** Loop: repeat signs round a section. */
  loop: P('M2 3v10M4.2 3v10M14 3v10M11.8 3v10') + '<circle class="fill" cx="6.4" cy="6.5" r=".9"/><circle class="fill" cx="6.4" cy="9.5" r=".9"/><circle class="fill" cx="9.6" cy="6.5" r=".9"/><circle class="fill" cx="9.6" cy="9.5" r=".9"/>',
  /** Choruses: round and round. */
  repeat: P('M2.6 7.2A5.4 5.4 0 0 1 12.3 4.4M13.4 8.8a5.4 5.4 0 0 1-9.7 2.8') + P('M12.6 1.6v3h-3M3.4 14.4v-3h3'),
  /** 13 → alt: a held note, and a note above it stepping down. */
  spark: P('M1.5 11.5h13') + P('M1.5 4.5h6.5v3h6.5') + '<circle class="fill" cx="8" cy="6" r="1.1"/>',
  /** Altered half: a flat and a sharp, the colours the 9 and 13 move to. */
  accidental: P('M3 1.8v11.6c2.4-.5 3.8-1.8 3.8-3.2 0-1.4-1.3-2-2.5-1.5-.6.2-1 .6-1.3 1') + P('M10 3.6v10M12.8 2.4v10M8.6 7.4l5.6-1.5M8.6 10.9l5.6-1.5'),
  /** Override written: a solid card laid over a written one. */
  override: '<rect x="1.8" y="5.6" width="8.4" height="8.4" rx="1.2"/>' + P('M3.6 9.8h4.8') + '<rect class="fill" x="6.4" y="1.8" width="7.8" height="7.8" rx="1.2"/>',
  /** Up an octave: an arrow rising to a line. */
  octaveUp: P('M8 14V5.5M4.6 8.8 8 5.4l3.4 3.4') + P('M3 2.4h10'),
  /** Approach: an arrow sliding into a bar line. */
  approach: P('M1.5 8h9M7.5 5l3 3-3 3') + P('M13.5 2.5v11'),
  /** About this: hover for the description. */
  info: '<circle cx="8" cy="8" r="6.3"/>' + P('M8 7.2v4.2') + '<circle class="fill" cx="8" cy="4.9" r=".9"/>',
  /** Another one: a new invented solo. */
  dice: '<rect x="2" y="2" width="12" height="12" rx="2.4"/><circle class="fill" cx="5.4" cy="5.4" r="1.05"/><circle class="fill" cx="8" cy="8" r="1.05"/><circle class="fill" cx="10.6" cy="10.6" r="1.05"/>',
  /** Lessons: a calendar. */
  calendar: '<rect x="2" y="3" width="12" height="11" rx="1.6"/>' + P('M2 6.6h12M5.2 1.6v2.8M10.8 1.6v2.8') + '<circle class="fill" cx="5.4" cy="9.6" r=".85"/><circle class="fill" cx="8" cy="9.6" r=".85"/><circle class="fill" cx="10.6" cy="9.6" r=".85"/>',
  /** Quick setup: a wand with a spark. */
  wand: P('M2.4 13.6 9.6 6.4M8.6 5.4l2 2') + P('M12 1.6v3M10.5 3.1h3M13.6 6.6v2M12.6 7.6h2M6 1.8v2M5 2.8h2'),
  /** Settings: a cog. */
  gear: '<circle cx="8" cy="8" r="2.2"/>' + P('M8 1.6v2M8 12.4v2M1.6 8h2M12.4 8h2M3.5 3.5l1.4 1.4M11.1 11.1l1.4 1.4M3.5 12.5l1.4-1.4M11.1 4.9l1.4-1.4') + '<circle cx="8" cy="8" r="4.6"/>',
  // ---- What's graded: the tiers, and a picture per rule
  /** Fixed: never bends. */
  lock: '<rect x="3" y="7" width="10" height="7.4" rx="1.4"/>' + P('M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7') + '<circle class="fill" cx="8" cy="10.7" r="1"/>',
  /** Loose: the lock open. */
  unlock: '<rect x="3" y="7" width="10" height="7.4" rx="1.4"/>' + P('M5.2 7V5.2a2.8 2.8 0 0 1 5.4-1') + '<circle class="fill" cx="8" cy="10.7" r="1"/>',
  /** Style: what makes the voicing that style, cut like a gem. */
  gem: P('M4.6 2.4h6.8l3.1 4.2L8 14 1.5 6.6zM1.5 6.6h13M6.1 2.4 5.2 6.6 8 14l2.8-7.4-.9-4.2'),
  /** Preference: a dial, turned to taste. */
  dial: '<circle cx="8" cy="9" r="5.2"/>' + P('M8 9l2.6-2.8M8 1.6v1.4M2.4 4.4l1 .9M13.6 4.4l-1 .9'),
  /** Notes in a voicing: a chord stacked in thirds on a staff (notes2 … notes6). */
  notes2: chord(2), notes3: chord(3), notes4: chord(4), notes5: chord(5), notes6: chord(6),
  /** Tones it must hold: two notes on a staff, ticked. */
  mustHold: chord(2, 4.8, 1, 8.6) + P('M10 8.6l1.8 2 3.4-4.6'),
  /** Its own shapes: a triangle over a circle and a square. */
  shape: P('M8 1.6 11.3 7.2H4.7z') + '<circle cx="4.4" cy="11.4" r="2.9"/><rect x="8.9" y="8.5" width="5.8" height="5.8" rx=".6"/>',
  /** The root: an R. */
  root: P('M4.6 13.6V2.6h3.8a3 3 0 0 1 0 6H4.6M8 8.6l3.6 5'),
  /** No root: the R, struck out across its leg. */
  noRoot: P('M4.6 13.6V2.6h3.8a3 3 0 0 1 0 6H4.6M8 8.6l3.6 5') + P('M2 14.2 14 1.8'),
  /** Colours: a palette. */
  palette: P('M8 1.8a6.2 6.2 0 1 0 0 12.4c1.1 0 1.5-.9 1-1.7-.6-.9 0-2 1.1-2h1.7a2.4 2.4 0 0 0 2.4-2.4C14.2 4.6 11.4 1.8 8 1.8z') + '<circle class="fill" cx="5" cy="6.4" r=".95"/><circle class="fill" cx="8" cy="4.6" r=".95"/><circle class="fill" cx="11" cy="6.2" r=".95"/><circle class="fill" cx="4.8" cy="9.8" r=".95"/>',
  /** Dominants: a V and the colour it takes: altered (a sharp), natural, or either. */
  domAlter: V + P('M10.9 3.4v10M13.3 2.6v10M9.5 7.1l5.2-1.3M9.5 10.4l5.2-1.3'),
  domNatural: V + '<path class="thin" d="M10.4 1.8v9.4M13.8 5v9.4"/><path class="fill" d="M10.4 5.9 13.8 4.8v2L10.4 7.9zM10.4 9.9l3.4-1.1v2l-3.4 1.1z"/>',
  domFree: V + P('M12.1 3.6v8.8M8.8 5.8l6.6 4.4M8.8 10.2l6.6-4.4'),
  /** Width: bottom to top. */
  width: P('M1.8 3v10M14.2 3v10M4.2 8h7.6M6 6.2 4.2 8 6 9.8M10 6.2 11.8 8 10 9.8'),
  /** Moves: one chord's notes stepping to the next's, each voice a short way. */
  moves: head(3.2, 4, 1.3) + head(3.2, 8.4, 1.3) + head(3.2, 12.8, 1.3) + head(12.8, 2.6, 1.3) + head(12.8, 7.2, 1.3) + head(12.8, 13.6, 1.3)
    + '<path class="thin" d="M6 3.8 10 2.9M6 8.2 10 7.4M6 12.9 10 13.4"/>',
  /** Range: a stretch of keys between two ends. */
  zoom: '<circle cx="6.8" cy="6.8" r="4.3"/>' + P('M10 10l4 4M4.9 6.8h3.8M6.8 4.9v3.8'),
  range: P('M2 2.4h12M2 2.4v2.2M14 2.4v2.2') + '<rect x="2" y="7" width="12" height="7" rx=".8"/>' + P('M6 7v7M10 7v7'),
  /** Hand span: an open hand. */
  hand: P(HAND),
  /** No mud: a mud splat, drops flying off (low notes spread wide, close ones only higher up). */
  mud: '<path d="M10.32 6.94C10.54 7.15 11.31 6.95 11.74 7.09C12.18 7.24 12.7 7.51 12.94 7.82C13.19 8.13 13.23 8.59 13.2 8.96C13.17 9.33 13.03 9.76 12.77 10.05C12.51 10.35 12.04 10.59 11.64 10.74C11.24 10.89 10.65 10.79 10.39 10.95C10.12 11.1 10.14 11.36 10.04 11.67C9.93 11.98 9.95 12.54 9.77 12.81C9.58 13.09 9.23 13.24 8.93 13.31C8.62 13.39 8.25 13.39 7.94 13.26C7.64 13.13 7.34 12.77 7.1 12.53C6.87 12.29 6.86 11.75 6.53 11.8C6.2 11.86 5.59 12.65 5.11 12.84C4.63 13.04 4.03 13.08 3.63 12.97C3.23 12.85 2.91 12.49 2.7 12.15C2.49 11.81 2.35 11.36 2.39 10.95C2.42 10.53 2.63 10.03 2.93 9.66C3.23 9.28 3.99 8.99 4.19 8.7C4.39 8.42 4.2 8.25 4.12 7.96C4.03 7.66 3.69 7.24 3.68 6.92C3.67 6.61 3.86 6.29 4.05 6.07C4.25 5.84 4.54 5.63 4.84 5.56C5.15 5.49 5.59 5.63 5.9 5.65C6.2 5.66 6.44 5.79 6.67 5.63C6.9 5.47 7.02 4.99 7.29 4.69C7.55 4.39 7.92 3.97 8.26 3.85C8.6 3.72 9.01 3.82 9.33 3.95C9.65 4.08 9.98 4.32 10.17 4.63C10.35 4.94 10.42 5.43 10.44 5.82C10.47 6.2 10.11 6.72 10.32 6.94z"/><path class="thin" d="M4.41 3.48L2.93 2.51A0.85 0.85 0 1 1 4.25 1.72z"/><path class="thin" d="M11.98 4.42L12.49 2.95A0.75 0.75 0 1 1 13.45 3.91z"/><circle class="thin" cx="14" cy="13.8" r="0.7"/>',
  /** Warning: an exception. */
  warn: P('M8 2 14.6 13.6H1.4z') + P('M8 6.4v3.6') + '<circle class="fill" cx="8" cy="11.8" r=".85"/>',
  /** Sources: where each bar comes from, a list of records. */
  sources: '<circle cx="4.2" cy="4" r="2.2"/><circle class="fill" cx="4.2" cy="4" r=".6"/><circle cx="4.2" cy="11.6" r="2.2"/><circle class="fill" cx="4.2" cy="11.6" r=".6"/>'
    + P('M8.4 3h6M8.4 5.2h4M8.4 10.6h6M8.4 12.8h4'),
  /** You: your own settings. */
  more: '<circle class="fill" cx="3" cy="8" r="1.35"/><circle class="fill" cx="8" cy="8" r="1.35"/><circle class="fill" cx="13" cy="8" r="1.35"/>',
  user: '<circle cx="8" cy="5.2" r="2.8"/>' + P('M2.6 14.2c.6-3 2.8-4.6 5.4-4.6s4.8 1.6 5.4 4.6'),
} as const;

/** Icons that are words, set in the page's own font: a drawing of the letters would only be worse. */
const TEXT_ICONS = {
  /** A/B forms. */
  ab: 'A/B',
  /** Vocabulary: a serif aA, as a dictionary sets it. */
  vocab: 'aA',
} as const;
/** Text icons set in a serif (Times New Roman), not the page's font. */
const SERIF = new Set<string>(['vocab']);

export type IconName = keyof typeof ICONS | keyof typeof TEXT_ICONS;

export const iconNames = [...Object.keys(ICONS), ...Object.keys(TEXT_ICONS)] as IconName[];

export function icon(name: IconName): string {
  if (name in TEXT_ICONS) return `<span class="ico ico-text${SERIF.has(name) ? ' ico-serif' : ''}" aria-hidden="true">${TEXT_ICONS[name as keyof typeof TEXT_ICONS]}</span>`;
  return `<svg class="ico" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${ICONS[name as keyof typeof ICONS]}</svg>`;
}

/** Fill every element under `root` that names an icon in data-icon (its text, if any, stays after the icon). */
export function fillIcons(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = el.dataset.icon as IconName;
    if (!iconNames.includes(name)) continue;
    el.querySelector(':scope > .ico')?.remove();
    el.insertAdjacentHTML('afterbegin', icon(name));
  }
}
