// Turns grading events into the words the player sees. Pure: no DOM.
import type { Chart } from '../core/chart';
import { describe, spellIn, type Chord } from '../core/chords';
import type { GradeEvent, Slot, Summary } from '../core/grader';
import { midiName } from '../core/notes';
import { upperTriad } from '../core/voicingShapes';
import { approachWords } from '../core/walking';
import type { BendVerdict, VoicingEvent, VoicingSummary } from '../core/voicingGrader';
import { handSpanName, LOW_INTERVAL_LIMITS, shapesInReach, voicingForm, type Bend, type Range, type RuleException, type Shape, type VoicingDrill } from '../core/voicings';
import { abBadge, noteLbl, pretty, signedMs } from './format';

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
  if (r.kind === 'note' && r.walk) return walkMessage(r, chart);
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

/** Walking: a note against what its beat asks for (the root, a chord tone, a step, an approach into the next chord). */
function walkMessage(r: Extract<GradeEvent, { kind: 'note' }>, chart: Chart): Message {
  const w = r.walk!;
  const c = r.slot.chord;
  const sym = pretty(c.sym);
  const name = noteLbl(w.next && r.okPitch ? describe(r.midi, w.next).name : r.desc.name); // an approach is spelled from where it leads
  const loc = where(chart, r.slot);
  const what = w.next && r.okPitch ? pretty(approachWords(r.midi, w.next)) : `the ${fn(r.desc.label)} of ${sym}`;
  const log = `<b>${sym}</b> ${loc}: ${name}, ${what} ${signedMs(r.dev)}`;
  if (r.verdict === 'good') return { tone: 'good', main: `✓ ${name}, ${what}`, sub: '', log };
  if (r.verdict === 'wrong') return { tone: 'bad', main: `✗ ${name} is the ${fn(r.desc.label)} of ${sym}`, sub: `This beat wants ${pretty(w.want)}.`, log: `${log} · wanted ${pretty(w.want)}` };
  const vl = r.vl!;
  const from = noteLbl(spellIn(vl.prev, c));
  const to = vl.nearest.map((m) => `<b>${noteLbl(spellIn(m, c))}</b>`).join(' or ');
  if (vl.why === 'step') {
    return {
      tone: 'warn', main: `~ ${name} is in the scale, but not a step away`,
      sub: `From <b>${from}</b> step to ${to}: a half or whole step. You moved ${plural(vl.moved, 'semitone')}.`, log: `${log} · not a step`,
    };
  }
  if (vl.why !== 'resolve') {
    // a half step on, across, an octave, a drop, the same note, the note two before an octave away: as the beat wants
    return {
      tone: 'warn', main: `~ ${name}: this beat wants ${pretty(w.want)}`,
      sub: `From <b>${from}</b> that's ${to}. You moved ${plural(vl.moved, 'semitone')}.`, log: `${log} · wanted ${pretty(w.want)}`,
    };
  }
  return {
    tone: 'warn', main: `~ ${name}: resolve the approach where it points`,
    sub: `From <b>${from}</b> the root is ${vl.distance <= 2 ? plural(vl.distance, 'semitone') + ' away' : 'a 4th up or a 5th down'}: ${to}. You moved ${plural(vl.moved, 'semitone')}.`,
    log: `${log} · didn't resolve`,
  };
}

export interface StatBlock { value: string; label: string }

export function statBlocks(sum: Pick<Summary, 'played' | 'missed' | 'correct' | 'vlChecked' | 'vlOk' | 'timing' | 'meanMs' | 'sdMs' | 'offbeat' | 'extras'>, walk = false): StatBlock[] {
  const graded = sum.played + sum.missed;
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—');
  const hasT = sum.timing.length > 0;
  return [
    { value: pct(sum.correct, graded), label: `correct (of ${graded} targets)` },
    { value: sum.vlChecked ? pct(sum.vlOk, sum.vlChecked) : '—', label: walk ? 'steps and approaches resolved' : 'nearest-move at changes' },
    { value: hasT ? Math.round(sum.meanMs) + ' ms' : '—', label: 'avg timing (+ = late)' },
    { value: hasT ? '±' + Math.round(sum.sdMs) : '—', label: 'timing spread (ms)' },
    { value: String(sum.missed), label: 'missed beats' },
    { value: String(sum.offbeat + sum.extras), label: 'off-beat / extra notes' },
  ];
}

