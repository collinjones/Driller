// A song's path: the book's techniques as a checklist over one tune, simplest first, each building on the last. A step
// says what to do, where in this tune the technique falls (`spots`, read off its changes), and sets the drill up over
// it. A step a tune has no place for (tritone subs with no V resolving) is left out. A step is practiced as a Lesson
// (core/lessons) over the song's own changes, so the same rules decide what counts. The player's own steps are ticked
// by hand. Pure data and list ops; storage lives in ui/settings.
import type { Chart, Segment } from './chart';
import { describe } from './chords';
import { type Lesson, type LessonSetup } from './lessons';
import { mod } from './notes';
import { substitute, tensionReport } from './reharm';
import { chartScales, type KeyContext, type ScalePicks } from './scales';

/** A place in the tune the technique falls, and the bars it's in (1-based, as on the page). ASCII accidentals. */
export interface Spot { label: string; bars: number[] }
type StepSetup = Omit<LessonSetup, 'preset' | 'key' | 'choruses'>;
/** One way to do a step (a voicing style, a drill); a step with several lets the player pick. */
export interface Choice { id: string; name: string; setup: StepSetup }

interface Technique {
  id: string;
  short: string; // on its pill
  title: string;
  how: string[]; // what to do, step by step
  module: string; // the course's page on it (core/lessons MODULES)
  pass: number;
  minutes: number;
  choices: Choice[];
  /** What the spots are, before the list ("Splits here"); none: no list. */
  where?: string;
  spots?: (c: Chart, o: PathOptions) => Spot[];
  /** Nothing to practice where the tune has no spot. */
  needsSpot?: boolean;
  /** Other places in the tune, treated another way: what to do there, and where. */
  also?: { where: string; spots: (c: Chart, o: PathOptions) => Spot[] };
}

export interface PathOptions { loop?: boolean; picks?: ScalePicks; home?: KeyContext }
export interface PathStep extends Omit<Technique, 'spots' | 'also'> { spots: Spot[]; also?: { where: string; spots: Spot[] } }

const comp = (drill: string, tempo: number, extra: Partial<StepSetup> = {}): StepSetup => ({ mode: 'comping', drill, tempo, hints: true, ...extra });
const one = (setup: StepSetup): Choice[] => [{ id: 'main', name: '', setup }];

/** A segment's bar number as written on the page (a repeat's second time is the same bar). */
const barNo = (c: Chart, bar: number): number => (c.form ? c.form.played[bar]!.written : bar) + 1;

/** Spots with the same label as one, in the order they first come. */
function grouped(list: { label: string; bar: number }[]): Spot[] {
  const by = new Map<string, Set<number>>();
  for (const { label, bar } of list) (by.get(label) ?? by.set(label, new Set()).get(label)!).add(bar);
  return [...by].map(([label, bars]) => ({ label, bars: [...bars].sort((a, b) => a - b) }));
}

/** Each change of chord: the chord, and the one after it (the top after the last, when the tune goes round). */
function changes(c: Chart, loop: boolean): [Segment, Segment][] {
  const segs = c.segments.filter((s, i) => i === 0 || s.sym !== c.segments[i - 1]!.sym), out: [Segment, Segment][] = [];
  segs.forEach((s, i) => { const n = segs[i + 1] ?? (loop ? segs[0] : undefined); if (n && n.sym !== s.sym && !s.chord.nc && !n.chord.nc) out.push([s, n]); });
  return out;
}
const upAFourth = (a: Segment, b: Segment) => mod(b.chord.root.pc - a.chord.root.pc, 12) === 5;

