// Lessons: a path through the app's drills in eight stages, simplest first. Each lesson is a
// ready-made setup (tab, drill, changes, key, tempo) with a goal and a pass mark. A stage is complete when its required
// lessons are passed and its self-checks (what the app can't hear) are ticked; nothing is locked. Pure data and list
// ops; storage lives in ui/settings.
import type { Feel } from './backing';
import { LESSON_IDEAS } from './lessonIdeas';
import type { Approach, DomSub, TensionWhich } from './reharm';
import type { Turn } from './runs';

export type LessonMode = 'lines' | 'comping' | 'together';

/** Comping's Reharm switches a lesson turns on; the rest are off. */
export interface LessonReharm { sus?: boolean; tension?: boolean; secondary?: boolean; minorIv?: boolean; domSub?: DomSub; approach?: Approach }

/** How a run lesson is played: its note length, and where it turns around. */
export interface LessonRun { notes: 'eighths' | 'quarters'; turn: Turn }
/** A run lesson that doesn't say: set up so, but not held to it. */
export const DEFAULT_RUN: LessonRun = { notes: 'eighths', turn: 'change' };

export interface LessonSetup {
  mode: LessonMode;
  drill: string; // the open tab's drill (Together: the right hand's run or target line)
  lh?: string; // Together: the left hand's voicing drill
  preset: string; // a built-in progression
  key: string; // 'all' | 'default' | a key name
  tempo: number; // the slowest it counts at
  choruses: '1' | '2' | '4' | '8'; // the fewest it counts with
  hints: boolean; // Show targets
  reharm?: LessonReharm; // Comping only
  tensionWhich?: TensionWhich; // with reharm.tension: which dominants (default resolving); a run isn't held to it
  feel?: Feel; // default swing
  run?: LessonRun; // run drills only: what the lesson is about, so it counts only so
}

export interface Lesson {
  id: string;
  stage: number; // 1 = foundations
  title: string;
  goal: string; // what to aim for, one or two sentences
  idea: string; // the theory behind it, in a few sentences (core/lessonIdeas)
  minutes: number; // a sensible time to spend on it in one sitting
  pass: number; // accuracy (0-100) that passes it
  required: boolean; // counts toward completing its stage
  setup: LessonSetup;
}

/** A run lesson's own way of playing, in words. */
const runWords = (r: LessonRun): string =>
  `${r.notes === 'quarters' ? 'One note a beat' : 'Eighth notes'}, from any note of the first scale, turning ${r.turn === 'edges' ? 'only at the top and bottom of your range' : 'at each new chord'}.`;

/** What to do on the practice screen, after the goal: which hands, how much, how fast, what passes. */
export function howTo(l: Lesson, wide = false): string {
  const u = l.setup;
  const hands = u.mode === 'together' ? 'both hands' : u.mode === 'comping' ? (wide ? 'both hands' : 'your left hand') : 'your right hand';
  const much = u.key === 'all' ? 'through all 12 keys' : u.choruses === '1' ? 'once through' : `for ${u.choruses} choruses`;
  return `Press Start (or Space), wait for the count-in, then play with ${hands} ${much}, to the end.${u.run ? ` ${runWords(u.run)}` : ''} ${u.tempo} bpm or faster; ${l.pass}% right passes.`
    + (u.hints ? '' : ' The targets are off: play it from the chart.');
}

export interface SelfCheck { id: string; text: string }
export interface Stage {
  stage: number;
  name: string;
  blurb: string;
  tune: string; // the progression it's paired with (a preset; one of its lessons plays it)
  checks: SelfCheck[]; // what the player judges for themselves
}

export const STAGES: Stage[] = [
  { stage: 1, name: 'Foundations', blurb: 'Triads, 7th chords and the ii–V–I: know what is in a chord before you voice it.', tune: 'turnaround',
    checks: [{ id: 'c1-spell', text: 'In any key, I can name the three chords of the ii–V–I within 5 seconds, then say the notes in each. In C: Dm7 (D F A C), G7 (G B D F), Cmaj7 (C E G B).' }] },
  { stage: 2, name: 'Shells', blurb: 'The 3rd and 7th say what a chord is. Find them, then lead them through the changes.', tune: 'blues',
    checks: [{ id: 'c2-keys', text: 'I can play three-note voicings (root, 3rd and 7th) through a ii–V–I in all 12 keys: once starting with the 3rd on top, once with the 7th on top.' }] },
  { stage: 3, name: 'Color', blurb: 'Sus chords, one more note on the shell, and the tritone sub.', tune: 'autumn',
    checks: [
      { id: 'c3-phryg', text: 'I can play a Phrygian chord (the root with its ♭9, 4 and 5) and resolve it down a 5th. On G: G in the left hand, A♭ C D in the right, then a C chord.' },
      { id: 'c3-comp', text: 'I can play the chords of a whole tune, adding a 9th or 13th to some and swapping at least one V for its tritone sub (D♭7 instead of G7).' },
    ] },
  { stage: 4, name: 'Left hand', blurb: 'Rootless voicings, altered dominants, and a left hand that keeps going under a line.', tune: 'rhythm-a',
    checks: [{ id: 'c4-melody', text: 'I can play a simple melody in my right hand while my left keeps rootless voicings going (3 5 7 9 or 7 9 3 5), without stopping.' }] },
  { stage: 5, name: 'Scales', blurb: 'A scale for each chord, major and melodic minor: run it, break it into 3rds, carry it through a tune.', tune: 'autumn',
    checks: [{ id: 'c5-solo', text: 'I can improvise over a ii–V–I and name the scale I am using on each chord. In C: D Dorian, G Mixolydian, C major.' }] },
  { stage: 6, name: 'Modern sounds', blurb: 'So What voicings, stacked 4ths, upper-structure triads and pentatonics.', tune: 'blues',
    checks: [
      { id: 'c6-penta', text: 'I can improvise over a ii–V–I using only one pentatonic scale. In C: G A B D E over all three chords.' },
      { id: 'c6-two', text: 'I can use two sounds from this stage in one tune: So What chords, chords in 4ths, upper structures or pentatonics.' },
    ] },
  { stage: 7, name: 'Two-hand styles', blurb: 'Stacked 5ths, Bud Powell shells and block chords: pick the voicing that suits the moment.', tune: 'autumn',
    checks: [
      { id: 'c7-four', text: 'I can play the root, ♭3, 5 and 6 of a minor chord (C E♭ G A on C minor) one note at a time up the keyboard and back, in time.' },
      { id: 'c7-block', text: 'I can play a melody I know in block chords: a full chord under every melody note, both hands moving together.' },
      { id: 'c7-stride', text: 'I can keep a stride left hand going through a 12-bar blues: a low bass note on beats 1 and 3, a chord on 2 and 4.' },
      { id: 'c7-styles', text: 'I can play one tune in two styles from this stage, such as Bud Powell shells the first time and block chords the second.' },
    ] },
  { stage: 8, name: 'Real playing', blurb: 'Whole tunes at tempo with the targets off, a Latin feel, and rhythm of your own.', tune: 'autumn',
    checks: [
      { id: 'c8-rhythm', text: 'I can play the chords of a tune once through in a rhythm I made up, and always know which bar I am in.' },
      { id: 'c8-latin', text: 'I can repeat a two-bar montuno (a syncopated Latin piano pattern) steadily over a ii–V–I, feeling the clave under it: three hits in one bar, two in the other.' },
      { id: 'c8-set', text: 'I can play three tunes in a row from memory.' },
    ] },
];

