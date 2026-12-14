// The Weimar Jazz Database's solos whole, to learn as they were played: each solo's chart (its harmony bar by bar, as
// WJD annotates it) and the solo itself, note for note, over that chart. Pure; the bars are the stitcher's bank
// (core/stitch), whose units are every solo's bars in order.
import type { Chart } from './chart';
import { MAJOR_KEYS, MINOR_KEYS } from './keys';
import { chartTarget, type Family, type StitchBank } from './stitch';

/** A WJD solo in the bank. */
export interface WjdSolo {
  /** Its index in the bank's solos. */
  id: number;
  /** What a chart keeps to find it again (`soloKey`): performer, title and tempo, as two takes can share a title. */
  key: string;
  performer: string;
  title: string;
  instrument: string;
  style: string;
  tempo: number;
  /** Its units (bars), in order: `first`, then `bars` of them. */
  first: number;
  bars: number;
  /** Whether it can be played as a chart: its bars all there, none longer than 4 beats. */
  playable: boolean;
}

const INSTRUMENTS: Record<string, string> = {
  ts: 'tenor sax', as: 'alto sax', ss: 'soprano sax', bs: 'baritone sax', tp: 'trumpet', cor: 'cornet', tb: 'trombone',
  cl: 'clarinet', bcl: 'bass clarinet', vib: 'vibes', p: 'piano', g: 'guitar', 'ts-c': 'C-melody sax',
};
/** The instrument's name in words ('ts' → 'tenor sax'). */
export const instrumentName = (code: string): string => INSTRUMENTS[code] ?? code;

/**
 * The mixer's melody sound nearest the instrument (engine/audio LEAD_VOICES): the saxes (and the low reed, the bass
 * clarinet) a tenor; the brass a trumpet; the clarinet, a high reed without a sax's buzz, the flute; vibes, guitar and
 * piano the electric piano.
 */
export function soloVoice(code: string): 'piano' | 'tenor' | 'trumpet' | 'flute' {
  if (/^(ts|as|ss|bs|bcl)/.test(code)) return 'tenor';
  if (code === 'tp' || code === 'cor' || code === 'tb') return 'trumpet';
  if (code === 'cl') return 'flute';
  return 'piano';
}

/** How a chart names a WJD solo: "performer|title|tempo". */
export const soloKey = (performer: string, title: string, tempo: number): string => `${performer}|${title}|${Math.round(tempo * 10) / 10}`;

/** Every solo in the bank, in the bank's order. */
export function wjdSolos(bank: StitchBank): WjdSolo[] {
  const S = bank.data.solos, units = bank.units;
  const out: WjdSolo[] = S.title.map((title, id) => ({
    id, key: soloKey(S.performer[id], title, S.tempo[id]), performer: S.performer[id], title, instrument: S.instrument[id],
    style: S.style[id], tempo: S.tempo[id], first: -1, bars: 0, playable: true,
  }));
  units.forEach((u, i) => {
    const s = out[u.solo];
    if (s.first < 0) s.first = i;
    else if (u.bar !== units[i - 1].bar + 1 || units[i - 1].solo !== u.solo) s.playable = false; // a bar missing
    s.bars++;
    if (u.beats > 4) s.playable = false;
  });
  for (const s of out) if (s.first < 0) s.playable = false;
  return out;
}

/** WJD's styles, oldest first: the eras the solos come from. */
export const ERAS = ['SWING', 'BEBOP', 'COOL', 'HARDBOP', 'POSTBOP'] as const;
const ERA_NAMES: Record<string, string> = { SWING: 'Swing', BEBOP: 'Bebop', COOL: 'Cool', HARDBOP: 'Hard bop', POSTBOP: 'Post-bop' };
/** A WJD style in words ('HARDBOP' → 'Hard bop'). */
export const eraName = (style: string): string => ERA_NAMES[style] ?? style;
const eraRank = (style: string) => { const i = (ERAS as readonly string[]).indexOf(style); return i < 0 ? ERAS.length : i; };

/** Tempo bands, as a player picks a tune by feel: [label, lowest bpm, below this bpm]. */
export const TEMPO_BANDS: readonly (readonly [string, number, number])[] = [
  ['Ballad (under 100)', 0, 100], ['Medium (100–159)', 100, 160], ['Up (160–239)', 160, 240], ['Burning (240+)', 240, Infinity],
];