/** The 7th falling a half or whole step to the next chord's 3rd (B♭ over Cm7 to A over F7). */
const falls = (c: Chart, o: PathOptions): Spot[] => grouped(changes(c, !!o.loop).flatMap(([a, b]) => {
  const from = mod(a.chord.root.pc + a.chord.seventh, 12), to = mod(b.chord.root.pc + b.chord.third, 12), d = mod(from - to, 12);
  return upAFourth(a, b) && !a.chord.isSixth && (d === 1 || d === 2)
    ? [{ label: `${a.sym} → ${b.sym}: ${describe(from, a.chord).name} to ${describe(to, b.chord).name}`, bar: barNo(c, a.bar) }] : [];
}));
const twoFives = (c: Chart, o: PathOptions): Spot[] => grouped(changes(c, !!o.loop)
  .filter(([a, b]) => (a.chord.type === 'm7' || a.chord.type === 'm7b5') && b.chord.dominant && upAFourth(a, b))
  .map(([a, b]) => ({ label: `${a.sym} → ${b.sym}`, bar: barNo(c, a.bar) })));
const scales = (c: Chart, o: PathOptions): Spot[] => {
  const sc = chartScales(c, o.picks, o.home);
  return grouped(c.segments.flatMap((s, i) => (s.chord.nc ? [] : [{ label: `${s.sym}: ${sc[i]!.scale.title ?? `${s.chord.root.name} ${sc[i]!.scale.name}`}`, bar: barNo(c, s.bar) }])));
};
const altered = (c: Chart, o: PathOptions): Spot[] => grouped(tensionReport(c, { alt: 'auto', which: 'role', loop: !!o.loop })
  .flatMap((n) => (n.why === 'split' ? [{ label: n.next ? `${n.sym} → ${n.next}` : n.sym, bar: barNo(c, n.bar) }] : [])));
/** The dominants that aren't a cadence's V: a #11 suits them, not alterations. */
const lydians = (c: Chart, o: PathOptions): Spot[] => grouped(tensionReport(c, { alt: 'auto', which: 'role', loop: !!o.loop })
  .flatMap((n) => (n.whole ? [{ label: `${n.sym} → ${n.next}: ${n.whole}`, bar: barNo(c, n.bar) }] : [])));
const tritones = (c: Chart, o: PathOptions): Spot[] => grouped(substitute(c, { domSub: 'tritone', loop: !!o.loop }).segments
  .flatMap((s) => (s.added === 'sub' ? [{ label: `${c.segAt(s.startBeat).sym} becomes ${s.sym}`, bar: barNo(c, s.bar) }] : [])));