type Extra = Partial<LessonSetup>;
const L = (id: string, title: string, goal: string, minutes: number, pass: number, setup: LessonSetup, required = true): Lesson =>
  ({ id, stage: +id[1]!, title, goal, idea: LESSON_IDEAS[id]!, minutes, pass, required, setup });
const lines = (drill: string, preset: string, key: string, tempo: number, extra: Extra = {}): LessonSetup =>
  ({ mode: 'lines', drill, preset, key, tempo, choruses: '2', hints: true, ...extra });
const comp = (drill: string, preset: string, key: string, tempo: number, extra: Extra = {}): LessonSetup =>
  ({ ...lines(drill, preset, key, tempo, extra), mode: 'comping' });
const both = (drill: string, lh: string, preset: string, key: string, tempo: number, extra: Extra = {}): LessonSetup =>
  ({ ...lines(drill, preset, key, tempo, extra), mode: 'together', lh });
const ONCE: Extra = { choruses: '1' };
const BLIND: Extra = { choruses: '1', hints: false };
const LINK: Extra = { choruses: '4', run: { notes: 'quarters', turn: 'edges' } }; // one line through the changes, a note a beat

/** In order, stage by stage, module by module (MODULES): an id is its stage and a word. */
export const LESSONS: Lesson[] = [
  // 1 · Foundations
  // 1.1 Inside the chord
  L('s1-tones', 'Chord tones, slowly', 'Root, 3rd, 5th or 7th on every beat of a ii–V–I. Try to walk up and down the chord rather than jumping.', 15, 80,
    lines('chord-quarter', '251-long', 'C', 60)),
  L('s1-triads', 'Broken triads', 'A triad on each step of the chord\'s scale, one note at a time. Say its name as you play it.', 15, 70,
    lines('run-triads', '251-long', 'C', 60)),
  // 1.2 The seven chords of a key
  L('s1-diatonic', 'Up through the key', 'Seven chords, one on each note of C major. Play each one\'s own tones and say its number as it arrives: one, two, three…', 15, 80,
    lines('chord-quarter', 'diatonic', 'C', 70)),
  L('s1-modes', 'A mode for each chord', 'Run the scale of each chord as you climb. The notes never leave C major; only the starting point changes.', 15, 70,
    lines('run-scale', 'diatonic', 'C', 70)),
  L('s1-diatonic-keys', 'Seven chords, all 12 keys', 'The same climb in every key, round the cycle. Name the key before its first chord comes.', 20, 70,
    lines('chord-quarter', 'diatonic', 'all', 90, ONCE), false),
  // 1.3 Through the changes
  L('s1-minor', 'Chord tones in minor', 'The minor ii–V–i: a half-diminished ii, and a ♭9 on the V.', 15, 80,
    lines('chord-quarter', '251-minor', 'C', 60)),
  L('s1-keys', 'Chord tones in all 12 keys', 'The ii–V–I through the cycle of 4ths. Slow is fine; stopping is not.', 20, 75,
    lines('chord-quarter', '251-long', 'all', 60, ONCE)),
  L('s1-turnaround', 'The turnaround', 'I–vi–ii–V with a dominant vi: four chords in two bars, so the changes come twice as fast.', 15, 80,
    lines('chord-quarter', 'turnaround', 'C', 80)),
  // 2 · Shells
  // 2.1 Guide tones
  L('s2-guide', 'Guide tones, slowly', 'Play the 3rd or 7th of each chord on beats 1 and 3. At each change, move to the closest one.', 15, 80,
    lines('guide-half', '251-long', 'C', 60)),
  L('s2-guide-minor', 'Guide tones in minor', 'The same idea through a minor ii–V–i. Listen for the ii\'s 7th falling to the V\'s 3rd.', 15, 80,
    lines('guide-half', '251-minor', 'C', 70), false),
  L('s2-guide-keys', 'Guide tones in all 12 keys', 'The ii–V–I through the cycle of 4ths, one guide tone at a time.', 20, 75,
    lines('guide-half', '251-long', 'all', 70, ONCE)),
  L('s2-pairs', 'Guide-tone pairs', 'The 3rd and 7th together in the left hand, no root. Going round the ii–V–I, one note steps down and the other stays.', 15, 80,
    comp('lh-guide-pairs', '251-long', 'C', 70)),
  // 2.2 Three-note voicings
  L('s2-shells', 'Three-note voicings', 'Root in the left hand, 3rd and 7th in the right. Then run it again starting with the other note on top.', 15, 80,
    comp('wide-shells', '251-long', 'C', 70)),
  L('s2-shells-keys', 'Three-note voicings, all 12 keys', 'Through the cycle of 4ths without a stop: the right hand always takes the nearest 3rd and 7th.', 20, 75,
    comp('wide-shells', '251-long', 'all', 70, ONCE)),
  L('s2-shells-down', 'Three keys in a row', 'ii–V–I in C, then B♭, then A♭. At each join, let the right hand go to the nearest 3rd and 7th.', 15, 80,
    comp('wide-shells', '251-down', 'C', 80)),
  L('s2-lh', 'Shells in one hand', 'The same three notes in the left hand alone, low and short.', 15, 80,
    comp('lh-shells-3', '251-long', 'C', 80), false),
  // 2.3 On the blues
  L('s2-blues-lines', 'Guide tones on the blues', 'A guide tone on every beat through a jazz blues in F. Listen for the 3rd of each dominant.', 20, 80,
    lines('guide-quarter', 'blues', 'F', 90), false),
  L('s2-blues', 'Three-note voicings on the blues', 'The same voicings through a blues in F, one chord to a bar and sometimes two.', 20, 80,
    comp('wide-shells', 'blues', 'F', 90)),
  // 3 · Color
  // 3.1 Sus and Phrygian
  L('s3-sus', 'Sus, then the dominant', 'The V waits as a sus chord, then resolves: the 4th falls a half step to the 3rd.', 15, 80,
    comp('wide-shells', '251-long', 'C', 70, { reharm: { sus: true } })),
  L('s3-sus-open', 'Let it hang', 'A sus chord that goes straight to the I. Five notes, and no hurry to resolve.', 15, 70,
    comp('wide-spread', 'sus-1', 'C', 70)),
  L('s3-phryg', 'The Phrygian chord', 'Two bars of G Phrygian, then home to C. Hear the A♭ press on the G before it lets go.', 15, 70,
    comp('wide-spread', 'phrygian-1', 'C', 60)),
  L('s3-phryg-scale', 'The Phrygian scale', 'Run the scale of the Phrygian chord, then the major scale it falls into.', 15, 70,
    lines('run-scale', 'phrygian-1', 'C', 70), false),
  // 3.2 Added notes
  L('s3-added', 'Add the 5th and 9th', 'Root and a guide tone in the left hand, three close notes in the right: the shell with its colors on.', 20, 70,
    comp('wide-spread', '251-long', 'C', 60)),
  L('s3-added-keys', 'Added notes, all 12 keys', 'The same five-note chords through the cycle of 4ths.', 25, 65,
    comp('wide-spread', '251-long', 'all', 60, ONCE), false),
  // 3.3 Darker chords
  L('s3-dark', 'Half-diminished and minor-major', 'The full minor cadence with both hands: half-diminished, altered, then a minor chord with a major 7th to rest on.', 20, 70,
    comp('wide-spread', '251-alt', 'C', 60)),
  L('s3-dim', 'Passing diminished', 'Diminished chords fill the gaps between C, Dm and Em. Follow the bass up by half steps.', 20, 65,
    comp('wide-spread', 'passing-dim', 'C', 60)),
  L('s3-aug', 'The augmented V', 'G7 with its 5th raised. Listen for D♯ stepping up into the E of the C chord.', 15, 70,
    comp('wide-spread', 'whole-tone', 'C', 60), false),
  // 3.4 Tritone subs
  L('s3-tritone', 'The tritone sub in two notes', 'The V becomes the dominant a tritone away. The guide tones are the same two keys: the 3rd and 7th trade names.', 15, 80,
    comp('lh-guide-pairs', '251-long', 'C', 70, { reharm: { domSub: 'tritone' } })),
  L('s3-tritone-shells', 'Tritone subs with the root', 'Now with the root under it: the bass slides down by half steps, ii to ♭II to I.', 15, 80,
    comp('wide-shells', '251-long', 'C', 80, { reharm: { domSub: 'tritone' } })),
  L('s3-tritone-ii', 'The sub with its own ii', 'A♭m7 D♭7 to Cmaj7: a ii–V from the far side of the cycle that still lands at home.', 15, 80,
    comp('wide-shells', '251-tritone', 'C', 70)),
  L('s3-autumn', 'Autumn Leaves with subs', 'Three-note voicings through the whole tune, with a tritone sub at every V that resolves.', 25, 75,
    comp('wide-shells', 'autumn', 'default', 90, { ...ONCE, reharm: { domSub: 'tritone' } })),
  // 4 · Left hand
  // 4.1 Rootless A and B
  L('s4-rootless', 'Rootless A and B', 'Four notes, no root: 3·5·7·9 or 7·9·3·5. Alternate the two shapes and the hand barely moves.', 20, 75,
    comp('lh-rootless-4', '251-long', 'C', 70)),
  L('s4-minor', 'Rootless in minor', 'The minor ii–V–i in rootless voicings, with the ♭9 on the V.', 20, 75,
    comp('lh-rootless-4', '251-minor', 'C', 70)),
  L('s4-keys', 'Rootless in all 12 keys', 'Through the cycle of 4ths. Watch your range: switch A to B before you run off the bottom.', 25, 70,
    comp('lh-rootless-4', '251-long', 'all', 80, ONCE)),
  L('s4-cycle', 'Dominants round the cycle', 'Twelve dominants in a row, a bar each. The hand alternates between the two shapes and creeps down by half steps.', 20, 75,
    comp('lh-rootless-4', 'dom-cycle', 'default', 60)),
  L('s4-down', 'Three keys, one hand', 'ii–V–I in C, B♭ and A♭ with rootless voicings. The I of one key becomes the ii of the next when its 3rd drops.', 20, 75,
    comp('lh-rootless-4', '251-down', 'C', 90)),
  // 4.2 Altered dominants
  L('s4-altered', 'Alter the dominant', 'The same shapes, but the V must carry an altered note: ♭9, ♯9 or ♭13.', 20, 75,
    comp('lh-rootless-alt', '251-long', 'C', 70)),
  L('s4-minor-alt', 'The altered minor cadence', 'Half-diminished, altered, minor-major: the darkest ii–V–i, in one hand.', 20, 70,
    comp('lh-rootless-4', '251-alt', 'C', 60)),
  L('s4-alt-cycle', 'Altered, round the cycle', 'Twelve altered dominants, a bar each. If one stops you, find the plain dominant a tritone away: it is the same shape.', 25, 65,
    comp('lh-rootless-4', 'alt-cycle', 'default', 60)),
  L('s4-sus', 'Sus in one hand', 'Your Dm7 shape over a G in the bass is G7sus. Hold it for two bars, then come home.', 15, 75,
    comp('lh-rootless-4', 'sus-1', 'C', 70), false),
  // 4.3 In use
  L('s4-under', 'Under a simple line', 'Rootless voicings in the left hand while the right plays a guide-tone line in half notes.', 20, 70,
    both('guide-half', 'lh-rootless-4', '251-long', 'C', 60)),
  L('s4-rhythm', 'Rhythm changes', 'Rootless voicings through the A section in B♭: two chords to a bar.', 25, 75,
    comp('lh-rootless-4', 'rhythm-a', 'Bb', 100)),
  // 5 · Scales
  // 5.1 Chord scales
  L('s5-scale', 'A scale for each chord', 'Run each chord\'s scale in the right hand. The chart names it; keep going into the next one from where you are.', 15, 75,
    lines('run-scale', '251-long', 'C', 70)),
  L('s5-keys', 'Scales in all 12 keys', 'Scale runs over the ii–V–I through the cycle of 4ths.', 25, 70,
    lines('run-scale', '251-long', 'all', 70, ONCE)),
  // 5.2 Melodic minor
  L('s5-minor', 'The sound of melodic minor', 'Run the scale of each chord in an altered minor ii–V–i. Say each scale\'s name before you start.', 20, 65,
    lines('run-scale', '251-alt', 'C', 60)),
  L('s5-half-dim', 'Two scales for half-diminished', 'The plain minor ii–V–i. Play it with the scales as given, then pick another for the ii.', 20, 70,
    lines('run-scale', '251-minor', 'C', 70), false),
  L('s5-alt-cycle', 'Altered scales round the cycle', 'An altered scale for each of 12 dominants, a bar each. Think of melodic minor a half step above the root.', 25, 60,
    lines('run-scale', 'alt-cycle', 'default', 60)),
  // 5.3 Diminished and whole tone
  L('s5-dim', 'The diminished scale', 'Half step, whole step, over 13♭9 chords round the cycle. There are only three of these scales: notice when one comes back.', 25, 60,
    lines('run-scale', 'b9-cycle', 'default', 60)),
  L('s5-dim-thirds', 'Diminished, in 3rds', 'Sixteen bars of C13♭9. Skip through the scale in pairs and hear the pattern repeat every minor 3rd.', 15, 65,
    lines('run-thirds', 'one-b9', 'C', 70, ONCE), false),
  L('s5-whole', 'The whole-tone scale', 'Six notes, all a whole step apart, over an augmented V. Then the I puts the ground back under you.', 15, 70,
    lines('run-scale', 'whole-tone', 'C', 70)),
  // 5.4 Ways to practice a scale
  L('s5-modes', 'Up one mode, down the next', 'Up an octave from C, down an octave from D, up from E. One bar each, never starting twice on the same note.', 20, 70,
    lines('run-modes', 'one-major', 'C', 70, ONCE)),
  L('s5-modes-minor', 'The same in melodic minor', 'Up one mode and down the next through C melodic minor: C major with an E♭.', 20, 65,
    lines('run-modes', 'one-m6', 'C', 70, ONCE), false),
  L('s5-thirds', 'Scales in 3rds', 'Up and down each scale in 3rds: the first step from scales to melodies.', 20, 70,
    lines('run-thirds', '251-long', 'C', 70)),
  L('s5-turn', '3rds that turn', 'Up a 3rd, then down one: C E F D, E G A F. The same pairs, now with a curl in them.', 20, 65,
    lines('run-thirds-turn', '251-long', 'C', 70), false),
  L('s5-fours', 'Scales in fours', 'Four notes up from every step. Keep all four even, and accent the first only in your head.', 20, 70,
    lines('run-fours', '251-long', 'C', 70)),
  L('s5-sevenths', 'Broken 7th chords', 'A 7th chord on each step of the scale, one note at a time.', 20, 70,
    lines('run-sevenths', '251-long', 'C', 70), false),
  // 5.5 Making lines
  L('s5-link', 'Link the scales', 'One note a beat, straight up. When the chord changes, don\'t go back to its root: play the next note up that belongs to the new scale. Turn only at the ends of your range.', 15, 75,
    lines('run-scale', '25-25', 'Bb', 60, LINK)),
  L('s5-link-both', 'Link the scales, both hands', 'The same line over rootless voicings: a chord in the left hand on each change while the right keeps walking.', 20, 70,
    both('run-scale', 'lh-rootless-4', '25-25', 'Bb', 60, LINK), false),
  L('s5-together', 'Scales over pairs', 'Right hand runs each chord\'s scale; left hand plays guide-tone pairs.', 20, 70,
    both('run-scale', 'lh-guide-pairs', '251-long', 'C', 70)),
  L('s5-solo', 'Learn a solo', 'A solo made of real jazz bars, the same every chorus: play it back note for note until it\'s yours.', 20, 70,
    lines('solo-bebop', '251-long', 'C', 80, { choruses: '4' }), false),
  L('s5-autumn', 'Autumn Leaves in scales', 'One scale run through the whole tune, never jumping when the chord changes.', 25, 70,
    lines('run-scale', 'autumn', 'default', 80, ONCE)),
  // 6 · Modern sounds
  // 6.1 So What chords
  L('s6-so-what', 'So What voicings', 'Two hands, five notes: 4ths with a 3rd on top. Keep the shape and move it.', 20, 70,
    comp('wide-so-what', '251-long', 'C', 60)),
  L('s6-so-three', 'One shape, three chords', 'Am7, Fmaj7, B♭ lydian: A D G C E fits all three. Keep your hands still and listen to the bass change what they mean.', 15, 75,
    comp('wide-so-what-scale', 'so-what-3', 'C', 60)),
  L('s6-so-scale', 'So What up the scale', 'Sixteen bars of Dm7: move the whole shape up one step of the scale each bar, an octave up and back down.', 20, 70,
    comp('wide-so-what-scale', 'one-minor', 'D', 80, ONCE)),
  L('s6-so-major', 'Up the scale on a major chord', 'The same seven chords over Cmaj7. This time home is on the 3rd: start from E A D G B.', 15, 70,
    comp('wide-so-what-scale', 'one-major', 'C', 80, ONCE)),
  L('s6-so-lydian', 'Up the scale on a lydian chord', 'Again the same seven, over F lydian. Home is on the 7th, with the ♯11 on top.', 15, 70,
    comp('wide-so-what-scale', 'one-lydian', 'F', 80, ONCE), false),
  L('s6-so-keys', 'Up the scale in all 12 keys', 'Sixteen bars of major in each key, round the cycle of 4ths. About seven minutes: rest between keys if you need to, then come back.', 25, 60,
    comp('wide-so-what-scale', 'one-major', 'all', 110, ONCE), false),
  L('s6-so-inv', 'Turn it over', 'One So What chord over Dm7, each bar in the next inversion. Watch the 3rd travel through the stack.', 15, 70,
    comp('wide-so-what-inv', 'one-minor', 'D', 70, ONCE), false),
  L('s6-modal', 'Eight bars of one chord', 'So What voicings over a modal form: move the shape while the chord stands still.', 20, 70,
    comp('wide-so-what', 'modal', 'default', 100, ONCE)),
  // 6.2 Chords in 4ths
  L('s6-fourths', 'Left-hand 4ths', 'Three notes stacked in 4ths. Open and ambiguous: let the bass say what the chord is.', 20, 70,
    comp('lh-quartal', '251-long', 'C', 70)),
  L('s6-fourths-scale', 'Left-hand 4ths up the scale', 'Sixteen bars of Dm7. Move three notes up a step each bar: D G C, E A D, F B E.', 20, 70,
    comp('lh-fourths-scale', 'one-minor', 'D', 80, ONCE)),
  L('s6-fourths-wide', 'Five-note 4ths up the scale', 'The full stack with both hands over Cmaj7, a step a bar. In each one, find the tritone.', 20, 65,
    comp('wide-fourths-scale', 'one-major', 'C', 70, ONCE)),
  L('s6-fourths-minor', '4ths for a minor home', 'Start from F B E A D over a D minor 6th and climb from there. The first chord is the one to come back to.', 20, 60,
    comp('wide-fourths-scale', 'one-m6', 'D', 70, ONCE), false),
  L('s6-sus', '4ths in two hands', 'Four notes in 4ths, where a plain dominant may stay suspended.', 20, 70,
    comp('wide-herbie', '251-long', 'C', 70), false),
  L('s6-blues', '4ths on the blues', 'Left-hand 4ths through a blues in F.', 25, 70,
    comp('lh-quartal', 'blues', 'F', 90)),
  // 6.3 Upper structures
  L('s6-upper', 'Upper structures', 'The tritone in the left hand, a triad from outside the chord in the right.', 25, 70,
    comp('wide-upper', '251-long', 'C', 60)),
  L('s6-upper-minor', 'Upper structures in minor', 'The V of a minor key takes darker triads. Hear which notes they alter.', 25, 70,
    comp('wide-upper', '251-minor', 'C', 60)),
  L('s6-upper-cycle', 'Upper structures round the cycle', 'Twelve dominants. Left hand finds the tritone, right hand names a triad and plays it.', 25, 60,
    comp('wide-upper', 'dom-cycle', 'default', 50)),
  L('s6-upper-thirds', 'Up in minor 3rds', 'Sixteen bars of C13♭9. Lift both hands a minor 3rd each bar: it is the same chord every time.', 20, 65,
    comp('wide-upper-thirds', 'one-b9', 'C', 60, ONCE)),
  // 6.4 Pentatonics
  L('s6-penta', 'One pentatonic, three chords', 'G A B D E over Dm7, G7 and Cmaj7: run the five notes and let the chords change underneath.', 15, 75,
    lines('run-penta', '251-long', 'C', 70)),
  L('s6-penta-keys', 'Pentatonics in all 12 keys', 'The pentatonic on the 5th of each key, round the cycle of 4ths. Think ahead to the next key on the long I chord.', 20, 65,
    lines('run-penta', '251-long', 'all', 70, ONCE)),
  L('s6-penta-fours', 'Pentatonics in fours', 'Four notes up from each step of the pentatonic: five notes in groups of four, so the accents keep moving.', 20, 65,
    lines('run-penta-fours', '251-long', 'C', 70), false),
  L('s6-penta-minor', 'Pentatonics on a minor cadence', 'One pentatonic for each chord of the altered minor ii–V–i. Over G7alt it is the one on D♭.', 20, 65,
    lines('run-penta', '251-alt', 'C', 60)),
  L('s6-penta-thirds', 'Pentatonics when keys fly by', 'Three keys in four bars. Think of the key, find its 5th, and play that one scale until the key changes.', 25, 60,
    lines('run-penta', 'major-thirds', 'C', 60)),
  L('s6-blues-scale', 'One blues scale', 'The F blues scale over the whole form, whatever chord goes by.', 15, 75,
    lines('run-blues', 'blues', 'F', 90), false),
  // 7 · Two-hand styles
  // 7.1 Voicings with character
  L('s7-barron', 'Stacked 5ths', 'Six notes, three in each hand, over a modal form. See one shape twice, not six notes.', 20, 65,
    comp('wide-six', 'modal', 'default', 80, ONCE)),
  L('s7-bite', 'Small with a bite', 'Three notes in the left hand, a half step at the bottom. Dm7 and G7 share the same three keys.', 20, 70,
    comp('lh-bite', '251-long', 'C', 60)),
  L('s7-bite-minor', 'Half steps in minor', 'The same idea through half-diminished, altered and minor-major.', 20, 65,
    comp('lh-bite', '251-alt', 'C', 60), false),
  L('s7-shell-4ths', 'Shell and 4ths', 'The guide tones below, three notes close above, no root.', 20, 70,
    comp('wide-shell-4ths', '251-long', 'C', 60), false),
  // 7.2 Stride and Bud Powell
  L('s7-bud', 'Two-note shells', 'The root and one guide tone, low and sparse, through the changes of a fast tune.', 15, 80,
    comp('lh-shells-2', 'rhythm-a', 'Bb', 100)),
  L('s7-bud-line', 'Two-note shells under a line', 'The same left hand while the right runs each chord\'s scale.', 20, 70,
    both('run-scale', 'lh-shells-2', '251-long', 'C', 80)),
  L('s7-bud-keys', 'Two-note shells in all 12 keys', 'Root and 7th, then root and 3rd, round the cycle. Short notes, plenty of air.', 20, 75,
    comp('lh-shells-2', '251-long', 'all', 90, ONCE), false),
  // 7.3 Four-note scales
  L('s7-four', 'Four notes for a minor cadence', 'F minor 6th, then A♭ minor 6th, then C minor 6th: four notes a chord, rolled up and down.', 20, 65,
    lines('run-minor6', '251-alt', 'C', 60)),
  L('s7-four-major', 'Four notes over ii–V–I', 'D F A B through the ii and the V, then A C E F♯ over the I for its bright ♯11.', 15, 70,
    lines('run-minor6', '251-long', 'C', 70)),
  L('s7-four-cycle', 'Four notes, altered, round the cycle', 'For each altered dominant, the minor 6th a half step up. Say its name one beat before it comes.', 25, 60,
    lines('run-minor6', 'alt-cycle', 'default', 60)),
  L('s7-four-both', 'With voicings underneath', 'The minor cadence with both hands: four-note lines above, rootless voicings below.', 25, 60,
    both('run-minor6', 'lh-rootless-4', '251-alt', 'C', 60), false),
  // 7.4 Block chords
  L('s7-drop2', 'Drop 2', 'A close chord with its second note from the top dropped an octave. Make the top note sing.', 20, 70,
    comp('wide-drop2', '251-long', 'C', 60)),
  L('s7-drop2-inv', 'Every note on top', 'One C6 chord, a new note on top each bar: C, E, G, A, and back. Look at the shape under each.', 20, 70,
    comp('wide-drop2-inv', 'one-maj6', 'C', 70, ONCE)),
  L('s7-drop2-scale', 'Up the scale in block chords', 'C6 under the chord tones and a diminished chord under the notes between. Every other bar is home.', 25, 65,
    comp('wide-drop2-scale', 'one-maj6', 'C', 60, ONCE)),
  L('s7-drop2-minor', 'The same in minor', 'C minor 6th and the diminished chord by turns. Only one note differs from the major version.', 25, 60,
    comp('wide-drop2-scale', 'one-m6', 'C', 60, ONCE), false),
  L('s7-autumn', 'Autumn Leaves in drop 2', 'Drop 2 through the whole tune: listen to the melody your top notes make.', 25, 70,
    comp('wide-drop2', 'autumn', 'default', 80, ONCE)),
  // 8 · Real playing
  // 8.1 Comping
  L('s8-basie', 'Say less', 'Three close notes up high through a blues: the 3rd, the 7th and one color, short and sparse.', 20, 70,
    comp('wide-basie', 'blues', 'F', 120)),
  L('s8-comp-alt', 'Color behind a soloist', 'Rootless voicings on the blues. Wherever a dominant falls a 5th to the next chord, alter it.', 20, 70,
    comp('lh-rootless-alt', 'blues', 'F', 110)),
  // 8.2 Latin and bossa
  L('s8-latin', 'A two-chord vamp', 'Cm7 and F7 over a Brazilian feel, in even eighths. One finger moves; the rhythm is up to you.', 15, 75,
    comp('lh-rootless-4', 'vamp', 'C', 110, { feel: 'brazilian', choruses: '4' })),
  L('s8-bossa', 'Bossa', 'Open four-note voicings over a Brazilian feel, in straight eighths. The rhythm is yours.', 20, 70,
    comp('wide-bossa', '251-long', 'C', 110, { feel: 'brazilian' }), false),
  // 8.3 Keys a major 3rd apart
  L('s8-thirds', 'Three keys in four bars', 'C, A♭ and E, each entered through its V. Take the nearest voicing and let the bass do the leaping.', 25, 65,
    comp('lh-rootless-4', 'major-thirds', 'C', 60)),
  L('s8-thirds-lines', 'A thread through it', 'Guide tones on every beat through the same changes. The line should move by step while the keys jump.', 20, 70,
    lines('guide-quarter', 'major-thirds', 'C', 70), false),
  // 8.4 The blues
  L('s8-blues', 'Blues at tempo', 'Rootless voicings through the blues, targets off.', 20, 75,
    comp('lh-rootless-4', 'blues', 'F', 130, { hints: false })),
  L('s8-blues-keys', 'The blues in all 12 keys', 'Rootless voicings through the blues, a chorus in each key. Note the keys that trip you.', 25, 65,
    comp('lh-rootless-4', 'blues', 'all', 120, ONCE), false),
  // 8.5 Two things at once
  L('s8-two', 'Pentatonics over voicings, all 12 keys', 'Right hand runs the pentatonic on the 5th of the key, left hand plays rootless voicings, round the cycle.', 25, 60,
    both('run-penta', 'lh-rootless-4', '251-long', 'all', 70, ONCE)),
  L('s8-two-tune', 'Autumn Leaves, both hands', 'One unbroken scale line over rootless voicings through the whole tune.', 25, 60,
    both('run-scale', 'lh-rootless-4', 'autumn', 'default', 70, ONCE), false),
  // 8.6 Whole tunes
  L('s8-autumn-comp', 'Autumn Leaves, comping', 'Rootless voicings through the whole tune, targets off.', 25, 75,
    comp('lh-rootless-4', 'autumn', 'default', 110, BLIND)),
  L('s8-autumn-lines', 'Autumn Leaves, lines', 'Guide tones on every beat through the whole tune, targets off, at a medium swing.', 25, 80,
    lines('guide-quarter', 'autumn', 'default', 130, BLIND)),
  L('s8-rhythm', 'Rhythm changes at tempo', 'Guide tones on every beat, two chords to a bar, targets off.', 20, 75,
    lines('guide-quarter', 'rhythm-a', 'Bb', 150, { hints: false }), false),
];

