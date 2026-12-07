// A voicing drill's rules, compact: a row of chips under the drill list, and the rules dialog, which shows each
// rule as examples on small keyboards (the chart's own chords) rather than explaining it. Pure: no DOM.
import { describe, parseChord } from '../core/chords';
import type { DrillRules, Pic, RuleExamples } from '../core/voicingRules';
import type { Range, VoicingDrill } from '../core/voicings';
import { pretty } from './format';
import { rangeText } from './messages';
import { fnLabel, keyboardSpan, miniKeyboard } from './report';

/** Which part of the rules dialog a chip opens. */
export type RuleSection = 'shapes' | 'moves' | 'width' | 'mud' | 'dominants' | 'exceptions';

/** The chip's colour: one per kind of rule. */
export type RuleKind = 'notes' | 'root' | 'width' | 'alt' | 'exception';

export interface RuleChip { sec: RuleSection; kind: RuleKind; text: string; tip: string; warn?: boolean }

const ROOT_CHIP = { bottom: 'root low', none: 'no root', inside: 'root inside', optional: 'root any' } as const;

/** The rules in a few words each: the sidebar's chips. */
export function ruleChips(r: DrillRules, drill: VoicingDrill, exceptions: number): RuleChip[] {
  const [usual, ...other] = r.sizes;
  const out: RuleChip[] = [
    { sec: 'shapes', kind: 'notes', text: `${usual.size} notes`, tip: `${usual.size} notes${other.map((o) => `, ${o.size} on ${o.syms.map(pretty).join(', ')}`).join('')}. See the shapes` },
    { sec: 'shapes', kind: 'root', text: ROOT_CHIP[r.root.rule], tip: 'Where the root goes. See the shapes' },
    { sec: 'width', kind: 'width', text: `≤ ${r.width}`, tip: `At most ${r.width} semitones bottom to top${r.handSpan !== undefined && r.handSpan < r.maxSpan ? ' (your hand span)' : ''}` },
  ];
  if (drill.alterResolving) out.push({ sec: 'dominants', kind: 'alt', text: 'alt V→I', tip: 'A dominant that resolves must be altered' });
  if (exceptions) out.push({ sec: 'exceptions', kind: 'exception', text: `${exceptions} exception${exceptions === 1 ? '' : 's'}`, tip: `Nothing legal fits your range for ${exceptions === 1 ? 'a chord' : 'some chords'} here`, warn: true });
  return out;
}

/** One picture: keys with their functions, a ✓ or ✗, the chord and a tag. */
function pic(p: Pic, span: { lo: number; hi: number }, range?: Range, warn = false): string {
  const c = parseChord(p.sym);
  const labels = Object.fromEntries(p.notes.map((n) => [n, fnLabel(describe(n, c).label)]));
  const kbd = miniKeyboard(p.ok ? p.notes : [], p.from ?? [], span, p.ok ? 'you' : 'best', { labels, bad: p.ok ? [] : p.notes, range, group: p.group && { ...p.group, text: pretty(p.group.text) } });
  return `<figure class="rx-pic ${p.ok ? 'ok' : warn ? 'no warn' : 'no'}">${kbd}<figcaption>${p.ok ? '✓' : '✗'} <b>${pretty(p.sym)}</b>${p.tag ? ` <span>${p.group ? pretty(p.tag) : p.tag}</span>` : ''}</figcaption></figure>`;
}

/** A section: a title, one line, and its pictures on one shared keyboard span (so they compare). */
function section(sec: RuleSection, title: string, line: string, pics: Pic[], range?: Range): string {
  const warn = sec === 'width' || sec === 'mud'; // right notes, wrong place: the grader's "~", not "✗"
  if (!pics.length) return '';
  const span = keyboardSpan(pics.flatMap((p) => [p.notes, p.from ?? []]).filter((v) => v.length));
  return `<section class="rx-sec" data-sec="${sec}"><h3>${title}</h3><p>${line}</p><div class="rx-row">${pics.map((p) => pic(p, span, range, warn)).join('')}</div></section>`;
}

/** The rules dialog's body. */
export function rulesBody(r: DrillRules, ex: RuleExamples): string {
  const moved = ex.moves.slice(1).map((m) => +(m.tag ?? 0));
  return [
    section('shapes', 'Shapes', `Only these count. ${ROOT_CHIP[r.root.rule] === 'no root' ? 'No root.' : ''}`, ex.shapes),
    section('moves', 'Moves', `Keep notes that stay, step the rest. Dots = where your hand was${moved.length ? `; numbers = semitones moved` : ''}.`, ex.moves.map((m) => ({ ...m, tag: m.tag !== undefined ? `moved ${m.tag}` : 'start' }))),
    section('width', 'Width', `Fits under the hand: ${r.width} semitones at most.`, ex.width.map((w) => ({ ...w, tag: `${w.tag} wide` }))),
    section('mud', 'Bottom', 'Close notes blur down low: go up an octave.', ex.mud.map((m) => ({ ...m, tag: m.ok ? 'clear' : 'muddy' }))),
    section('dominants', 'Dominants', 'Resolving? Alter it: ♭9, ♯9 or ♭13.', ex.dominants.map((d) => ({ ...d, tag: d.ok ? 'altered' : 'plain' }))),
    section('exceptions', 'Exceptions', `Nothing legal fits ${rangeText(r.range)}, so these may step outside it (grey keys).`, ex.exceptions, r.range),
  ].join('');
}
