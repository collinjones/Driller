// The course's concept pages: one per module (core/lessons MODULES), read before its lessons. Each explains one idea in a
// few short parts, with chords and scales to see on a keyboard and hear. An example is written as degrees over a chord
// ("R b7 | 3 13 9", the bar between the hands), and its notes are worked out from them (`exampleNotes`), so the words, the
// keys and the sound can't disagree. Pure data and arithmetic; ui/concepts draws it.
import { parseChord } from './chords';
import { mod } from './notes';

export interface Example {
  sym: string;
  /** Degrees from the bottom note up, each above the one before; "|" between the hands, "3+" an octave higher still. */
  notes: string;
  cap: string;
  /** The lowest the first note may be (MIDI). */
  at: number;
  /** Played one note at a time (a scale, an arpeggio). */
  line?: boolean;
}
export interface Part { h: string; text: string; ex?: Example[] }
export interface Concept {
  /** The idea in a sentence or two. */
  lead: string;
  parts: Part[];
  /** Where it usually goes wrong. */
  slips: string[];
}

export const DEGREES: Record<string, number> = {
  R: 0, b9: 1, b2: 1, 9: 2, 2: 2, '#9': 3, b3: 3, 3: 4, 4: 5, 11: 5, '#11': 6, '#4': 6, b5: 6, 5: 7, '#5': 8, b13: 8, b6: 8, 6: 9, 13: 9, bb7: 9, b7: 10, 7: 11,
};

export interface Sounded { notes: number[]; labels: string[]; left: number }
/** An example's notes (MIDI), their degree labels, and how many are the left hand's (0: one hand). */
export function exampleNotes(e: Example): Sounded {
  const root = parseChord(e.sym).root.pc, notes: number[] = [], labels: string[] = [];
  let left = 0;
  for (const t of e.notes.split(/\s+/)) {
    if (t === '|') { left = notes.length; continue; }
    const up = t.endsWith('+'), deg = up ? t.slice(0, -1) : t, semis = DEGREES[deg];
    if (semis === undefined) throw new Error(`Unknown degree "${t}" in ${e.sym}: ${e.notes}`);
    const from = notes.length ? notes[notes.length - 1]! + 1 : e.at;
    notes.push(from + mod(root + semis - from, 12) + (up ? 12 : 0));
    labels.push(deg);
  }
  return { notes, labels, left };
}

const x = (sym: string, notes: string, cap: string, at = 52): Example => ({ sym, notes, cap, at });
const run = (sym: string, notes: string, cap: string, at = 60): Example => ({ sym, notes, cap, at, line: true });

