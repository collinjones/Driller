// Lines' invented solo in words: each note named for what it does (a target, an enclosure into one, a bebop scale…),
// the grader's events, the next notes as a hint, and the stats. Pure: no DOM.
import type { Chart } from '../core/chart';
import { describe, spellIn, type Chord } from '../core/chords';
import { FIGURE_NAMES } from '../core/licks';
import { midiName, mod } from '../core/notes';
import { noteChordBeat, type Solo, type SoloNote } from '../core/solo';
import type { SoloEvent, SoloHint, SoloStats, SoloSummary } from '../core/soloGrader';
import { noteLbl, pretty, signedMs } from './format';
import type { Message, StatBlock } from './messages';

const BLACK = [1, 3, 6, 8, 10];
const isApproach = (n: SoloNote) => /^(enc|chr|dbl)-/.test(n.fig);
/** A chord member in a sentence: "root", "3rd", "♭7th", "major 7th", "♯11th". */
export function fn(label: string): string {
  if (label === 'R') return 'root';
  if (label === 'maj7') return 'major 7th';
  const p = pretty(label);
  return /\d$/.test(p) ? p + (/(^|[^1])3$/.test(p) ? 'rd' : 'th') : p;
}
const chordAt = (chart: Chart, n: SoloNote): Chord => chart.segAt(noteChordBeat(n)).chord;

/** A chord spelled in the line, in words: "3-5-7-9 of Fm7 (A♭maj7)". */
export function stackName(st: NonNullable<SoloNote['stack']>, c: Chord): string {
  const deg = pretty(st.degs);
  const over = st.q === undefined ? '' : ` (${pretty(describe(60 + c.root.pc + st.rel, c).name + st.q)})`;
  return `${deg} of ${pretty(c.sym)}${st.rel === 0 && st.q !== undefined ? '' : over}`;
}

/**
 * A note's name. Approach notes are spelled from where they're going: a black key below the target as a sharp
 * (D♯ into E), above it as a flat (E♭ into D). The rest from the chord they're played over.
 */
export function soloNoteName(n: SoloNote, chart: Chart, target?: SoloNote): string {
  if (target && isApproach(n) && BLACK.includes(mod(n.midi, 12))) return noteLbl(midiName(n.midi, n.midi > target.midi));
  return noteLbl(spellIn(n.midi, chordAt(chart, n)));
}

/** The target an approach note leads to: the first target after its group. */
function targetAfter(solo: Solo, s: number, n: SoloNote): SoloNote | undefined {
  for (let k = s + 1; k < s + 6; k++) {
    const m = solo.note(k);
    if (m.group !== n.group) return m.fig === 'target' ? m : undefined;
  }
  return undefined;
}

/** What a note is doing: "the 3rd of C△7", "enclosure into E (3rd of C△7)", "bebop scale on G7". */
export function soloRole(n: SoloNote, chart: Chart, target?: SoloNote): string {
  const c = chordAt(chart, n);
  if (n.stack) return `the ${fn(describe(n.midi, c).label)} in ${stackName(n.stack, c)}`;
  if (n.fig === 'target') return `the ${fn(describe(n.midi, c).label)} of ${pretty(c.sym)}${n.at !== undefined ? ', anticipated' : ''}`;
  if (isApproach(n) || n.fig === 'pickup') {
    if (!target) return FIGURE_NAMES[n.fig];
    const tc = chordAt(chart, target);
    return `${FIGURE_NAMES[n.fig]} into ${soloNoteName(target, chart)} (${fn(describe(target.midi, tc).label)} of ${pretty(tc.sym)})`;
  }
  return `${FIGURE_NAMES[n.fig]} on ${pretty(c.sym)}${n.leap ? `, leaping an octave ${n.leap > 0 ? 'up' : 'down'}` : ''}`;
}

/** "bar 2, beat 3&"; triplets: "beat 3 trip", "beat 3 let" (as triplets are counted: 1-trip-let). */
const where = (chart: Chart, n: SoloNote) => {
  const { bar, beatInBar } = chart.barAt(n.beat);
  const f = n.beat - Math.floor(n.beat);
  const part = f < 1e-6 ? '' : Math.abs(f - 0.5) < 1e-6 ? '&' : f < 0.5 ? ' trip' : ' let';
  return `bar ${bar.index + 1}, beat ${Math.floor(beatInBar) + 1}${part}`;
};

/** A grace note before a note: "(D♯)". Spelled as a note leading up into the next. */
const graceName = (n: SoloNote) => (n.grace === undefined ? '' : `<small>(${noteLbl(midiName(n.grace, false).replace(/\d+$/, ''))})</small>`);