const TECHNIQUES: Technique[] = [
  {
    id: 'shells', short: 'Shells', title: 'Roots and shells', module: '2.2', pass: 80, minutes: 15, choices: one(comp('wide-shells', 70)),
    how: ['Play the root in your left hand and the 3rd and 7th in your right.', 'At each change, move the right hand to the nearest 3rd and 7th. It should hardly travel.', 'Say each chord\'s name as you land on it. You are learning the form.'],
  },
  {
    id: 'guide', short: 'Guide tones', title: 'A guide-tone line', module: '2.1', pass: 80, minutes: 15, where: 'The 7th falls to the next 3rd', spots: falls,
    choices: one({ mode: 'lines', drill: 'guide-half', tempo: 80, hints: true }),
    how: ['Right hand alone: the 3rd or 7th of each chord on beats 1 and 3.', 'When the chord changes, go to the closest guide tone of the new one.', 'Sing the line as you play it. It is the skeleton of any good solo here.'],
  },
  {
    id: 'rootless', short: 'Rootless', title: 'Rootless left hand', module: '4.1', pass: 75, minutes: 20, where: 'One chord in A form, the next in B', spots: twoFives, choices: one(comp('lh-rootless-4', 70)),
    how: ['Drop the root: four notes in the left hand, built up from the 3rd or from the 7th.', 'On a ii–V, change form with each chord (3 5 7 9, then 7 9 3 13) and the hand stays put.', 'Follow the shapes under the chart first, then try not to look.'],
  },
  {
    id: 'link', short: 'Link scales', title: 'Link the scales', module: '5.5', pass: 75, minutes: 20, where: 'The scales', spots: scales,
    choices: one({ mode: 'lines', drill: 'run-scale', tempo: 60, hints: true, run: { notes: 'quarters', turn: 'edges' } }),
    how: ['Right hand, one note a beat, going up. Start on any note of the first scale.', 'When the chord changes, play the next note up that is in the new scale. Don\'t go back to the root.', 'Turn around only at the top and bottom of your range.'],
  },
  {
    id: 'altered', short: 'Altered V', title: 'Altered dominants', module: '4.2', pass: 70, minutes: 20, where: 'Play it plain, then altered', spots: altered, needsSpot: true, also: { where: 'Not a V going home: add the ♯11 instead', spots: lydians },
    choices: one(comp('lh-rootless-4', 65, { reharm: { tension: true }, tensionWhich: 'role' })),
    how: ['Same rootless left hand. Each V going down a 5th, or after its ii, is split in two: plain, then altered.', 'Only a note or two moves inside the chord as it darkens. Find which.', 'Let the altered notes fall into the next chord. Hold each one until you hear where it wants to go.'],
  },
  {
    id: 'subs', short: 'Tritone subs', title: 'Tritone subs and approach chords', module: '3.4', pass: 65, minutes: 25, where: 'The sub', spots: tritones, needsSpot: true,
    choices: one(comp('lh-rootless-4', 60, { reharm: { domSub: 'tritone', approach: 'chromatic' } })),
    how: ['Each V that resolves is swapped for the dominant a tritone away. Its 3rd and 7th are the same two notes, traded.', 'Before most changes, a chord a half step away slides into the next one on the last beat.', 'Play it slowly and hear the bass: it now walks down by half steps.'],
  },
  {
    id: 'twohand', short: 'Two hands', title: 'Two-hand voicings', module: '7.1', pass: 70, minutes: 25,
    choices: [
      { id: 'spread', name: 'Spreads', setup: comp('wide-spread', 65) }, { id: 'sowhat', name: 'So What', setup: comp('wide-so-what', 65) },
      { id: 'upper', name: 'Upper structures', setup: comp('wide-upper', 60) }, { id: 'drop2', name: 'Drop 2', setup: comp('wide-drop2', 65) },
    ],
    how: ['Pick a style and play the whole tune in it with both hands.', 'Listen to the top notes. They should make a tune of their own, mostly by step.', 'Come back and pass it again in another style.'],
  },
  {
    id: 'together', short: 'Put it together', title: 'Put it together', module: '8.5', pass: 70, minutes: 25,
    choices: [
      { id: 'both', name: 'Both hands', setup: { mode: 'together', drill: 'run-scale', lh: 'lh-rootless-4', tempo: 70, hints: false } },
      { id: 'comp', name: 'Comp it', setup: comp('lh-rootless-4', 110, { hints: false }) },
      { id: 'line', name: 'Guide tones', setup: { mode: 'lines', drill: 'guide-quarter', tempo: 110, hints: false } },
    ],
    how: ['The targets are off: play it from the chart.', 'Choose both hands together, or one of them at a brighter tempo.', 'Get through without stopping. A wrong note matters less than a lost bar.'],
  },
];

/** The steps this tune has a place for, in order. */
export function songSteps(chart: Chart, o: PathOptions = {}): PathStep[] {
  return TECHNIQUES.map(({ spots, also, ...t }): PathStep => {
    const more = also?.spots(chart, o) ?? [];
    return { ...t, spots: spots?.(chart, o) ?? [], ...(also && more.length && { also: { where: also.where, spots: more } }) };
  }).filter((t) => !t.needsSpot || t.spots.length > 0);
}

/** A step as the lesson it's practiced as, over the song's changes (`preset`: the progression open) in whatever key. */
export function stepLesson(step: PathStep, choice: string | undefined, preset: string, bars: number): Lesson {
  const c = step.choices.find((x) => x.id === choice) ?? step.choices[0]!;
  return {
    id: 'path:' + step.id, stage: 0, title: c.name ? `${step.title}: ${c.name}` : step.title, goal: step.how[0]!, idea: step.how.join(' '),
    minutes: step.minutes, pass: step.pass, required: false,
    setup: { ...c.setup, preset, key: 'default', choruses: bars >= 12 ? '1' : '2' }, // a short vamp goes round again
  };
}

