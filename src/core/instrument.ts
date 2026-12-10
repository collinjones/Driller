// The instrument the player shedding on: the level above every tool. Piano is the app as it was; bass and guitar
// get their own tools (fretted, single notes from an audio input). Pure data: the UI asks it which tabs exist.

/** The app's tools (its tabs). Each instrument offers some of them, in its own order. */
export type Tool = 'play' | 'lines' | 'comping' | 'together' | 'walking' | 'monitor';
export const TOOLS: readonly Tool[] = ['play', 'lines', 'comping', 'together', 'walking', 'monitor'];

export type InstrumentId = 'piano' | 'bass4' | 'bass5' | 'guitar6';
export type Family = 'piano' | 'bass' | 'guitar';

export interface Instrument {
  id: InstrumentId;
  /** Its name in full, and in a word or two for the header. */
  name: string;
  short: string;
  family: Family;
  /** Open strings, lowest first, as sounding MIDI notes (none on a piano). */
  strings: readonly number[];
  /** The string position boxes are found on: the low E, on a 5-string too (its low B is an extra string under the same positions). */
  anchor: number;
  /** Frets on the neck (0 on a piano). */
  frets: number;
  /** Its lowest and highest sounding notes (MIDI). */
  lo: number;
  hi: number;
  /** Bass and guitar are written an octave above how they sound. */
  writtenUp: number;
  /** The tools it offers, the first one its home (where it opens when the tab last used isn't one of them). */
  tools: readonly Tool[];
}

const fretted = (id: InstrumentId, name: string, short: string, family: Family, strings: number[], frets: number, tools: Tool[]): Instrument =>
  ({ id, name, short, family, strings, anchor: Math.max(0, strings.indexOf(family === 'bass' ? 28 : 40)), frets, lo: strings[0], hi: strings[strings.length - 1] + frets, writtenUp: 12, tools });

export const INSTRUMENTS: readonly Instrument[] = [
  { id: 'piano', name: 'Piano', short: 'Piano', family: 'piano', strings: [], anchor: 0, frets: 0, lo: 21, hi: 108, writtenUp: 0, tools: ['play', 'lines', 'comping', 'together', 'monitor'] },
  // E1 A1 D2 G2; a 5-string adds a low B0
  fretted('bass4', '4-string bass', 'Bass', 'bass', [28, 33, 38, 43], 20, ['play', 'walking', 'monitor']),
  fretted('bass5', '5-string bass', 'Bass 5', 'bass', [23, 28, 33, 38, 43], 20, ['play', 'walking', 'monitor']),
  // E2 A2 D3 G3 B3 E4
  fretted('guitar6', 'Guitar', 'Guitar', 'guitar', [40, 45, 50, 55, 59, 64], 22, ['play', 'monitor']),
];

export const isInstrument = (x: unknown): x is InstrumentId => INSTRUMENTS.some((i) => i.id === x);

export function getInstrument(id: InstrumentId): Instrument {
  return INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
}

export const hasTool = (id: InstrumentId, tool: Tool): boolean => getInstrument(id).tools.includes(tool);

/** The tab to open on this instrument: the one asked for if it has it, else its home. */
export function toolFor(id: InstrumentId, wanted: Tool | undefined): Tool {
  return wanted && hasTool(id, wanted) ? wanted : getInstrument(id).tools[0];
}