/** Whether the solo's tempo, as the list shows it (whole bpm), is in the band. */
export const inBand = (s: WjdSolo, band: readonly [string, number, number]): boolean => { const t = Math.round(s.tempo); return t >= band[1] && t < band[2]; };

/** How the Solos list can be ordered. */
export type SoloSort = 'performer' | 'title' | 'tempo' | 'tempo-desc' | 'instrument' | 'era' | 'bars';
export const SOLO_SORTS: readonly (readonly [SoloSort, string])[] = [
  ['performer', 'Player'], ['title', 'Title'], ['tempo', 'Tempo: slow first'], ['tempo-desc', 'Tempo: fast first'],
  ['instrument', 'Instrument'], ['era', 'Era: oldest first'], ['bars', 'Length: shortest first'],
];

/** What the Solos list keeps: each field empty for any. `tempo` is an index into TEMPO_BANDS. */
export interface SoloFilter { instrument?: string; performer?: string; era?: string; tempo?: number }

/** The solos the filter keeps, in the order asked; ties fall back to player, title, then tempo. */
export function filterSortSolos(solos: readonly WjdSolo[], f: SoloFilter, sort: SoloSort): WjdSolo[] {
  const band = f.tempo !== undefined ? TEMPO_BANDS[f.tempo] : undefined;
  const kept = solos.filter((s) => (!f.instrument || s.instrument === f.instrument) && (!f.performer || s.performer === f.performer)
    && (!f.era || s.style === f.era) && (!band || inBand(s, band)));
  const base = (a: WjdSolo, b: WjdSolo) => a.performer.localeCompare(b.performer) || a.title.localeCompare(b.title) || a.tempo - b.tempo;
  const by: Record<SoloSort, (a: WjdSolo, b: WjdSolo) => number> = {
    performer: () => 0,
    title: (a, b) => a.title.localeCompare(b.title),
    tempo: (a, b) => a.tempo - b.tempo,
    'tempo-desc': (a, b) => b.tempo - a.tempo,
    instrument: (a, b) => instrumentName(a.instrument).localeCompare(instrumentName(b.instrument)),
    era: (a, b) => eraRank(a.style) - eraRank(b.style),
    bars: (a, b) => a.bars - b.bars,
  };
  const cmp = by[sort] ?? by.performer;
  return kept.sort((a, b) => cmp(a, b) || base(a, b));
}

/** The solo a chart names (its `soloKey`), if the bank has it. */
export function findSolo(solos: readonly WjdSolo[], key: string | undefined): WjdSolo | undefined {
  return key ? solos.find((s) => s.key === key) : undefined;
}

const SUFFIX: Record<Family, string> = { M: 'maj7', m: 'm7', '7': '7', s: '7sus4', h: 'm7b5', o: 'dim7', '+': '+7' };
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** A root named as lead sheets do: flats, but F♯ for a minor or half-diminished chord. */
const rootName = (pc: number, f: Family) => (pc === 6 && (f === 'm' || f === 'h' || f === 'o') ? 'F#' : FLATS[pc]);

/**
 * The solo's chart as chart text: its bars as played, each beat's chord as WJD has it (one chord a bar, two on 1 and
 * 3, else a chord per beat with "/" holds), "%" for a bar like the one before, a meter where it changes, four bars a line.
 */
export function soloChartText(bank: StitchBank, solo: WjdSolo): string {
  return unitsChartText(bank, solo.first, solo.bars);
}

/** Bars `count` units from `first` (a stretch of one solo: a lick) as chart text, as `soloChartText` writes a solo's. */
export function unitsChartText(bank: StitchBank, first: number, count: number): string {
  const bars: string[] = [];
  let meter = 4, prev = '';
  for (let i = first; i < first + count; i++) {
    const u = bank.units[i];
    const [fams, rels] = u.key.split('|');
    const rel = rels ? rels.split(',').map(Number) : [];
    const beats = [...fams].map((f, b) => rootName((u.root + (rel[b] ?? 0)) % 12, f as Family) + SUFFIX[f as Family]);
    const changes = beats.map((c, b) => (b === 0 || c !== beats[b - 1] ? c : '/'));
    const named = changes.filter((c) => c !== '/');
    const body = named.length === 1 ? named[0]
      : beats.length === 4 && named.length === 2 && changes[2] !== '/' && changes[1] === '/' && changes[3] === '/' ? `${named[0]} ${named[1]}`
        : changes.join(' ');
    const m = beats.length !== meter ? `${beats.length}/4 ` : '';
    meter = beats.length;
    bars.push(!m && body === prev ? '%' : m + body);
    prev = body;
  }
  const lines: string[] = [];
  for (let k = 0; k < bars.length; k += 4) lines.push('| ' + bars.slice(k, k + 4).join(' | ') + ' |');
  return lines.join('\n');
}