// ---------------------------------------------------------------- progress, song by song
export interface StepResult { best: number; tries: number; passed: boolean; tempo: number } // tempo: the fastest it passed at (0: by hand, or not yet)
export interface OwnStep { id: string; text: string; done: boolean }
export interface SongProgress { steps: Record<string, StepResult>; picks: Record<string, string>; own: OwnStep[]; at?: string }
export type PathStore = Record<string, SongProgress>;
export const emptyProgress = (): SongProgress => ({ steps: {}, picks: {}, own: [] });
export const MAX_OWN = 20, MAX_OWN_TEXT = 120;

/** Which song progress is kept under: the progression's id, or, for the scratch chart, its chords. */
export function songKey(preset: string, text: string): string {
  if (preset !== 'custom') return preset;
  let h = 5381;
  for (const ch of text.replace(/\s+/g, ' ').trim()) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return 'custom:' + h.toString(36);
}

/** A graded run of a step at `tempo`. Once passed it stays passed. */
export function recordStep(p: SongProgress, step: Pick<PathStep, 'id' | 'pass'>, pct: number, tempo: number): SongProgress {
  const was = p.steps[step.id], ok = pct >= step.pass;
  return { ...p, steps: { ...p.steps, [step.id]: {
    best: Math.max(was?.best ?? 0, pct), tries: (was?.tries ?? 0) + 1, passed: (was?.passed ?? false) || ok, tempo: Math.max(was?.tempo ?? 0, ok ? tempo : 0),
  } } };
}
/** Tick a step by hand, or take the tick away. */
export const tickStep = (p: SongProgress, id: string): SongProgress => {
  const was = p.steps[id] ?? { best: 0, tries: 0, passed: false, tempo: 0 };
  return { ...p, steps: { ...p.steps, [id]: { ...was, passed: !was.passed } } };
};
export function addOwn(p: SongProgress, id: string, text: string): SongProgress {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, MAX_OWN_TEXT);
  return t && p.own.length < MAX_OWN ? { ...p, own: [...p.own, { id, text: t, done: false }] } : p;
}
export const tickOwn = (p: SongProgress, id: string): SongProgress => ({ ...p, own: p.own.map((o) => (o.id === id ? { ...o, done: !o.done } : o)) });
export const removeOwn = (p: SongProgress, id: string): SongProgress => ({ ...p, own: p.own.filter((o) => o.id !== id) });

/** The first step not done, the player's own after the rest (null: all done). */
export const nextStep = (steps: readonly PathStep[], p: SongProgress): string | null =>
  steps.find((s) => !p.steps[s.id]?.passed)?.id ?? p.own.find((o) => !o.done)?.id ?? null;

/** Progress from storage: malformed entries dropped. */
export function parsePaths(raw: unknown): PathStore {
  const out: PathStore = {}, obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
  const num = (x: unknown, max: number) => Math.round(Math.max(0, Math.min(max, Number(x) || 0)));
  for (const [key, v] of Object.entries(obj(raw))) {
    const r = obj(v), p = emptyProgress();
    for (const t of TECHNIQUES) {
      const s = obj(r.steps)[t.id];
      if (s && typeof s === 'object') { const x = obj(s); p.steps[t.id] = { best: num(x.best, 100), tries: num(x.tries, 1e6), passed: x.passed === true, tempo: num(x.tempo, 400) }; }
      const pick = obj(r.picks)[t.id];
      if (t.choices.some((c) => c.id === pick)) p.picks[t.id] = pick as string;
    }
    if (Array.isArray(r.own)) for (const o of r.own.slice(0, MAX_OWN)) {
      const x = obj(o);
      if (typeof x.id === 'string' && typeof x.text === 'string' && x.text.trim()) p.own.push({ id: x.id, text: x.text.slice(0, MAX_OWN_TEXT), done: x.done === true });
    }
    if (typeof r.at === 'string') p.at = r.at;
    out[key] = p;
  }
  return out;
}
