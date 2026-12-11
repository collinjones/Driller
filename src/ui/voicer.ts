// The voicing builder: the player's own voicing rules (core/customVoicings), set with buttons, and a live preview:
// the voicings the rules give on the chart's first changes, planned and checked exactly as in play.
// Every row and option has a picture and a hover card. Every option is tried before it's drawn (`tryControl`): one
// that would leave rules that can't all hold is greyed out with the reason, and one that moves another setting to
// make room says so. `voicerForm` and `previewHtml` are pure markup; VoicingBuilder wires the dialog.
import { describe, type Chord } from '../core/chords';
import { plainDominant } from '../core/voicingShapes';
import {
  apartKey, apartOf, apartRoles, kindOf, stacksOf, withStacks, DROP_MIN, DROP_NAMES, DROPS, type Drop,
  chordTable, cleanSpec, endList, HAND_REACH, rhStacked, stackLen, intervalShort, kindNeed, KINDS, stackCheck, STACK_STEP_MAX, WRITTEN_OK, type ChordKind, type StackCheck, leftCount, otherForm, defaultSpec, diagnose, fromTemplate, INTERVAL_NAMES, INTERVAL_SHORT, ROLE_NAMES, ROLES, settle, SPAN_LIMIT, specDrill, specProblems,
  STEP_KINDS, TEMPLATES, TONES, VOCAB, type Fix, type Forms, type Need, type Role, type RootPlace, type Settled, type Tone, type VoicingSpec,
} from '../core/customVoicings';
import { checkVoicing, movement, plannedVoicing, type Range } from '../core/voicings';
import { pretty } from './format';
import { fnLabel, keyboardSpan, miniKeyboard } from './report';
import { hand } from './wizardArt';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A width in semitones, named where it has a usual name ("14 · a 9th"). */
export function spanText(semis: number): string {
  const names: Record<number, string> = { 7: 'a 5th', 12: 'an octave', 14: 'a 9th', 16: 'a 10th', 19: 'a 12th', 24: 'two octaves', 36: 'three octaves' };
  return names[semis] ? `${semis} · ${names[semis]}` : String(semis);
}

// ---------------------------------------------------------------- pictures: notes as dots, low at the bottom

const svg = (body: string, w = 18) => `<svg class="vb-g" width="${w}" height="18" viewBox="0 0 ${w} 18" aria-hidden="true">${body}</svg>`;
/** One note: f filled, r the root (gold), o open (dashed), ro an optional root, a highlighted, x faint. */
const dot = (x: number, y: number, k = 'f') => `<circle class="${k}" cx="${x}" cy="${y}" r="${k === 'o' || k === 'ro' ? 1.8 : 2}"/>`;
/** `n` notes stacked at x from `lo` (bottom) up to `hi`, each one's kind from `k`. */
const col = (x: number, n: number, k: (i: number) => string = () => 'f', lo = 15, hi = 3) => {
  const step = n === 1 ? 0 : (lo - hi) / (n - 1);
  const zig = step < 4.5 ? 2.2 : 0; // close notes zigzag, so each stays a dot
  return Array.from({ length: n }, (_, i) => dot(x + (i % 2 ? zig : -zig), n === 1 ? 9 : lo - i * step, k(i))).join('');
};
const txt = (t: string, size = 10) => `<text x="9" y="13" text-anchor="middle" font-size="${size}">${t}</text>`;
const arrow = (len: number) => `<path class="ln" d="M${9 - len / 2} 9h${len}M${9 + len / 2 - 3} 6l3 3-3 3"/>`;

/** The pictures, by what they show. */
export const GLYPH = {
  notes: (n: number) => svg(col(9, n)),
  /** The app's own hand drawing (as on the Left hand / Two hands tabs): one left hand, or both. */
  hands: (h: 1 | 2) => (h === 1 ? `<svg class="vb-g vb-hand" width="18" height="20" viewBox="0 0 36 40" aria-hidden="true">${hand(0, true, 'h')}</svg>`
    : `<svg class="vb-g vb-hand two" width="36" height="20" viewBox="0 0 80 40" aria-hidden="true">${hand(0, true, 'h')}${hand(44, false, 'h')}</svg>`),
  root: (p: RootPlace) => svg(p === 'none' ? col(9, 3, undefined, 13, 3) + dot(9, 16, 'x')
    : p === 'any' ? col(9, 4, (i) => (i === 0 ? 'ro' : 'f'))
    : col(9, 4, (i) => (i === { in: 1, bottom: 0, top: 3 }[p] ? 'r' : 'f'))),
  /** Must ✓, May ?, Never ✕. */
  need: (n: Need) => svg(n === 'must' ? '<path class="ln thick" d="M3.5 9.5l3.6 3.6L14.5 5.2"/>'
    : n === 'may' ? '<text x="9" y="14" text-anchor="middle" font-size="14">?</text>'
    // a pencil: only where the chord symbol writes it
    : n === 'written' ? '<path class="ln" d="M4 14.5l.9-3.6 7.4-7.4 2.7 2.7-7.4 7.4zM4.9 10.9l2.7 2.7M3 16.5h12"/>'
    : '<path class="ln thick" d="M4.5 4.5l9 9M13.5 4.5l-9 9"/>'),
  end: (which: 'bottom' | 'top') => svg(col(9, 4, (i) => (i === (which === 'bottom' ? 0 : 3) ? 'a' : 'x'))),
  /** |←→| */
  width: () => svg('<path class="ln" d="M1.5 3v12M16.5 3v12M4.5 9h9M7 6.5 4.5 9 7 11.5M11 6.5l2.5 2.5-2.5 2.5"/>'),
  /** A note, and a curved line to a dotted note beside it: the next one up. */
  /** Two little houses side by side: neighbours. */
  steps: () => svg('<path class="ln" d="M1 9.2 4.75 5.4 8.5 9.2V15H1z"/><path class="ln" d="M9.5 9.2l3.75-3.8L17 9.2V15H9.5z"/><path class="ln" d="M3.6 15v-3h2.3v3M12.1 15v-3h2.3v3"/>'),
  stepsPreset: (v: string) => svg(v === 'close' ? col(9, 4, undefined, 12, 6) : v === 'open' ? col(9, 3, undefined, 16, 2)
    : v === 'fourths' ? col(9, 3, undefined, 15, 3) : dot(9, 15) + dot(9, 12) + dot(9, 4)),
  split: () => svg(col(5, 2, undefined, 15, 10) + col(13, 3, undefined, 9, 3) + '<path class="ln dash" d="M9 1v16"/>'),
  /** Two keys side by side lit: a half step (E F), on top of the voicing. */
  topHalf: () => svg('<rect class="key" x="0.5" y="3" width="5.6" height="13" rx="1"/><rect class="key on" x="6.2" y="3" width="5.6" height="13" rx="1"/>'
    + '<rect class="key on" x="11.9" y="3" width="5.6" height="13" rx="1"/><rect class="bkey" x="4.4" y="3" width="3.4" height="8" rx=".6"/>'),
  /** A wide bracket marked m9: two notes a minor 9th apart. */
  minor9: () => svg('<path class="ln" d="M2 16v-4h14v4"/><text x="9" y="9.5" text-anchor="middle" font-size="8">m9</text>'),
  /** A and B: a voicing and its inversion. */
  ab: () => svg('<text x="9" y="12.5" text-anchor="middle" font-size="9">A/B</text>'),
  /** ♭9 beside 9: two notes for one tone. */
  twoOf: () => svg(dot(6.5, 10) + dot(11.5, 10) + '<path class="ln" d="M4 14.5h10"/>'),
  /** A no sign: what's avoided. */
  avoid: () => svg('<circle class="ln" cx="9" cy="9" r="6.6"/><path class="ln" d="M4.3 13.7 13.7 4.3"/>'),
  dominant: (d: VoicingSpec['dominants'] | 'head' | 'sus') => svg(d === 'natural' ? txt('♮', 12) : d === 'free' ? txt('♭♯', 10) : d === 'alter' ? txt('♭9', 9) : d === 'sus' ? txt('4', 10) : txt('V7', 8), 18),
  /** Dots stacked at set heights, a bracket of intervals beside them. */
  stacks: () => svg(dot(6, 15) + dot(6, 10.5) + dot(6, 6) + dot(6, 2.5) + '<path class="ln" d="M10 15h3M10 10.5h3M10 6h3M10 2.5h3"/>'),
  /** A close voicing (four dots inside an octave), or the note dropped an octave out of it (hollow where it was). */
  /** An underscore: how the notes are spaced out. */
  spacing: () => svg('<path class="ln thick" d="M3 15h12"/>'),
  /** Any: two bars far apart; close: two bars together; the drops have no picture. */
  drop: (d: Drop | 'any') => (d === 'any' ? svg('<path class="ln thick" d="M4 4v10M14 4v10"/>')
    : d === 'close' ? svg('<path class="ln thick" d="M7.5 4v10M10.5 4v10"/>') : ''),
  /** Two notes kept apart: a dot, a bar, a dot. */
  apart: () => svg(dot(4.5, 9) + dot(13.5, 9) + '<path class="ln" d="M9 3v12"/>'),
  /** Two notes, a 3rd and 7th, ringed: the guide tones. */
  guides: () => svg(dot(9, 13) + dot(9, 5) + '<circle class="ln" cx="9" cy="9" r="7.5"/>'),
  leeway: (n: number) => svg(arrow([4, 8, 14][Math.min(2, n / 2)] ?? 8)),
  /** A chord on a staff: tones stacked in 3rds. */
  tones: () => svg('<path class="staff" d="M0 3h18M0 6h18M0 9h18M0 12h18M0 15h18"/>'
    + [15, 12, 9].map((y) => `<ellipse class="f" cx="8.6" cy="${y}" rx="2.7" ry="1.9" transform="rotate(-20 8.6 ${y})"/>`).join('')
    + '<path class="ln" d="M11.1 8.4V1"/>'),
};

// ---------------------------------------------------------------- the words

/** Each tone: what it does, and what it is on a few C chords. */
const TONE_INFO: Record<Tone, { what: string; ex: string }> = {
  3: { what: 'Major or minor: with the 7th, it names the chord. On sus chords this slot is the 4th.', ex: 'Cmaj7: E · Cm7: E♭ · C7sus: F' },
  5: { what: 'Body, but it says little about the chord: the first tone to leave out. ♭5 or ♯5 when the chord has one.', ex: 'C7: G · Cm7♭5: G♭' },
  7: { what: 'With the 3rd, the guide tones: the two notes that make a ii–V–I move. The 6th on sixth chords.', ex: 'Cmaj7: B · C7: B♭ · C6: A' },
  9: { what: 'The most common colour. On dominants also ♭9 or ♯9; a chord symbol that writes one gets it.', ex: 'Cmaj9: D · C7♭9: D♭' },
  11: { what: '11 on minor chords, ♯11 on major and dominant ones. A natural 11 over a major 3rd clashes, so it\'s never used there.', ex: 'Cm11: F · Cmaj7♯11: F♯' },
  13: { what: 'The 6th, an octave up, as a colour; ♭13 on altered dominants.', ex: 'C13: A · C7♭13: A♭' },
};

const NEED_WORDS: Record<Need, (t: string) => string> = {
  must: (t) => `Every voicing holds the ${t}.`,
  may: (t) => `The ${t} is yours to use or not, voicing by voicing. If the chord symbol writes it, it's played.`,
  written: (t) => `The ${t} is played only when the chord symbol writes it (Cm11, C7♯11, C13), and then always. Otherwise it's left out.`,
  never: (t) => `The ${t} is never played, even when the chord symbol writes it.`,
};
const NEED_LABEL: Record<Need, string> = { must: 'Must', may: 'May', written: 'If written', never: 'Never' };

const ROOT_INFO: Record<RootPlace, [string, string, string]> = {
  none: ['None', 'Rootless', 'The bass plays the root, so your hands don\'t: more room for colours. Dm7: F A C E.'],
  any: ['Optional', 'Root optional', 'The root may be played, anywhere, when it\'s handy. Never required.'],
  in: ['Inside', 'Root inside', 'Every voicing has the root, anywhere in it.'],
  bottom: ['Bottom', 'Root on the bottom', 'The root is always the lowest note: shells and spreads. Dm7: D F C.'],
  top: ['Top', 'Root on top', 'The root is always the highest note, heard as the melody. Dm7: F C D.'],
};