export function summaryParagraphs(sum: Summary, walk = false): { paragraphs: string[]; worst: string[] } {
  const p: string[] = [];
  if (sum.timing.length >= 4) {
    if (sum.meanMs < -15) p.push(`You're <b>rushing</b>: about ${Math.round(-sum.meanMs)} ms early on average.`);
    else if (sum.meanMs > 15) p.push(`You're <b>dragging</b>: about ${Math.round(sum.meanMs)} ms late on average. If that feels wrong, run Calibrate.`);
    else p.push('Your time is centred on the beat. Nice.');
  }
  if (sum.vlChecked) {
    p.push(walk ? `Your steps and approach notes moved where they lead <b>${sum.vlOk}/${sum.vlChecked}</b> times.`
      : `At chord changes you took the closest guide tone <b>${sum.vlOk}/${sum.vlChecked}</b> times.`);
  }
  const worst = sum.worst.map((w) => `<b>${pretty(w.sym)}</b>: ${w.errors} of ${w.attempts} wrong or missed`);
  return { paragraphs: p, worst };
}

// ---------------------------------------------------------------- voicing drills

const names = (notes: number[], c: Chord) => notes.map((m) => noteLbl(spellIn(m, c))).join(' ');
/** "root" reads better than "R" in a sentence. */
const fn = (label: string) => (label === 'R' ? 'root' : pretty(label));
const tone = (rel: number, c: Chord) => describe(c.root.pc + rel, c);
const andList = (xs: string[]) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
export const rangeText = (r: Range) => `${noteLbl(midiName(r.lo, false))}–${noteLbl(midiName(r.hi, false))}`;

/** What a voicing of `chord` should contain, in words: only shapes that fit the hand, when `range` has a reach. */
export function voicingRecipe(chord: Chord, drill: VoicingDrill, range?: Range, next?: Chord): string {
  if (drill.shapes) {
    const shapes = shapesInReach(drill, chord, range, next);
    return `${shapes[0].rels.length} notes. ` + shapeRecipe(chord, shapes);
  }
  const req = drill.required(chord, next).map((r) => tone(r, chord));
  const base = `the ${andList(req.map((d) => pretty(d.label)))}`;
  const reqNames = req.map((d) => `<b>${noteLbl(d.name)}</b>`);
  const extra = drill.size - req.length;
  if (extra <= 0) return `Use ${base}: ${andList(reqNames)}.`;
  const colors = drill.colors(chord, next).map((r) => tone(r, chord)).map((d) => `${pretty(d.label)} <b>${noteLbl(d.name)}</b>`);
  return `Use ${base} (${reqNames.join(', ')}) plus ${extra === 1 ? 'one' : extra === 2 ? 'two' : extra} of ${colors.join(' · ')}.`;
}

/** The shapes in words: a few named ones with their notes, then what else counts. */
function shapeRecipe(chord: Chord, shapes: Shape[]): string {
  const show = (sh: Shape) => {
    let octaves = 0;
    const labels = sh.rels.map((r, i) => {
      octaves += i > 0 ? sh.gaps?.[i - 1] ?? 0 : 0;
      const l = tone(r, chord).label;
      return octaves ? l.replace(/\d+/, (n) => String(+n + 7 * octaves)) : l; // the 3rd an octave up is the 10th
    });
    return `${labels.map(pretty).join(' · ')} (<b>${sh.rels.map((r) => noteLbl(tone(r, chord).name)).join(' ')}</b>)`;
  };
  const main = shapes.filter((sh) => sh.primary);
  const first = main[0] ?? shapes[0];
  if (shapes.every((sh) => !sh.name)) return `Any close-position inversion, e.g. ${show(first)}.`;
  // many shapes (stacks, drop voicings): show a few, say how many more count
  const shown = main.length > 3 ? main.slice(0, 2) : main;
  const used = new Set(shown.flatMap((sh) => sh.rels));
  const alts = [...new Set(shapes.flatMap((sh) => sh.rels))].filter((r) => !used.has(r)).sort((a, b) => a - b).map((r) => pretty(tone(r, chord).label));
  const more = shapes.length - shown.length;
  const tail = main.length > 3
    ? ` ${plural(more, 'other shape')} also ${more === 1 ? 'counts' : 'count'}${alts.length ? `, with ${andList(alts)}` : ''}.`
    : alts.length ? ` ${andList(alts)} also ${alts.length === 1 ? 'fits' : 'fit'}.` : '';
  return shown.map((sh) => `${sh.name}: ${show(sh)}`).join('. ') + '.' + tail;
}

