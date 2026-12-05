// Turns grading events into the words the player sees. Pure: no DOM.
import type { Chart } from '../core/chart';
import { spellIn } from '../core/chords';
import type { GradeEvent, Slot, Summary } from '../core/grader';
import { midiName } from '../core/notes';
import { noteLbl, pretty, signedMs } from './format';

export type Tone = 'good' | 'bad' | 'warn' | 'miss';

export interface Message {
  tone: Tone;
  main?: string; // headline (HTML); omitted = leave the feedback card alone
  sub?: string; // detail (HTML)
  log: string; // one-line log entry (HTML)
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const where = (chart: Chart, slot: Slot) => {
  const { bar, beatInBar } = chart.barAt(slot.beat);
  return `bar ${bar.index + 1}, beat ${beatInBar + 1}`;
};

export function messageFor(r: GradeEvent, step: number, chart: Chart): Message {
  if (r.kind === 'note') {
    const c = r.slot.chord;
    const sym = pretty(c.sym);
    const name = noteLbl(r.desc.name);
    const lbl = pretty(r.desc.label);
    const loc = where(chart, r.slot);
    if (r.verdict === 'good') {
      const sub = r.vl
        ? `Nearest move from ${noteLbl(spellIn(r.vl.prev, c))}${r.vl.distance === 0 ? ' (common tone)' : ` (${plural(r.vl.moved, 'semitone')})`}.`
        : '';
      return { tone: 'good', main: `✓ ${name}, the ${lbl} of ${sym}`, sub, log: `<b>${sym}</b> ${loc}: ${name} (${lbl}) ${signedMs(r.dev)}` };
    }
    if (r.verdict === 'wrong') {
      const expected = r.expected.map((m) => `<b>${noteLbl(m.name)}</b> (${pretty(m.label)})`).join(' or ');
      return { tone: 'bad', main: `✗ ${name} is the ${lbl} of ${sym}`, sub: `Expected ${expected}.`, log: `<b>${sym}</b> ${loc}: ${name} (${lbl}) ${signedMs(r.dev)}` };
    }
    const vl = r.vl!;
    return {
      tone: 'warn',
      main: `~ ${name} is right, but it's not the closest move`,
      sub: `From <b>${noteLbl(spellIn(vl.prev, c))}</b> the closest guide tone is <b>${vl.nearest.map((m) => noteLbl(spellIn(m, c))).join(' or ')}</b> (${plural(vl.distance, 'semitone')}). You moved ${vl.moved}.`,
      log: `<b>${sym}</b> ${loc}: ${name} (${lbl}) ${signedMs(r.dev)} · not the nearest`,
    };
  }
  if (r.kind === 'missed') {
    return { tone: 'miss', log: `<b>${pretty(r.slot.chord.sym)}</b> ${where(chart, r.slot)}: no note` };
  }
  if (r.kind === 'offbeat') {
    const ms = Math.abs(Math.round(r.dev * 1000));
    return {
      tone: 'warn',
      main: `~ ${noteLbl(midiName(r.midi))} is off the beat`,
      sub: `It landed ${ms} ms ${r.dev > 0 ? 'after' : 'before'} the nearest target beat. Play on ${step === 2 ? 'beats 1 and 3' : 'every beat'}.`,
      log: `${noteLbl(midiName(r.midi))} off the beat (${signedMs(r.dev)})`,
    };
  }
  return { tone: 'warn', log: `${noteLbl(midiName(r.midi))}: extra note on ${where(chart, r.slot)}, only one note per target beat counts` };
}

export interface StatBlock { value: string; label: string }

export function statBlocks(sum: Pick<Summary, 'played' | 'missed' | 'correct' | 'vlChecked' | 'vlOk' | 'timing' | 'meanMs' | 'sdMs' | 'offbeat' | 'extras'>): StatBlock[] {
  const graded = sum.played + sum.missed;
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—');
  const hasT = sum.timing.length > 0;
  return [
    { value: pct(sum.correct, graded), label: `correct (of ${graded} targets)` },
    { value: sum.vlChecked ? pct(sum.vlOk, sum.vlChecked) : '—', label: 'nearest-move at changes' },
    { value: hasT ? Math.round(sum.meanMs) + ' ms' : '—', label: 'avg timing (+ = late)' },
    { value: hasT ? '±' + Math.round(sum.sdMs) : '—', label: 'timing spread (ms)' },
    { value: String(sum.missed), label: 'missed beats' },
    { value: String(sum.offbeat + sum.extras), label: 'off-beat / extra notes' },
  ];
}

export function summaryParagraphs(sum: Summary): { paragraphs: string[]; worst: string[] } {
  const p: string[] = [];
  if (sum.timing.length >= 4) {
    if (sum.meanMs < -15) p.push(`You're <b>rushing</b>: about ${Math.round(-sum.meanMs)} ms early on average.`);
    else if (sum.meanMs > 15) p.push(`You're <b>dragging</b>: about ${Math.round(sum.meanMs)} ms late on average. If that feels wrong, run Calibrate.`);
    else p.push('Your time is centred on the beat. Nice.');
  }
  if (sum.vlChecked) p.push(`At chord changes you took the closest guide tone <b>${sum.vlOk}/${sum.vlChecked}</b> times.`);
  const worst = sum.worst.map((w) => `<b>${pretty(w.sym)}</b>: ${w.errors} of ${w.attempts} wrong or missed`);
  return { paragraphs: p, worst };
}
