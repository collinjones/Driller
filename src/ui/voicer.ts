// The voicing builder: the player's own voicing rules (core/customVoicings), set with buttons, and a live preview:
// the voicings the rules give on the chart's first changes, planned and checked exactly as in play.
// Every row and option has a picture and a hover card. Every option is tried before it's drawn (`tryControl`): one
// that would leave rules that can't all hold is greyed out with the reason, and one that moves another setting to
// make room says so. `voicerForm` and `previewHtml` are pure markup; VoicingBuilder wires the dialog.
import { describe, type Chord } from '../core/chords';
import {
  chordTable, cleanSpec, leftCount, otherForm, defaultSpec, diagnose, fromTemplate, INTERVAL_NAMES, INTERVAL_SHORT, ROLE_NAMES, ROLES, settle, SPAN_LIMIT, specDrill, specProblems,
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
    : n === 'may' ? '<text x="9" y="14" text-anchor="middle" font-size="14">?</text>' : '<path class="ln thick" d="M4.5 4.5l9 9M13.5 4.5l-9 9"/>'),
  end: (which: 'bottom' | 'top') => svg(col(9, 4, (i) => (i === (which === 'bottom' ? 0 : 3) ? 'a' : 'x'))),
  /** |←→| */
  width: () => svg('<path class="ln" d="M1.5 3v12M16.5 3v12M4.5 9h9M7 6.5 4.5 9 7 11.5M11 6.5l2.5 2.5-2.5 2.5"/>'),
  /** A note, and a curved line to a dotted note beside it: the next one up. */
  steps: () => svg(dot(4, 13, 'f') + '<path class="ln" d="M5.6 11.2C6.8 4.5 11.2 4.5 12.4 11.2"/>' + '<circle class="dt" cx="14" cy="13" r="2.2"/>'),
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
  /** A no sign: what's avoided. */
  avoid: () => svg('<circle class="ln" cx="9" cy="9" r="6.6"/><path class="ln" d="M4.3 13.7 13.7 4.3"/>'),
  dominant: (d: VoicingSpec['dominants'] | 'head') => svg(d === 'natural' ? txt('♮', 12) : d === 'free' ? txt('♭♯', 10) : d === 'alter' ? txt('♭9', 9) : txt('V7', 8), 18),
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
  never: (t) => `The ${t} is never played, even when the chord symbol writes it.`,
};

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
    case 'dominants': return cleanSpec({ ...s, dominants: v as VoicingSpec['dominants'] });
    case 'noTopHalf': case 'noMinor9': return cleanSpec({ ...s, [k]: v === 'true' });
    case 'forms': return cleanSpec({ ...s, forms: v as Forms });
    default:
      if (k.startsWith('tone:')) return cleanSpec({ ...s, tones: { ...s.tones, [k.slice(5)]: v as Need } });
      return s;
  }
}

/**
 * A control's change, tried: the spec it leads to with the other settings moved to keep the rules consistent, what
 * moved, or why it can't be done. A few choices are refused outright: the last interval, or a bottom or top note
 * that's a tone set to never.
 */
