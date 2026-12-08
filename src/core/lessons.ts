// Lessons: a graded path through the app's drills, simplest first. Each lesson is a ready-made setup (tab, drill,
// changes, key, tempo) with a goal and a pass mark. Pure data and list ops; storage lives in ui/settings.

export type LessonMode = 'lines' | 'comping' | 'together';

export interface LessonSetup {
  mode: LessonMode;
  drill: string; // the open tab's drill (Together: the right hand's run)
  lh?: string; // Together: the left hand's voicing drill
  preset: string; // a built-in progression
  key: string; // 'all' | 'default' | a key name
  tempo: number;
  choruses: '1' | '2' | '4' | '8';
  hints: boolean; // Show targets
}

export interface Lesson {
  id: string;
  level: number; // 1 = first steps
  title: string;
  goal: string; // what to aim for, one or two sentences
  minutes: number; // a sensible time to spend on it in one sitting
  pass: number; // accuracy (0-100) that passes it
  setup: LessonSetup;
}

export interface LessonLevel { level: number; name: string; blurb: string }

export const LESSON_LEVELS: LessonLevel[] = [
  { level: 1, name: 'First steps', blurb: 'Single notes: find the 3rd and 7th of each chord and move smoothly between them.' },
  { level: 2, name: 'Chord tones and keys', blurb: 'Every beat, every chord tone, and the same changes in all twelve keys.' },
  { level: 3, name: 'Left-hand shells', blurb: 'Two- and three-note voicings: the sound of the chord with the least in your hand.' },
  { level: 4, name: 'Rootless voicings', blurb: 'Four-note A and B voicings, the standard left hand under a solo.' },
  { level: 5, name: 'Hands together and tunes', blurb: 'Both hands at once, an invented solo to learn, and a whole tune without the targets.' },
];

const L = (id: string, level: number, title: string, goal: string, minutes: number, pass: number, setup: LessonSetup): Lesson =>
  ({ id, level, title, goal, minutes, pass, setup });
const lines = (drill: string, preset: string, key: string, tempo: number, extra: Partial<LessonSetup> = {}): LessonSetup =>
  ({ mode: 'lines', drill, preset, key, tempo, choruses: '2', hints: true, ...extra });
const comp = (drill: string, preset: string, key: string, tempo: number, extra: Partial<LessonSetup> = {}): LessonSetup =>
  ({ mode: 'comping', drill, preset, key, tempo, choruses: '2', hints: true, ...extra });

export const LESSONS: Lesson[] = [
  // 1 · First steps
  L('l1-guide-slow', 1, 'Guide tones, slowly', 'Play the 3rd or 7th of each chord on beats 1 and 3. At each change, move to the closest one.', 15, 80,
    lines('guide-half', '251-long', 'C', 60)),
  L('l1-guide-80', 1, 'Guide tones at 80', 'The same line, a little faster. Keep the moves small: often a half step, or no move at all.', 15, 85,
    lines('guide-half', '251-long', 'C', 80)),
  L('l1-guide-minor', 1, 'Guide tones in minor', 'The minor ii–V–i: the half-diminished ii and the ♭9 on the V change the guide tones you land on.', 15, 80,
    lines('guide-half', '251-minor', 'C', 70)),
  L('l1-guide-quarter', 1, 'Guide tones on every beat', 'Quarter notes now: a 3rd or 7th on every beat, and the nearest one at each change.', 15, 80,
    lines('guide-quarter', '251-long', 'C', 80)),
  // 2 · Chord tones and keys
  L('l2-chord-tones', 2, 'Chord tones in quarters', 'Root, 3rd, 5th or 7th on every beat. Try to walk up and down the chord rather than jumping.', 15, 80,
    lines('chord-quarter', '251-long', 'C', 80)),
  L('l2-turnaround', 2, 'The turnaround', 'I–vi–ii–V: four chords in two bars, so the changes come twice as fast.', 15, 80,
    lines('chord-quarter', 'turnaround', 'C', 80)),
  L('l2-all-keys', 2, 'Guide tones in all 12 keys', 'The ii–V–I through the cycle of 4ths. Slow down rather than stop: it keeps going.', 20, 75,
    lines('guide-half', '251-long', 'all', 70, { choruses: '1' })),
  L('l2-blues', 2, 'Blues in F', 'Guide tones on every beat through a jazz blues. Listen for the 3rd of each dominant.', 20, 80,
    lines('guide-quarter', 'blues', 'F', 90)),
  // 3 · Left-hand shells
  L('l3-pairs', 3, 'Guide-tone pairs', 'The 3rd and 7th together in the left hand, no root. Each change, one note moves a step and the other stays.', 15, 80,
    comp('lh-guide-pairs', '251-long', 'C', 70)),
  L('l3-shells', 3, 'Three-note shells', 'Root on the bottom, 3rd and 7th above it. Low and short, out of the right hand\'s way.', 15, 80,
    comp('lh-shells-3', '251-long', 'C', 80)),
  L('l3-pairs-keys', 3, 'Pairs in all 12 keys', 'Guide-tone pairs through the cycle of 4ths: the same two moves, twelve times.', 20, 75,
    comp('lh-guide-pairs', '251-long', 'all', 70, { choruses: '1' })),
  L('l3-shells-blues', 3, 'Shells on the blues', 'Three-note shells through a blues in F. The dominants are where the 3rd and 7th swap places.', 20, 80,
    comp('lh-shells-3', 'blues', 'F', 90)),
  // 4 · Rootless voicings
  L('l4-rootless', 4, 'Rootless A and B', 'Four notes, no root: 3·5·7·9 or 7·9·3·5. Alternate the two shapes and the hand barely moves.', 20, 75,
    comp('lh-rootless-4', '251-long', 'C', 70)),
  L('l4-rootless-minor', 4, 'Rootless in minor', 'The minor ii–V–i in rootless voicings: the ♭9 and ♭13 colour the V.', 20, 75,
    comp('lh-rootless-4', '251-minor', 'C', 70)),
  L('l4-rootless-keys', 4, 'Rootless in all 12 keys', 'Through the cycle of 4ths. Watch your range: switch A to B before you run off the bottom.', 25, 70,
    comp('lh-rootless-4', '251-long', 'all', 80, { choruses: '1' })),
  L('l4-rhythm', 4, 'Rhythm changes', 'Rootless voicings through the A section of Rhythm changes in B♭: two chords to a bar.', 25, 75,
    comp('lh-rootless-4', 'rhythm-a', 'Bb', 100)),
  // 5 · Hands together and tunes
  L('l5-together-scale', 5, 'Scale runs over pairs', 'Right hand runs each chord\'s scale in eighths; left hand plays guide-tone pairs.', 20, 70,
    { mode: 'together', drill: 'run-scale', lh: 'lh-guide-pairs', preset: '251-long', key: 'C', tempo: 70, choruses: '2', hints: true }),
  L('l5-together-thirds', 5, '3rds over shells', 'The scale in 3rds in the right hand over three-note shells in the left.', 20, 70,
    { mode: 'together', drill: 'run-thirds', lh: 'lh-shells-3', preset: '251-long', key: 'C', tempo: 80, choruses: '2', hints: true }),
  L('l5-solo', 5, 'Learn a generated solo', 'The same solo every chorus: play it back note for note until it\'s yours.', 20, 70,
    lines('solo-bebop', '251-long', 'C', 80, { choruses: '4' })),
  L('l5-autumn-comp', 5, 'Autumn Leaves, comping', 'Rootless voicings through the whole tune, with the targets off.', 25, 75,
    comp('lh-rootless-4', 'autumn', 'default', 110, { choruses: '1', hints: false })),
  L('l5-autumn-lines', 5, 'Autumn Leaves, lines', 'Guide tones on every beat through the whole tune, targets off, at a medium swing.', 25, 80,
    lines('guide-quarter', 'autumn', 'default', 130, { choruses: '1', hints: false })),
];