/** A graded note in words. Right notes go to the log only (they come quickly); slips take the card. */
export function soloMessage(r: SoloEvent, chart: Chart, solo: Solo): Message {
  const sn = r.slot.sn;
  const target = isApproach(sn) || sn.fig === 'pickup' ? targetAfter(solo, r.slot.s, sn) : undefined;
  const want = soloNoteName(sn, chart, target);
  const role = soloRole(sn, chart, target);
  const sym = pretty(r.slot.chord.sym);
  if (r.kind === 'solo') {
    const played = noteLbl(spellIn(r.midi, r.slot.chord));
    const log = `<b>${sym}</b> ${where(chart, sn)}: ${played} ${signedMs(r.dev)}`;
    if (r.verdict === 'good') return { tone: 'good', log: `${log} · ${role}` };
    if (r.verdict === 'octave') {
      return {
        tone: 'warn',
        main: `~ ${played}: right note, ${r.midi > sn.midi ? 'an octave high' : 'an octave low'}`,
        sub: `The solo plays <b>${noteLbl(spellIn(sn.midi, r.slot.chord))}</b> here: ${role}.`,
        log: `${log} · octave (${want})`,
      };
    }
    return {
      tone: 'bad',
      main: `✗ ${played}: the solo plays <b>${want}</b>`,
      sub: `${want}: ${role}. You played the ${fn(r.desc.label)} of ${sym}.`,
      log: `${log} · wanted ${want}`,
    };
  }
  if (r.kind === 'soloGrace') {
    return { tone: 'good', log: `<b>${sym}</b> ${where(chart, sn)}: grace note ${noteLbl(midiName(r.midi, false))} into ${want}` };
  }
  if (r.kind === 'soloMissed') return { tone: 'miss', log: `<b>${sym}</b> ${where(chart, sn)}: no note (${want}, ${role})` };
  const played = noteLbl(midiName(r.midi));
  if (r.kind === 'soloOffbeat') {
    if (r.rest) {
      return { tone: 'warn', main: `~ ${played}: the solo is resting here`, sub: 'Let the phrase breathe: the next one starts where the hint says.', log: `${played} in a rest` };
    }
    const ms = Math.abs(Math.round(r.dev * 1000));
    return {
      tone: 'warn',
      main: `~ ${played} is off the beat`,
      sub: `It landed ${ms} ms ${r.dev > 0 ? 'after' : 'before'} the solo's ${want} (${where(chart, sn)}).`,
      log: `${played} off the beat (${signedMs(r.dev)})`,
    };
  }
  return { tone: 'warn', log: `${played}: extra note on ${where(chart, sn)}, one note per note of the solo counts` };
}

/** The hint line: the next note and what it's doing, then the rest of the phrase (the next one bold). */
export function soloHintHtml(h: SoloHint, chart: Chart): string {
  if (!h.next) return 'The solo is over.';
  const tgt = (i: number) => h.ahead.slice(i + 1).find((m) => m.fig === 'target');
  const role = soloRole(h.next, chart, tgt(0));
  const phrase = h.ahead.map((n, i) => {
    const name = graceName(n) + soloNoteName(n, chart, tgt(i));
    return i === 0 ? `<b>${name}</b>` : name;
  }).join(' ');
  const grace = h.next.grace === undefined ? '' : ` (grace note ${noteLbl(midiName(h.next.grace, false).replace(/\d+$/, ''))} into it)`;
  return `${pretty(chordAt(chart, h.next).sym)} · next: <b>${soloNoteName(h.next, chart, tgt(0))}</b>${grace}, ${role} · ${phrase}${h.ahead[h.ahead.length - 1].end ? ' ‖' : ' …'}`;
}

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—');

export function soloStatBlocks(st: Pick<SoloStats, 'played' | 'missed' | 'correct' | 'octave' | 'wrong' | 'offbeat' | 'extras' | 'timing'>): StatBlock[] {
  const graded = st.played + st.missed;
  const t = st.timing;
  const mean = t.length ? (t.reduce((a, b) => a + b, 0) / t.length) * 1000 : 0;
  return [
    { value: pct(st.correct, graded), label: `notes of the solo (of ${graded})` },
    { value: String(st.wrong), label: 'wrong notes' },
    { value: String(st.octave), label: 'right note, other octave' },
    { value: t.length ? Math.round(mean) + ' ms' : '—', label: 'avg timing (+ = late)' },
    { value: String(st.missed), label: 'missed notes' },
    { value: String(st.offbeat + st.extras), label: 'off-beat / extra notes' },
  ];
}

export function soloSummaryParagraphs(sum: SoloSummary): { paragraphs: string[]; worst: string[]; worstTitle: string } {
  const p: string[] = [];
  const graded = sum.played + sum.missed;
  if (graded) p.push(`You played <b>${sum.correct}/${graded}</b> notes of the solo${sum.octave ? `, ${sum.octave} more in another octave` : ''}; ${sum.wrong} wrong, ${sum.missed} missed.`);
  if (sum.timing.length >= 4) {
    if (sum.meanMs < -15) p.push(`You're <b>rushing</b>: about ${Math.round(-sum.meanMs)} ms early on average.`);
    else if (sum.meanMs > 15) p.push(`You're <b>dragging</b>: about ${Math.round(sum.meanMs)} ms late on average. If that feels wrong, run Calibrate.`);
    else p.push('Your eighths sit on the beat. Nice.');
  }
  const worst = [
    ...sum.worstFigs.map((w) => `<b>${w.fig === 'target' ? 'target notes' : FIGURE_NAMES[w.fig]}</b>: ${w.errors} of ${w.attempts} notes wrong or missed`),
    ...sum.worst.slice(0, 3).map((w) => `<b>${pretty(w.sym)}</b>: ${w.errors} of ${w.attempts} wrong or missed`),
  ];
  return { paragraphs: p, worst, worstTitle: 'Figures and chords to work on' };
}