/** By module id. */
export const CONCEPTS: Record<string, Concept> = {
  // ---------------------------------------------------------------- 1 · Foundations
  '1.1': {
    lead: 'A chord is a stack of 3rds. Know which 3rds are in it, and you can build any chord from any note.',
    parts: [
      { h: 'Four triads', text: 'Stack two 3rds and you have a triad. A 3rd is major (four half steps) or minor (three), so there are only four ways to do it.',
        ex: [x('C', 'R 3 5', 'Major: major 3rd, then minor', 60), x('Cm', 'R b3 5', 'Minor: minor 3rd, then major', 60), x('Cdim', 'R b3 b5', 'Diminished: two minor 3rds', 60), x('C+', 'R 3 #5', 'Augmented: two major 3rds', 60)] },
      { h: 'One more 3rd', text: 'Add another 3rd on top and you have a 7th chord, the everyday chord of jazz. Three kinds do most of the work.',
        ex: [x('Cmaj7', 'R 3 5 7', 'Major 7th: at rest', 60), x('Cm7', 'R b3 5 b7', 'Minor 7th: on its way', 60), x('C7', 'R 3 5 b7', 'Dominant: wants to move', 60)] },
      { h: 'Turned over', text: 'An inversion puts a different chord tone at the bottom. The name stays the same, because the notes do. Your hands will nearly always play inversions, so look for the notes, not the shape you learned first.',
        ex: [x('Cmaj7', '3 5 7 R', '3rd at the bottom', 60), x('Cmaj7', '5 7 R 3', '5th at the bottom', 55)] },
    ],
    slips: ['Always starting from the root. Once a chord feels easy, begin on its 3rd or its 7th.', 'Counting half steps every time. Say the note names aloud instead: they stick faster.'],
  },
  '1.2': {
    lead: 'One major scale holds seven chords, one on each of its notes. Most of what a tune does is move around among them.',
    parts: [
      { h: 'Build one on each note', text: 'Start on any note of C major and take every other note, four in all. Nothing leaves the scale, yet you get four kinds of chord. Roman numerals name them by position, so the same picture works in every key.',
        ex: [x('Cmaj7', 'R 3 5 7', 'I: major 7th', 48), x('Dm7', 'R b3 5 b7', 'ii: minor 7th', 48), x('Em7', 'R b3 5 b7', 'iii: minor 7th', 48), x('Fmaj7', 'R 3 5 7', 'IV: major 7th', 48), x('G7', 'R 3 5 b7', 'V: the only dominant', 48), x('Am7', 'R b3 5 b7', 'vi: minor 7th', 48), x('Bm7b5', 'R b3 b5 b7', 'vii: half-diminished', 48)] },
      { h: 'A mode for each chord', text: 'Play the same seven notes from the root of each chord and you are playing its mode. D to D is Dorian, G to G is Mixolydian. The notes are no different from C major. What changes is which one sounds like home.',
        ex: [run('Dm7', 'R 9 b3 4 5 6 b7 R', 'D Dorian', 62), run('G7', 'R 9 3 4 5 6 b7 R', 'G Mixolydian', 55), run('Fmaj7', 'R 9 3 #11 5 6 7 R', 'F Lydian', 53)] },
      { h: 'The note to pass through', text: 'Over G7 and Cmaj7, the 4th sits a half step above the 3rd. Hold it against the chord and it grates. It is fine on the way somewhere, so use it as a step, not a place to stop.' },
    ],
    slips: ['Learning modes as seven new scales. They are one scale with seven starting points.', 'Forgetting that a key has only one natural dominant. When you see a second one, the tune is borrowing or changing key.'],
  },
  '1.3': {
    lead: 'The ii–V–I is the sentence jazz is written in: set out, lean, arrive. Learn to hear it and long tunes become short.',
    parts: [
      { h: 'Set out, lean, arrive', text: 'The ii starts the motion, the V adds tension, and the I lets it go. Each root falls a 5th to the next. In C that is D, G, C.',
        ex: [x('Dm7', 'R | b7 b3 5', 'ii: sets out', 48), x('G7', 'R | 3+ b7 9', 'V: leans', 43), x('Cmaj7', 'R | 7 3 5', 'I: arrives', 48)] },
      { h: 'The minor version', text: 'Going to a minor chord, the ii has a flat 5th and the V a flat 9th. The bass line is the same. The colors are darker.',
        ex: [x('Dm7b5', 'R | b7 b3 b5', 'ii: half-diminished', 48), x('G7b9', 'R | 3+ b7 b9', 'V: with a ♭9', 43), x('Cm7', 'R | b7 b3 5', 'i: minor home', 48)] },
      { h: 'Round the cycle', text: 'Keep falling by 5ths and you pass through all 12 keys: C F B♭ E♭ A♭ D♭ G♭ B E A D G. Practice in this order. It is the order tunes themselves tend to move in, so the next key is never a surprise.' },
      { h: 'Turnarounds', text: 'The last two bars of many tunes send you back to the top with I, VI, ii, V. The VI is often made dominant so that it pulls into the ii. Four chords, but really just two arrivals.' },
    ],
    slips: ['Stopping to fix a wrong note. Keep the time and catch the next chord.', 'Practicing only in C and F. The keys you avoid are the ones to spend time on.'],
  },
  // ---------------------------------------------------------------- 2 · Shells
  '2.1': {
    lead: 'Two notes tell you what a chord is: its 3rd and its 7th. Follow them and you can hear a whole tune with almost nothing played.',
    parts: [
      { h: 'Why these two', text: 'The 5th is the same in most chords, and the bass has the root. Only the 3rd and 7th tell major from minor from dominant.',
        ex: [x('Cmaj7', '3 7', 'Major 3rd, major 7th'), x('Cm7', 'b3 b7', 'Both a half step lower'), x('C7', '3 b7', 'A tritone: restless')] },
      { h: 'One moves, one stays', text: 'In a ii–V–I, the 7th of each chord steps down to become the 3rd of the next. The 3rd stays where it is and becomes the 7th. At every change you move one finger.',
        ex: [x('Dm7', 'b3 b7', 'F and C'), x('G7', 'b7 3', 'F stays, C falls to B'), x('Cmaj7', '3 7', 'B stays, F falls to E')] },
      { h: 'The start of a melody', text: 'Play one guide tone per chord and take the nearest each time. That quiet line sits inside every good solo on the tune. Later you will decorate it. For now, just learn where it goes.' },
    ],
    slips: ['Jumping to the 3rd of every chord. The nearest guide tone is often a 7th.', 'Thinking in letters only. Say "3rd" or "7th" as you land, so it carries over to other keys.'],
  },
  '2.2': {
    lead: 'Root in the left hand, 3rd and 7th in the right. Three notes are enough to accompany a singer on any standard.',
    parts: [
      { h: 'Two positions', text: 'The right hand can have the 7th on top or the 3rd on top. Whichever you begin with, the other follows at the next chord, because the 7th of one chord falls to the 3rd of the next.',
        ex: [x('Dm7', 'R | b3 b7', '7th on top', 50), x('G7', 'R | b7 3', '3rd on top', 43), x('Cmaj7', 'R | 3 7', '7th on top', 48)] },
      { h: 'The other way round', text: 'Start again with the 3rd on top. This time the chords go 3rd, 7th, 3rd. Learn both, since a tune will drop you into either one.',
        ex: [x('Dm7', 'R | b7 b3', '3rd on top', 50), x('G7', 'R | 3+ b7', '7th on top', 43), x('Cmaj7', 'R | 7 3', '3rd on top', 48)] },
      { h: 'When the key changes', text: 'Tunes hop from one ii–V–I to another. At the join, ask which position is nearer to where your right hand already is, and take that. The left hand may jump; the right hand should not.' },
    ],
    slips: ['Playing the right hand too low. Keep it around middle C, where 3rds and 7ths sound clear.', 'Adding notes too soon. If three are not steady, five will not be.'],
  },
  '2.3': {
    lead: 'The blues is 12 bars and mostly dominant chords. It is the best place to test whether your 3rds and 7ths really move.',
    parts: [
      { h: 'I to IV', text: 'From F7 to B♭7, both guide tones slide down a half step and swap jobs. The 3rd becomes a 7th, the 7th becomes a 3rd. Your hand hardly moves, but the sound changes completely.',
        ex: [x('F7', 'R | b7 3', 'E♭ and A', 41), x('Bb7', 'R | 3 b7', 'D and A♭', 46)] },
      { h: 'The ii–Vs inside it', text: 'A jazz blues adds chords to the plain one. In F: Cm7 F7 on the way to the IV, then D7 pulling into Gm7 C7 near the end. Spot them before you play. Each one is a move you already know.' },
      { h: 'Three phrases of four', text: 'Hear the form as three four-bar phrases: stay home, go to the IV and back, then come home through the ii–V. If you can feel those, you will not get lost.' },
    ],
    slips: ['Counting to 12. Count phrases instead.', 'Rushing the last four bars, where the chords come faster.'],
  },
  // ---------------------------------------------------------------- 3 · Color
  '3.1': {
    lead: 'In a sus chord the 4th stands in for the 3rd. It can fall and resolve, or just hang there. The Phrygian chord is its darker relative.',
    parts: [
      { h: 'The 4th that falls', text: 'Play G7 with C where the B should be. Then let the C drop to B. That half step is the oldest use of a sus chord: it holds back the V for a moment.',
        ex: [x('G7sus4', 'R | b7 9 4', 'Suspended', 43), x('G7', 'R | b7 9 3', 'Resolved', 43)] },
      { h: 'A quick way to find it', text: 'Play a major triad a whole step below the root. For G7sus, that is an F triad over a G in the left hand. It works for every root, and your hand learns it in a minute.',
        ex: [x('G7sus4', 'R | b7 9 4', 'F triad over G', 43), x('C7sus4', 'R | b7 9 4', 'B♭ triad over C', 48)] },
      { h: 'The Phrygian chord', text: 'Keep the 4th, but lower the 9th. The root and ♭9 rub a half step apart, which gives a Spanish sort of tension. It has the job of a V, so send it down a 5th.',
        ex: [x('G7sus4b9', 'R | b9+ 4 5', 'G Phrygian', 43), x('Cmaj7', 'R | 5 7 3', 'Home', 48)] },
    ],
    slips: ['Playing 3rd and 4th side by side low down. If you want both, put the 3rd above the 4th.', 'Resolving every sus chord. Try one that never does.'],
  },
  '3.2': {
    lead: 'Once three notes are steady, add one or two more. Each kind of chord has its own list of notes that make it warmer.',
    parts: [
      { h: 'What each chord takes', text: 'Minor 7ths like the 5th, 9th and 11th. Dominants like the 9th and 13th. Major 7ths take the 5th, 6th and 9th, and the ♯11 if you want a brighter sound.',
        ex: [x('Dm7', 'R b7 | b3 5 9', '5th and 9th added', 50), x('G7', 'R b7 | 3 13 9', '9th and 13th added', 43), x('Cmaj7', 'R 7 | 3 6 9', '6th and 9th added', 48)] },
      { h: 'Share the notes out', text: 'Move the 7th or the 3rd down into the left hand with the root. That leaves the right hand free to hold the other guide tone and the colors, close together.' },
      { h: 'Mind the bottom', text: 'Wide gaps low, narrow gaps high. Two notes a 3rd apart sound clear in the middle of the keyboard and muddy two octaves down.' },
    ],
    slips: ['Adding every color at once. One well-placed 9th often says more.', 'Letting the top note jump about. Listeners hear it as a melody.'],
  },
  '3.3': {
    lead: 'Four chords turn up less often but matter a lot: half-diminished, minor-major, diminished and augmented. Each has a job.',
    parts: [
      { h: 'Half-diminished and minor-major', text: 'The half-diminished chord is the ii of a minor key. The minor-major chord is the place it leads: a minor chord with a major 7th, restful and a little mysterious.',
        ex: [x('Dm7b5', 'R b3 b5 b7', 'Half-diminished', 50), x('Cm(maj7)', 'R b3 5 7', 'Minor-major', 48)] },
      { h: 'Diminished', text: 'Minor 3rds all the way up, so it has no clear bottom. Most of the time it is a dominant ♭9 chord without its root: C♯°7 is A7♭9 with the A left out. That is why it leads so naturally to Dm.',
        ex: [x('C#dim7', 'R b3 b5 bb7', 'C♯ diminished', 49), x('A7b9', 'R | 3 5 b7 b9', 'The same four notes over A', 45), x('Dm7', 'R | b3 5 b7', 'Where both want to go', 50)] },
      { h: 'Augmented', text: 'Raise the 5th of a dominant and it leans harder. The raised 5th usually steps up into the 3rd of the next chord.',
        ex: [x('G7#5', 'R | b7 3 #5', 'D♯ leans up', 43), x('Cmaj7', 'R | 7 3 5', 'and lands on E', 48)] },
    ],
    slips: ['Treating a diminished chord as something exotic. Ask which dominant it stands for.', 'Playing a minor-major chord where the tune wants a ii. It is an arrival, not a departure.'],
  },
  '3.4': {
    lead: 'Two dominants a tritone apart share the same 3rd and 7th. So either can stand in for the other, and the bass gets to slide by half steps.',
    parts: [
      { h: 'The same two keys', text: 'B and F are the 3rd and 7th of G7. They are also the 7th and 3rd of D♭7. Your right hand plays the same two notes, and only the root changes.',
        ex: [x('G7', 'R | b7 3', 'F and B over G', 43), x('Db7', 'R | 3 b7', 'F and B (C♭) over D♭', 49)] },
      { h: 'What the bass gains', text: 'Dm7 G7 Cmaj7 jumps from root to root. Dm7 D♭7 Cmaj7 walks down in half steps. Listen to the left hand alone.',
        ex: [x('Dm7', 'R | b3 b7', 'D', 50), x('Db7', 'R | 3 b7', 'D♭', 49), x('Cmaj7', 'R | 3 7', 'C', 48)] },
      { h: 'Give the sub its own ii', text: 'D♭7 has a ii of its own, A♭m7. Put that in front and you have a whole ii–V from far away that still lands on C.',
        ex: [x('Abm7', 'R | b7 b3', 'ii of D♭7', 44), x('Db7', 'R | 3 b7', 'the sub', 49), x('Cmaj7', 'R | 3 7', 'home', 48)] },
      { h: 'Check the melody', text: 'The melody note takes on a new role over the new root. A plain 9th can turn into a ♯5. Sometimes that is the best moment in the tune. Sometimes it is a clash, and you should leave the V as written.' },
    ],
    slips: ['Subbing every V. Pick the one place where it surprises.', 'Forgetting the bass player. If they play G and you mean D♭, agree on it first.'],
  },
  // ---------------------------------------------------------------- 4 · Left hand
  '4.1': {
    lead: 'Leave the root out, and one hand can hold the 3rd, the 7th and two colors. Your right hand is free to play the tune.',
    parts: [
      { h: 'The A shape', text: 'The ii has its 3rd at the bottom: 3 5 7 9. For the V, drop one note, the 7th, by a half step. You now have the 7th at the bottom. The I opens out from there.',
        ex: [x('Dm7', 'b3 5 b7 9', '3rd at the bottom'), x('G7', 'b7 9 3 13', 'C fell to B'), x('Cmaj7', '3 5 6 9', '3rd at the bottom again')] },
      { h: 'The B shape', text: 'Turn it over so the ii has its 7th at the bottom. The same single note moves.',
        ex: [x('Dm7', 'b7 9 b3 5', '7th at the bottom', 58), x('G7', '3 13 b7 9', 'C fell to B', 58), x('Cmaj7', '7 9 3 5', '7th at the bottom again', 58)] },
      { h: 'Where they sit', text: 'Keep the hand around the octave below middle C. If the A shape for a key lands too low, use B, and the reverse. Then at each change just ask: is this a ii going to its V? If yes, drop the 7th. If no, take the nearer shape.' },
      { h: 'No root?', text: 'It feels wrong at first. Reach over and play the root low with your other hand to hear the full chord, then take it away. Your ear soon fills it in, and in a band the bass is there anyway.' },
    ],
    slips: ['Counting degrees in every key. Memorize how each shape looks and feels.', 'Drowning the right hand. The left should be a shade quieter.'],
  },
  '4.2': {
    lead: 'Move one or two notes of a dominant by a half step and it pulls much harder toward home. The shape stays; the color changes.',
    parts: [
      { h: 'Which notes can move', text: 'The 3rd and 7th hold the chord together, so leave them. The 9th can go down or up. The 13th can go down. That gives you ♭9, ♯9 and ♭13.',
        ex: [x('G7', 'b7 9 3 13', 'Plain'), x('G7b9', 'b7 b9 3 13', '9th lowered'), x('G7alt', 'b7 #9 3 b13', '9th up, 13th down: altered')] },
      { h: 'You already know it', text: 'Look at the altered G7 voicing again. Those are the notes of a plain D♭7 voicing. An altered dominant and its tritone sub are the same chord in the hand.',
        ex: [x('G7alt', 'b7 #9 3 b13', 'G7 altered'), x('Db7', '3 13 b7 9', 'D♭7, the same keys')] },
      { h: 'Up a minor 3rd', text: 'In a minor ii–V, take your voicing for the half-diminished chord and slide it up a minor 3rd. It fits the altered V. One shape, two chords. (The drills here ask for the 11th in the ii instead of its root, so keep this one for your own playing.)',
        ex: [x('Dm7b5', 'b7 R b3 b5', 'The ii', 48), x('G7alt', 'b13 b7 b9 3', 'Up a minor 3rd: the V', 51), x('Cm(maj7)', 'b3 5 7 9', 'Home', 51)] },
      { h: 'Sus chords in one hand', text: 'The ii voicing also works as a sus chord on the V. Play your Dm7 shape and let the bass play G: that is G7sus.',
        ex: [x('G7sus4', 'b7 9 4 13', 'The Dm7 shape over G')] },
    ],
    slips: ['Altering a dominant that is not going anywhere. The tension needs a place to land.', 'Forgetting to listen to the soloist. If they play a natural 9, your ♭9 will clash.'],
  },
  '4.3': {
    lead: 'A voicing is ready when you can stop thinking about it. The test is to play something else on top.',
    parts: [
      { h: 'Start with very little', text: 'Hold the left-hand chords and play one long note per bar in the right. Then two. When the left hand keeps going without your attention, add more.' },
      { h: 'Stay out of the way', text: 'If the melody runs into your left hand, move the melody up an octave. Do not drop the chords: below about C3 they turn to mud.' },
      { h: 'Two chords a bar', text: 'In rhythm changes the harmony moves every two beats. Hear each pair as one gesture. B♭ G7 | Cm7 F7 is home, then a ii–V back home, over and over.',
        ex: [x('Bbmaj7', '3 5 6 9', 'I', 48), x('G7', 'b7 b9 3 b13', 'VI', 52), x('Cm7', 'b3 5 b7 9', 'ii', 48), x('F7', 'b7 9 3 13', 'V', 48)] },
    ],
    slips: ['Playing both hands loud. The line is the singer; the chords are the band.', 'Lifting the left hand to think. Leave a gap on purpose, not by accident.'],
  },
  // ---------------------------------------------------------------- 5 · Scales
  '5.1': {
    lead: 'A chord and its scale are the same notes, stacked or side by side. Once you hear them as one thing, soloing stops being guesswork.',
    parts: [
      { h: 'From chord to scale', text: 'Stack 3rds on D all the way to the 13th and you use seven notes. Lay them next to each other and you have D Dorian.',
        ex: [x('Dm7', 'R b3 5 b7 9 11 13', 'Stacked', 50), run('Dm7', 'R 9 b3 11 5 13 b7 R', 'Side by side', 62)] },
      { h: 'Think of the key', text: 'Dm7, G7 and Cmaj7 all come from C major. So a whole ii–V–I can be one scale. Your job is to land on good notes, not to switch scales three times.' },
      { h: 'Keep the line going', text: 'When the chord changes, do not go back to its root. Carry on to the next note of the new scale from wherever you are. This is the skill that turns scales into lines.' },
      { h: 'Raise the note that rubs', text: 'On a major 7th or a plain dominant, try raising the 4th by a half step. The rub disappears and the chord gets brighter. That is the lydian sound.',
        ex: [run('Cmaj7', 'R 9 3 #11 5 6 7 R', 'C Lydian', 60)] },
    ],
    slips: ['Running scales with no shape. Leave gaps, repeat an idea, sing along.', 'Playing at a tempo where you cannot name the scale. Slow down until you can.'],
  },
  '5.2': {
    lead: 'Take a major scale and lower its 3rd. That one scale, melodic minor, gives you the sounds the major scale does not have.',
    parts: [
      { h: 'One note different', text: 'C melodic minor is C major with E♭. Jazz players use the same notes going up and coming down.',
        ex: [run('Cm(maj7)', 'R 9 b3 4 5 6 7 R', 'C melodic minor', 60)] },
      { h: 'The chords it feeds', text: 'Start the scale on a different note and it fits a different chord. From its 7th note it fits an altered dominant. From its 6th, a half-diminished chord. From its 4th, a dominant with a ♯11.',
        ex: [run('B7alt', 'R b9 #9 3 b5 b13 b7 R', 'From B: B7 altered', 59), run('Am7b5', 'R 9 b3 4 b5 b6 b7 R', 'From A: half-diminished', 57), run('F7#11', 'R 9 3 #11 5 13 b7 R', 'From F: F7♯11', 53)] },
      { h: 'A shortcut', text: 'For an altered dominant, think of melodic minor a half step up. G7alt is A♭ melodic minor. For half-diminished, think a minor 3rd up: Dm7♭5 is F melodic minor.' },
      { h: 'Nothing to avoid', text: 'No note in this scale rubs badly against its chords. So a voicing for one of them usually works for the others. You can move shapes around inside the key and they all belong.',
        ex: [x('Cm(maj7)', '7 9 b3 5', 'Over C: minor-major', 58), x('F7#11', '#11 13 b7 9', 'Over F: F7♯11', 58), x('B7alt', 'R #9 3 b13', 'Over B: B7 altered', 58)] },
    ],
    slips: ['Learning seven more modes by name before you can use one. Start with the altered scale.', 'Playing the classical version, with different notes coming down.'],
  },
  '5.3': {
    lead: 'Two scales repeat the same pattern all the way up. They are quick to learn, because there are so few of them.',
    parts: [
      { h: 'Half step, whole step', text: 'Alternate half and whole steps from the root of a dominant. You get ♭9, ♯9 and ♯11 but keep the natural 13. It is the sound of a 13♭9 chord.',
        ex: [run('G13b9', 'R b9 #9 3 #11 5 13 b7 R', 'G half-whole diminished', 55), x('G13b9', 'b7 b9 3 13', 'The chord it fits')] },
      { h: 'Only three of them', text: 'The pattern repeats every minor 3rd. So G, B♭, D♭ and E share one scale. Anything you play over G7♭9 can move up or down by minor 3rds and still fit.',
        ex: [x('G13b9', 'b7 b9 3 13', 'A voicing'), x('G13b9', 'b9 3 5 R', 'Up a minor 3rd', 55), x('G13b9', '3 5 b7 #9', 'And again', 58)] },
      { h: 'Whole step, half step', text: 'Turn the pattern round and it fits a diminished chord. Same notes, different start.',
        ex: [run('Bdim7', 'R 9 b3 4 b5 b6 6 7 R', 'B whole-half diminished', 59)] },
      { h: 'The whole-tone scale', text: 'Nothing but whole steps, and only two of them exist. It fits a dominant with a raised 5th. It floats, and a little goes a long way.',
        ex: [run('G7#5', 'R 9 3 #11 #5 b7 R', 'G whole tone', 55)] },
    ],
    slips: ['Running the pattern up and down. It sounds like an exercise; break it with rests and leaps.', 'Using half-whole where the chord has a ♭13. That one wants the altered scale.'],
  },
  '5.4': {
    lead: 'Up and down from the root is only one way to know a scale. These patterns teach you the other notes.',
    parts: [
      { h: 'Up one, down the next', text: 'Go up an octave from the 1st note, then down an octave from the 2nd, up from the 3rd, and so on. Every note gets to be the start, the turn and the end. It is still one scale, but now you can enter it anywhere.',
        ex: [run('Cmaj7', 'R 9 3 4 5 6 7 R', 'Up from C', 60), run('Dm7', 'R 9 b3 4 5 6 b7 R', 'The next octave starts on D (yours comes down)', 62)] },
      { h: 'Small shapes, moved along', text: 'Take a shape of two, three or four notes and repeat it from each step. This is called a sequence. 3rds are the first to learn, then groups of four, then 3rds that turn back on themselves.',
        ex: [run('Cmaj7', 'R 3', '3rds: C E…', 60), run('Cmaj7', 'R 9 3 4', 'Fours: C D E F…', 60), run('Cmaj7', 'R 3 5 7', '7th chords: C E G B…', 60)] },
      { h: 'Through the changes', text: 'Then keep the shape going while the chords change. The shape stays the same and the notes adjust. That is the sound of a line with a plan.' },
    ],
    slips: ['Moving to a new pattern before the old one is even. Evenness is the point.', 'Playing patterns whole in a solo. Use a bar of one, then do something else.'],
  },
  '5.5': {
    lead: 'Scales are the alphabet. Lines are what you write with it, and they have a direction.',
    parts: [
      { h: 'Carry on, don\'t restart', text: 'When the chord changes, keep going the same way and play the next note that belongs to the new scale. It may be a half step off or a whole one, and it will seldom be the root. Two scales played this way sound like one line.',
        ex: [run('Em7b5', '11 b5 b13 b7', 'Up through E half-diminished: A B♭ C D', 69), run('A13b9', '#11 5 13 b7', 'Next up in A13♭9 is D♯, then E F♯ G', 75)] },
      { h: 'Aim at something', text: 'Pick a note in the next chord, usually its 3rd or 7th, and let the line arrive there on the beat. A plain scale that lands well beats a clever one that does not.' },
      { h: 'Hear it against the chord', text: 'Play your left-hand pair and run the scale over it slowly. Some notes melt in, some push. Remember which. That is your palette.',
        ex: [x('Dm7', 'b3 b7 | 9', 'The 9th: soft'), x('Dm7', 'b3 b7 | 11', 'The 11th: open'), x('Dm7', 'b3 b7 | 13', 'The 13th: bright')] },
      { h: 'Learn from real lines', text: 'Learn a phrase by ear or by eye, then ask what each note is doing. Is it a chord tone, a step between, or a half step leaning into a target? Two bars understood are worth a page played through.' },
    ],
    slips: ['Never leaving space. Horn players breathe; you should too.', 'Changing direction only at the top and bottom. Turn anywhere.'],
  },
  // ---------------------------------------------------------------- 6 · Modern sounds
  '6.1': {
    lead: 'Three 4ths with a major 3rd on top: five notes, two hands, one shape. It fits several chords, and you can move it through the whole scale.',
    parts: [
      { h: 'The shape', text: 'Over Dm7 it starts on the root. Left hand takes the bottom two notes, right hand the top three. Look at it as a picture: even gaps, then one smaller gap at the top.',
        ex: [x('Dm7', 'R 4 | b7 b3 5', 'D G | C F A', 50)] },
      { h: 'The same shape on other chords', text: 'Put it on the 3rd of a major chord, or on the 7th of a lydian one. It is the same five keys if you choose the roots well. Only the bass decides what it means.',
        ex: [x('Am7', 'R 4 | b7 b3 5', 'A minor', 45), x('Fmaj7', '3 6 | 9 5 7', 'F major: same keys', 45), x('Bbmaj7#11', '7 3 | 6 9 #11', 'B♭ lydian: same keys', 45)] },
      { h: 'Up the scale', text: 'On a long minor chord, move every note to the next step of the scale. The 4ths and 3rds change size slightly, so each new chord has its own mood. You have seven chords where the chart shows one.',
        ex: [x('Dm7', 'R 4 | b7 b3 5', 'Home', 50), x('Dm7', '9 5 | R 11 13', 'Up one step', 50), x('Dm7', 'b3 13 | 9 5 b7', 'Up two: a tritone at the bottom', 50)] },
      { h: 'Turned over', text: 'You can also turn the shape itself over, moving each note to the next of the five. The small gap travels through the stack, and the sound opens and closes with it.' },
    ],
    slips: ['Reading the five notes one at a time. See the gaps.', 'Staying on the home shape for eight bars. When the harmony stands still, you move.'],
  },
  '6.2': {
    lead: 'Build chords from 4ths instead of 3rds, and they stop saying exactly what they are. That openness is the point.',
    parts: [
      { h: 'Five in a row', text: 'Start on the 3rd of a major chord and stack 4ths: 3, 6, 9, 5, root. Every note belongs, and it sounds wide and settled. This is a 6/9 chord.',
        ex: [x('Cmaj7', '3 6 | 9 5 R', 'E A | D G C', 52)] },
      { h: 'Through the scale', text: 'Move the whole stack up one step at a time, staying in the key. Somewhere in most of them, one 4th becomes a tritone. Find it each time. It is what gives the chord its edge.',
        ex: [x('Cmaj7', '3 6 | 9 5 R', 'All perfect 4ths', 52), x('Cmaj7', '4 7 | 3 6 9', 'Tritone at the bottom', 52), x('Cmaj7', '5 R | 4 7 3', 'Tritone in the middle', 52)] },
      { h: 'Minor at rest', text: 'The stack with the tritone at the bottom, F B E A D, is a fine home chord in D minor. It has the 6th instead of the 7th, so it does not sound as if it is about to go anywhere.',
        ex: [x('Dm6', 'b3 6 | 9 5 R', 'D minor 6/9', 52)] },
      { h: 'Three notes in the left hand', text: 'Three notes are enough for one hand. Pianists in McCoy Tyner\'s line hit a low root or 5th first, then move these stacks around above it while the right hand plays pentatonics.',
        ex: [x('Dm7', 'R 4 b7', 'D G C', 50), x('Dm7', '9 5 R', 'E A D', 50), x('Dm7', 'b3 13 9', 'F B E', 50)] },
      { h: 'Leave one out', text: 'Drop the top note of the five and you have a different note on top, which may suit the melody better. Think of the full stack as a set to choose from.' },
    ],
    slips: ['Sliding by half steps by accident. Stay on the scale unless you mean to go outside.', 'Playing them everywhere. In a gentle standard, plain voicings may serve the tune better.'],
  },
  '6.3': {
    lead: 'Keep the 3rd and 7th of a dominant in your left hand and play an ordinary triad in your right. The triad supplies the colors all at once.',
    parts: [
      { h: 'Triad over tritone', text: 'Over the tritone of G7, play an A major triad. You get the 9, ♯11 and 13 without thinking about any of them. You only had to know: a triad a whole step up.',
        ex: [x('G7#11', 'b7 3 | 13 9 #11', 'A major over G7', 52)] },
      { h: 'Choose the triad, choose the mood', text: 'A triad on the ♭6 gives the altered sound. A triad on the 6 keeps the 13 and adds a ♭9. A minor triad on the ♯4 gives ♭9, ♯11 and 13.',
        ex: [x('G7alt', 'b7 3 | b13 R #9', 'E♭ major: altered', 52), x('G13b9', 'b7 3 | 13 b9 3', 'E major: 13♭9', 52), x('G13b9', 'b7 3 | 13 b9 #11', 'C♯ minor: 13♭9♯11', 52)] },
      { h: 'Where each belongs', text: 'Heading for a minor chord, reach for the ♭6 triad. Heading for major, the 6 or the ♯4 minor both resolve sweetly. When the dominant is not resolving at all, the whole-step triad sits well.' },
      { h: 'Moving in minor 3rds', text: 'The 13♭9 triads come from the diminished scale, so you can lift both hands a minor 3rd and still be on the same chord. Do it two or three times and one bar of V becomes a small event.',
        ex: [x('C13b9', '3 b7 | b9 #11 13', 'Start', 52), x('C13b9', '5 b9 | 3 13 R', 'Up a minor 3rd', 52), x('C13b9', 'b7 3 | 5 R #9', 'And again', 52)] },
    ],
    slips: ['Working out each note. Name the triad and play it.', 'Doubling a note low down. If hands share a note, keep it near the top.'],
  },
  '6.4': {
    lead: 'Five notes with no half steps. They cannot rub, so one pentatonic can ride over several chords while the harmony changes underneath.',
    parts: [
      { h: 'The scale', text: 'Take 1 2 3 5 6 of a major scale. Start it on its 6th and the same notes are called minor pentatonic.',
        ex: [run('Cmaj7', 'R 9 3 5 6 R', 'C major pentatonic', 60), run('Am7', 'R b3 4 5 b7 R', 'The same notes from A', 57)] },
      { h: 'Three in every key', text: 'Inside C major there are three: on C, on F and on G. The one on G, the 5th of the key, leaves out exactly the two notes that rub, C and F. So it works over all of Dm7 G7 Cmaj7.',
        ex: [run('Cmaj7', '5 6 7 9 3 5', 'G pentatonic over C', 55)] },
      { h: 'A brighter one', text: 'On a major chord, try the pentatonic a whole step up. D pentatonic over Cmaj7 brings in the ♯11.',
        ex: [run('Cmaj7#11', '9 3 #11 6 7 9', 'D pentatonic over C', 62)] },
      { h: 'Over altered chords', text: 'Melodic minor holds one pentatonic, on its 4th. For G7alt that is D♭ pentatonic: every note is an altered color or the 7th.',
        ex: [run('G7alt', 'b5 b13 b7 b9 #9 b5', 'D♭ pentatonic over G7', 61)] },
      { h: 'When keys fly by', text: 'Some tunes change key every bar. Name the key of each stretch, go to its 5th, and play that pentatonic. Three keys means three scales, however many chords are written.' },
      { h: 'The blues scale', text: 'Take the minor pentatonic and add the ♭5. On a blues you can play that one scale from start to finish. It ignores the chords, and that is its charm.',
        ex: [run('F7', 'R #9 4 b5 5 b7 R', 'F blues scale', 65)] },
    ],
    slips: ['Playing it straight up and down. Skip notes, and start on any of the five.', 'Relying on it all night. It is most effective next to lines with half steps in them.'],
  },
  // ---------------------------------------------------------------- 7 · Two-hand styles
  '7.1': {
    lead: 'A few voicings are so distinctive that people name them after a pianist. Here are three to have ready for the right moment.',
    parts: [
      { h: 'Stacked 5ths', text: 'Each hand plays two 5ths, one on the other, and your thumbs sit a half step apart. Kenny Barron made this one his own on minor chords. The 11th is on top, so use it when the melody is there.',
        ex: [x('Dm7', 'R 5 9 | b3 b7 11', 'D A E | F C G', 38)] },
      { h: 'Small with a bite', text: 'Three notes in one hand with a half step at the bottom. Thelonious Monk loved this. It is tiny, but it cuts through a whole band.',
        ex: [x('Cmaj7', '7 R 3', 'B C E', 59), x('Dm7', '9 b3 5', 'E F A', 52), x('G7', '13 b7 9', 'E F A again', 52), x('G7alt', '#9 3 b13', 'B♭ B E♭', 58)] },
      { h: 'Shell and 4ths', text: 'Guide tones below and three open notes above. It says clearly what the chord is, but still has air in it.',
        ex: [x('Dm7', 'b7 b3 | 5 R 11', 'C F | A D G', 48), x('G7', '3 b7 | 9 5 R', 'B F | A D G', 47)] },
      { h: 'Know what is on top', text: 'When you learn a voicing, learn its top note too: "this one puts the 11th on top." Then, when the melody is an 11th, you know which chord to reach for.' },
    ],
    slips: ['Using the grandest voicing on every chord. Save it.', 'Playing Monk\'s half steps low down. Below E3 they growl.'],
  },
  '7.2': {
    lead: 'Two ways for the left hand to keep time: stride, which is the whole band, and Bud Powell\'s shells, which is almost nothing.',
    parts: [
      { h: 'Stride', text: 'A low bass note on beats 1 and 3, a chord around middle C on 2 and 4. The modern version uses rootless voicings for the chord. Start slowly, with no pedal, and look at the bass note before you jump.',
        ex: [x('C7', 'R | 3+ 6 b7 9', 'Bass on 1, chord on 2', 36), x('F7', 'R | b7 9 3 13', 'The next bar', 41)] },
      { h: 'Walking 10ths', text: 'If your hand reaches a 10th, play root and 3rd that far apart and walk them up the scale. If it does not, roll them from the bottom.',
        ex: [x('Cmaj7', 'R 5 3', 'Root, 5th and 10th', 48)] },
      { h: 'Shells', text: 'At bebop speed there is no time for all that. Bud Powell kept two notes: the root with a 7th, a 3rd or a 6th. They land short, often off the beat, and leave the keyboard to the right hand.',
        ex: [x('Dm7', 'R b7', 'Root and 7th', 50), x('G7', 'R 3', 'Root and 3rd', 43), x('Cmaj7', 'R 7', 'Root and 7th', 48)] },
      { h: 'Smooth roots', text: 'Alternate the two shapes through a ii–V–I. The upper note then moves by step or not at all, just as in your three-note voicings.' },
    ],
    slips: ['Holding the pedal down through stride. It hides the gap, and blurs everything else.', 'Playing shells evenly on every beat. They are punctuation.'],
  },
  '7.3': {
    lead: 'You can make a whole line from four notes, if they are the right four. The most useful set is a minor chord with its 6th.',
    parts: [
      { h: 'Minor 6th', text: 'Root, ♭3, 5 and 6. It is a chord and a scale at once. Pianists have rolled it up and down the keyboard since the 1930s, and it still sounds fresh over modern chords.',
        ex: [run('Cm6', 'R b3 5 6 R', 'C minor 6th', 60)] },
      { h: 'Which one for which chord', text: 'For an altered dominant, use the one a half step up. For half-diminished, a minor 3rd up. For a plain ii–V, the one on the ii. For a major chord, the one on its 6th, which adds the ♯11.',
        ex: [run('G7alt', 'b9 3 b13 b7 b9', 'A♭ minor 6th over G7 altered', 56), run('Dm7b5', 'b3 b5 b7 R b3', 'F minor 6th over D half-diminished', 53), run('Cmaj7', '6 R 3 #11 6', 'A minor 6th over C', 57)] },
      { h: 'Slide it up', text: 'In a minor ii–V, play the four notes for the ii, then the same thing a minor 3rd higher for the V. F, then A♭. The line repeats itself in a new light.' },
      { h: 'Bluesy, too', text: 'On a dominant with a ♯9, play the minor 6th from its own root. It sits right beside the blues scale and the minor pentatonic, and you can mix the three.',
        ex: [run('C7#9', 'R #9 5 13 R', 'C minor 6th over C7♯9', 60)] },
    ],
    slips: ['Rolling the same four notes too long. Break the pattern after a bar or two.', 'Working it out from the chord each time. Memorize the rule: altered, half step up.'],
  },
  '7.4': {
    lead: 'In block chords every melody note gets its own chord, and both hands move together. It sounds like a saxophone section.',
    parts: [
      { h: 'Close, then dropped', text: 'Start with four notes close together under the melody. Take the second from the top and play it an octave lower in the left hand. That is drop 2: same notes, much more room.',
        ex: [x('C6', '3 5 6 R', 'Close', 64), x('C6', '6 | 3 5 R', 'Drop 2', 57)] },
      { h: 'All four on top', text: 'Any of the four notes can be the melody. Learn each one, so whichever note the tune gives you, you know what goes under it.',
        ex: [x('C6', '6 | 3 5 R', 'Root on top', 57), x('C6', 'R | 5 6 3', '3rd on top', 60), x('C6', '3 | 6 R 5', '5th on top', 64), x('C6', '5 | R 3 6', '6th on top', 67)] },
      { h: 'The notes in between', text: 'A melody also has notes that are not in the chord. Put a diminished chord under those. It is really the V7♭9 without its root, so it leans straight back to the next chord tone.',
        ex: [x('C6', '6 | 3 5 R', 'C on top: C6', 57), x('G7b9', '3 | b7 b9 5', 'D on top: the diminished', 59), x('C6', 'R | 5 6 3', 'E on top: C6', 60)] },
      { h: 'An eight-note scale', text: 'To keep the two chords alternating, add one note between the 5th and 6th. In C that is A♭. Now go up the scale and every other chord is home.' },
      { h: 'The hidden melody', text: 'The dropped note, in your left hand, follows the melody about a 10th below. Play it a little louder than usual and you will hear a duet.' },
    ],
    slips: ['Reading each chord note by note. Learn where the C6 chords are, then fill in between.', 'Pedaling through. The chords should change cleanly, as if five horns breathed together.', 'Using them behind a soloist. They are thick, so save them for your own chorus.'],
  },
  // ---------------------------------------------------------------- 8 · Real playing
  '8.1': {
    lead: 'Comping means accompanying. You are there to make the soloist sound better, and listening is most of the work.',
    parts: [
      { h: 'Less than you think', text: 'Three notes, short, with space around them. Play where the soloist breathes. If you are not sure whether to play, wait a beat.',
        ex: [x('F7', '3 b7 9', 'Three notes, up high', 69), x('Bb7', 'b7 3 13', 'And the IV', 68)] },
      { h: 'Early, not late', text: 'A chord placed on the "and" before the beat pushes the band forward. The same chord a half beat after it drags. When in doubt, be early.' },
      { h: 'Safe alterations', text: 'When a dominant falls a 5th to its target, ♭9 or altered is usually welcome. When it goes somewhere else, a ♯11 is safer. If what the soloist plays disagrees, go plain next time.' },
      { h: 'Mark the form', text: 'Lift the energy into a bridge, fill at a turnaround, thin out behind a bass solo. Someone who only heard you should still know where they are in the tune.' },
    ],
    slips: ['Playing in the soloist\'s register. Under a flute, stay in the middle; under a tenor, go above or below.', 'Repeating one rhythm until it becomes a loop.'],
  },
  '8.2': {
    lead: 'Latin music is played in even eighths, not swung. The rhythm comes first, and the harmony is often very simple.',
    parts: [
      { h: 'Clave', text: 'Clave is a two-bar rhythm: three hits in one bar, two in the other. Clap it: 1, the "and" of 2, 4, then 2, 3. Some songs start with the two instead. Once a tune picks a side, everyone stays on it.' },
      { h: 'Montuno', text: 'In salsa the piano repeats a figure in octaves, mostly off the beat, for a whole section. Only the first note of the pattern lands on 1. The job is not to vary it. The job is to lock in.',
        ex: [run('Cm7', 'R b3 5 b7', 'The notes it is made from', 60)] },
      { h: 'What to put in it', text: 'Two chords can last all night. Over a minor vamp, let the 7th of the first chord fall to the 3rd of the second, exactly as in a ii–V.',
        ex: [x('Cm7', 'b3 5 b7 9', 'Cm7', 51), x('F7', 'b7 9 3 13', 'F7: one note moves', 51)] },
      { h: 'Bossa nova', text: 'Brazilian music has its own two-bar feel and is freer about it. Play lightly, mostly sustained, with chords that anticipate the bar. Think of a guitar.' },
      { h: 'In this app', text: 'The band here plays a Brazilian feel. It has no salsa section and does not grade rhythm, so practice montunos against a recording, and use these lessons for the chords.' },
    ],
    slips: ['Swinging the eighths out of habit.', 'Changing the figure every two bars. In this music, repetition is the groove.'],
  },
  '8.3': {
    lead: 'John Coltrane took the octave, cut it into three equal parts, and wrote changes that jump between them. It looks hard. It is three keys.',
    parts: [
      { h: 'Three keys, equally far apart', text: 'From C, go down a major 3rd to A♭, down again to E, and once more back to C. Each new key is entered through its own V.',
        ex: [x('Cmaj7', 'R | 3 5 7', 'First key', 48), x('Eb7', 'R | 3+ b7 9', 'V of A♭', 39), x('Abmaj7', 'R | 7 3 5', 'Second key', 44), x('B7', 'R | b7 9 3', 'V of E', 47), x('Emaj7', 'R | 3+ 5 7', 'Third key', 40)] },
      { h: 'Make it small', text: 'In the left hand, look for the voicing nearest to the one before. The roots leap, but your hand should barely travel.' },
      { h: 'Over a plain ii–V–I', text: 'You can lay this pattern over an ordinary four-bar ii–V–I, as long as you leave from the ii and arrive on the I. The keys in between are a detour. Tell your bass player.' },
      { h: 'Soloing on it', text: 'At speed, play very simple things: 1 2 3 5 on each chord, or the pentatonic on the 5th of each key. The harmony is busy enough already.',
        ex: [run('Cmaj7', 'R 9 3 5', '1 2 3 5 on C', 60), run('Abmaj7', 'R 9 3 5', 'and on A♭', 56), run('Emaj7', 'R 9 3 5', 'and on E', 52)] },
    ],
    slips: ['Starting at the record\'s tempo. Begin where each chord lasts long enough to hear.', 'Treating each chord as a new problem. Think in pairs: V, then I.'],
  },
  '8.4': {
    lead: 'You learned the blues with three notes. Come back with everything you have, and play it so that the form is never in doubt.',
    parts: [
      { h: 'Bring your voicings', text: 'Try one chorus of rootless chords, one of 4ths, one with upper structures. Notice which bars suit which. You are building your own arrangement.',
        ex: [x('F7', 'b7 9 3 13', 'Rootless', 51), x('F7', 'b7 3 13', '4ths', 51), x('F7', '3 b7 | 9 #11 13', 'Upper structure', 45)] },
      { h: 'Set up the IV', text: 'Bar 4 is the hinge. Alter the I chord there and the IV will sound like an arrival.',
        ex: [x('F7', 'b7 9 3 13', 'Bars 1 to 3', 51), x('F7alt', 'b7 #9 3 b13', 'Bar 4', 51), x('Bb7', '3 13 b7 9', 'Bar 5', 50)] },
      { h: 'Every key', text: 'Take it round the cycle. You will find two or three keys where your hands hesitate. Those are next week\'s practice.' },
    ],
    slips: ['Playing the same chorus five times. Decide beforehand what will change.', 'Speeding up. Record yourself against the click.'],
  },
  '8.5': {
    lead: 'Each hand can do its part alone. Doing both together is a separate skill, and it is the one that makes you sound like a pianist.',
    parts: [
      { h: 'Combine what you know', text: 'Take a left-hand voicing and a right-hand pattern that are both already comfortable. Put them together and go through the keys. If either one is shaky, go back and fix it alone.' },
      { h: 'Follow one shape', text: 'A minor ii–V is ideal for this. The left-hand voicing moves up a minor 3rd, and so does the right-hand pattern. Two hands, one idea.',
        ex: [x('Dm7b5', 'b7 R b3 b5 | b3 b5 b7 R', 'F minor 6th in both hands', 48), x('G7alt', 'b13 b7 b9 3 | b9 3 b13 b7', 'Both hands up a minor 3rd', 51)] },
      { h: 'Slow is fast', text: 'Choose a tempo where nothing goes wrong. Stay there until it is boring, then add five beats a minute.' },
      { h: 'Then put it in a tune', text: 'A pattern you can play round the cycle is still an exercise. Use it once, in one place, in a tune you know. After that it is yours.' },
    ],
    slips: ['Watching both hands. Watch the left when it jumps, and trust the right.', 'Practicing for an hour without a goal. Write down the one thing you want to fix.'],
  },
  '8.6': {
    lead: 'Everything in this course is for this: a whole tune, in time, with your own choices in it.',
    parts: [
      { h: 'Learn a tune in layers', text: 'Melody first, then roots alone, then guide tones, then voicings. By the time you add color, you know the tune well enough not to need the page.' },
      { h: 'See the big shapes', text: 'Mark the ii–V–Is and the keys they lead to. Autumn Leaves is two keys, taking turns. Thirty-two bars become a handful of moves.' },
      { h: 'Make an arrangement', text: 'Decide how you will begin and end. Pick one place for a substitution and one for a big voicing. Leave the rest simple.' },
      { h: 'Listen', text: 'Find three recordings of the tune by three pianists. Copy four bars you love, by ear. No lesson can give you what that does.' },
    ],
    slips: ['Collecting tunes half learned. Three you can play from memory are worth thirty you can read.', 'Stopping when you get lost. Keep the form going in your head and come back in at the next phrase.'],
  },
};
