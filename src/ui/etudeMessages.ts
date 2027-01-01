// Comping · Exercises in words: each hit's feedback, the live stats and the summary. Pure: no DOM.
import { spellIn, type Chord } from '../core/chords';
import type { Chart } from '../core/chart';
import type { EtudeEvent, EtudeStats } from '../core/etudeGrader';
import type { EtudeHit } from '../core/etudes';
import { noteLbl, pretty, signedMs } from './format';
import type { Message, StatBlock } from './messages';

const spelled = (ns: readonly number[], c: Chord) => ns.map((m) => noteLbl(spellIn(m, c)).replace(/-?\d+$/, '')).join(' ');
/** "LH G B · RH E C" */
export const hitText = (h: EtudeHit, c: Chord): string => `LH <b>${spelled(h.lh, c)}</b> · RH <b>${spelled(h.rh, c)}</b>`;

export function etudeMessage(r: EtudeEvent, chart: Chart): Message {
  const c = r.slot.chord, { bar, beatInBar } = chart.barAt(r.slot.beat);
  const where = `<b>${pretty(c.sym)}</b> bar ${bar.index + 1}, beat ${Math.floor(beatInBar) + 1}${r.slot.beat % 1 ? '&' : ''}`;
  const want = hitText(r.slot.hit, c);
  if (r.kind === 'etudeMissed') {
    const all = r.missing.length === r.slot.hit.lh.length + r.slot.hit.rh.length;
    return { tone: 'miss', main: all ? `Missed ${pretty(c.sym)}: ${want}` : `${pretty(c.sym)}: no ${spelled(r.missing, c)}`, log: `${where}: ${all ? 'not played' : `no ${spelled(r.missing, c)}`}` };
  }
  const note = spelled([r.midi], c);
  if (r.kind === 'etudeOffbeat') return { tone: 'warn', main: `~ ${note} is off the beat`, log: `${where}: ${note} off the beat (${signedMs(r.dev)})` };
  if (r.slip === 'swapped') return { tone: 'bad', main: `✗ Right notes, hands the wrong way round: ${want}`, log: `${where}: hands the wrong way round` };
  if (r.slip === 'shape') return { tone: 'bad', main: `✗ Right notes, but a hand left its position: ${want}`, log: `${where}: a hand out of position` };
  if (r.verdict === 'wrong') return { tone: 'bad', main: `✗ ${note}: ${pretty(c.sym)} here is ${want}`, log: `${where}: ${note} isn't in this hit` };
  return r.done ? { tone: 'good', main: `✓ ${pretty(c.sym)}`, log: `${where}: right ${signedMs(r.dev)}` } : { tone: 'good', log: '' };
}

export const NO_ETUDE_STATS: EtudeStats = { slots: 0, played: 0, correct: 0, missed: 0, wrong: 0, swapped: 0, offbeat: 0, timing: [], byChord: {} };
const mean = (t: readonly number[]) => (t.length ? Math.round((1000 * t.reduce((a, b) => a + b, 0)) / t.length) : null);

export function etudeStatBlocks(s: EtudeStats): StatBlock[] {
  const ms = mean(s.timing);
  return [
    { value: s.slots ? Math.round((100 * s.correct) / s.slots) + '%' : '—', label: `hits right (of ${s.slots})` },
    { value: String(s.swapped), label: 'hands the wrong way round' },
    { value: ms === null ? '—' : ms + ' ms', label: 'timing (+ = late)' },
    { value: String(s.wrong + s.offbeat), label: 'wrong / off-beat notes' },
  ];
}

export function etudeSummary(s: EtudeStats): { paragraphs: string[]; worst: string[] } {
  const p = [`<b>${s.correct}/${s.slots}</b> hits right, ${s.played - s.correct} with a slip, ${s.missed} not played in full.`];
  const ms = mean(s.timing);
  if (ms !== null && s.timing.length >= 8) p.push(Math.abs(ms) <= 15 ? 'Both hands sit on the beat. Nice.' : `You're <b>${ms < 0 ? 'rushing' : 'dragging'}</b>: about ${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'} on average.`);
  const worst = Object.entries(s.byChord).filter(([, v]) => v.errors).sort((a, b) => b[1].errors / b[1].attempts - a[1].errors / a[1].attempts).slice(0, 5)
    .map(([sym, v]) => `<b>${pretty(sym)}</b>: ${v.errors} of ${v.attempts} hits off`);
  return { paragraphs: p, worst };
}