const NOTES_INFO: Record<number, string> = {
  2: 'Shells and guide-tone pairs: lean and clear.', 3: 'Shells with a colour, stabs, triads in 4ths.',
  4: 'Rootless A/B, drop 2: the standard comping size.', 5: 'Spreads and So What voicings: usually two hands.', 6: 'Big two-hand spreads (Kenny Barron).',
};

const STEP_EX: Record<number, string> = {
  1: 'E F', 2: 'D E', 3: 'C E♭', 4: 'C E', 5: 'D G', 6: 'F B', 7: 'C G', 8: 'E C', 9: 'C A', 10: 'D C', 11: 'C B', 12: 'a gap, as between the hands',
};

const PRESETS: [string, string, string][] = [
  ['all', 'All', 'Any interval between neighbours.'],
  ['open', 'No 2nds', 'No half or whole steps between neighbours: open, airy voicings.'],
  ['close', '2nds & 3rds', 'Only 2nds and 3rds between neighbours: clusters and close position.'],
  ['fourths', '4ths & tritones', 'Stacked 4ths (a tritone may stand in): McCoy Tyner\'s quartal sound.'],
];

/** Where the steps quick picks go. */
export const STEP_PRESETS: Record<string, number[]> = {
  all: [...STEP_KINDS], open: STEP_KINDS.filter((k) => k > 2), close: [1, 2, 3, 4], fourths: [5, 6],
};

// ---------------------------------------------------------------- changes, tried before they're offered

/** A spec with one control's value applied (nothing else moved yet: see tryControl). */
export function applyControl(s: VoicingSpec, k: string, v: string): VoicingSpec {
  const n = +v;
  switch (k) {
    case 'hands': {
      if (n === s.hands) return s;
      const d = defaultSpec(s.id, n === 2 ? 2 : 1);
      return cleanSpec({ ...s, hands: d.hands, maxSpan: d.maxSpan, minSpan: 0, lhNotes: d.lhNotes, notes: n === 2 ? Math.max(s.notes, 4) : Math.min(s.notes, 4), steps: n === 2 ? [...new Set([...s.steps, 12])] : s.steps.filter((x) => x < 12) });
    }
    case 'notes': return cleanSpec({ ...s, notes: n });
    case 'root': return cleanSpec({ ...s, root: v as RootPlace });
    case 'bottom': case 'top': {
      const list = s[k].includes(v as Role) ? s[k].filter((r) => r !== v) : [...s[k], v as Role];
      return cleanSpec({ ...s, [k]: list });
    }
    case 'lh': case 'rh': {
      // a tone belongs to one hand at most: giving it to this one takes it from the other
      const other = k === 'lh' ? 'rh' : 'lh';
      const on = s[k].includes(v as Role);
      return cleanSpec({ ...s, [k]: on ? s[k].filter((r) => r !== v) : [...s[k], v as Role], [other]: s[other].filter((r) => r !== v) });
    }
    case 'steps': {
      const list = s.steps.includes(n) ? s.steps.filter((x) => x !== n) : [...s.steps, n];
      return cleanSpec({ ...s, steps: list.length ? list : s.steps });
    }
    case 'stepsPreset': return cleanSpec({ ...s, steps: (STEP_PRESETS[v] ?? s.steps).filter((x) => s.hands === 2 || x < 12) });
    case 'width': { const [lo, hi] = v.split('-').map(Number); return cleanSpec({ ...s, minSpan: lo, maxSpan: hi }); }
    case 'minSpan': return cleanSpec({ ...s, minSpan: n, maxSpan: Math.max(s.maxSpan, n) });
    case 'maxSpan': return cleanSpec({ ...s, maxSpan: n, minSpan: Math.min(s.minSpan, n) });
    case 'lhNotes': case 'handGap': case 'leeway': return cleanSpec({ ...s, [k]: n });
    case 'stackHand': return cleanSpec({ ...s, stackHand: v === 'rh' ? 'rh' : 'all' });
    case 'preferBottom': return cleanSpec({ ...s, preferBottom: v === 'none' ? null : (v as Role) });
    case 'dominants': return cleanSpec({ ...s, dominants: v as VoicingSpec['dominants'] });
    case 'noTopHalf': case 'noMinor9': case 'oneEach': case 'sus': return cleanSpec({ ...s, [k]: v === 'true' });
    case 'guides': return cleanSpec({ ...s, guides: n });
    case 'stackAdd': case 'stackDel': case 'stacksOff': return stackControl(s, k, v);
    case 'forms': return cleanSpec({ ...s, forms: v as Forms });
    case 'drop': return cleanSpec({ ...s, drops: DROPS.filter((d) => (d === v ? !s.drops.includes(d) : s.drops.includes(d))) });
    case 'dropsAny': return cleanSpec({ ...s, drops: [] });
    default:
      if (/^(stackAdd|stackDel|stacksOff|stacksAll):/.test(k)) return stackControl(s, k, v);
      if (k === 'apart' || k.startsWith('ka:')) {
        // a pair toggled: for All, or a kind's own list (starting from All's)
        const kind = k === 'apart' ? undefined : (k.slice(3) as ChordKind);
        const list = apartOf(s, kind);
        const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
        return cleanSpec(kind ? { ...s, kinds: { ...s.kinds, [kind]: { ...s.kinds[kind], apart: next } } } : { ...s, apart: next });
      }
      if (k.startsWith('tone:')) return cleanSpec({ ...s, tones: { ...s.tones, [k.slice(5)]: v as Need } });
      if (k.startsWith('kt:')) {
        const [, kind, r] = k.split(':') as [string, ChordKind, Role];
        return cleanSpec({ ...s, kinds: { ...s.kinds, [kind]: { ...s.kinds[kind], [r]: v as Need } } });
      }
      if (k.startsWith('ke:')) {
        const [, kind, which] = k.split(':') as [string, ChordKind, 'bottom' | 'top'];
        const list = endList(s, which, kind);
        const next = list.includes(v as Role) ? list.filter((r) => r !== v) : [...list, v as Role];
        return cleanSpec({ ...s, kinds: { ...s.kinds, [kind]: { ...s.kinds[kind], [which]: next } } });
      }
      if (k.startsWith('kg:')) { const kind = k.slice(3) as ChordKind; return cleanSpec({ ...s, kinds: { ...s.kinds, [kind]: { ...s.kinds[kind], guides: n } } }); }
      if (k === 'kclear') { const kinds = { ...s.kinds }; delete kinds[v as ChordKind]; return cleanSpec({ ...s, kinds }); }
      return s;
  }
}

/**
 * Stacks, for All (`stackAdd`) or a kind's tab (`stackAdd:minor`): a pattern added, or taken away when it's there
 * already; one taken away; Off (none: on a kind, Neighbours decides there); As All (a kind's own list dropped).
 */
function stackControl(s: VoicingSpec, k: string, v: string): VoicingSpec {
  const [op, kind] = k.split(':') as [string, ChordKind | undefined];
  const list = stacksOf(s, kind);
  if (op === 'stacksAll' && kind) { const own = { ...s.kinds[kind] }; delete own.stacks; return cleanSpec({ ...s, kinds: { ...s.kinds, [kind]: own } }); }
  if (op === 'stacksOff') return cleanSpec(withStacks(s, [], kind));
  if (op === 'stackDel') return cleanSpec(withStacks(s, list.filter((q) => q.join() !== v), kind));
  const p = v.split(',').map(Number);
  const has = list.some((q) => q.join() === p.join());
  return cleanSpec(withStacks(s, has ? list.filter((q) => q.join() !== p.join()) : [...list, p], kind));
}

/**
 * A control's change, tried: the spec it leads to with the other settings moved to keep the rules consistent, what
 * moved, or why it can't be done. A few choices are refused outright: the last interval, or a bottom or top note
 * that's a tone set to never.
 */
export function tryControl(s: VoicingSpec, k: string, v: string): Settled {
  if (k === 'steps' && s.steps.length === 1 && s.steps[0] === +v) return { spec: s, note: null, blocked: 'keep at least one interval' };
  if (k.startsWith('ke:')) {
    const [, kind, which] = k.split(':') as [string, ChordKind, 'bottom' | 'top'];
    if (!endList(s, which, kind).includes(v as Role) && kindNeed(s, v as Role, kind) === 'never') {
      return { spec: s, note: null, blocked: `the ${v === 'R' ? 'root' : ROLE_NAMES[v as Role]} is Never on ${KINDS.find((x) => x.id === kind)!.name} chords: make it May or Must there first` };
    }
  }
  if ((k === 'bottom' || k === 'top' || k === 'lh' || k === 'rh') && !s[k].includes(v as Role) && isNever(s, v as Role)) {
    const name = v === 'R' ? 'root' : ROLE_NAMES[v as Role];
    return { spec: s, note: null, blocked: v === 'R' ? 'the root is set to None: pick another Root first' : `the ${name} is set to Never: make it May or Must first` };
  }
  const changed = k.startsWith('ke:') ? k.split(':')[2] : k.startsWith('tone:') || k.startsWith('kt:') || k.startsWith('kg:') || k === 'kclear' || k === 'guides' ? 'tone'
    : /^(stackAdd|stackDel|stacksOff|stacksAll)/.test(k) ? 'stacks' : k === 'drop' || k === 'dropsAny' ? 'drops' : k.startsWith('ka:') ? 'apart' : k;
  return settle(applyControl(s, k, v), changed);
}

const isNever = (s: VoicingSpec, r: Role) => (r === 'R' ? s.root === 'none' : s.tones[r] === 'never');

// ---------------------------------------------------------------- the form

/** The hover card's attributes: a title and the words under it. */
const tip = (head: string, body: string) => ` data-tip="${esc(head)}" data-tip-body="${esc(body)}"`;

/**
 * One option button: pressed when it's the value; greyed out (with the reason) when choosing it can't work; its card
 * says what else it would move.
 */
function option(s: VoicingSpec, k: string, v: string, pressed: boolean, label: string, glyph: string, head: string, body: string): string {
  const t = pressed ? null : tryControl(s, k, v);
  const blocked = t?.blocked;
  const card = blocked ? tip(`${head}: not now`, `Can't: ${blocked}.`) : tip(head, body + (t?.note ? ` Choosing it also sets ${t.note}.` : ''));
  return `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${pressed}"${blocked ? ' aria-disabled="true" class="blocked"' : ''}${card}>${glyph}<span>${label}</span></button>`;
}

const seg = (k: string, body: string, cls = '') => `<div class="seg vb-seg${cls ? ' ' + cls : ''}" role="group" data-k="${k}">${body}</div>`;
const chipRow = (k: string, body: string) => `<div class="vb-chips" role="group" data-k="${k}">${body}</div>`;

const row = (glyph: string, title: string, body: string, explain: string) =>
  `<div class="vb-row"><div class="vb-h"${tip(title, explain)}>${glyph}<span>${title}</span></div><div class="vb-c">${body}</div></div>`;

const slider = (k: string, v: number, lo: number, hi: number, label: string, head: string, body: string) =>
  `<label class="vb-slider"${tip(head, body)}><span>${label}</span><input type="range" data-k="${k}" min="${lo}" max="${hi}" step="1" value="${v}"><span class="val" data-val="${k}">${spanText(v)}</span></label>`;

// ---------------------------------------------------------------- width: a band on a keyboard

const BLACK = new Set([1, 3, 6, 8, 10]);
const INTERVAL_WORDS: Record<number, string> = {
  0: 'a unison', 1: 'a minor 2nd', 2: 'a 2nd', 3: 'a minor 3rd', 4: 'a 3rd', 5: 'a 4th', 6: 'a tritone', 7: 'a 5th', 8: 'a minor 6th',
  9: 'a 6th', 10: 'a minor 7th', 11: 'a major 7th', 12: 'an octave', 13: 'a minor 9th', 14: 'a 9th', 15: 'a minor 10th', 16: 'a 10th',
  17: 'an 11th', 19: 'a 12th', 21: 'a 13th', 24: 'two octaves', 36: 'three octaves',
};
const OCTAVES = ['', 'an octave', 'two octaves', 'three octaves'];
/** A width in words: a 10th, two octaves and a minor 3rd. */
export const intervalWords = (n: number): string => INTERVAL_WORDS[n]
  ?? (n > 12 && n % 12 ? `${OCTAVES[Math.floor(n / 12)]} and ${INTERVAL_WORDS[n % 12]}` : `${n} semitones`);