/** What a bend did, in a few words: "the root in", "another inversion", "the B form, not your A", "unaltered". */
export function bendWords(bends: readonly Bend[], c: Chord): string {
  const other = c.form === 'A' ? 'B' : 'A';
  return andList(bends.map((b) => b === 'root' ? 'the root in' : b === 'shape' ? 'another inversion' : b === 'form' ? `the ${other} form, not your ${c.form}` : 'unaltered'));
}

/** Why a bend didn't count: how much it had to save, and what it saved. */
function bendShortWords(bend: BendVerdict, c: Chord): string {
  const did = bend.saved === null ? 'there was nothing to move from' : bend.saved <= 0 ? 'this saved nothing' : `this saved ${plural(bend.saved, 'semitone')}`;
  return `Breaking a rule (${bendWords(bend.bends, c)}) counts only when it saves ${plural(bend.need, 'semitone')} or more: ${did}. `;
}

export function voicingMessage(r: VoicingEvent, chart: Chart, drill: VoicingDrill, range: Range): Message {
  if (r.kind === 'voicingMissed') {
    return { tone: 'miss', log: `<b>${pretty(r.change.chord.sym)}</b> bar ${r.change.seg.bar + 1}: no voicing` };
  }
  if (r.kind === 'voicingHeld') {
    const f = voicingForm(r.notes, r.change.chord, drill);
    return { tone: 'good', log: `<b>${pretty(r.change.chord.sym)}</b> bar ${r.change.seg.bar + 1}: held ${names(r.notes, r.change.chord)}${f ? ` · ${f}` : ''}` };
  }
  const c = r.change.chord;
  const sym = pretty(c.sym);
  // nearest eighth note, e.g. "beat 4&" for an anticipation
  const eighth = Math.max(0, Math.round(r.beat * 2) / 2);
  const { bar, beatInBar } = chart.barAt(eighth);
  const loc = `bar ${bar.index + 1}, beat ${beatInBar + 1}${Number.isInteger(eighth) ? '' : '&'}`;
  const again = r.first ? '' : ' (re-voiced)';
  const m = r.move;
  const top = r.top ? ' ' + topText(r.top.from, r.top.to, c) : '';
  const moveLog = !m ? '' : m.sameChord ? (m.moved ? ` · re-voiced, moved ${m.moved}` : " · same voicing") : ` · moved ${m.moved} (smoothest ${m.best})`;
  const ck = r.check;
  // rootless A/B: a badge on every verdict's headline (the hand shape played, right or wrong), a letter in the log
  const ab = ck.form ? ` ${abBadge(ck.form)}` : '';
  const log = `<b>${sym}</b> ${loc}: ${names(r.notes, c)}${ck.form ? ` · ${ck.form}` : ''}${moveLog}${again}`;
  const bestForm = m && !m.sameChord ? voicingForm(m.bestVoicing, c, drill, r.next) : null;
  const best = m ? `${bestForm ? `${abBadge(bestForm)} ` : ''}<b>${names(m.bestVoicing, c)}</b>` : '';
  const switchAB = bestForm && ck.form && bestForm !== ck.form ? ` The smoothest was the ${bestForm} form, not ${ck.form}.` : '';

  if (r.verdict === 'wrong') {
    let main: string;
    const why = ck.badShape ? drill.whyNot?.([...r.notes].sort((a, b) => a - b), c, r.next) ?? null : null;
    if (ck.unaltered) {
      main = `✗ Alter ${sym}: it resolves to ${pretty(r.next!.sym)}, so use ${pretty('b9')}, ${pretty('#9')} or ${pretty('b13')}`;
    } else if (ck.wrong.length === 1) {
      const d = describe(ck.wrong[0], c);
      main = `✗ ${noteLbl(d.name)} is the ${fn(d.label)} of ${sym}`;
    } else if (ck.wrong.length > 1) {
      main = `✗ ${andList(ck.wrong.map((n) => { const d = describe(n, c); return `${noteLbl(d.name)} (${fn(d.label)})`; }))} don't belong in ${sym}`;
    } else if (ck.missing.length) {
      const ds = ck.missing.map((rel) => tone(rel, c));
      main = `✗ Missing the ${andList(ds.map((d) => fn(d.label)))} (${ds.map((d) => noteLbl(d.name)).join(', ')})`;
    } else if (ck.count !== ck.size) {
      main = `✗ Play ${ck.size} notes (you played ${ck.count})`;
    } else if (ck.wrongForm) {
      main = `✗ Right notes, but you picked the ${c.form} form here (${c.form === 'A' ? 'the 3rd under the 7th' : 'the 7th under the 3rd'})`;
    } else if (why) {
      main = `✗ Right notes, but ${why}`; // the player's own rules: say which one
    } else if (ck.badShape) {
      main = `✗ Right notes, but not ${drill.shapes!(c, r.next).some((sh) => sh.name) ? drill.shapeWord : 'in close position'}`;
    } else {
      main = `✗ Use ${ck.size} different notes`;
    }
    const short = r.bend && !r.bend.ok ? bendShortWords(r.bend, c) : '';
    return { tone: 'bad', main: main + ab + again, sub: short + voicingRecipe(c, drill, range, r.next), log: log + (ck.unaltered ? ' · not altered' : ck.wrongForm ? ` · not the ${c.form} form` : ' · wrong notes') + (short ? ' · break too small' : '') };
  }

  if (r.verdict === 'range') {
    if (ck.tooWide && range.reach !== undefined) {
      const span = r.notes[r.notes.length - 1] - r.notes[0];
      return {
        tone: 'warn', main: '~ Right notes, but wider than your hand' + ab,
        sub: `It spans ${plural(span, 'semitone')}; your hand span is set to ${handSpanName(range.reach)} (${range.reach}). Use a shape that fits under your hand.`,
        log: log + ' · too wide',
      };
    }
    if (ck.muddy && !ck.below.length && !ck.above.length) {
      const gap = r.notes[1] - r.notes[0];
      const name = ({ 1: 'half step', 2: 'whole step', 3: 'minor 3rd', 4: 'major 3rd' } as Record<number, string>)[gap];
      return {
        tone: 'warn', main: '~ Right notes, but muddy at the bottom' + ab,
        sub: `A ${name} at the bottom blurs below ${noteLbl(midiName(LOW_INTERVAL_LIMITS[gap]))}. Use the other shape or move up an octave.`,
        log: log + ' · muddy',
      };
    }
    const low = ck.below.length > 0;
    return {
      tone: 'warn', main: `~ Right notes, but too ${low ? 'low' : 'high'}${ab}`,
      sub: `Keep ${drill.reach === 'left' ? 'left-hand ' : ''}voicings between ${rangeText(ck.stretch?.range ?? range)}${ck.stretch ? ' (stretched for this chord: nothing fits the range)' : ''}. When the smoothest path runs out of room, jump ${low ? 'up' : 'down'} an octave and start again.`,
      log: log + ` · too ${low ? 'low' : 'high'}`,
    };
  }

  if (r.verdict === 'vl' && m!.otherKind) {
    return {
      tone: 'warn', main: r.change.passing ? `~ The diminished goes here: ${sym}` : `~ Back to the chord here: ${sym}`,
      sub: `The chord, then the diminished, by turns. Next was ${best}.`, log: log + ' · other chord\'s turn',
    };
  }
  if (r.verdict === 'vl' && m!.step !== undefined) {
    if (m!.step === 0) return { tone: 'warn', main: `~ On the scale, but not where ${sym} starts`, sub: r.change.passing === undefined ? `Start from ${best}, then a step a bar.` : `Start from ${best}, then the diminished.`, log: log + ' · not home' };
    const stay = m!.moved === 0;
    return {
      tone: 'warn', main: stay ? '~ Same chord again: move it one step' : '~ Right shape, but not the next one',
      sub: `Move every note one step at a time. Next was ${best}.`, log: log + (stay ? ' · no step' : ' · skipped a step'),
    };
  }
  if (r.verdict === 'vl') {
    return {
      tone: 'warn', main: `~ Right notes, but not the closest move${ab}`,
      sub: `You moved ${plural(m!.moved, 'semitone')}. Smoothest: ${best} (${plural(m!.best, 'semitone')}).${switchAB}${top}`,
      log: log + ' · big move',
    };
  }

  let sub: string;
  const bent = r.bend?.ok ? r.bend : null;
  if (bent) {
    sub = bent.planned ? `Broke a rule (${bendWords(bent.bends, c)}): it sets up the next changes without a jump.`
      : `Broke a rule (${bendWords(bent.bends, c)}) to save ${plural(bent.saved!, 'semitone')}: you moved ${m ? m.moved : '?'}, keeping it was ${m ? m.best : '?'}.`;
  } else if (!m) sub = names(r.notes, c) + '.';
  else if (m.step === 0) sub = `${names(r.notes, c)}: home. Now ${r.change.passing === undefined ? 'a step each bar' : 'the diminished, then the next inversion'}.`;
  else if (m.step) sub = `One step ${m.step > 0 ? 'up' : 'down'}: ${names(r.notes, c)}.`;
  else if (m.sameChord) sub = m.moved === 0 ? 'Same chord, same voicing.' : `Same chord, re-voiced: moved ${plural(m.moved, 'semitone')}. Fine on a held chord.`;
  else if (m.moved <= m.best) sub = `Smoothest move: ${plural(m.moved, 'semitone')} in total${m.common ? `, ${plural(m.common, 'note')} held` : ''}.`;
  else if (m.planned) sub = `A bigger move than the closest (${m.moved} vs ${m.best}), but it sets up the next changes without a jump. Good planning.`;
  else sub = `Moved ${m.moved}; the smoothest was ${m.best} (${best}). Close enough.${switchAB}`;
  // the notes' functions are on the keyboard picture below the text, so the headline stays short
  const triad = ck.shape ? upperTriad(ck.shape, c) : null; // name the triad: "A triad (II)", not just "II triad"
  const shape = ck.form ? `${ab}${ck.shape?.endsWith('+ R') ? ' + root' : ''}` // rootless: its A/B badge
    : !ck.shape ? '' : triad ? ` · ${pretty(triad.sym)} triad (${triad.degree})` : ` · ${ck.shape.length <= 2 ? 'shape ' : ''}${ck.shape}`;
  const ex = ck.exception && ck.stretch ? ` ${exceptionWords(sym, ck.stretch, range)}` : '';
  const bentTag = bent ? ` <span class="bent-tag" title="Broke a rule: ${bendWords(bent.bends, c)}">broke a rule</span>` : '';
  return { tone: 'good', main: `✓ ${sym}${shape}${bentTag}${again}`, sub: sub + top + ex, log: log + (ex ? ' · exception' : '') + (bent ? ` · broke: ${bent.bends.join(', ')}` : '') };
}

