// Small line icons for the sidebar and header (16×16, drawn in currentColor). Pure: builds SVG markup.
// Elements carrying data-icon="name" are filled with fillIcons().

const P = (d: string) => `<path d="${d}"/>`;

const ICONS = {
  /** Drill: what you're aiming at. */
  target: '<circle cx="8" cy="8" r="6.3"/><circle cx="8" cy="8" r="3.2"/><circle class="fill" cx="8" cy="8" r="1"/>',
  /** Changes: a row of bars. */
  bars: P('M1.5 4.5h13M1.5 11.5h13M1.5 4.5v7M6 4.5v7M10 4.5v7M14.5 4.5v7'),
  /** Time: a metronome. */
  metronome: P('M5.6 2.2h4.8L13 14H3z') + P('M8 11.2 11.6 4') + '<circle class="fill" cx="8" cy="11.2" r="1.1"/>',
  /** Playing: piano keys. */
  keys: '<rect x="1.5" y="2.5" width="13" height="11" rx="1"/>' + P('M5.8 8.5v5M10.2 8.5v5')
    + '<rect class="fill" x="4.5" y="2.5" width="2.6" height="6"/><rect class="fill" x="8.9" y="2.5" width="2.6" height="6"/>',
  /** Auto-play: play. */
  play: '<circle cx="8" cy="8" r="6.3"/><path class="fill" d="M6.6 5.2v5.6L11 8z"/>',
  /** Mixer: faders. */
  sliders: P('M3 2v12M8 2v12M13 2v12') + '<rect class="fill" x="1.3" y="8.6" width="3.4" height="2.4" rx=".6"/><rect class="fill" x="6.3" y="4" width="3.4" height="2.4" rx=".6"/><rect class="fill" x="11.3" y="7" width="3.4" height="2.4" rx=".6"/>',
  pencil: P('M10.6 2.4l3 3-8.2 8.2H2.4v-3z') + P('M9 4l3 3'),
  /** Save: a bookmark with a plus. */
  save: P('M4 1.8h8v12.4l-4-3-4 3z') + P('M8 4.6v4M6 6.6h4'),
  /** Rename: a letter and a text cursor. */
  rename: P('M1.8 13 5.3 3l3.5 10M3 9.6h4.6') + P('M12.2 3v10M10.6 3h3.2M10.6 13h3.2'),
  copy: '<rect x="5.2" y="5.2" width="8.8" height="8.8" rx="1.4"/>' + P('M10.8 5.2V3.4A1.4 1.4 0 0 0 9.4 2H3.4A1.4 1.4 0 0 0 2 3.4v6a1.4 1.4 0 0 0 1.4 1.4h1.8'),
  trash: P('M2.5 4.2h11M6 4.2V2.4h4v1.8M3.9 4.2l.8 9.8h6.6l.8-9.8M6.7 6.6v5M9.3 6.6v5'),
  fold: P('M4.5 2.2 8 5.7l3.5-3.5M4.5 13.8 8 10.3l3.5 3.5M2.5 8h11'),
  unfold: P('M4.5 5.7 8 2.2l3.5 3.5M4.5 10.3 8 13.8l3.5-3.5M2.5 8h11'),
  plus: P('M8 3v10M3 8h10'),
  /** Chart builder: a grid of beats. */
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
  /** Notes in a voicing: noteheads stacked on a stem. */
  stack: P('M10.2 2.2v10') + '<ellipse class="fill" cx="8.4" cy="12.6" rx="2" ry="1.5"/><ellipse class="fill" cx="8.4" cy="8.6" rx="2" ry="1.5"/><ellipse cx="8.4" cy="4.6" rx="2" ry="1.5"/>',
  /** Tones it must hold: two noteheads tied together. */
  guide: '<ellipse class="fill" cx="4.6" cy="11" rx="2.2" ry="1.7"/><ellipse class="fill" cx="11.4" cy="5" rx="2.2" ry="1.7"/>' + P('M6.4 9.6l3.2-3.2'),
  /** Shapes only: blocks stacked as a shape. */
  shape: '<rect x="1.8" y="10.6" width="5.4" height="3.2" rx=".8"/><rect x="5.3" y="6.4" width="5.4" height="3.2" rx=".8"/><rect class="fill" x="8.8" y="2.2" width="5.4" height="3.2" rx=".8"/>',
  /** The root on the bottom: a notehead on the floor. */
  root: P('M2 14.2h12') + '<ellipse class="fill" cx="8" cy="11.4" rx="2.4" ry="1.8"/>' + P('M10.3 11V2.4'),
  /** No root: the floor's notehead struck out. */
  noRoot: P('M2 14.2h12') + '<ellipse cx="8" cy="11.4" rx="2.4" ry="1.8"/>' + P('M2.6 2.6l10.8 10.8'),
  /** Colours: a palette. */
  palette: P('M8 1.8a6.2 6.2 0 1 0 0 12.4c1.1 0 1.5-.9 1-1.7-.6-.9 0-2 1.1-2h1.7a2.4 2.4 0 0 0 2.4-2.4C14.2 4.6 11.4 1.8 8 1.8z') + '<circle class="fill" cx="5" cy="6.4" r=".95"/><circle class="fill" cx="8" cy="4.6" r=".95"/><circle class="fill" cx="11" cy="6.2" r=".95"/><circle class="fill" cx="4.8" cy="9.8" r=".95"/>',
  /** Dominants: V falling to I. */
  resolve: P('M2.4 3.2c5.4 0 7.6 2.8 7.6 9M7.2 9.4 10 12.2l2.8-2.8'),
  /** Width: bottom to top. */
  width: P('M1.8 3v10M14.2 3v10M4.2 8h7.6M6 6.2 4.2 8 6 9.8M10 6.2 11.8 8 10 9.8'),
  /** Moves: a line stepping smoothly. */
  moves: P('M1.5 12.4h3.6l2.2-3.4h2.8l2.2-3.4h2.2') + '<circle class="fill" cx="14.5" cy="5.6" r="1.1"/>',
  /** Range: a stretch of keys between two ends. */
  range: P('M2 2.4h12M2 2.4v2.2M14 2.4v2.2') + '<rect x="2" y="7" width="12" height="7" rx=".8"/>' + P('M6 7v7M10 7v7'),
  /** Hand span: an open hand. */
  hand: P('M5.2 14.2C3.6 12.8 2.6 11 2.6 9V7.6a1 1 0 0 1 2 0V9M4.6 9V3.8a1 1 0 0 1 2 0V8M6.6 8V2.8a1 1 0 0 1 2 0V8M8.6 8V3.4a1 1 0 0 1 2 0V9M10.6 9V5.6a1 1 0 0 1 2 0V10c0 2-.8 3.2-1.8 4.2'),
  /** A/B forms. */
  ab: P('M1.4 13 4.2 3 7 13M2.3 9.6h3.8') + P('M9.4 3v10h2.6a2.5 2.5 0 0 0 0-5H9.4h2.2a2.25 2.25 0 0 0 0-4.5H9.4'),
  /** Mud: close notes blurring low down. */
  mud: P('M1.5 9.4c1.2-1.2 2.3-1.2 3.5 0s2.3 1.2 3.5 0 2.3-1.2 3.5 0 1.8 1.2 2.5.6M1.5 13c1.2-1.2 2.3-1.2 3.5 0s2.3 1.2 3.5 0 2.3-1.2 3.5 0 1.8 1.2 2.5.6') + P('M8 2v4M6.2 4.4 8 6.2l1.8-1.8'),
  /** Warning: an exception. */
  warn: P('M8 2 14.6 13.6H1.4z') + P('M8 6.4v3.6') + '<circle class="fill" cx="8" cy="11.8" r=".85"/>',
  /** You: your own settings. */
  user: '<circle cx="8" cy="5.2" r="2.8"/>' + P('M2.6 14.2c.6-3 2.8-4.6 5.4-4.6s4.8 1.6 5.4 4.6'),
} as const;

export type IconName = keyof typeof ICONS;

export const iconNames = Object.keys(ICONS) as IconName[];

export function icon(name: IconName): string {
  return `<svg class="ico" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${ICONS[name]}</svg>`;
}

/** Fill every element under `root` that names an icon in data-icon (its text, if any, stays after the icon). */
export function fillIcons(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = el.dataset.icon as IconName;
    if (!(name in ICONS)) continue;
    el.querySelector(':scope > svg.ico')?.remove();
    el.insertAdjacentHTML('afterbegin', icon(name));
  }
}