/** Marks under the keyboard: the widths players name. */
const WIDTH_MARKS: Record<number, string> = { 7: '5th', 12: '8ve', 14: '9th', 16: '10th', 19: '12th', 24: '2 8ves', 36: '3 8ves' };
/** The band's ends, named even off the marks: m7, M7, m9… (a number only past what players name). */
const END_NAMES: Record<number, string> = {
  1: 'm2', 2: 'M2', 3: 'm3', 4: 'M3', 5: '4th', 6: 'TT', 8: 'm6', 9: 'M6', 10: 'm7', 11: 'M7', 13: 'm9', 15: 'm10',
  17: '11th', 18: '♯11', 20: 'm13', 21: '13th',
};
export const widthName = (n: number): string => WIDTH_MARKS[n] ?? END_NAMES[n] ?? String(n);
/** One-click widths, per hand count: [at least, at most, label, words]. */
export const WIDTH_SIZES: Record<1 | 2, [number, number, string, string][]> = {
  1: [[0, 7, '≤ 5th', 'Tight: within a 5th. Clusters.'], [0, 12, '≤ 8ve', 'Within an octave: the usual left-hand size.'],
    [0, 14, '≤ 9th', 'Up to a 9th: a big hand.'], [10, 16, 'Open', 'At least a minor 7th, at most a 10th: open, spread voicings.']],
  2: [[0, 24, '≤ 2 8ves', 'Within two octaves: close two-hand voicings.'], [14, 28, 'Spread', 'A 9th to two octaves and a 3rd: classic spreads.'],
    [24, 36, 'Wide', 'Two octaves or more: orchestral.'], [0, 36, 'Any', 'Any width two hands can play.']],
};

/** Each key's place on the width keyboard: x of its centre, white or black. */
function widthKeys(limit: number): { x: number; black: boolean }[] {
  const whites = Array.from({ length: limit + 1 }, (_, i) => i).filter((k) => !BLACK.has(k % 12)).length;
  const w = Math.min(28, Math.floor(372 / whites));
  let wi = 0;
  return Array.from({ length: limit + 1 }, (_, k) => {
    if (BLACK.has(k % 12)) return { x: wi * w, black: true };
    return { x: wi++ * w + w / 2, black: false };
  });
}
const WK = { h: 34, bh: 21, top: 4 };

/**
 * Width, shown on a keyboard from the voicing's bottom note (gold): the band of keys its top note may land on, its
 * two ends dragged (or the keys clicked); keys nearer than the minimum are dimmed, past the maximum dark.
 */
export function widthPicker(s: VoicingSpec): string {
  const limit = SPAN_LIMIT[s.hands];
  const keys = widthKeys(limit);
  const whiteW = keys.find((k, i) => !k.black && i > 0)!.x - keys[0].x;
  const total = keys.filter((k) => !k.black).length * whiteW;
  const cls = (k: number) => (k === 0 ? 'base' : k > s.maxSpan ? 'out' : k < s.minSpan ? 'near' : 'in');
  let body = '';
  keys.forEach((k, i) => { if (!k.black) body += `<rect class="wk ${cls(i)}" x="${k.x - whiteW / 2}" y="${WK.top}" width="${whiteW}" height="${WK.h}" rx="2"/>`; });
  const bw = whiteW * 0.62;
  keys.forEach((k, i) => { if (k.black) body += `<rect class="bk ${cls(i)}" x="${k.x - bw / 2}" y="${WK.top}" width="${bw}" height="${WK.bh}" rx="1.5"/>`; });
  const handle = (n: number, which: 'min' | 'max') => {
    const x = keys[n].x;
    return `<g class="hd ${which}"><path d="M${x} ${WK.top - 3}V${WK.top + WK.h + 3}"/><circle cx="${x}" cy="${WK.top + WK.h + 5}" r="4.2"/></g>`;
  };
  // the band's ends labelled first; other marks only where they don't crowd one already placed
  const at = (n: number) => n === s.maxSpan || (n === s.minSpan && n > 0);
  const room = (l: string) => l.length * 3 + 2; // half a label, and half a gap
  const placed: [number, string][] = [];
  const cands = Object.entries(WIDTH_MARKS).map(([n, l]) => [+n, l] as [number, string]).filter(([n]) => n <= limit);
  const endLabel = widthName;
  for (const [n, l] of [...[s.minSpan, s.maxSpan].filter(at).map((n) => [n, endLabel(n)] as [number, string]), ...cands.filter(([n]) => !at(n))]) {
    if (placed.every(([m, ml]) => Math.abs(keys[m].x - keys[n].x) >= room(l) + room(ml))) placed.push([n, l]);
  }
  const anchor = (n: number, l: string) => (keys[n].x + room(l) > total ? 'end' : 'middle'); // the last key's label stays inside
  const marks = placed.map(([n, l]) => `<text class="mk${at(n) ? ' at' : ''}" x="${keys[n].x + (anchor(n, l) === 'end' ? whiteW / 2 : 0)}" y="${WK.top + WK.h + 20}" text-anchor="${anchor(n, l)}">${l}</text>`).join('');
  const svgW = Math.ceil(total + 2), svgH = WK.top + WK.h + 24;
  const words = s.minSpan > 0
    ? `The top note lands ${s.minSpan}–${s.maxSpan} semitones above the bottom one: ${intervalWords(s.minSpan)} to ${intervalWords(s.maxSpan)}.`
    : `The top note lands at most ${s.maxSpan} semitones above the bottom one: within ${intervalWords(s.maxSpan)}.`;
  return `<div class="vb-width" id="vbWidth"${tip('Width', 'The gold key is the voicing\'s bottom note. Drag either end of the lit band (or click a key) to set where the top note may land. Arrow keys move the top end; Shift + arrows the bottom end.')}>`
    + `<svg tabindex="0" role="slider" aria-label="Width" aria-valuemin="${s.minSpan}" aria-valuemax="${s.maxSpan}" aria-valuenow="${s.maxSpan}" aria-valuetext="${esc(words)}" width="${svgW}" height="${svgH}" viewBox="-1 0 ${svgW} ${svgH}" data-left="${keys[0].x - whiteW / 2}">`
    + body + (s.minSpan > 0 ? handle(s.minSpan, 'min') : '') + handle(s.maxSpan, 'max') + marks + '</svg>'
    + `<div class="vb-width-words">${esc(words)}${s.hands === 1 ? ' Your hand span caps it too.' : ''}</div></div>`;
}

/** The semitone (0..limit) nearest a point on the width keyboard (x in the svg's own units). */
export function widthAt(s: VoicingSpec, x: number): number {
  const keys = widthKeys(SPAN_LIMIT[s.hands]);
  let best = 0;
  keys.forEach((k, i) => { if (Math.abs(k.x - x) < Math.abs(keys[best].x - x)) best = i; });
  return best;
}