/** Why a voicing outside the rules counts: nothing that keeps them fits the range (see RuleException). */
function exceptionWords(sym: string, ex: RuleException, range: Range): string {
  const how = ex.kind === 'mud' ? (ex.by ? `${plural(ex.by, 'semitone')} past the range, and a muddy bottom,` : 'a muddy bottom') : `${plural(ex.by, 'semitone')} past the range`;
  return `<i>Exception:</i> no voicing of ${sym} keeping every rule fits ${rangeText(range)}, so ${how} ${ex.kind === 'mud' && !ex.by ? 'is' : 'are'} allowed here.`;
}

const avg = (total: number, n: number) => (n ? (total / n).toFixed(1) : '—');

export function voicingStatBlocks(sum: Pick<VoicingSummary, 'played' | 'missed' | 'correct' | 'vlChecked' | 'vlOk' | 'extraMoved' | 'common' | 'topMoves'>): StatBlock[] {
  const changes = sum.played + sum.missed;
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) + '%' : '—');
  return [
    { value: pct(sum.correct, changes), label: `good voicings (of ${changes} changes)` },
    { value: pct(sum.vlOk, sum.vlChecked), label: 'smooth moves at changes' },
    { value: avg(sum.extraMoved, sum.vlChecked), label: 'semitones over the smoothest, avg' },
    { value: avg(sum.common, sum.vlChecked), label: 'common tones held per change' },
    { value: avg(sum.topMoves.reduce((a, b) => a + b, 0), sum.topMoves.length), label: 'top-note move, avg semitones' },
    { value: String(sum.missed), label: 'changes with no voicing' },
  ];
}