/**
 * The solo's bars for a chart of it (`from`: its first bar as played, a loop's start; `choruses`: times through, the
 * same bars each time), as stitch picks: [unit, semitones], moved as the chart is (its first chord against the
 * solo's there, by the shortest way). Null where the chart isn't the solo's (more bars than it has from there, a bar
 * of another length).
 */
export function soloPicks(bank: StitchBank, solo: WjdSolo, chart: Chart, from = 0, choruses = 1, span?: { bars: number; at: number }): [number, number][] | null {
  if (span) return spanPicks(bank, solo, chart, from, choruses, span.bars, span.at);
  if (!solo.playable || from < 0 || from + chart.bars.length > solo.bars) return null;
  const units = chart.bars.map((_, b) => solo.first + from + b);
  if (chart.bars.some((bar, b) => bar.beats !== bank.units[units[b]].beats)) return null;
  const t0 = chartTarget(chart)[0];
  const tr = ((t0.root - bank.units[units[0]].root) % 12 + 18) % 12 - 6;
  const one = units.map((i): [number, number] => [i, tr]);
  return Array.from({ length: choruses }, () => one).flat();
}

/**
 * A stretch of the solo (`bars` of them from its bar `from`: a lick) for a chart that plays it again and again, as in
 * all 12 keys: the chart's bar b is the stretch's bar (at + b) mod bars (`at`: the chart's first bar in the whole chart,
 * a loop's start), each moved to that bar's first chord by the shortest way, so every pass is in its own key.
 */
function spanPicks(bank: StitchBank, solo: WjdSolo, chart: Chart, from: number, choruses: number, bars: number, at: number): [number, number][] | null {
  if (!solo.playable || bars < 1 || from < 0 || from + bars > solo.bars) return null;
  const targets = chartTarget(chart);
  if (targets.length !== chart.bars.length) return null; // a bar longer than 4 beats
  const one: [number, number][] = [];
  for (let b = 0; b < chart.bars.length; b++) {
    const i = solo.first + from + (at + b) % bars;
    if (chart.bars[b].beats !== bank.units[i].beats) return null;
    one.push([i, ((targets[b].root - bank.units[i].root) % 12 + 18) % 12 - 6]);
  }
  return Array.from({ length: choruses }, () => one).flat();
}

/**
 * The solo's key, from its harmony (WJD's bars carry no key): each beat votes for the key it's the tonic of (a major
 * or dominant chord: major, a blues; minor: minor), less for the key it's the V7 or ii of; the first and last bars
 * count double. A blues in F reads F, though its last chord is C7.
 */
export function soloKeyGuess(bank: StitchBank, solo: WjdSolo): string {
  const score = new Array<number>(24).fill(0); // 0-11 major, 12-23 minor
  for (let i = solo.first; i < solo.first + solo.bars; i++) {
    const u = bank.units[i], w = i === solo.first || i === solo.first + solo.bars - 1 ? 2 : 1;
    const [fams, rels] = u.key.split('|');
    const rel = rels ? rels.split(',').map(Number) : [];
    [...fams].forEach((f, b) => {
      const r = (u.root + (rel[b] ?? 0)) % 12;
      if (f === 'M') score[r] += 2 * w;
      if (f === '7') { score[r] += 1.5 * w; score[(r + 5) % 12] += 0.75 * w; score[12 + (r + 5) % 12] += 0.75 * w; }
      if (f === 'm') { score[12 + r] += 2 * w; score[(r + 10) % 12] += 0.5 * w; }
      if (f === 'h') score[12 + (r + 10) % 12] += 0.5 * w;
    });
  }
  const best = score.indexOf(Math.max(...score));
  return best < 12 ? MAJOR_KEYS[best] : MINOR_KEYS[best - 12];
}