/** The builder's controls for a spec. */
/** `reach`: the player's hand span, for one hand: a gap over an octave is offered only when it's wider than one. */
export function voicerForm(s: VoicingSpec, kind: ChordKind | 'all' = 'all', pick: number[] = [], reach?: number): string {
  const o = (k: string, v: string, label: string, glyph: string, head: string, body: string) => option(s, k, v, current(s, k) === v, label, glyph, head, body);

  const hands = seg('hands', o('hands', '1', 'One hand', GLYPH.hands(1), 'One hand', 'Left-hand voicings, graded in your left-hand range and no wider than your hand span (sidebar: Hand span).')
    + o('hands', '2', 'Two hands', GLYPH.hands(2), 'Two hands', 'Voicings spread over both hands, graded in your two-hand range. Each hand spans at most a 10th; set the split under Left hand.'));

  const notes = seg('notes', [2, 3, 4, 5, 6].map((n) => o('notes', String(n), String(n), GLYPH.notes(n), `${n} notes`, NOTES_INFO[n])).join(''));

  const root = seg('root', (Object.keys(ROOT_INFO) as RootPlace[]).map((p) => {
    const [label, head, body] = ROOT_INFO[p];
    return o('root', p, label, GLYPH.root(p), head, body);
  }).join(''), 'vb-root');

  const tones = kindStrip(s, kind) + `<div class="vb-tones">${(kind === 'all' ? TONES : ROLES).map((r) => {
    const name = r === 'R' ? 'root' : ROLE_NAMES[r];
    const k = kind === 'all' ? 'tone:' + r : `kt:${kind}:${r}`;
    const own = kind !== 'all' && s.kinds[kind]?.[r] !== undefined;
    const info = r === 'R' ? { what: 'Whether the root is played on these chords (Root above says where). ', ex: 'Diminished chords often take it: Cdim7 C E♭ G♭ A' } : TONE_INFO[r];
    const needs: Need[] = WRITTEN_OK.includes(r) ? ['must', 'may', 'written', 'never'] : ['must', 'may', 'never'];
    const kindWords = kind === 'all' ? '' : ` On ${KINDS.find((x) => x.id === kind)!.name} chords only.`;
    return `<span class="vb-tone${own ? ' own' : ''}"${tip(`The ${name}${own ? `: set for ${KINDS.find((x) => x.id === kind)!.name} chords` : ''}`, `${info.what} ${info.ex}.`)}>${name}</span>`
      + seg(k, needs.map((n) => o(k, n, NEED_LABEL[n], GLYPH.need(n), `${NEED_LABEL[n]}: the ${name}`, (r === 'R' ? ROOT_NEED_WORDS[n] : NEED_WORDS[n](name)) + kindWords)).join(''));
  }).join('')}</div>` + guidesControl(s, kind, o);

  // on a kind's tab, the bottom and top notes are that kind's (marked when set apart from All)
  const kindName = kind === 'all' ? '' : KINDS.find((x) => x.id === kind)!.name;
  const ends = (k: 'bottom' | 'top') => {
    const where = k === 'bottom' ? 'lowest' : 'highest';
    const key = kind === 'all' ? k : `ke:${kind}:${k}`;
    const list = endList(s, k, kind === 'all' ? undefined : kind);
    const own = kind !== 'all' && s.kinds[kind]?.[k] !== undefined;
    const chips = ROLES.map((r) => {
      const name = r === 'R' ? 'root' : ROLE_NAMES[r];
      const t = tryControl(s, key, r);
      const on = list.includes(r);
      const blocked = !on && t.blocked;
      const on2 = kindName ? ` On ${kindName} chords only.` : '';
      const card = blocked ? tip(`${r === 'R' ? 'Root' : name} ${k}: not now`, `Can't: ${t.blocked}.`)
        : tip(`The ${name} ${k === 'bottom' ? 'on the bottom' : 'on top'}${kindName ? `, ${kindName} chords` : ''}`, `${on ? 'Allowed as' : 'Allow it as'} the ${where} note.${on2} ${k === 'top' ? TOP_WHY[r] : BOTTOM_WHY[r]}`);
      return `<button type="button" data-k="${key}" data-v="${r}" aria-pressed="${on}"${blocked ? ' aria-disabled="true" class="blocked"' : ''}${card}>${r}</button>`;
    }).join('');
    const scope = kindName ? `<span class="vb-kind-scope${own ? ' own' : ''}"${tip(`${k === 'bottom' ? 'Bottom' : 'Top'} note on ${kindName} chords`, own ? `Set apart for ${kindName} chords. Same as All (under Tones) drops it.` : `As All. Pick here to set ${kindName} chords apart.`)}>${KINDS.find((x) => x.id === kind)!.label}</span>` : '';
    return scope + chipRow(key, chips) + `<span class="vb-any">${list.length ? '' : 'any'}</span>`;
  };

  // two or more bottom notes: which one is suggested first (the others still count, where they move less)
  const preferBottom = kind === 'all' && s.root !== 'bottom' && s.bottom.length > 1
    ? `<div class="vb-prefer"><span class="vb-stack-l"${tip('Prefer', 'The bottom note suggested first. The others still count, and are suggested where they move clearly less.')}>Prefer</span>${seg('preferBottom',
      o('preferBottom', 'none', 'Either', '', 'No preference', 'Any of the bottom notes picked, whichever moves least.')
      + s.bottom.map((r) => o('preferBottom', r, r, '', `The ${r === 'R' ? 'root' : ROLE_NAMES[r]} first`, `Suggest the ${r === 'R' ? 'root' : ROLE_NAMES[r]} on the bottom first; the others where they move clearly less.`)).join(''))}</div>`
    : '';
  // stacks on two hands with a set split: the whole voicing's, or the right hand's alone
  const stackHand = kind === 'all' && s.hands === 2 && s.lhNotes > 0
    ? seg('stackHand', o('stackHand', 'all', 'Whole voicing', '', 'Stacks: the whole voicing', 'Each stack runs from the bottom note to the top, the gap between the hands included.')
      + o('stackHand', 'rh', 'Right hand', '', 'Stacks: the right hand', `Each stack is the right hand's ${s.notes - s.lhNotes} notes alone. The left hand and the gap up to the right hand are free (Neighbours and Left hand decide them), so one stack fits every chord: Mu's 4ths over the 3rd, E | D G C, F | E A D.`))
    : '';
  const width = widthPicker(s) + `<div class="vb-quick vb-sizes">${WIDTH_SIZES[s.hands].map(([lo, hi, l, body]) => {
    const t = tryControl(s, 'width', `${lo}-${hi}`);
    const on = s.minSpan === lo && s.maxSpan === hi;
    return `<button type="button" data-k="width" data-v="${lo}-${hi}" aria-pressed="${on}"${t.blocked ? ' aria-disabled="true" class="blocked"' + tip(`${l}: not now`, `Can't: ${t.blocked}.`) : tip(l, body + (t.note && !on ? ` Also sets ${t.note}.` : ''))}>${l}</button>`;
  }).join('')}</div>`;

  // a gap over an octave: two hands, or one hand whose span is wider than an octave (a 9th: C up to D); else not offered
  const wideHand = s.hands === 1 && (reach ?? 0) > 12;
  const steps = chipRow('steps', STEP_KINDS.filter((k) => s.hands === 2 || k < 12 || wideHand).map((k) => {
    const on = s.steps.includes(k);
    const blocked = on ? tryControl(s, 'steps', String(k)).blocked : null;
    const t = on || blocked ? null : tryControl(s, 'steps', String(k));
    const card = blocked ? tip(`${INTERVAL_SHORT[k]}: not now`, `Can't: ${blocked}.`)
      : tip(`${INTERVAL_SHORT[k]}: ${INTERVAL_NAMES[k]}`, `${on ? 'Allowed' : 'Not allowed'} between neighbouring notes. For example ${STEP_EX[k]}.${k === 12 && wideHand ? ` In one hand, only up to your hand span (${reach}), so at most ${reach! - 12 > 1 ? 'a step or so' : 'a half step'} more besides.` : ''}${t?.note ? ` Allowing it also sets ${t.note}.` : ''}`);
    return `<button type="button" data-k="steps" data-v="${k}" aria-pressed="${on}"${blocked ? ' aria-disabled="true" class="blocked"' : ''}${card}>${INTERVAL_SHORT[k]}</button>`;
  }).join(''))
    + `<div class="vb-quick">${PRESETS.map(([v, l, body]) => {
      const t = tryControl(s, 'stepsPreset', v);
      return `<button type="button" data-k="stepsPreset" data-v="${v}"${t.blocked ? ' aria-disabled="true" class="blocked"' + tip(`${l}: not now`, `Can't: ${t.blocked}.`) : tip(l, body + (t.note ? ` Also sets ${t.note}.` : ''))}>${GLYPH.stepsPreset(v)}<span>${l}</span></button>`;
    }).join('')}</div>`;

  const out = [
    row(GLYPH.hands(s.hands), 'Hands', hands, 'One hand (the left, under your hand span) or both hands spread across the keyboard.'),
    row(GLYPH.notes(s.notes), 'Notes', notes, 'How many notes each voicing has. A chord with fewer tones to give than this takes fewer: a rootless natural G7 has only five.'),
    row(GLYPH.root('bottom'), 'Root', root, 'Whether the root is played, and where. In a band the bass usually has it.'),
    row(GLYPH.tones(), 'Tones', tones, 'For each tone: Must (every voicing holds it), May (your choice each time), If written (only when the chord symbol has it) or Never (left out). A colour the chord symbol writes is played unless it\'s Never. The tabs set a kind of chord apart: minor 11ths, the half-diminished 11; on a tab, the Bottom note and Top note rows below are that kind\'s too (no ♭13 on top of a half-diminished chord).'),
    s.root === 'bottom' ? row(GLYPH.end('bottom'), 'Bottom note', '<span class="help">the root (see Root)</span>', 'The lowest note: the root, as Root says.')
      : row(GLYPH.end('bottom'), 'Bottom note', ends('bottom') + preferBottom, 'Which tones the lowest note may be. Nothing picked: any. Rootless A voicings start on the 3rd, B on the 7th. With two or more picked, Prefer says which is suggested first.'),
    s.root === 'top' ? row(GLYPH.end('top'), 'Top note', '<span class="help">the root (see Root)</span>', 'The highest note: the root, as Root says.')
      : row(GLYPH.end('top'), 'Top note', ends('top'), 'Which tones the highest note may be: it\'s heard as the melody of your comping. Nothing picked: any.'),
    row(GLYPH.apart(), 'Keep apart', apartControl(s, kind),
      'Two tones never in one voicing: a 9th tucked against the root (R + 9), a 13th against the 5th (5 + 13). Either may be played, never both. On a kind\'s tab, that kind\'s own pairs.'),
    row(GLYPH.width(), 'Width', width, 'Semitones from the bottom note to the top. 12 is an octave, 14 a 9th, 16 a 10th.'),
    stacksOf(s, kind === 'all' ? undefined : kind).length && !rhStacked(s) ? row(GLYPH.steps(), 'Neighbours', '<span class="help">set by your stacks (below)</span>', 'With stacks on, a voicing\'s intervals are one of your stacks, note for note.')
      : row(GLYPH.steps(), 'Neighbours', steps, 'The intervals allowed between each note and the next one up. The quick picks set common sounds.'),
    row(GLYPH.stacks(), 'Stacks', stackHand + stacksControl(s, pick, kind),
      'Exact interval patterns, bottom to top: So What is P4 P4 P4 M3. With any set, every voicing is one of them, note for note, and Neighbours steps aside (two hands, Right hand: the right hand\'s notes alone are stacked; Neighbours still spaces the left hand and the gap). Off: Neighbours decides. On a kind\'s tab, that kind\'s own stacks: Kenny Barron stacks 5ths a half step apart on minor chords, a whole step on major, and none on dominants.'),
    row(GLYPH.spacing(), 'Spacing', dropsControl(s),
      'How the notes are spread: close (inside an octave), or a close voicing with a note dropped an octave, counted from the top: drop 2 (the second note), drop 3 (the third), drop 2 & 4. Big-band sections and guitar voice this way. Nothing picked: any spacing.'),
  ];
  if (s.hands === 2) {
    const lh = o('lhNotes', '0', 'Any', GLYPH.split(), 'Any split', 'Any split counts, as long as each hand can reach its notes (a 10th each).')
      + Array.from({ length: s.notes - 1 }, (_, i) => o('lhNotes', String(i + 1), String(i + 1), GLYPH.notes(i + 1), `${i + 1} in the left hand`, `The bottom ${i + 1} note${i ? 's' : ''} are the left hand's, the other ${s.notes - i - 1} the right hand's.`)).join('');
    out.push(row(GLYPH.hands(1), 'Left hand', seg('lhNotes', lh) + (s.lhNotes ? slider('handGap', s.handGap, 1, 24, 'hands apart ≤', 'Hands apart, at most', 'The widest step from the left hand\'s top note up to the right hand\'s bottom one. A 5th (7) or less keeps it sounding like one voicing, not two chords.') : ''),
      'How many of the notes (the bottom ones) are the left hand\'s, and how far apart the hands may be.'));
    const handChips = (k: 'lh' | 'rh') => {
      const who = k === 'lh' ? 'left' : 'right', other = k === 'lh' ? 'rh' : 'lh';
      const chips = ROLES.map((r) => {
        const name = r === 'R' ? 'root' : ROLE_NAMES[r];
        const on = s[k].includes(r);
        const t = on ? null : tryControl(s, k, r);
        const card = t?.blocked ? tip(`${r === 'R' ? 'Root' : name}, ${who} hand: not now`, `Can't: ${t.blocked}.`)
          : tip(`The ${name} in the ${who} hand`, (on ? `The ${who} hand plays the ${name} whenever it's played. Click to free it.`
            : `Give the ${name} to the ${who} hand: whenever it's played, it's there.${s[other].includes(r) ? ` (It's the ${k === 'lh' ? 'right' : 'left'} hand's now.)` : ''}`)
            + (t?.note ? ` Also sets ${t.note}.` : ''));
        return `<button type="button" data-k="${k}" data-v="${r}" aria-pressed="${on}"${t?.blocked ? ' aria-disabled="true" class="blocked"' : ''}${card}>${r}</button>`;
      }).join('');
      return `<div class="vb-hand-tones"><span class="vb-hand-l">${k === 'lh' ? 'L' : 'R'}</span>${chipRow(k, chips)}<span class="vb-any">${s[k].length ? '' : 'either'}</span></div>`;
    };
    out.push(row(GLYPH.hands(2), 'Each hand', handChips('lh') + handChips('rh'),
      'Which tones each hand plays. L 3 and 7: the left hand always has the guide tones (3–7 or 7–3), the right hand the rest. The left hand\'s tones always sit below the right hand\'s. Nothing picked: either hand.'));
  }
  // a toggle: pressed = avoided; a click sends the other value
  const avoid = (k: 'noTopHalf' | 'noMinor9' | 'oneEach', label: string, glyph: string, head: string, body: string) =>
    `<button type="button" class="vb-toggle" data-k="${k}" data-v="${!s[k]}" aria-pressed="${s[k]}"${tip(`${head}: ${s[k] ? 'avoided' : 'allowed'}`, `${body} ${s[k] ? 'Voicings with it don\'t count. Click to allow it.' : 'Allowed now. Click to avoid it.'}`)}>${glyph}<span>${label}</span></button>`;
  out.push(
    row(GLYPH.avoid(), 'Avoid', `<div class="vb-chips vb-avoid">${avoid('noTopHalf', 'Half step on top', GLYPH.topHalf(), 'A half step on top', 'The top note is heard as the melody: a half step just under it clashes (E F on top of C7).')
      + avoid('noMinor9', 'Minor 9ths', GLYPH.minor9(), 'Minor 9ths', 'Two notes a minor 9th apart (B up to the C an octave on): the harshest interval in a voicing.')
      + avoid('oneEach', '♭9 with 9', GLYPH.twoOf(), 'Two of a tone', 'Two notes in one tone\'s place: ♭9 with the 9 or ♯9, ♭5 with the 5. Avoided: one note of each tone.')}</div>`,
      'Two sounds most players keep out of their voicings. Lit: avoided. Dark: allowed.'),
    row(GLYPH.ab(), 'Forms', formsControl(s),
      'Voicings come in pairs: in the A form the 3rd sits under the 7th, in the B form the 7th under the 3rd (Dm7: F A C E and C E F A; shells D F C and D C F). Your rules build the voicings; this picks which form is played. To turn a voicing, the notes from the lower guide tone up to the other one go up an octave, in the hand that holds them.'),
    row(GLYPH.dominant('head'), 'Dominants', '<div class="vb-stackcol">' + seg('dominants',
      o('dominants', 'natural', 'Natural', GLYPH.dominant('natural'), 'Natural', 'A dominant with nothing written (G7) keeps the natural 9 and 13. Written alterations are still played.')
      + o('dominants', 'free', 'Free', GLYPH.dominant('free'), 'Free', 'A plain dominant may take natural or altered colours (♭9, ♯9, ♯11, ♭13): your choice each time.')
      + o('dominants', 'alter', 'Alter V→I', GLYPH.dominant('alter'), 'Alter V→I', 'A plain dominant that resolves (G7 to C) must take ♭9, ♯9 or ♭13. Into a minor chord, ♭9 and ♭13 are the classic sound.'))
      + `<div class="vb-chips vb-avoid"><button type="button" class="vb-toggle vb-sus" data-k="sus" data-v="${!s.sus}" aria-pressed="${s.sus}"${tip(`May go sus: ${s.sus ? 'on' : 'off'}`, `A plain dominant (G7, nothing written) may also be played sus, the 4th in place of the 3rd: G7 as G7sus (F A C E), Herbie Hancock\'s Maiden Voyage sound. Those voicings count when you play them, but the suggestions never pick one first, so the pictures don\'t change: the line over them says what it adds here. ${s.sus ? 'Lit: on. Click to turn it off.' : 'Click to turn it on.'}`)}>${GLYPH.dominant('sus')}<span>May go sus</span></button></div></div>`,
    'How dominant chords with nothing written on them are coloured.'),
    row(GLYPH.leeway(s.leeway), 'Smoothness', seg('leeway',
      o('leeway', '0', 'Strict', GLYPH.leeway(0), 'Strict', 'Only the smoothest move from your last voicing counts (or the best plan a few chords ahead).')
      + o('leeway', '2', 'Normal', GLYPH.leeway(2), 'Normal', 'Up to 2 semitones of extra hand movement over the smoothest still counts.')
      + o('leeway', '4', 'Loose', GLYPH.leeway(4), 'Loose', 'Up to 4 semitones extra counts: more freedom to pick the sound you want.')),
    'How much farther than the smoothest move your hands may go at a chord change and still count as smooth.'),
  );
  return out.join('');
}