const BY_ID = new Map(LESSONS.map((l) => [l.id, l]));
/** A stage's lessons in small groups, one idea each. */
export interface Module { id: string; stage: number; name: string; lessons: string[] } // id: '6.1'
export const MODULES: Module[] = [
  { id: '1.1', stage: 1, name: 'Inside the chord', lessons: ['s1-tones', 's1-triads'] },
  { id: '1.2', stage: 1, name: 'The seven chords of a key', lessons: ['s1-diatonic', 's1-modes', 's1-diatonic-keys'] },
  { id: '1.3', stage: 1, name: 'Through the changes', lessons: ['s1-minor', 's1-keys', 's1-turnaround'] },
  { id: '2.1', stage: 2, name: 'Guide tones', lessons: ['s2-guide', 's2-guide-minor', 's2-guide-keys', 's2-pairs'] },
  { id: '2.2', stage: 2, name: 'Three-note voicings', lessons: ['s2-shells', 's2-shells-keys', 's2-shells-down', 's2-lh'] },
  { id: '2.3', stage: 2, name: 'On the blues', lessons: ['s2-blues-lines', 's2-blues'] },
  { id: '3.1', stage: 3, name: 'Sus and Phrygian', lessons: ['s3-sus', 's3-sus-open', 's3-phryg', 's3-phryg-scale'] },
  { id: '3.2', stage: 3, name: 'Added notes', lessons: ['s3-added', 's3-added-keys'] },
  { id: '3.3', stage: 3, name: 'Darker chords', lessons: ['s3-dark', 's3-dim', 's3-aug'] },
  { id: '3.4', stage: 3, name: 'Tritone subs', lessons: ['s3-tritone', 's3-tritone-shells', 's3-tritone-ii', 's3-autumn'] },
  { id: '4.1', stage: 4, name: 'Rootless A and B', lessons: ['s4-rootless', 's4-minor', 's4-keys', 's4-cycle', 's4-down'] },
  { id: '4.2', stage: 4, name: 'Altered dominants', lessons: ['s4-altered', 's4-minor-alt', 's4-alt-cycle', 's4-sus'] },
  { id: '4.3', stage: 4, name: 'In use', lessons: ['s4-under', 's4-rhythm'] },
  { id: '5.1', stage: 5, name: 'Chord scales', lessons: ['s5-scale', 's5-keys'] },
  { id: '5.2', stage: 5, name: 'Melodic minor', lessons: ['s5-minor', 's5-half-dim', 's5-alt-cycle'] },
  { id: '5.3', stage: 5, name: 'Diminished and whole tone', lessons: ['s5-dim', 's5-dim-thirds', 's5-whole'] },
  { id: '5.4', stage: 5, name: 'Ways to practice a scale', lessons: ['s5-modes', 's5-modes-minor', 's5-thirds', 's5-turn', 's5-fours', 's5-sevenths'] },
  { id: '5.5', stage: 5, name: 'Making lines', lessons: ['s5-link', 's5-link-both', 's5-together', 's5-solo', 's5-autumn'] },
  { id: '6.1', stage: 6, name: 'So What chords', lessons: ['s6-so-what', 's6-so-three', 's6-so-scale', 's6-so-major', 's6-so-lydian', 's6-so-keys', 's6-so-inv', 's6-modal'] },
  { id: '6.2', stage: 6, name: 'Chords in 4ths', lessons: ['s6-fourths', 's6-fourths-scale', 's6-fourths-wide', 's6-fourths-minor', 's6-sus', 's6-blues'] },
  { id: '6.3', stage: 6, name: 'Upper structures', lessons: ['s6-upper', 's6-upper-minor', 's6-upper-cycle', 's6-upper-thirds'] },
  { id: '6.4', stage: 6, name: 'Pentatonics', lessons: ['s6-penta', 's6-penta-keys', 's6-penta-fours', 's6-penta-minor', 's6-penta-thirds', 's6-blues-scale'] },
  { id: '7.1', stage: 7, name: 'Voicings with character', lessons: ['s7-barron', 's7-bite', 's7-bite-minor', 's7-shell-4ths'] },
  { id: '7.2', stage: 7, name: 'Stride and Bud Powell', lessons: ['s7-bud', 's7-bud-line', 's7-bud-keys'] },
  { id: '7.3', stage: 7, name: 'Four-note scales', lessons: ['s7-four', 's7-four-major', 's7-four-cycle', 's7-four-both'] },
  { id: '7.4', stage: 7, name: 'Block chords', lessons: ['s7-drop2', 's7-drop2-inv', 's7-drop2-scale', 's7-drop2-minor', 's7-autumn'] },
  { id: '8.1', stage: 8, name: 'Comping', lessons: ['s8-basie', 's8-comp-alt'] },
  { id: '8.2', stage: 8, name: 'Latin and bossa', lessons: ['s8-latin', 's8-bossa'] },
  { id: '8.3', stage: 8, name: 'Keys a major 3rd apart', lessons: ['s8-thirds', 's8-thirds-lines'] },
  { id: '8.4', stage: 8, name: 'The blues', lessons: ['s8-blues', 's8-blues-keys'] },
  { id: '8.5', stage: 8, name: 'Two things at once', lessons: ['s8-two', 's8-two-tune'] },
  { id: '8.6', stage: 8, name: 'Whole tunes', lessons: ['s8-autumn-comp', 's8-autumn-lines', 's8-rhythm'] },
];
export const modulesAt = (stage: number): Module[] => MODULES.filter((m) => m.stage === stage);
export const moduleOf = (l: Lesson): Module => MODULES.find((m) => m.lessons.includes(l.id))!;
/** A lesson's number: stage, module, place in it ('6.1.3'). */
export const lessonNumber = (l: Lesson): string => { const m = moduleOf(l); return `${m.id}.${m.lessons.indexOf(l.id) + 1}`; };