export function voicingSummaryParagraphs(sum: VoicingSummary): { paragraphs: string[]; worst: string[] } {
  const p: string[] = [];
  if (sum.vlChecked) {
    const close = sum.leeway ? `, and within ${plural(sum.leeway, 'semitone')} of it <b>${sum.vlOk}/${sum.vlChecked}</b>` : '';
    p.push(`You found the smoothest move <b>${sum.vlBest}/${sum.vlChecked}</b> times${close}.`);
  }
  // rootless A/B: how many of each, and whether the hand alternated between them at the changes
  const forms = sum.timeline.flatMap((e) => (e.kind === 'voicing' && e.check.form ? [e.check.form] : []));
  if (forms.length >= 2) {
    const a = forms.filter((f) => f === 'A').length, b = forms.length - a;
    const switches = forms.slice(1).filter((f, i) => f !== forms[i]).length;
    p.push(`You played <b>${a}</b> ${abBadge('A')} and <b>${b}</b> ${abBadge('B')} voicings, switching form ${plural(switches, 'time')}${!a || !b ? `: try the ${a ? 'B' : 'A'} form too, it keeps the hand in one place` : ''}.`);
  }
  if (sum.bent || sum.bentShort) {
    p.push([sum.bent ? `You broke a rule <b>${sum.bent}</b> ${sum.bent === 1 ? 'time' : 'times'} where it saved a jump` : '',
      sum.bentShort ? `${sum.bent ? '; ' : ''}<b>${sum.bentShort}</b> ${sum.bentShort === 1 ? 'break' : 'breaks'} didn't save enough to count` : ''].join('') + '.');
  }
  if (sum.outOfRange) p.push(`${plural(sum.outOfRange, 'voicing')} left the ${rangeText(sum.range)} range or got muddy at the bottom.`);
  if (sum.wrong) p.push(`${plural(sum.wrong, 'voicing')} had wrong or missing notes.`);
  if (sum.topMoves.length >= 3) {
    const t = sum.topMoves.reduce((a, b) => a + b, 0) / sum.topMoves.length;
    p.push(t <= 2.5
      ? `Your top note moved ${t.toFixed(1)} semitones per change on average: a smooth line on top.`
      : `Your top note jumped ${t.toFixed(1)} semitones per change on average. Try keeping it close too: the top of a voicing is what people hear as a melody.`);
  }
  const worst = sum.worst.map((w) => `<b>${pretty(w.sym)}</b>: ${w.errors} of ${w.attempts} not good or missed`);
  return { paragraphs: p, worst };
}

/** "Top note B3 → D4 (up 3)." or "Top note stays on E4." */
function topText(from: number, to: number, c: Chord): string {
  const d = to - from;
  if (d === 0) return `Top note stays on ${noteLbl(spellIn(to, c))}.`;
  return `Top note ${noteLbl(spellIn(from, c))} → ${noteLbl(spellIn(to, c))} (${d > 0 ? 'up' : 'down'} ${Math.abs(d)}).`;
}