/** Guide tones at least: none, one (the 3rd or 7th), both; for All or a kind's tab. */
function guidesControl(s: VoicingSpec, kind: ChordKind | 'all', o: (k: string, v: string, label: string, glyph: string, head: string, body: string) => string): string {
  const k = kind === 'all' ? 'guides' : 'kg:' + kind;
  const where = kind === 'all' ? '' : ` On ${KINDS.find((x) => x.id === kind)!.name} chords only.`;
  const own = kind !== 'all' && s.kinds[kind]?.guides !== undefined;
  const opts: [string, string, string][] = [
    ['0', 'Any', 'No guide tone needed: modal 4ths on a minor chord (D G C on Dm7) count.'],
    ['1', 'One', 'Every voicing holds the 3rd or the 7th, or both.'],
    ['2', 'Both', 'Every voicing holds the 3rd and the 7th: on a dominant, its tritone.'],
  ];
  return `<div class="vb-guides"><span class="vb-tone${own ? ' own' : ''}"${tip('Guide tones, at least', 'The 3rd and 7th name the chord. However the tones above are set, every voicing holds at least this many of them.')}>${GLYPH.guides()}guides</span>`
    + seg(k, opts.map(([v, label, body]) => o(k, v, label, +v ? GLYPH.notes(+v) : GLYPH.need('may'), `Guide tones: ${label}`, body + where)).join('')) + '</div>';
}

const DROP_INFO: Record<Drop, string> = {
  close: 'Every note inside an octave: C E G B.',
  drop2: 'The second note from the top dropped an octave: C E G B becomes G C E B. The big-band sound, and guitar\'s.',
  drop3: 'The third note from the top dropped an octave: C E G B becomes E C G B. Wide and warm; guitar and bossa nova.',
  drop24: 'The second and fourth from the top dropped an octave: C E G B becomes C G E B. Very open.',
};

/** Spacing: Any, or close and the drops as toggles, each greyed out (with the reason) where it can't be had. */
function dropsControl(s: VoicingSpec): string {
  const any = `<button type="button" class="vb-toggle" data-k="dropsAny" data-v="" aria-pressed="${!s.drops.length}"${tip('Any spacing', 'No spacing asked for: the other rules decide.')}>${GLYPH.drop('any')}<span>Any</span></button>`;
  const chips = DROPS.map((d) => {
    const on = s.drops.includes(d);
    const t = tryControl(s, 'drop', d);
    const name = DROP_NAMES[d][0].toUpperCase() + DROP_NAMES[d].slice(1);
    const card = t.blocked ? tip(`${name}: not now`, `Can't: ${t.blocked}.`)
      : tip(name, `${DROP_INFO[d]} ${on ? 'Picked: click to take it away.' : `Click to allow it${s.drops.length ? ' too' : ''}.${DROP_MIN[d] > s.notes ? ` Takes ${DROP_MIN[d]} notes.` : ''}`}${t.note ? ` Also sets ${t.note}.` : ''}`);
    return `<button type="button" data-k="drop" data-v="${d}" aria-pressed="${on}"${t.blocked ? ' aria-disabled="true" class="vb-toggle blocked"' : ' class="vb-toggle"'}${card}>${GLYPH.drop(d)}<span>${name}</span></button>`;
  }).join('');
  return `<div class="vb-chips vb-avoid vb-drops">${any}${chips}</div>`;
}

const roleWordOf = (r: Role) => (r === 'R' ? 'root' : ROLE_NAMES[r]);
const pairLabel = (k: string) => apartRoles(k).join(' + ');
const APART_PICKS: [string, string][] = [
  ['R-9', 'The 9th a step from the root: muddy in a close voicing.'],
  ['5-13', 'The 13th a step from the 5th: pick one.'],
  ['R-13', 'The 13th a step under the root (A under C on C6): soft and blurred.'],
  ['5-11', 'The 11th and 5th together: on major chords the ♯11 rubs the 5th.'],
];

/**
 * Never together: the pairs set (× takes one away), quick picks, and a pair of your own from two pickers. On a kind's
 * tab, that kind's own list (marked when it differs from All's).
 */
function apartControl(s: VoicingSpec, kind: ChordKind | 'all'): string {
  const k = kind === 'all' ? 'apart' : 'ka:' + kind;
  const list = apartOf(s, kind === 'all' ? undefined : kind);
  const kindName = kind === 'all' ? '' : KINDS.find((x) => x.id === kind)!.name;
  const own = kind !== 'all' && s.kinds[kind]?.apart !== undefined;
  const scope = kindName ? `<span class="vb-kind-scope${own ? ' own' : ''}"${tip(`Never together on ${kindName} chords`, own ? `Set apart for ${kindName} chords. Same as All (under Tones) drops it.` : `As All. Add or take away a pair here to set ${kindName} chords apart.`)}>${KINDS.find((x) => x.id === kind)!.label}</span>` : '';
  const chips = list.map((p) => `<button type="button" class="vb-stack" data-k="${k}" data-v="${p}"${tip(`Never ${pairLabel(p)}`, `No voicing holds the ${apartRoles(p).map(roleWordOf).join(' and the ')} together${kindName ? ` on ${kindName} chords` : ''}. Click to allow them together.`)}>${pairLabel(p)} <span aria-hidden="true">×</span></button>`).join('');
  const picks = APART_PICKS.filter(([p]) => !list.includes(p)).map(([p, body]) => `<button type="button" data-k="${k}" data-v="${p}"${tip(`Never ${pairLabel(p)}`, body)}>+ ${pairLabel(p)}</button>`).join('');
  const sel = (i: number, at: Role) => `<select data-apart-at="${i}" aria-label="Tone ${i + 1}">${ROLES.map((r) => `<option value="${r}"${r === at ? ' selected' : ''}>${r}</option>`).join('')}</select>`;
  const mine = `<div class="vb-stack-own"><span class="vb-stack-l"${tip('A pair of your own', 'Pick two tones: no voicing will hold both.')}>Your own</span>${sel(0, '3')} + ${sel(1, '11')}<button type="button" data-apart-add="${k}"${tip('Add this pair', 'Either tone may be played, never both.')}>+ Add</button></div>`;
  return scope + (chips ? `<div class="vb-chips">${chips}</div>` : '<span class="vb-any">none</span>') + `<div class="vb-quick">${picks}</div>` + mine;
}

/** The stack patterns a spec's note count can have, by name: quick picks. */
function stackPicks(g: number): [string, number[], string][] {
  const fill = (n: number, x: number) => Array.from({ length: n }, () => x);
  const picks: [string, number[], string][] = [
    ['4ths', fill(g, 5), 'Stacked 4ths: McCoy Tyner.'],
    ['4ths + M3', [...fill(g - 1, 5), 4], 'Fourths with a major 3rd on top: So What (Bill Evans), Herbie Hancock.'],
    ['TT + 4ths', [6, ...fill(g - 1, 5)], 'A tritone at the bottom, then fourths: the dominant\'s So What.'],
  ];
  if (g >= 2) picks.push(['4th + TT', [5, 6, ...fill(g - 2, 5)], 'A 4th, then a tritone: McCoy Tyner.']);
  return picks;
}

/** The picker's intervals for a spec: the last picked, fitted to its note count (4ths where there's nothing yet). */
export const fitPick = (s: VoicingSpec, pick: number[]): number[] => Array.from({ length: stackLen(s) }, (_, i) => pick[i] ?? 5);

/**
 * Stacks: the set ones as chips (× takes one away), quick picks (each tried first: greyed out with the reason when it
 * can't be added), and a stack of your own, its intervals picked bottom up, checked live under them (`stackStatusHtml`).
 */