export const getLesson = (id: string): Lesson | undefined => BY_ID.get(id);
export const lessonsAt = (stage: number): Lesson[] => LESSONS.filter((l) => l.stage === stage);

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

/** Up next: the first required lesson not passed, in order; then the optional ones (null when all are). */
export function nextLesson(p: LessonProgress): Lesson | null {
  const left = LESSONS.filter((l) => !p[l.id]?.passed);
  return left.find((l) => l.required) ?? left[0] ?? null;
}

/** How far a stage is: its required lessons passed, its self-checks ticked, and whether that completes it. */
export function stageState(s: Stage, p: LessonProgress, checks: readonly string[]): { passed: number; required: number; ticked: number; done: boolean } {
  const need = lessonsAt(s.stage).filter((l) => l.required);
  const passed = need.filter((l) => p[l.id]?.passed).length;
  const ticked = s.checks.filter((c) => checks.includes(c.id)).length;
  return { passed, required: need.length, ticked, done: passed === need.length && ticked === s.checks.length };
}

/** The stage the player is on: the first not complete (null when all are). */
export const currentStage = (p: LessonProgress, checks: readonly string[]): Stage | null =>
  STAGES.find((s) => !stageState(s, p, checks).done) ?? null;

/** Tick a self-check, or take the tick away. */
export const toggleCheck = (checks: readonly string[], id: string): string[] =>
  (checks.includes(id) ? checks.filter((c) => c !== id) : [...checks, id]);

