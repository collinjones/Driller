// Invented solos in the manner of great players: each style is a mix of the devices (core/licks), how strongly it
// uses each (how often a beat turns into a triplet, a note gets a grace note, the line breathes or syncopates, which
// figures it prefers), how long its phrases run and how it ends them. These are idioms each player is known for, not
// transcriptions.
import { mixOf, type Mix } from './licks';

export type StyleId = 'mix' | 'parker' | 'powell' | 'kelly' | 'coltrane' | 'tyner' | 'harris';

export interface SoloStyle {
  id: StyleId;
  name: string;
  tip: string;
  /** Each device's strength (picking the style sets the player's mix to it; they can change it after). */
  mix: Mix;
  /** Phrase lengths (beats) and the rests between phrases (eighths) it picks from. */
  phrase: number[];
  rest: number[];
  /** The chance a phrase ends on a short, accented note (the "bop" of "doo-bop") rather than a held one. */
  bop: number;
}

export const SOLO_STYLES: SoloStyle[] = [
  {
    id: 'mix', name: 'Mixed', tip: 'A bit of everything: all the vocabulary, phrases of every length.',
    mix: mixOf({ enclosure: 0.5, chromatic: 0.5, bebop: 0.5, arpeggio: 0.5, pivot: 0.3, digital: 0.5, dominant: 0.5, blues: 0.4, pentatonic: 0.4, fourths: 0.3, displace: 0.3, triplets: 0.4, grace: 0.3, space: 0.5, syncopation: 0.4 }),
    phrase: [4, 6, 6, 8, 8, 10, 12], rest: [2, 3, 4, 4, 6], bop: 0.3,
  },
  {
    id: 'parker', name: 'Charlie Parker',
    tip: 'In the manner of Bird: enclosures and chromatic approaches into guide tones, the ♭9 arpeggio on dominants, triplet turns, blues inflections in bebop lines, long phrases that end on the "and" or with a short "bop".',
    mix: mixOf({ enclosure: 0.75, chromatic: 0.65, bebop: 0.6, arpeggio: 0.5, dominant: 0.75, blues: 0.35, triplets: 0.65, grace: 0.4, space: 0.45, syncopation: 0.35 }),
    phrase: [6, 8, 8, 10, 12, 14], rest: [2, 3, 3, 4], bop: 0.55,
  },
  {
    id: 'powell', name: 'Bud Powell',
    tip: 'In the manner of Bud: long, unbroken eighth-note lines running down bebop scales and up arpeggios, enclosures at the bar lines, the odd triplet, little space.',
    mix: mixOf({ enclosure: 0.6, chromatic: 0.5, bebop: 0.85, arpeggio: 0.65, pivot: 0.35, dominant: 0.5, triplets: 0.3, space: 0.15, syncopation: 0.15 }),
    phrase: [8, 10, 12, 14, 16], rest: [2, 3, 4], bop: 0.4,
  },
  {
    id: 'kelly', name: 'Wynton Kelly',
    tip: 'In the manner of Wynton Kelly: bluesy and swinging, grace notes crushed into the 3rd, the blues scale, rhythms that sit on the "and", shorter phrases with plenty of space.',
    mix: mixOf({ enclosure: 0.45, chromatic: 0.5, bebop: 0.45, arpeggio: 0.4, blues: 0.9, triplets: 0.45, grace: 0.8, space: 0.75, syncopation: 0.75 }),
    phrase: [4, 4, 6, 6, 8], rest: [3, 4, 6, 8], bop: 0.45,
  },
  {
    id: 'coltrane', name: 'John Coltrane',
    tip: 'In the manner of Coltrane: 1-2-3-5 cells on every chord, pentatonics, arpeggios; long, driving lines with hardly a breath.',
    mix: mixOf({ chromatic: 0.4, arpeggio: 0.6, digital: 0.95, pentatonic: 0.75, fourths: 0.35, space: 0.15, syncopation: 0.1 }),
    phrase: [8, 10, 12, 14, 16], rest: [2, 3, 4], bop: 0.2,
  },
  {
    id: 'tyner', name: 'McCoy Tyner',
    tip: 'In the manner of McCoy Tyner: stacked 4ths and pentatonics, lines that leap an octave and carry on, 1-2-3-5 cells; wide, open, driving.',
    mix: mixOf({ chromatic: 0.4, arpeggio: 0.35, digital: 0.55, pentatonic: 0.85, fourths: 0.95, displace: 0.7, blues: 0.3, space: 0.3, syncopation: 0.3 }),
    phrase: [6, 8, 10, 12, 14], rest: [2, 3, 4, 4], bop: 0.3,
  },
  {
    id: 'harris', name: 'Barry Harris',
    tip: 'As Barry Harris taught it: bebop scales from a chord tone on the beat, half-step passing tones, pivot arpeggios, the diminished chord on dominants, enclosures, triplet turns.',
    mix: mixOf({ enclosure: 0.6, chromatic: 0.6, bebop: 0.95, arpeggio: 0.5, pivot: 0.75, dominant: 0.65, triplets: 0.45, grace: 0.15, space: 0.35, syncopation: 0.25 }),
    phrase: [6, 8, 8, 10, 12], rest: [2, 3, 4], bop: 0.4,
  },
];

const BY_ID: Record<string, SoloStyle> = Object.fromEntries(SOLO_STYLES.map((s) => [s.id, s]));
export const isStyle = (id: unknown): id is StyleId => typeof id === 'string' && id in BY_ID;
export function getSoloStyle(id: string): SoloStyle {
  return BY_ID[id] ?? BY_ID.mix;
}