const BY_ID = new Map(LESSONS.map((l) => [l.id, l]));
export const getLesson = (id: string): Lesson | undefined => BY_ID.get(id);
export const lessonsAt = (level: number): Lesson[] => LESSONS.filter((l) => l.level === level);

// ---------------------------------------------------------------- progress
export interface LessonResult { best: number; tries: number; passed: boolean; last: string } // last: ISO date
export type LessonProgress = Record<string, LessonResult>;

/** Accuracy as a whole percentage, or null when nothing was graded. */
export function scorePct(correct: number, total: number): number | null {
  return total > 0 ? Math.round((100 * correct) / total) : null;
}

/** Record one graded run of a lesson. Once passed it stays passed. */
export function recordResult(p: LessonProgress, id: string, pct: number, date: string): LessonProgress {
  const lesson = getLesson(id);
  if (!lesson) return p;
  const was = p[id];
  return {
    ...p,
    [id]: {
      best: Math.max(was?.best ?? 0, pct),
      tries: (was?.tries ?? 0) + 1,
      passed: (was?.passed ?? false) || pct >= lesson.pass,
      last: date,
    },
  };
}

/** Mark a lesson passed (or not) by hand. */
export function setPassed(p: LessonProgress, id: string, passed: boolean, date: string): LessonProgress {
  if (!getLesson(id)) return p;
  const was = p[id] ?? { best: 0, tries: 0, passed: false, last: date };
  return { ...p, [id]: { ...was, passed } };
}

/** The first lesson not yet passed, in order (null when all are). */
export function nextLesson(p: LessonProgress): Lesson | null {
  return LESSONS.find((l) => !p[l.id]?.passed) ?? null;
}

/** A lesson to review: the passed one Practiced longest ago (ties: the later in the course). Null if none passed. */
export function reviewLesson(p: LessonProgress): Lesson | null {
  let best: Lesson | null = null;
  for (const l of LESSONS) {
    const r = p[l.id];
    if (!r?.passed) continue;
    if (!best || r.last <= p[best.id]!.last) best = l;
  }
  return best;
}

export function passedCount(p: LessonProgress): number {
  return LESSONS.filter((l) => p[l.id]?.passed).length;
}

/** Progress from storage: unknown lessons and malformed entries dropped. */
export function parseProgress(raw: unknown): LessonProgress {
  const out: LessonProgress = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!getLesson(id) || !v || typeof v !== 'object') continue;
    const r = v as Partial<LessonResult>;
    out[id] = {
      best: Math.max(0, Math.min(100, Math.round(+(r.best ?? 0)) || 0)),
      tries: Math.max(0, Math.round(+(r.tries ?? 0)) || 0),
      passed: r.passed === true,
      last: typeof r.last === 'string' ? r.last : '',
    };
  }
  return out;
}