/** Ticked self-checks from storage: unknown ones dropped. */
export function parseChecks(raw: unknown): string[] {
  const known = STAGES.flatMap((s) => s.checks.map((c) => c.id));
  return Array.isArray(raw) ? known.filter((id) => raw.includes(id)) : [];
}

/** What a run was played with, to hold against a lesson's setup. */
export interface RunSetup extends Omit<LessonSetup, 'choruses' | 'reharm' | 'feel' | 'run'> {
  choruses: number;
  run: LessonRun;
  reharm: Required<LessonReharm>;
  feel: Feel;
  loop: boolean; // only a section of the changes
  fromTop: boolean;
  stopGo: boolean; // the band waited
}

export const NO_REHARM: Required<LessonReharm> = { sus: false, tension: false, secondary: false, minorIv: false, domSub: 'off', approach: 'off' };

/** Why a run doesn't count for a lesson, in words after "this run…"; null when it does. `tempo` is the slowest it went. */
export function whyNotCounted(l: Lesson, r: RunSetup): string | null {
  const u = l.setup;
  if (r.mode !== u.mode || r.drill !== u.drill || (u.mode === 'together' && r.lh !== u.lh)) return 'was another drill';
  if (r.preset !== u.preset) return 'was over other changes';
  if (r.loop) return 'was over only part of the changes';
  if (u.key !== 'default' && r.key !== u.key) return 'was in another key';
  if (u.mode === 'comping') {
    const want = { ...NO_REHARM, ...u.reharm };
    if ((Object.keys(want) as (keyof LessonReharm)[]).some((k) => r.reharm[k] !== want[k])) return 'had other Reharm settings';
  }
  if (r.feel !== (u.feel ?? 'swing')) return 'was in another feel';
  if (u.run && r.run.turn !== u.run.turn) return u.run.turn === 'edges' ? 'turned around at each chord' : 'turned around only at the edges';
  if (u.run?.notes === 'eighths' && r.run.notes === 'quarters') return 'was in quarter notes';
  if (r.stopGo) return 'had Stop & go on';
  if (r.tempo < u.tempo) return `was at ${r.tempo} bpm, and it counts from ${u.tempo}`;
  if (!r.fromTop) return 'didn\'t start from the top';
  if (r.choruses < +u.choruses) return `was too short: it takes ${u.choruses} choruses`;
  if (r.hints && !u.hints) return 'had the targets on';
  return null;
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
