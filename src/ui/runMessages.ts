// Hands together: the right hand's run in words, and the two hands' stats. Pure: no DOM.
import type { Chart } from '../core/chart';
import { spellIn, type Chord } from '../core/chords';
import { midiName } from '../core/notes';
import type { RunEvent, RunSlot, RunStats, RunSummary } from '../core/runGrader';
import { scaleNames, type ScaleChoice } from '../core/scales';
import type { VoicingStats } from '../core/voicingGrader';
import { noteLbl, pretty, signedMs } from './format';
import type { Message, StatBlock } from './messages';

/** "D Dorian", "G Altered". */
export const scaleTitle = (chord: Chord, sc: ScaleChoice): string => sc.scale.title ? pretty(sc.scale.title) : `${noteLbl(chord.root.name)} ${sc.scale.name}`;

/** The scale's notes, spelled from the chord: "D E F G A B C". */
export const scaleSpelling = (chord: Chord, sc: ScaleChoice): string => scaleNames(sc.scale, chord).map(noteLbl).join(' ');

const where = (chart: Chart, slot: RunSlot) => {
  const { bar, beatInBar } = chart.barAt(slot.beat);
  return `bar ${bar.index + 1}, beat ${beatInBar + 1}${slot.beat % 1 ? '&' : ''}`;
};
const note = (m: number, c: Chord) => noteLbl(spellIn(m, c));

/**
 * A run note in words. Right notes only go to the log (they come quickly, and the feedback card keeps the left
 * hand's last voicing); slips and wrong notes take the card.
 */
export function runMessage(r: RunEvent, chart: Chart): Message {
  const c = r.slot.chord;
  const sym = pretty(c.sym);
  const sc = scaleTitle(c, r.slot.scale);
  if (r.kind === 'run') {
    const name = note(r.midi, c);
    const lbl = pretty(r.desc.label);
    const log = `<b>${sym}</b> ${where(chart, r.slot)}: RH ${name} (${lbl}) ${signedMs(r.dev)}`;
    if (r.verdict === 'good') return { tone: 'good', log: r.expected === null ? log + ' · run starts' : log };
    if (r.verdict === 'off') {
      return {
        tone: 'warn',
        main: `~ ${name} is in ${sc}, but the run goes to ${note(r.expected!, c)}`,
        sub: `Carrying on from ${name}. ${scaleSpelling(c, r.slot.scale)}`,
        log: log + ` · off the run (${note(r.expected!, c)})`,
      };
    }
    const exp = r.expected === null ? 'Start the run on any note of the scale' : `The run goes to <b>${note(r.expected, c)}</b>`;
    return {
      tone: 'bad',
      main: `✗ ${name} isn't in ${sc}`,
      sub: `${exp}: ${scaleSpelling(c, r.slot.scale)}.`,
      log: log + ' · not in the scale',
    };
  }
  if (r.kind === 'runMissed') {
    return { tone: 'miss', log: `<b>${sym}</b> ${where(chart, r.slot)}: RH no note${r.expected !== null ? ` (${note(r.expected, c)})` : ''}` };
  }
  if (r.kind === 'runOffbeat') {
    return {
      tone: 'warn',
      main: `~ ${noteLbl(midiName(r.midi))} is off the beat`,
      sub: `It landed ${Math.abs(Math.round(r.dev * 1000))} ms ${r.dev > 0 ? 'after' : 'before'} the nearest note of the run.`,
      log: `RH ${noteLbl(midiName(r.midi))} off the beat (${signedMs(r.dev)})`,
    };
  }
  return { tone: 'warn', log: `RH ${noteLbl(midiName(r.midi))}: extra note on ${where(chart, r.slot)}, one note per step counts` };
}

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—');

/** Live stats: the run's notes and timing, then the left hand's voicings. */
type RunStatsIn = Pick<RunStats, 'played' | 'missed' | 'correct' | 'off' | 'offbeat' | 'extras' | 'timing'>;
type LhStatsIn = Pick<VoicingStats, 'played' | 'missed' | 'correct' | 'vlChecked' | 'vlOk'>;

/** The run's stats (Lines · Runs); Hands together adds the left hand's. */
export function runStatBlocks(run: RunStatsIn): StatBlock[] {
  const graded = run.played + run.missed;
  const t = run.timing;
  const mean = t.length ? (t.reduce((a, b) => a + b, 0) / t.length) * 1000 : 0;
  return [
    { value: pct(run.correct, graded), label: `run notes right (of ${graded})` },
    { value: String(run.off), label: 'off the run (in the scale)' },
    { value: t.length ? Math.round(mean) + ' ms' : '—', label: 'run timing (+ = late)' },
    { value: String(run.offbeat + run.extras), label: 'off-beat / extra notes' },
  ];
}

export function togetherStatBlocks(run: RunStatsIn, lh: LhStatsIn): StatBlock[] {
  return [...runStatBlocks(run), ...lhStatBlocks(lh)];
}

/** Hands together's left hand: its voicings right, and its smooth moves (beside the right hand's run, line or solo). */
export function lhStatBlocks(lh: LhStatsIn): StatBlock[] {
  const voiced = lh.played + lh.missed;
  return [
    { value: pct(lh.correct, voiced), label: `LH voicings right (of ${voiced})` },
    { value: lh.vlChecked ? pct(lh.vlOk, lh.vlChecked) : '—', label: 'LH smooth moves' },
  ];
}

/** The summary's words: the run's, and (Hands together) the left hand's. */
export function togetherSummaryParagraphs(run: RunSummary, lh: VoicingStats | null): { paragraphs: string[]; worst: string[] } {
  const p: string[] = [];
  const graded = run.played + run.missed;
  if (graded) p.push(`${lh ? 'Right hand: ' : ''}<b>${run.correct}/${graded}</b> notes of the run, ${run.off} off it (in the scale), ${run.wrong} outside the scale, ${run.missed} missed.`);
  if (run.timing.length >= 4) {
    if (run.meanMs < -15) p.push(`The run is <b>rushing</b>: about ${Math.round(-run.meanMs)} ms early on average.`);
    else if (run.meanMs > 15) p.push(`The run is <b>dragging</b>: about ${Math.round(run.meanMs)} ms late on average. If that feels wrong, run Calibrate.`);
    else p.push('The run sits on the beat. Nice.');
  }
  const voiced = lh ? lh.played + lh.missed : 0;
  if (lh && voiced) p.push(`Left hand: <b>${lh.correct}/${voiced}</b> voicings right${lh.vlChecked ? `, ${lh.vlOk}/${lh.vlChecked} smooth moves` : ''}.`);
  const worst = run.worst.map((w) => `<b>${pretty(w.sym)}</b>${lh ? ' (run)' : ''}: ${w.errors} of ${w.attempts} notes off`);
  return { paragraphs: p, worst };
}