export function tryControl(s: VoicingSpec, k: string, v: string): Settled {
  if (k === 'steps' && s.steps.length === 1 && s.steps[0] === +v) return { spec: s, note: null, blocked: 'keep at least one interval' };
  if ((k === 'bottom' || k === 'top' || k === 'lh' || k === 'rh') && !s[k].includes(v as Role) && isNever(s, v as Role)) {
    const name = v === 'R' ? 'root' : ROLE_NAMES[v as Role];
    return { spec: s, note: null, blocked: v === 'R' ? 'the root is set to None: pick another Root first' : `the ${name} is set to Never: make it May or Must first` };
  }
  return settle(applyControl(s, k, v), k.startsWith('tone:') ? 'tone' : k);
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
export function voicerForm(s: VoicingSpec): string {
  const o = (k: string, v: string, label: string, glyph: string, head: string, body: string) => option(s, k, v, current(s, k) === v, label, glyph, head, body);

  const hands = seg('hands', o('hands', '1', 'One hand', GLYPH.hands(1), 'One hand', 'Left-hand voicings, graded in your left-hand range and no wider than your hand span (sidebar: Hand span).')
    + o('hands', '2', 'Two hands', GLYPH.hands(2), 'Two hands', 'Voicings spread over both hands, graded in your two-hand range. Each hand spans at most a 10th; set the split under Left hand.'));

  const notes = seg('notes', [2, 3, 4, 5, 6].map((n) => o('notes', String(n), String(n), GLYPH.notes(n), `${n} notes`, NOTES_INFO[n])).join(''));

  const root = seg('root', (Object.keys(ROOT_INFO) as RootPlace[]).map((p) => {
    const [label, head, body] = ROOT_INFO[p];
    return o('root', p, label, GLYPH.root(p), head, body);
  }).join(''), 'vb-root');

  const needs: Need[] = ['must', 'may', 'never'];
  const tones = `<div class="vb-tones">${TONES.map((t) => {
    const name = ROLE_NAMES[t];
    const info = TONE_INFO[t];
    return `<span class="vb-tone"${tip(`The ${name}`, `${info.what} ${info.ex}.`)}>${name}</span>`
      + seg('tone:' + t, needs.map((n) => o('tone:' + t, n, n[0].toUpperCase() + n.slice(1), GLYPH.need(n), `${n[0].toUpperCase() + n.slice(1)}: the ${name}`, NEED_WORDS[n](name))).join(''));
  }).join('')}</div>`;

  const ends = (k: 'bottom' | 'top') => {
    const where = k === 'bottom' ? 'lowest' : 'highest';
    const chips = ROLES.map((r) => {
      const name = r === 'R' ? 'root' : ROLE_NAMES[r];
      const t = tryControl(s, k, r);
      const on = s[k].includes(r);
      const blocked = !on && t.blocked;
      const card = blocked ? tip(`${r === 'R' ? 'Root' : name} ${k}: not now`, `Can't: ${t.blocked}.`)
        : tip(`The ${name} ${k === 'bottom' ? 'on the bottom' : 'on top'}`, `${on ? 'Allowed as' : 'Allow it as'} the ${where} note. ${k === 'top' ? TOP_WHY[r] : BOTTOM_WHY[r]}`);
      return `<button type="button" data-k="${k}" data-v="${r}" aria-pressed="${on}"${blocked ? ' aria-disabled="true" class="blocked"' : ''}${card}>${r}</button>`;
    }).join('');
    return chipRow(k, chips) + `<span class="vb-any">${s[k].length ? '' : 'any'}</span>`;
  };

  const width = widthPicker(s) + `<div class="vb-quick vb-sizes">${WIDTH_SIZES[s.hands].map(([lo, hi, l, body]) => {
    const t = tryControl(s, 'width', `${lo}-${hi}`);
    const on = s.minSpan === lo && s.maxSpan === hi;
    return `<button type="button" data-k="width" data-v="${lo}-${hi}" aria-pressed="${on}"${t.blocked ? ' aria-disabled="true" class="blocked"' + tip(`${l}: not now`, `Can't: ${t.blocked}.`) : tip(l, body + (t.note && !on ? ` Also sets ${t.note}.` : ''))}>${l}</button>`;
  }).join('')}</div>`;

  const steps = chipRow('steps', STEP_KINDS.map((k) => {
    const on = s.steps.includes(k);
    const blocked = s.hands === 1 && k === 12 ? 'one hand can\'t leave a gap of over an octave' : on ? tryControl(s, 'steps', String(k)).blocked : null;
    const t = on || blocked ? null : tryControl(s, 'steps', String(k));
    const card = blocked ? tip(`${INTERVAL_SHORT[k]}: not now`, `Can't: ${blocked}.`)
      : tip(`${INTERVAL_SHORT[k]}: ${INTERVAL_NAMES[k]}`, `${on ? 'Allowed' : 'Not allowed'} between neighbouring notes. For example ${STEP_EX[k]}.${t?.note ? ` Allowing it also sets ${t.note}.` : ''}`);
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
    row(GLYPH.tones(), 'Tones', tones, 'For each tone: Must (every voicing holds it), May (your choice each time) or Never (left out). A colour the chord symbol writes is played unless it\'s Never.'),
    s.root === 'bottom' ? row(GLYPH.end('bottom'), 'Bottom note', '<span class="help">the root (see Root)</span>', 'The lowest note: the root, as Root says.')
      : row(GLYPH.end('bottom'), 'Bottom note', ends('bottom'), 'Which tones the lowest note may be. Nothing picked: any. Rootless A voicings start on the 3rd, B on the 7th.'),
    s.root === 'top' ? row(GLYPH.end('top'), 'Top note', '<span class="help">the root (see Root)</span>', 'The highest note: the root, as Root says.')
      : row(GLYPH.end('top'), 'Top note', ends('top'), 'Which tones the highest note may be: it\'s heard as the melody of your comping. Nothing picked: any.'),
    row(GLYPH.width(), 'Width', width, 'Semitones from the bottom note to the top. 12 is an octave, 14 a 9th, 16 a 10th.'),
    row(GLYPH.steps(), 'Neighbours', steps, 'The intervals allowed between each note and the next one up. The quick picks set common sounds.'),
  ];
  if (s.hands === 2) {
    const lh = o('lhNotes', '0', 'Any', GLYPH.split(), 'Any split', 'Any split counts, as long as each hand can reach its notes (a 10th each).')
      + Array.from({ length: s.notes - 1 }, (_, i) => o('lhNotes', String(i + 1), String(i + 1), GLYPH.notes(i + 1), `${i + 1} in the left hand`, `The bottom ${i + 1} note${i ? 's' : ''} are the left hand's, the other ${s.notes - i - 1} the right hand's.`)).join('');
    out.push(row(GLYPH.split(), 'Left hand', seg('lhNotes', lh) + (s.lhNotes ? slider('handGap', s.handGap, 1, 24, 'hands apart ≤', 'Hands apart, at most', 'The widest step from the left hand\'s top note up to the right hand\'s bottom one. A 5th (7) or less keeps it sounding like one voicing, not two chords.') : ''),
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
  const avoid = (k: 'noTopHalf' | 'noMinor9', label: string, glyph: string, head: string, body: string) =>
    `<button type="button" class="vb-toggle" data-k="${k}" data-v="${!s[k]}" aria-pressed="${s[k]}"${tip(`${head}: ${s[k] ? 'avoided' : 'allowed'}`, `${body} ${s[k] ? 'Voicings with it don\'t count. Click to allow it.' : 'Allowed now. Click to avoid it.'}`)}>${glyph}<span>${label}</span></button>`;
  out.push(
    row(GLYPH.avoid(), 'Avoid', `<div class="vb-chips vb-avoid">${avoid('noTopHalf', 'Half step on top', GLYPH.topHalf(), 'A half step on top', 'The top note is heard as the melody: a half step just under it clashes (E F on top of C7).')
      + avoid('noMinor9', 'Minor 9ths', GLYPH.minor9(), 'Minor 9ths', 'Two notes a minor 9th apart (B up to the C an octave on): the harshest interval in a voicing.')}</div>`,
      'Two sounds most players keep out of their voicings. Lit: avoided. Dark: allowed.'),
    row(GLYPH.ab(), 'Forms', formsControl(s),
      'Voicings come in pairs: in the A form the 3rd sits under the 7th, in the B form the 7th under the 3rd (Dm7: F A C E and C E F A; shells D F C and D C F). Your rules build the voicings; this picks which form is played. To turn a voicing, the notes from the lower guide tone up to the other one go up an octave, in the hand that holds them.'),
    row(GLYPH.dominant('head'), 'Dominants', seg('dominants',
      o('dominants', 'natural', 'Natural', GLYPH.dominant('natural'), 'Natural', 'A dominant with nothing written (G7) keeps the natural 9 and 13. Written alterations are still played.')
      + o('dominants', 'free', 'Free', GLYPH.dominant('free'), 'Free', 'A plain dominant may take natural or altered colours (♭9, ♯9, ♯11, ♭13): your choice each time.')
      + o('dominants', 'alter', 'Alter V→I', GLYPH.dominant('alter'), 'Alter V→I', 'A plain dominant that resolves (G7 to C) must take ♭9, ♯9 or ♭13. Into a minor chord, ♭9 and ♭13 are the classic sound.')),
    'How dominant chords with nothing written on them are coloured.'),
    row(GLYPH.leeway(s.leeway), 'Smoothness', seg('leeway',
      o('leeway', '0', 'Strict', GLYPH.leeway(0), 'Strict', 'Only the smoothest move from your last voicing counts (or the best plan a few chords ahead).')
      + o('leeway', '2', 'Normal', GLYPH.leeway(2), 'Normal', 'Up to 2 semitones of extra hand movement over the smoothest still counts.')
      + o('leeway', '4', 'Loose', GLYPH.leeway(4), 'Loose', 'Up to 4 semitones extra counts: more freedom to pick the sound you want.')),
    'How much farther than the smoothest move your hands may go at a chord change and still count as smooth.'),
  );
  return out.join('');
}

const FORM_INFO: Record<Forms, [string, string, string]> = {
  A: ['A only', 'A forms only', 'The 3rd always under the 7th (Dm7: F A C E, or the shell D F C). A voicing your rules build the other way round is turned into its A form.'],
  B: ['B only', 'B forms only', 'The 7th always under the 3rd (Dm7: C E F A, or the shell D C F). A voicing your rules build the other way round is turned into its B form.'],
  AB: ['A & B', 'A and B forms', 'Both forms of every voicing. At each change, whichever moves least (within your Smoothness) counts: the classic ii–V–I alternates A and B. Hover a chord name in the preview to see its other form.'],
};

/** A, B or both: which guide tone sits under the other. */
function formsControl(s: VoicingSpec): string {
  return seg('forms', (Object.keys(FORM_INFO) as Forms[]).map((f) => {
    const [label, head, words] = FORM_INFO[f];
    return option(s, 'forms', f, s.forms === f, label, GLYPH.ab(), head, words + (f === 'AB' ? '' : ' A turned voicing counts even where it breaks a spacing rule (width, neighbours, the bottom or top note).'));
  }).join(''));
}

/** The value a control shows for a spec. */
function current(s: VoicingSpec, k: string): string {
  if (k.startsWith('tone:')) return s.tones[k.slice(5) as Tone];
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
  return { pics, status: `${many} shape${count === 1 ? '' : 's'} on ${pretty(first.sym)}. Your plan through the changes:`, tone: 'good', fixes: [], hands: spec.hands };
}

/** The status line: the words, then a button per fix. */
export function statusHtml(p: Preview): string {
  return esc(p.status) + (p.fixes.length ? `<span class="vb-fixes">${p.fixes.map((f, i) => `<button type="button" data-fix="${i}"${tip(f.label, 'Click to loosen this rule.')}>${esc(f.label)}</button>`).join('')}</span>` : '');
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
  private readonly dlg = $<HTMLDialogElement>('voicer');

  constructor(private host: VoicerHost) {
    $('vbTemplate').innerHTML = '<option value="">Start from…</option>' + TEMPLATES.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
    const form = $('vbForm');
    form.addEventListener('click', (e) => {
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
      this.spec = resetSpec(this.spec);
      this.say('Reset: every rule back to the default.');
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

  /** Open on a spec: a new one (Delete hidden) or one of the player's (Save replaces it). */
  open(spec: VoicingSpec, isNew: boolean): void {
    this.spec = settle(cleanSpec(spec), 'open').spec;
    $<HTMLInputElement>('vbName').value = this.spec.name;
    $('vbDelete').hidden = isNew;
    $('vbTitle').textContent = isNew ? 'New voicing' : 'Edit voicing';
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
    const el = $('vbNote');
    el.hidden = !text;
    el.textContent = text ?? '';
    el.classList.toggle('bad', bad);
  }

  private render(): void {
    $('vbForm').innerHTML = voicerForm(this.spec);
    $<HTMLButtonElement>('vbReset').disabled = isDefault(this.spec);
    this.schedule();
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