function stacksControl(s: VoicingSpec, pick: number[], tab: ChordKind | 'all' = 'all'): string {
  const g = stackLen(s);
  const from = rhStacked(s) ? 'the right hand\'s bottom note' : 'the bottom';
  const kind = tab === 'all' ? undefined : tab;
  const sfx = kind ? ':' + kind : '';
  const list = stacksOf(s, kind);
  const kindName = kind ? KINDS.find((x) => x.id === kind)!.name : '';
  const set = !!kind && s.kinds[kind]?.stacks !== undefined;
  const scope = kind ? `<span class="vb-kind-scope${set ? ' own' : ''}"${tip(`Stacks on ${kindName} chords`, set ? `Set apart for ${kindName} chords${list.length ? '' : ': none, Neighbours decides there'}. As All drops it.` : `As All. Add a stack, or Off, to set ${kindName} chords apart.`)}>${KINDS.find((x) => x.id === kind)!.label}</span>` : '';
  const name = (p: number[]) => p.map(intervalShort).join(' ');
  const chips = list.map((p) => `<button type="button" class="vb-stack" data-k="stackDel${sfx}" data-v="${p.join()}"${tip(name(p), `Bottom to top: ${p.map((x) => intervalShort(x)).join(', then ')}. Click to take it away.`)}>${name(p)} <span aria-hidden="true">×</span></button>`).join('');
  const picks = stackPicks(g).filter(([, p]) => !list.some((q) => q.join() === p.join())).map(([l, p, body]) => {
    const c = stackCheck(s, p, undefined, kind);
    return `<button type="button" data-k="stackAdd${sfx}" data-v="${p.join()}"${c.blocked ? ' aria-disabled="true" class="blocked"' + tip(`${l}: not now`, `${name(p)} spans ${c.span}. Can't: ${c.blocked}.`)
      : tip(`${l}: ${name(p)}`, `${body} Spans ${c.span}.${c.note ? ` Also sets ${c.note}.` : ''}`)}>+ ${l}</button>`;
  }).join('');
  const max = s.hands === 2 ? STACK_STEP_MAX : 11;
  const at = fitPick(s, pick);
  const sel = (i: number) => `<select data-stack-at="${i}" aria-label="Interval ${i + 1} from the bottom">${Array.from({ length: max }, (_, j) => j + 1).map((x) => `<option value="${x}"${x === at[i] ? ' selected' : ''}>${intervalShort(x)}</option>`).join('')}</select>`;
  const own = `<div class="vb-stack-own"><span class="vb-stack-l"${tip('Your own stack', `Pick the ${g} intervals from ${from} up: the line under them says whether it fits before you add it.`)}>Your own</span>${Array.from({ length: g }, (_, i) => sel(i)).join('')}<button type="button" data-stack-add${tip('Add this stack', 'Every voicing may then be stacked this way, note for note, bottom to top.')}>+ Add</button></div>`
    + '<div class="vb-stack-status" id="vbStackStatus" aria-live="polite"></div>';
  const off = (list.length ? `<button type="button" data-k="stacksOff${sfx}" data-v=""${tip('Stacks off', `Take every stack away${kind ? ` on ${kindName} chords` : ''}: Neighbours decides ${kind ? 'there' : 'again'}.`)}>Off</button>` : '')
    + (set ? `<button type="button" data-k="stacksAll${sfx}" data-v=""${tip('As All', `${kindName[0].toUpperCase() + kindName.slice(1)} chords take All's stacks again.`)}>As All</button>` : '');
  return scope + (chips ? `<div class="vb-chips">${chips}${off}</div>` : `<span class="vb-any">off</span>${off ? `<div class="vb-chips">${off}</div>` : ''}`) + `<div class="vb-quick">${picks}</div>` + own;
}

/**
 * The picked stack against the rules, before it's added: a bar of the widths (the width allowed lit, the stack's own
 * span marked), then whether it fits, what adding it would move, what it can't do, and the chart's chords it can't
 * voice on its own (`noFit`).
 */
export function stackStatusHtml(s: VoicingSpec, p: number[], c: StackCheck, noFit: string[], reach?: number): string {
  // the right hand's stacks are held to the hand's reach, not the voicing's width
  const rh = rhStacked(s);
  const limit = SPAN_LIMIT[s.hands], [lo, hi] = rh ? [0, HAND_REACH] : [s.minSpan, s.maxSpan];
  const W = 220, x = (n: number) => 4 + (Math.min(n, limit) / limit) * (W - 8);
  const state = c.blocked ? 'bad' : c.note || c.warn.length || noFit.length ? 'warn' : 'good';
  const marks = [12, 24, 36].filter((n) => n < limit).map((n) => `<path class="tick" d="M${x(n)} 9v6"/><text x="${x(n)}" y="24" text-anchor="middle">${n === 12 ? '8ve' : n === 24 ? '2 8ve' : '3 8ve'}</text>`).join('');
  const bar = `<svg class="vb-stack-bar" width="${W}" height="26" viewBox="0 0 ${W} 26" aria-hidden="true">`
    + `<rect class="track" x="4" y="10" width="${W - 8}" height="4" rx="2"/><rect class="allowed" x="${x(lo)}" y="9" width="${Math.max(2, x(hi) - x(lo))}" height="6" rx="3"/>${marks}`
    + `<path class="at ${state}" d="M${x(c.span)} 3v18"/><circle class="at ${state}" cx="${x(c.span)}" cy="3" r="2.5"/></svg>`;
  const head = rh ? `<b>${p.map(intervalShort).join(' ')}</b> spans <b>${c.span}</b> · the right hand reaches a 10th (16)`
    : `<b>${p.map(intervalShort).join(' ')}</b> spans <b>${c.span}</b> · your width: ${s.minSpan ? `${s.minSpan}–` : 'up to '}${s.maxSpan}${s.hands === 1 ? (reach ? `, your hand span ${reach}` : '') : ', each hand a 10th'}`;
  const lines: string[] = [];
  if (c.blocked) lines.push(`<span class="bad">Can't add: ${esc(c.blocked)}.</span>`);
  else {
    if (c.note) lines.push(`<span class="warn">Adding it also sets ${esc(c.note)}.</span>`);
    for (const w of c.warn) lines.push(`<span class="warn">${esc(w[0].toUpperCase() + w.slice(1))}.</span>`);
    if (noFit.length) lines.push(`<span class="warn">On its own it voices none of ${esc(noFit.map(pretty).join(', '))} here.</span>`);
    if (!lines.length) lines.push('<span class="good">Fits: ready to add.</span>');
  }
  return `<div class="vb-stack-check ${state}">${bar}<div>${head}<br>${lines.join(' ')}</div></div>`;
}

const ROOT_NEED_WORDS: Record<Need, string> = {
  must: 'Every voicing on these chords holds the root.', may: 'The root may be played on these chords, when it\'s handy.',
  written: '', never: 'No root on these chords.',
};

/**
 * The tabs over the tones: All (the spec's own) and each kind of chord; a kind set apart is marked, and its tab has a
 * Same as All button to drop its own settings.
 */
function kindStrip(s: VoicingSpec, kind: ChordKind | 'all'): string {
  const tab = (id: string, label: string, head: string, body: string, own: boolean) =>
    `<button type="button" data-tab="${id}" aria-pressed="${kind === id}"${own ? ' class="own"' : ''}${tip(head, body)}>${label}</button>`;
  const tabs = tab('all', 'All', 'All chords', 'The tones for every chord, unless a kind of chord sets its own.', false)
    + KINDS.map((k) => tab(k.id, k.label, `${k.name[0].toUpperCase() + k.name.slice(1)} chords`,
      `${k.ex}. ${s.kinds[k.id] ? 'Set apart: a dot marks it, and its own tones show underlined.' : 'As All. Change a tone here to set these chords apart.'}`, !!s.kinds[k.id])).join('');
  const clear = kind !== 'all' && s.kinds[kind]
    ? `<button type="button" class="vb-kclear" data-k="kclear" data-v="${kind}"${tip('Same as All', `Drop the ${KINDS.find((x) => x.id === kind)!.name} chords' own tones.`)}>Same as All</button>` : '';
  return `<div class="vb-kinds"><div class="seg vb-seg" role="tablist">${tabs}</div>${clear}</div>`;
}

const FORM_INFO: Record<Forms, [string, string, string]> = {
  A: ['A only', 'A forms only', 'The 3rd always under the 7th (Dm7: F A C E, or the shell D F C). A voicing your rules build the other way round is turned into its A form.'],
  B: ['B only', 'B forms only', 'The 7th always under the 3rd (Dm7: C E F A, or the shell D C F). A voicing your rules build the other way round is turned into its B form.'],
  AB: ['A & B', 'A and B forms', 'Both forms of every voicing. At each change, whichever moves least (within your Smoothness) counts: the classic ii–V–I alternates A and B. Hover a chord name in the preview to see its other form.'],
  built: ['As built', 'As built', 'Each voicing as your rules stack it, never turned into its other form: for stacked styles (4ths, So What), where turning would break the stack. Both forms still count wherever the rules make them.'],
};

/** A, B or both: which guide tone sits under the other. */
function formsControl(s: VoicingSpec): string {
  return seg('forms', (Object.keys(FORM_INFO) as Forms[]).map((f) => {
    const [label, head, words] = FORM_INFO[f];
    return option(s, 'forms', f, s.forms === f, label, GLYPH.ab(), head, words + (f === 'AB' || f === 'built' ? '' : ' A turned voicing counts even where it breaks a spacing rule (width, neighbours, the bottom or top note).'));
  }).join(''));
}

/** The value a control shows for a spec. */
function current(s: VoicingSpec, k: string): string {
  if (k.startsWith('tone:')) return s.tones[k.slice(5) as Tone];
  if (k.startsWith('kt:')) { const [, kind, r] = k.split(':'); return kindNeed(s, r as Role, kind as ChordKind); }
  if (k.startsWith('kg:')) return String(s.kinds[k.slice(3) as ChordKind]?.guides ?? s.guides);
  if (k === 'preferBottom') return s.preferBottom ?? 'none';
  return String(s[k as keyof VoicingSpec]);
}

const BOTTOM_WHY: Record<Role, string> = {
  R: 'The firmest bass: shells, spreads.', 3: 'Rootless A voicings start here.', 5: 'Sounds like a second inversion: light, unsettled.',
  7: 'Rootless B voicings start here.', 9: 'Floating: no chord tone underneath.', 11: 'Suspended-sounding underneath.', 13: 'A 6th in the bass: soft.',
};
const TOP_WHY: Record<Role, string> = {
  R: 'Plain and settled on top.', 3: 'A guide tone on top: the melody follows the changes.', 5: 'Open and neutral on top.',
  7: 'A guide tone on top: it steps down a half step into the next 3rd.', 9: 'A bright colour on top.', 11: 'A modern, open colour on top.', 13: 'A sweet colour on top.',
};

// ---------------------------------------------------------------- the preview

/** The voicings the rules give on these chords (each change once), planned in turn, with what goes wrong and how to fix it. */
export interface Preview {
  pics: {
    chord: Chord; notes: number[]; tag: string; from?: number[];
    /** How many of the notes (from the bottom) are the left hand's. */
    left: number;
    /** With B forms allowed: the voicing's other form (A ↔ B), shown while its chord name is hovered. */
    alt?: { notes: number[]; tag: string; left: number };
  }[];
  hands: 1 | 2;
  status: string;
  tone: 'good' | 'warn' | 'bad';
  /** One-rule loosenings that would let the first chord nothing fits find voicings. */
  fixes: Fix[];
  /** May go sus, on: which of these dominants may go sus, and a voicing it adds (never suggested first, so said here). */
  sus?: string;
}

/** May go sus in words, for the preview: the plain dominants here, how many sus voicings each gains, one spelled out. */
export function susNote(spec: VoicingSpec, changes: Chord[]): string | undefined {
  if (!spec.sus) return undefined;
  const plain = changes.filter((c, i) => c.dominant && c.third === 4 && plainDominant(c) && changes.findIndex((x) => x.sym === c.sym) === i);
  if (!plain.length) return 'May go sus: no plain dominant on this chart (G7 with nothing written) to take it.';
  const c = plain[0];
  const sus = chordTable(spec, c).shapes.filter((sh) => sh.rels.includes(5) && !sh.rels.includes(4));
  if (!sus.length) return `May go sus: your other rules leave ${pretty(c.sym)} no sus voicing.`;
  const ex = sus[0].rels;
  const names = ex.map((r) => describe(c.root.pc + r + 60, c).name).join(' ');
  const roles = ex.map((r) => (r === 5 ? '4' : describe(c.root.pc + r + 60, c).label)).join(' ');
  return `May go sus: ${plain.map((x) => pretty(x.sym)).join(', ')} may also be played sus, the 4th for the 3rd (${sus.length} more voicing${sus.length === 1 ? '' : 's'} on ${pretty(c.sym)}, e.g. ${pretty(names)}: ${pretty(roles)}). They count when you play them; the suggestions here stay unsus.`;
}

export function preview(spec: VoicingSpec, chords: Chord[], range: Range): Preview {
  const changes = chords.filter((c, i) => i === 0 || c.sym !== chords[i - 1].sym).slice(0, 6);
  const { conflict, noFit } = specProblems(spec, changes);
  if (conflict) return { pics: [], status: `Can't all hold: ${conflict}.`, tone: 'bad', fixes: [], hands: spec.hands };
  const drill = specDrill(spec, 'preview');
  const pics: Preview['pics'] = [];
  let prev: number[] | null = null;
  changes.forEach((c, i) => {
    const v = plannedVoicing(prev, changes.slice(i), drill, range);
    if (!v) return;
    const k = checkVoicing(v, c, drill, range, changes[i + 1]);
    const moved = prev ? movement(prev, v)?.moved : undefined;
    const other = spec.forms === 'AB' ? otherForm(spec, c, v) : null;
    const alt = other ? { notes: other.notes, left: leftCount(spec, c, other.notes), tag: `${other.form} form` + (prev ? ` · moved ${movement(prev, other.notes)?.moved ?? '?'}` : '') } : undefined;
    pics.push({ chord: c, notes: v, from: prev ?? undefined, left: leftCount(spec, c, v), alt, tag: [k.shape, moved !== undefined ? `moved ${moved}` : ''].filter(Boolean).join(' · ') });
    prev = v;
  });
  const first = changes[0];
  const count = first ? chordTable(spec, first, changes[1]).shapes.length : 0;
  const many = count >= VOCAB[spec.hands] ? `${count}+` : String(count);
  if (noFit.length) {
    const i = changes.findIndex((c) => c.sym === noFit[0]);
    const fixes = diagnose(spec, changes[i], changes[i + 1]);
    const how = fixes.length ? ' Any one of these fixes it:' : ' Loosen a couple of rules.';
    return { pics, status: `Nothing keeps these rules on ${noFit.map(pretty).join(', ')}: close position there.${how}`, tone: 'warn', fixes, hands: spec.hands };
  }
  if (!pics.length) return { pics, status: 'Nothing fits your range: widen it (sidebar: Range) or loosen a rule.', tone: 'bad', fixes: [], hands: spec.hands };
  return { pics, status: `${many} shape${count === 1 ? '' : 's'} on ${pretty(first.sym)}. Your plan through the changes:`, tone: 'good', fixes: [], hands: spec.hands, sus: susNote(spec, changes) };
}

/** The status line: the words, then a button per fix. */
// ---------------------------------------------------------------- at a glance

const LEEWAY_LABEL: Record<number, string> = { 0: 'Strict', 2: 'Normal', 4: 'Loose' };
const FORMS_LABEL: Record<Forms, string> = { A: 'A only', B: 'B only', AB: 'A & B', built: 'As built' };
const DOM_LABEL: Record<VoicingSpec['dominants'], string> = { natural: 'Natural', free: 'Free', alter: 'Alter V→I' };
const roleList = (rs: Role[]) => (rs.length ? rs.join(' ') : 'any');

/** One tone as a chip, by its need: Must filled, May outlined, If written dashed, Never struck through. */
const toneChip = (r: Role, n: Need) => `<span class="vg-t ${n}" title="${r === 'R' ? 'root' : ROLE_NAMES[r]}: ${NEED_LABEL[n]}">${r}</span>`;

/**
 * Every rule of a voicing on a few lines, each a picture, a word and its value: the form's rows at a glance. A line
 * names its row (`data-go`), so a click there can scroll the form to it. Kinds of chord set apart get a line each.
 */
export function glanceHtml(s: VoicingSpec): string {
  const line = (go: string, glyph: string, label: string, value: string, off = false) =>
    `<button type="button" class="vg-line${off ? ' off' : ''}" data-go="${esc(go)}">${glyph}<span class="vg-l">${label}</span><span class="vg-v">${value}</span></button>`;
  const tones = (TONES as Role[]).map((r) => toneChip(r, s.tones[r as Tone])).join('') + (s.guides ? `<span class="vg-x">· ${s.guides === 2 ? 'both' : 'one'} guide tone${s.guides === 2 ? 's' : ''}</span>` : '');
  const kinds = KINDS.filter((k) => s.kinds[k.id]).map((k) => {
    const own = s.kinds[k.id]!;
    const bits = ROLES.filter((r) => own[r]).map((r) => toneChip(r, own[r]!)).join('');
    const words = [
      own.guides !== undefined && `${own.guides} guide${own.guides === 1 ? '' : 's'}`,
      own.bottom && `bottom ${roleList(own.bottom)}`,
      own.top && `top ${roleList(own.top)}`,
      own.stacks && (own.stacks.length ? `stacks ${own.stacks.map((p) => p.map(intervalShort).join(' ')).join(', ')}` : 'no stacks'),
      own.apart && (own.apart.length ? `apart ${own.apart.map((x) => apartRoles(x).join('+')).join(' ')}` : 'nothing apart'),
    ].filter(Boolean).join(' · ');
    return line('Tones', `<span class="vg-kind">${k.label}</span>`, k.name, bits + (words ? `<span class="vg-x">${pretty(words)}</span>` : ''));
  }).join('');
  const width = s.minSpan > 0 ? `${s.minSpan}–${s.maxSpan}` : `≤ ${spanText(s.maxSpan)}`;
  const avoid = [s.noTopHalf && 'half step on top', s.noMinor9 && 'minor 9ths', s.oneEach && '♭9 with 9'].filter(Boolean).join(', ');
  const out = [
    line('Hands', GLYPH.hands(s.hands), s.hands === 2 ? 'Two hands' : 'One hand', `${s.notes} notes`),
    line('Root', GLYPH.root(s.root), 'Root', ROOT_INFO[s.root][0]),
    line('Tones', GLYPH.tones(), 'Tones', tones),
    kinds,
    line('Bottom note', GLYPH.end('bottom'), 'Bottom', s.root === 'bottom' ? 'R' : roleList(s.bottom) + (s.preferBottom ? ` · ${s.preferBottom} first` : ''), s.root !== 'bottom' && !s.bottom.length),
    line('Top note', GLYPH.end('top'), 'Top', s.root === 'top' ? 'R' : roleList(s.top), s.root !== 'top' && !s.top.length),
    line('Keep apart', GLYPH.apart(), 'Apart', s.apart.length ? s.apart.map((x) => apartRoles(x).join('+')).join(' ') : 'none', !s.apart.length),
    line('Width', GLYPH.width(), 'Width', width),
    s.stacks.length ? line('Stacks', GLYPH.stacks(), 'Stacks', (rhStacked(s) ? 'right hand ' : '') + s.stacks.map((p) => p.map(intervalShort).join(' ')).join(', '))
      : line('Neighbours', GLYPH.steps(), 'Neighbours', STEP_KINDS.filter((k) => s.hands === 2 || k < 12).every((k) => s.steps.includes(k)) ? 'all' + (s.hands === 1 && s.steps.includes(12) ? ' · >8ve' : '') : s.steps.map((x) => INTERVAL_SHORT[x]).join(' ')),
    line('Spacing', GLYPH.spacing(), 'Spacing', s.drops.length ? s.drops.map((d) => DROP_NAMES[d]).join(', ') : 'any', !s.drops.length),
    s.hands === 2 ? line('Left hand', GLYPH.hands(1), 'Left hand', s.lhNotes ? `${s.lhNotes} note${s.lhNotes === 1 ? '' : 's'} · hands ≤ ${s.handGap} apart` : 'any split') : '',
    s.hands === 2 ? line('Each hand', GLYPH.hands(2), 'Each hand', s.lh.length || s.rh.length ? `L ${roleList(s.lh)} · R ${roleList(s.rh)}` : 'either', !s.lh.length && !s.rh.length) : '',
    line('Avoid', GLYPH.avoid(), 'Avoid', avoid || 'nothing', !avoid),
    line('Forms', GLYPH.ab(), 'Forms', FORMS_LABEL[s.forms]),
    line('Dominants', GLYPH.dominant('head'), 'Dominants', DOM_LABEL[s.dominants] + (s.sus ? ' · may go sus' : '')),
    line('Smoothness', GLYPH.leeway(s.leeway), 'Smooth', LEEWAY_LABEL[s.leeway] ?? `${s.leeway}`),
  ];
  return `<details class="vg-rules" open><summary><h3>Your rules</h3></summary><div class="vg-lines">${out.join('')}</div></details>`;
}

/** A greyed-out choice in the form: its row, its label, and why it can't be picked now. */
export interface BlockedChoice { row: string; label: string; reason: string }

/**
 * The form's greyed-out choices, grouped by what's blocking them: each reason once, the choices it greys out under it
 * (row: labels). `data-why` indexes the reason, so hovering it can light those choices in the form.
 */
export function blockedHtml(items: BlockedChoice[]): string {
  if (!items.length) return '';
  const by = new Map<string, Map<string, string[]>>();
  for (const it of items) {
    const rows = by.get(it.reason) ?? new Map<string, string[]>();
    rows.set(it.row, [...(rows.get(it.row) ?? []), it.label]);
    by.set(it.reason, rows);
  }
  const li = [...by].map(([reason, rows], i) => `<li data-why="${i}"><span class="vg-why">${esc(pretty(reason[0].toUpperCase() + reason.slice(1)))}</span>`
    + `<span class="vg-what">${[...rows].map(([r, ls]) => `<b>${esc(r)}</b> ${esc(pretty(ls.join(', ')))}`).join(' · ')}</span></li>`).join('');
  return `<details class="vg-blocked"><summary>${GLYPH.avoid()}<span>Greyed out: ${items.length} choice${items.length === 1 ? '' : 's'}, ${by.size} reason${by.size === 1 ? '' : 's'}</span></summary><ul>${li}</ul></details>`;
}

/** The reason in a blocked choice's card ("Can't: … ."), without the wrapping. */
export const blockedReason = (body: string): string => (body.match(/Can't: (.*?)\.?$/)?.[1] ?? body).trim();

export function statusHtml(p: Preview): string {
  return esc(p.status) + (p.sus ? `<span class="vb-sus-note">${esc(p.sus)}</span>` : '') + (p.fixes.length ? `<span class="vb-fixes">${p.fixes.map((f, i) => `<button type="button" data-fix="${i}"${tip(f.label, 'Click to loosen this rule.')}>${esc(f.label)}</button>`).join('')}</span>` : '');
}

/**
 * The preview's pictures: keys labelled by function, the left hand's keys warm and the right hand's blue, the last
 * voicing as dots. Click one to hear it; with B forms allowed, hovering a chord's name shows (and plays) its other form.
 */
export function previewHtml(p: Preview): string {
  if (!p.pics.length) return '';
  const span = keyboardSpan(p.pics.flatMap((x) => [x.notes, x.from ?? [], x.alt?.notes ?? []]).filter((v) => v.length));
  const kbd = (x: Preview['pics'][number], notes: number[], left: number) =>
    miniKeyboard(notes, x.from ?? [], span, 'you', { labels: Object.fromEntries(notes.map((n) => [n, fnLabel(describe(n, x.chord).label)])), left: notes.slice(0, left) });
  const legend = `<div class="vb-legend"><span class="sw lh"></span>left hand${p.hands === 2 ? '<span class="sw rh"></span>right hand' : ''}</div>`;
  return legend + p.pics.map((x, i) => {
    const name = pretty(x.chord.sym);
    const main = `<div class="vb-kb main"${tip(`${name}: click to hear it`, 'The voicing your rules suggest here, planned from the one before (its keys as dots).')}>${kbd(x, x.notes, x.left)}</div>`;
    if (!x.alt) return `<figure class="rx-pic ok vb-pic" data-i="${i}">${main}<figcaption><b>${name}</b> <span>${esc(pretty(x.tag))}</span></figcaption></figure>`;
    const alt = `<div class="vb-kb alt">${kbd(x, x.alt.notes, x.alt.left)}</div>`;
    return `<figure class="rx-pic ok vb-pic has-alt" data-i="${i}">${main}${alt}<figcaption><b class="vb-alt-name"${tip(`${name}: the ${x.alt.tag.slice(0, 6)}`, 'Hovering the name shows the other form; click it to hear that one.')}>${name}</b> `
      + `<span class="main">${esc(pretty(x.tag))}</span><span class="alt">${esc(pretty(x.alt.tag))}</span></figcaption></figure>`;
  }).join('');
}

// ---------------------------------------------------------------- the dialog

export interface VoicerHost {
  /** The chart's chords in order (the preview voices the first changes); a ii–V–I when there's no chart. */
  chords(): Chord[];
  /** The range a spec with this many hands is graded in. */
  range(hands: 1 | 2): Range;
  play(notes: number[]): void;
  save(spec: VoicingSpec): void;
  remove(id: string): void;
}

/** The default rules for a spec's hand count, keeping its id and name. */
export const resetSpec = (s: VoicingSpec): VoicingSpec => ({ ...defaultSpec(s.id, s.hands), name: s.name });
/** Whether a spec's rules are the defaults already (its name aside). */
export const isDefault = (s: VoicingSpec): boolean => JSON.stringify(cleanSpec(s)) === JSON.stringify(cleanSpec(resetSpec(s)));

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class VoicingBuilder {
  private spec: VoicingSpec = defaultSpec('');
  private timer = 0;
  private last: Preview | null = null;
  /** A copy of a built-in: where it came from and what it can't say yet, shown while nothing else is. */
  private copyNote: string | null = null;
  /** The rules Reset goes back to: a copy's preset, else the defaults. */
  private origin: VoicingSpec | null = null;
  /** The chord kind whose tones are shown (UI only). */
  private kind: ChordKind | 'all' = 'all';
  /** The intervals picked for a stack of your own, not added yet (UI only). */
  private stackPick: number[] = [];
  /** The greyed-out choices in the form, the reasons they're greyed out by, and each choice's reason (by index). */
  private blockedEls: HTMLButtonElement[] = [];
  private blockedWhy: string[] = [];
  private blockedOf: number[] = [];
  private resetTo = (): VoicingSpec => (this.origin ? { ...this.origin, name: this.spec.name } : resetSpec(this.spec));
  private readonly dlg = $<HTMLDialogElement>('voicer');

  constructor(private host: VoicerHost) {
    $('vbTemplate').innerHTML = '<option value="">Start from…</option>' + TEMPLATES.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
    const form = $('vbForm');
    // at a glance: a line goes to its row; a reason lights the choices it greys out, a click goes to the first
    const glance = $('vbGlance');
    const lit = (i: number | null) => this.blockedEls.forEach((b, j) => b.classList.toggle('vg-lit', i !== null && this.blockedOf[j] === i));
    glance.addEventListener('click', (e) => {
      const go = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (go) { this.goToRow(go.dataset.go!); return; }
      const why = (e.target as HTMLElement).closest<HTMLElement>('[data-why]');
      if (why) {
        const first = this.blockedEls.find((_, j) => this.blockedOf[j] === +why.dataset.why!);
        first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        lit(+why.dataset.why!);
      }
    });
    glance.addEventListener('mouseover', (e) => { const why = (e.target as HTMLElement).closest<HTMLElement>('[data-why]'); lit(why ? +why.dataset.why! : null); });
    glance.addEventListener('mouseleave', () => lit(null));
    form.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button[data-stack-add]')) {
        // untouched pickers: the first click shows the check, and adds only when there's nothing to warn about
        if (!this.stackPick.length) {
          this.stackPick = fitPick(this.spec, []);
          if (!this.showStackStatus()) return;
        }
        this.set('stackAdd' + (this.kind === 'all' ? '' : ':' + this.kind), fitPick(this.spec, this.stackPick).join(), true);
        return;
      }
      const ap = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-apart-add]');
      if (ap) {
        // the two tones picked, as a pair: added (never taken away from here), a tone with itself ignored
        const [a, b] = [...form.querySelectorAll<HTMLSelectElement>('select[data-apart-at]')].map((x) => x.value as Role);
        const k = ap.dataset.apartAdd!, pair = apartKey(a, b);
        const kind = k === 'apart' ? undefined : (k.slice(3) as ChordKind);
        if (pair && !apartOf(this.spec, kind).includes(pair)) this.set(k, pair, true);
        return;
      }
      const tabBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tab]');
      if (tabBtn) { this.kind = tabBtn.dataset.tab as ChordKind | 'all'; this.render(); return; }
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-k]');
      if (b) this.set(b.dataset.k!, b.dataset.v!, true);
    });
    // width: drag an end of the band (the nearer one), or click a key; arrows move the top end, Shift + arrows the bottom
    let drag: 'minSpan' | 'maxSpan' | null = null;
    const widthAtPointer = (e: PointerEvent) => {
      const svgEl = form.querySelector<SVGSVGElement>('#vbWidth svg');
      if (!svgEl) return null;
      const r = svgEl.getBoundingClientRect();
      const vb = svgEl.viewBox.baseVal;
      return widthAt(this.spec, vb.x + ((e.clientX - r.left) / r.width) * vb.width);
    };
    const dragTo = (n: number) => {
      if (!drag || this.spec[drag] === n) return;
      const lo = drag === 'minSpan' ? n : Math.min(this.spec.minSpan, n), hi = drag === 'maxSpan' ? Math.max(n, 1) : Math.max(this.spec.maxSpan, n);
      const t = tryControl(this.spec, 'width', `${lo}-${hi}`);
      if (t.blocked) { this.say(`Can't: ${t.blocked}.`, true); return; }
      this.spec = t.spec;
      this.say(null);
      this.render();
    };
    form.addEventListener('pointerdown', (e) => {
      if (!(e.target as Element).closest('#vbWidth svg')) return;
      const n = widthAtPointer(e);
      if (n === null) return;
      e.preventDefault();
      const s = this.spec;
      drag = s.minSpan > 0 && Math.abs(n - s.minSpan) < Math.abs(n - s.maxSpan) ? 'minSpan' : n < s.minSpan ? 'minSpan' : 'maxSpan';
      dragTo(n);
    });
    document.addEventListener('pointermove', (e) => { if (drag) { const n = widthAtPointer(e); if (n !== null) dragTo(n); } });
    document.addEventListener('pointerup', () => { drag = null; });
    form.addEventListener('keydown', (e) => {
      if (!(e.target as Element).closest('#vbWidth svg') || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      const d = e.key === 'ArrowRight' ? 1 : -1;
      drag = e.shiftKey ? 'minSpan' : 'maxSpan';
      dragTo(Math.max(0, Math.min(SPAN_LIMIT[this.spec.hands], this.spec[drag] + d)));
      drag = null;
      form.querySelector<SVGSVGElement>('#vbWidth svg')?.focus();
    });
    form.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.type !== 'range') return;
      this.set(el.dataset.k!, el.value, false);
      // show the value without redrawing under the pointer
      for (const k of ['handGap'] as const) {
        const val = form.querySelector(`[data-val="${k}"]`);
        const inp = form.querySelector<HTMLInputElement>(`input[data-k="${k}"]`);
        if (val) val.textContent = spanText(this.spec[k]);
        if (inp && inp !== el) inp.value = String(this.spec[k]);
      }
    });
    // a slider's own bounds follow the other settings once it's let go
    form.addEventListener('change', (e) => {
      const pickAt = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-stack-at]');
      if (pickAt) {
        this.stackPick = [...form.querySelectorAll<HTMLSelectElement>('select[data-stack-at]')].map((x) => +x.value);
        this.showStackStatus();
        return;
      }
      const el = e.target as HTMLInputElement;
      if (el.type === 'range') this.render();
    });
    $<HTMLInputElement>('vbName').addEventListener('input', (e) => { this.spec = { ...this.spec, name: (e.target as HTMLInputElement).value }; });
    $<HTMLSelectElement>('vbTemplate').addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement;
      if (!sel.value) return;
      this.spec = fromTemplate(this.spec.id, sel.value);
      sel.value = '';
      $<HTMLInputElement>('vbName').value = this.spec.name;
      this.say(null);
      this.render();
    });
    $('vbPics').addEventListener('click', (e) => {
      const f = (e.target as HTMLElement).closest<HTMLElement>('.vb-pic');
      const pic = f && this.last?.pics[+f.dataset.i!];
      // the chord name shows the other form while hovered: a click there plays it
      const alt = pic?.alt && (e.target as HTMLElement).closest('.vb-alt-name');
      if (pic) this.host.play(alt ? pic.alt!.notes : pic.notes);
    });
    $('vbStatus').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-fix]');
      const fix = b && this.last?.fixes[+b.dataset.fix!];
      if (!fix) return;
      const t = settle(cleanSpec({ ...this.spec, ...fix.patch }), 'fix');
      if (t.blocked) return;
      this.spec = t.spec;
      this.say(`Loosened: ${fix.label}${t.note ? ' · ' + t.note : ''}.`);
      this.render();
    });
    $('vbReset').addEventListener('click', () => {
      this.spec = this.resetTo();
      this.say(this.origin ? 'Reset: every rule back to the preset\'s.' : 'Reset: every rule back to the default.');
      this.render();
    });
    $('vbCancel').addEventListener('click', () => this.dlg.close());
    $('vbSave').addEventListener('click', () => {
      this.host.save(cleanSpec({ ...this.spec, name: $<HTMLInputElement>('vbName').value }));
      this.dlg.close();
    });
    $('vbDelete').addEventListener('click', () => {
      if (!confirm(`Delete the voicing “${this.spec.name}”?`)) return;
      this.host.remove(this.spec.id);
      this.dlg.close();
    });
  }

  /**
   * Open on a spec: a new one (Delete hidden) or one of the player's (Save replaces it). `copyNote`: a built-in's rules
   * as a new voicing, said so under the title.
   */
  open(spec: VoicingSpec, isNew: boolean, copyNote?: string): void {
    this.spec = settle(cleanSpec(spec), 'open').spec;
    this.kind = 'all';
    this.stackPick = [];
    $<HTMLInputElement>('vbName').value = this.spec.name;
    $('vbDelete').hidden = isNew;
    $('vbTitle').textContent = copyNote ? 'Edit a copy' : isNew ? 'New voicing' : 'Edit voicing';
    this.copyNote = copyNote ?? null;
    this.origin = copyNote ? this.spec : null;
    this.say(null);
    this.render();
    if (!this.dlg.open) this.dlg.showModal();
    if (isNew) { const box = $<HTMLInputElement>('vbName'); box.focus(); box.select(); }
  }

  /** The spec being edited (the smoke test reads it). */
  current(): VoicingSpec { return this.spec; }

  /** Apply a control. A blocked one changes nothing and says why; one that moved other settings says which. */
  private set(k: string, v: string, redraw: boolean): void {
    const t = tryControl(this.spec, k, v);
    if (t.blocked) { this.say(`Can't: ${t.blocked}.`, true); return; }
    this.spec = t.spec;
    this.say(t.note ? `Also set: ${t.note}.` : null);
    if (redraw) this.render(); else this.schedule();
  }

  /** The line under the title: what else a change moved, or why it couldn't be made. */
  private say(text: string | null, bad = false): void {
    text ??= this.copyNote;
    const el = $('vbNote');
    el.hidden = !text;
    el.textContent = text ?? '';
    el.classList.toggle('bad', bad);
  }

  private render(): void {
    $('vbForm').innerHTML = voicerForm(this.spec, this.kind, this.stackPick, this.host.range(1).reach);
    this.showStackStatus();
    this.showGlance();
    $<HTMLButtonElement>('vbReset').disabled = this.origin ? JSON.stringify(cleanSpec(this.spec)) === JSON.stringify(cleanSpec(this.resetTo())) : isDefault(this.spec);
    this.schedule();
  }

  /**
   * The stack being picked, checked before it's added: span, limits, what it moves, and the chart's chords it can't
   * voice on its own. + Add is off while it can't be added.
   */
  /**
   * The picked stack's check, under the pickers: shown once the player picks an interval (the 4ths the picker starts on
   * aren't theirs, so a new voicing doesn't open on a warning). True when it would add with nothing to say.
   */
  private showStackStatus(): boolean {
    const el = document.getElementById('vbStackStatus');
    if (!el) return false;
    const p = fitPick(this.spec, this.stackPick);
    const reach = this.spec.hands === 1 ? this.host.range(1).reach : undefined;
    const kind = this.kind === 'all' ? undefined : this.kind;
    const c = stackCheck(this.spec, p, reach, kind);
    let noFit: string[] = [];
    if (!c.blocked) {
      const alone = settle(cleanSpec(withStacks(this.spec, [p], kind)), 'stacks').spec;
      const seen = new Set<string>();
      noFit = this.host.chords().filter((ch) => (!kind || kindOf(ch) === kind) && stacksOf(alone, kindOf(ch)).length > 0)
        .filter((ch) => !seen.has(ch.sym) && seen.add(ch.sym) && seen.size <= 12).filter((ch) => chordTable(alone, ch).fallback).map((ch) => ch.sym);
    }
    el.innerHTML = this.stackPick.length ? stackStatusHtml(this.spec, p, c, noFit, reach) : '';
    const add = $('vbForm').querySelector<HTMLButtonElement>('button[data-stack-add]');
    if (add) add.disabled = !!c.blocked;
    return !c.blocked && !c.note && !c.warn.length && !noFit.length;
  }

  /** The rules at a glance, and the form's greyed-out choices grouped by what blocks them (the list kept open if it was). */
  private showGlance(): void {
    const el = document.getElementById('vbGlance');
    if (!el) return;
    const wasOpen = !!el.querySelector('details.vg-blocked[open]');
    const rulesShut = !!el.querySelector('details.vg-rules:not([open])');
    this.blockedEls = [...$('vbForm').querySelectorAll<HTMLButtonElement>('button.blocked')];
    const items = this.blockedEls.map((b) => ({
      row: b.closest('.vb-row')?.querySelector('.vb-h span')?.textContent ?? '',
      label: (b.querySelector('span')?.textContent || b.textContent || '').trim(),
      reason: blockedReason(b.dataset.tipBody ?? ''),
    }));
    this.blockedWhy = [...new Set(items.map((x) => x.reason))];
    this.blockedOf = items.map((x) => this.blockedWhy.indexOf(x.reason));
    el.innerHTML = glanceHtml(this.spec) + blockedHtml(items);
    if (wasOpen) el.querySelector('details.vg-blocked')?.setAttribute('open', '');
    if (rulesShut) el.querySelector('details.vg-rules')?.removeAttribute('open');
  }

  /** The form's row by its title, scrolled to and flashed. */
  private goToRow(title: string): void {
    const h = [...$('vbForm').querySelectorAll<HTMLElement>('.vb-h')].find((x) => x.querySelector('span')?.textContent === title);
    const rowEl = h?.closest<HTMLElement>('.vb-row');
    if (!rowEl) return;
    rowEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    rowEl.classList.remove('vg-flash'); void rowEl.offsetWidth; rowEl.classList.add('vg-flash');
  }

  /** The preview, a moment after the last change (dragging a slider replans once it rests). */
  private schedule(): void {
    clearTimeout(this.timer);
    $('vbStatus').classList.add('busy');
    this.timer = window.setTimeout(() => this.showPreview(), 120);
  }

  showPreview(): void {
    clearTimeout(this.timer);
    const p = preview(this.spec, this.host.chords(), this.host.range(this.spec.hands));
    this.last = p;
    const st = $('vbStatus');
    st.innerHTML = statusHtml(p);
    st.className = `vb-status ${p.tone}`;
    $('vbPics').innerHTML = previewHtml(p);
    $<HTMLButtonElement>('vbSave').disabled = p.tone === 'bad';
  }
}
