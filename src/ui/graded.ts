// What's graded: every rule a voicing is held to right now, in one list, each with where it comes from (the drill,
// the player's settings, this chart, or the app itself) and how firm it is (fixed: the hand and the range; style:
// what makes the drill that style; preference: how the style is usually played). A one-line strip above the chart
// sums it up; its dialog lists it all, with the switches that change it. Read off the same DrillRules the grader
// and the rules chips use. Pure: no DOM.
import { APPROACHES, type Approach } from '../core/reharm';
import { BEND_AT, handSpanName, STRICTNESS, type Bend, type RuleMode, type RuleModes, type Strictness, type VoicingDrill } from '../core/voicings';
import type { DrillRules, RootRule } from '../core/voicingRules';
import { midiName } from '../core/notes';
import type { Range } from '../core/voicings';
import { noteLbl, pretty } from './format';
import { icon, type IconName } from './icons';
import type { RuleSection } from './rules';

/** Where a rule comes from. */
export type GradedSource = 'drill' | 'yours' | 'chart' | 'auto';
/** How firm it is: fixed never bends; style is the drill itself; a preference is how the style is usually played. */
export type Tier = 'fixed' | 'style' | 'pref';

/** A rule's control in the dialog: a switch or a select mirroring the sidebar's, a button, or how a preference rule holds. */
export type GradedControl =
  | { kind: 'switch'; setting: 'tension'; label: string; on: boolean; off?: string }
  | { kind: 'mode'; rule: Bend; value: RuleMode }
  | { kind: 'select'; setting: 'approach'; value: string; options: { id: string; name: string }[] }
  | { kind: 'action'; action: 'clearForms' | 'range' | 'span' | 'editVoicing'; label: string };

export interface GradedRule {
  id: string;
  source: GradedSource;
  tier: Tier;
  /** Its picture, on the strip and in the dialog (tinted by tier). */
  icon: IconName;
  /** What it is, in a word or two (Range, Root, Must have): read before its value. */
  label: string;
  /** A few words: the rule as it stands, after its label. */
  text: string;
  /** One line more, for the dialog and the hover. */
  detail: string;
  /** Its words on the strip above the chart, next to its icon: as few as tell it at a glance (none: not on the strip). */
  short?: string;
  /** The rules dialog's section with its examples. */
  sec?: RuleSection;
  /** Its controls, right of its examples: the first may take the examples' place when it has none. */
  controls?: GradedControl[];
  /** How the player holds it (a preference rule that can bend): dial, keep or free. */
  mode?: RuleMode;
  /** At the strictness chosen, this rule may bend where keeping it costs a big move. */
  bends?: boolean;
}

export interface GradedInput {
  /** The drill as graded (with Root OK's shapes, when it's on). */
  drill: VoicingDrill;
  rules: DrillRules;
  /** The player's own voicing (Mine): its rules set the root, and it can be edited. */
  mine: boolean;
  /** The drill's rules that can bend, keep or be freed, and how the player holds each (missing: dial). */
  bendable: Bend[];
  modes: RuleModes;
  /** Chords of the chart as played with an A/B pick. */
  forms: number;
  /** 13 → alt (Comping only; null elsewhere): on, whether the drill has colours for it, dominants it splits. */
  tension: { on: boolean; matters: boolean; split: number } | null;
  /** Approach chords (Comping only): the setting and how many it added. */
  approach: { id: Approach; added: number } | null;
  /** Reharm's substitutions and sus (Comping only): whether any is on, and how many chords they put in. */
  subs?: { on: boolean; swapped: number } | null;
  /** Think's dial, where its colours are voiced: the setting's name and how many chords it coloured. */
  dial?: { name: string; changed: number } | null;
  /** Chords of this chart with no voicing that keeps every rule in range. */
  exceptions: number;
  /** A session is running: the switches wait for it to end. */
  locked: boolean;
  /** How firmly the drill's preference rules hold (see voicings' Strictness). */
  strictness: Strictness;
}

const ROOT: Record<RootRule, [string, string]> = {
  bottom: ['on the bottom', 'Every voicing stands on its root.'],
  none: ['left out', 'The bass has the root: leave it out.'],
  inside: ['inside, never lowest', 'The root may sit inside the voicing, never on the bottom.'],
  optional: ['optional', 'The root may be played or left out.'],
};

const ROOT_SHORT: Record<RootRule, string> = { bottom: 'root low', none: 'no root', inside: 'root inside', optional: 'root any' };

const DOMINANT = {
  alter: ['altered when it resolves', 'A plain dominant (nothing written) that resolves takes ♭9, ♯9 or ♭13.', 'domAlter'],
  natural: ['natural', 'A plain dominant keeps natural colours (9, 13) unless altered ones are written.', 'domNatural'],
  free: ['any colour', 'A plain dominant may take natural or altered colours.', 'domFree'],
} as const;

const list = (labels: string[]) => labels.map(pretty).join(' ');

/** Per chord family: "Cmaj7 3 7 · C7 3 7" words, or the one list when they all read the same. */
function perFamily(entries: { sym: string; labels: string[] }[]): string {
  return entries.length === 1 && !entries[0].sym ? list(entries[0].labels)
    : entries.map((e) => `${pretty(e.sym)} ${e.labels.length ? list(e.labels) : '—'}`).join(' · ');
}

/** As the sidebar writes it (B♭2–C5). */
const rangeText = (r: Range) => `${noteLbl(midiName(r.lo))}–${noteLbl(midiName(r.hi))}`;

/** The labels every chord family shares (in the first's order). */
const common = (entries: { labels: string[] }[]) => entries[0]?.labels.filter((l) => entries.every((e) => e.labels.includes(l))) ?? [];

const s = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Every rule in play, drill first, then the player's settings, this chart, and the app's own. */
export function gradedRules(i: GradedInput): GradedRule[] {
  const r = i.rules, out: GradedRule[] = [];
  const left = r.hands === 'left';

  // ---- the drill
  const [usual, ...other] = r.sizes;
  out.push({
    id: 'notes', icon: `notes${Math.min(6, Math.max(2, usual.size))}` as IconName, source: 'drill', tier: 'style', sec: 'shapes',
    label: 'Notes', text: other.length ? `${usual.size} per voicing (${other.map((o) => `${o.size} on ${o.syms.map(pretty).join(', ')}`).join('; ')})` : `${usual.size} per voicing`, short: String(usual.size),
    detail: `How many keys a voicing holds down: ${usual.size}${other.length ? `, except ${other.map((o) => `${o.size} on ${o.syms.map(pretty).join(', ')}`).join('; ')}` : ''}.`,
  });
  const hold = r.hold.some((h) => h.labels.length);
  if (hold) {
    const all = common(r.hold), more = r.hold.some((h) => h.labels.length > all.length);
    out.push({
      id: 'hold', icon: 'mustHold', source: 'drill', tier: 'style', sec: 'shapes', label: 'Must have',
      text: all.length ? `${all.map(pretty).join(' + ')}${more ? ', more on some chords' : ''}` : 'its chord tones',
      detail: `Notes every voicing needs: one missing and it's wrong, whatever else it has. ${r.hold.length > 1 || r.hold[0]?.sym ? 'By chord: ' : ''}${perFamily(r.hold)}.`,
    });
  }
  const shapeCount = r.shapes?.map((f) => `${pretty(f.sym)} ${f.shapes.length + f.more}`).join(', ');
  out.push(r.shapes
    ? { id: 'shapes', icon: 'shape', source: 'drill', tier: 'pref', sec: 'shapes', label: 'Shapes', text: "this style's only", detail: `The right notes aren't enough: they must be stacked the way this style stacks them, in one of its shapes (${shapeCount}). The examples show them.` }
    : { id: 'shapes', icon: 'shape', source: 'drill', tier: 'pref', sec: 'shapes', label: 'Shapes', text: 'any stacking', detail: 'The right notes in any order count, within the width and spacing rules.' });
  const [rootText, rootDetail] = ROOT[r.root.rule];
  const rootException = r.root.except.length ? ` (${r.root.except.map((e) => `${pretty(e.sym)}: ${ROOT[e.rule][0]}`).join(', ')})` : '';
  out.push({
    id: 'root', icon: r.root.rule === 'none' ? 'noRoot' : 'root', source: 'drill', tier: 'pref', sec: 'shapes', label: 'Root', text: rootText, short: ROOT_SHORT[r.root.rule],
    detail: rootDetail + rootException + (i.mine ? ' Your voicing sets this in its rules.' : ''),
    ...(i.mine ? { controls: [{ kind: 'action', action: 'editVoicing', label: 'Edit your voicing' }] } : {}),
  });
  if (r.colours.some((c) => c.labels.some((l) => l !== 'R'))) {
    out.push({ id: 'colours', icon: 'palette', source: 'drill', tier: 'pref', sec: 'shapes', label: 'Colours', text: 'extras allowed', detail: `Notes a voicing may add beyond the chord: ${perFamily(r.colours.map((c) => ({ ...c, labels: c.labels.filter((l) => l !== 'R') })))}. ${r.walk ? 'The scale\'s order picks them.' : 'A colour written in the symbol must be played.'}` });
  }
  if (r.dominants !== 'none') {
    const [text, detail, ico] = DOMINANT[r.dominants];
    out.push({ id: 'dominants', icon: ico, source: 'drill', tier: 'pref', sec: 'dominants', label: 'Dominants', text, detail });
  }
  out.push({
    id: 'width', icon: 'width', source: 'drill', tier: 'style', sec: 'width', label: 'Width', text: `≤ ${r.width} semitones`,
    detail: `Bottom note to top note, at most ${r.width} semitones${r.handSpan !== undefined && r.handSpan < r.maxSpan ? ' (your hand span is narrower than the drill allows)' : ''}.`,
  });
  if (r.passing) out.push({ id: 'moves', icon: 'moves', source: 'drill', tier: 'pref', sec: 'moves', label: 'Movement', text: 'chord, then diminished', short: '+ dim', detail: 'The chord on beat 1, its passing diminished on beat 3, then the chord\'s next inversion: up or down. A new chord starts with its root on top.' });
  else if (r.walk) out.push({ id: 'moves', icon: 'moves', source: 'drill', tier: 'pref', sec: 'moves', label: 'Movement', text: 'one step a bar', short: '1 step', detail: 'Each bar of a chord takes the next shape along: every note moves one step, up or down. A new chord starts on its home shape.' });
  else out.push({ id: 'moves', icon: 'moves', source: 'drill', tier: 'pref', sec: 'moves', label: 'Movement', text: `within ${r.leeway} of the smoothest`, short: `±${r.leeway}`, detail: `From one chord to the next, your notes may move at most ${r.leeway} semitones more in all than the smoothest voicing would (or the best plan ahead).` });

  // ---- the player's settings
  out.push({
    id: 'range', icon: 'range', source: 'yours', tier: 'fixed', label: 'Range', text: rangeText(r.range), short: rangeText(r.range),
    detail: `The lowest and highest notes a voicing may use${left ? ' (the left hand)' : ' (both hands)'}: ${rangeText(r.range)}.`,
    controls: [{ kind: 'action', action: 'range', label: 'Change the range' }],
  });
  if (left && r.handSpan !== undefined) {
    out.push({ id: 'span', icon: 'hand', source: 'yours', tier: 'fixed', label: 'Hand span', text: handSpanName(r.handSpan), short: handSpanName(r.handSpan).replace(/^an? /, ''), detail: 'The widest your hand reaches: nothing wider is suggested or accepted.', controls: [{ kind: 'action', action: 'span', label: 'Change the hand span' }] });
  }

  // ---- this chart
  if (i.forms) {
    out.push({ id: 'forms', icon: 'ab', source: 'chart', tier: 'pref', label: 'A/B picks', text: s(i.forms, 'chord'), short: String(i.forms), detail: 'These chords take only the form you picked from the A/B badge under their shape.', controls: [{ kind: 'action', action: 'clearForms', label: 'Clear the A/B picks' }] });
  }
  if (i.subs?.on) {
    out.push({
      id: 'subs', icon: 'fork', source: 'chart', tier: 'pref', label: 'Substitutions', text: `${s(i.subs.swapped, 'chord')} swapped in`, short: String(i.subs.swapped),
      detail: 'Reharm swaps some written chords for others (secondary dominants, tritone or backdoor, minor iv, sus): you voice the chord shown.',
    });
  }
  if (i.dial) {
    out.push({
      id: 'dial', icon: 'spark', source: 'chart', tier: 'pref', label: 'Think dial', text: `${i.dial.name}, ${s(i.dial.changed, 'chord')} coloured`, short: i.dial.name,
      detail: 'Think\'s dial writes its scale\'s colours into plain chords (G7♯11, G7alt): you voice the chord shown. Inside changes only a dominant going to a minor chord (G7♭9♭13).',
    });
  }
  if (i.tension) {
    const t = i.tension;
    out.push({
      id: 'tension', icon: 'spark', source: 'chart', tier: 'pref', label: '13 → alt', text: !t.matters ? 'no colours to alter' : t.on ? `${s(t.split, 'dominant')} split` : 'off',
      short: t.on && t.matters ? 'alt' : undefined,
      detail: 'Resolving dominants altered: natural then altered, or all through (Reharm › 13 → alt).',
      controls: [{ kind: 'switch', setting: 'tension', label: 'Split', on: t.on, off: t.matters ? undefined : 'This drill has no colours: natural and altered sound the same.' }],
    });
  }
  if (i.approach) {
    const a = i.approach, name = APPROACHES.find((x) => x.id === a.id)?.name ?? a.id;
    out.push({
      id: 'approach', icon: 'approach', source: 'chart', tier: 'pref', label: 'Approach chords', text: a.id === 'off' ? 'off' : `${name.toLowerCase()} (${a.added} added)`,
      short: a.id === 'off' ? undefined : name.toLowerCase(),
      detail: 'An extra chord on the last beat before each change.',
      controls: [{ kind: 'select', setting: 'approach', value: a.id, options: APPROACHES.map((x) => ({ id: x.id, name: x.name })) }],
    });
  }

  // ---- the app's own
  out.push({ id: 'mud', icon: 'mud', source: 'auto', tier: 'fixed', sec: 'mud', label: 'Low notes', text: 'spread out, not muddy', detail: 'Close intervals blur low down: each has a lowest note it may start on.' });
  if (i.exceptions) {
    out.push({ id: 'exceptions', icon: 'warn', source: 'auto', tier: 'fixed', sec: 'exceptions', label: 'Exceptions', text: `${s(i.exceptions, 'chord')} stretch the range`, short: String(i.exceptions), detail: `Nothing keeping every rule fits ${rangeText(r.range)} for ${i.exceptions === 1 ? 'this chord' : 'these chords'}, so the register stretches (the notes and the shape never do).` });
  }
  // the preference rules that can bend ("break", to the player): how the player holds each (its own switch), and whether it breaks now
  const at = i.strictness === 'strict' ? null : BEND_AT[i.strictness];
  for (const r of out) {
    const rule = RULE_BEND[r.id];
    if (!rule || !i.bendable.includes(rule)) continue;
    const mode = i.modes[rule] ?? 'dial';
    r.mode = mode;
    r.controls = [...(r.controls ?? []), { kind: 'mode', rule, value: mode }];
    if (mode === 'free') {
      r.detail += ' Free: always allowed (suggested where it helps).';
      r.short ??= FREE_SHORT[r.id];
    } else if (mode === 'keep') {
      r.detail += ' Kept: never broken.';
    } else if (at !== null) {
      r.bends = true;
      r.detail += ` May be broken where that saves ${at}+ semitones of movement.`;
      r.short ??= BEND_SHORT[r.id]; // a rule that can bend is on the strip, so it shows at a glance
    }
  }
  return out;
}

/** Which bendable rule each row is. */
const RULE_BEND: Record<string, Bend> = { root: 'root', shapes: 'shape', forms: 'form', dominants: 'alter' };
/** The strip's words for rules shown there only while they can bend, or are free. */
const BEND_SHORT: Record<string, string> = { shapes: 'shape', dominants: 'alt V' };
const FREE_SHORT: Record<string, string> = { shapes: 'any inversion', dominants: 'V free' };

/** How a rule holds: each mode's icon, name and words. */
export const MODES: { id: RuleMode; name: string; icon: IconName; tip: string }[] = [
  { id: 'dial', name: 'Dial', icon: 'dial', tip: 'Follows the strictness: kept at Strict, broken where it saves a jump at Flexible and Loose' },
  { id: 'keep', name: 'Keep', icon: 'lock', tip: 'Never broken, at any strictness' },
  { id: 'free', name: 'Free', icon: 'unlock', tip: 'Always allowed, and suggested where it saves movement' },
];

/** The strictness switch: three levels, each its icon, the chosen one pressed. */
export const STRICT_ICONS: Record<Strictness, IconName> = { strict: 'lock', flexible: 'dial', loose: 'unlock' };

export function strictnessSwitch(level: Strictness, locked: boolean): string {
  return `<span class="gs-strict" role="group" aria-label="Strictness">${STRICTNESS.map((x) =>
    `<button type="button" data-strict="${x.id}" aria-pressed="${x.id === level}" data-tip="${esc(`${x.name}: ${x.tip}`)}" aria-label="${x.name}"${locked ? ' disabled' : ''}>${icon(STRICT_ICONS[x.id])}<span>${x.name}</span></button>`).join('')}</span>`;
}

/** The strip above the chart: the drill's name, then the rules on it. */
export function gradedStrip(name: string, rules: GradedRule[]): string[] {
  return [name, ...rules.map((r) => r.short).filter((x): x is string => !!x)];
}

export const SOURCES: { id: GradedSource; name: string; icon: IconName }[] = [
  { id: 'drill', name: 'The drill', icon: 'target' },
  { id: 'yours', name: 'Your settings', icon: 'user' },
  { id: 'chart', name: 'This chart', icon: 'bars' },
  { id: 'auto', name: 'Always', icon: 'lock' },
];

export const TIERS: Record<Tier, { name: string; phrase: string; tip: string; icon: IconName }> = {
  fixed: { name: 'Fixed', phrase: 'never breaks', tip: 'your hand, your range, the sound: never broken', icon: 'lock' },
  style: { name: 'Style', phrase: 'defines it', tip: 'what makes the voicing this style: never broken', icon: 'gem' },
  pref: { name: 'Preference', phrase: 'can break', tip: 'how the style is usually played: may be broken where it saves a jump, at Flexible and Loose', icon: 'dial' },
};

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A rule's picture in its tier's colour, the tier's own mark in the corner. */
const tile = (r: GradedRule) =>
  `<span class="gr-ico t-${r.tier}">${icon(r.icon)}<span class="gr-mark">${icon(TIERS[r.tier].icon)}</span></span>`;

/**
 * The strip's markup: each rule as its icon (in its tier's colour) and a word or two; the words are in the hover.
 * One line: the rules that don't fit fold into the `gs-extra` chip ("+2"), set by the app once it's laid out.
 */
export function gradedStripHtml(name: string, rules: GradedRule[], level: Strictness = 'strict', locked = false): string {
  return `<span class="gs-item gs-name">${icon('target')}<span>${esc(pretty(name))}</span></span><span class="gs-rules">`
    + rules.filter((r) => r.short).map((r) =>
      `<span class="gs-item t-${r.tier}${r.bends ? ' bends' : ''}${r.mode === 'free' ? ' free' : ''}" data-rule="${r.id}" data-tip="${esc(`${r.label}: ${pretty(r.text)}. ${r.detail}`)}" data-said="${esc(`${r.label}: ${pretty(r.text)}`)}">${icon(r.icon)}<span>${esc(pretty(r.short!))}</span></span>`).join('')
    + `<span class="gs-item gs-extra" hidden></span></span>`
    + strictnessSwitch(level, locked) + `<span class="gs-more">${icon('info')}</span>`;
}

function control(c: GradedControl, locked: boolean): string {
  const dis = locked ? ' disabled' : '';
  switch (c.kind) {
    case 'switch':
      return `<label class="gr-switch"${c.off ? ` data-tip="${esc(c.off)}"` : ''}><input type="checkbox" data-set="${c.setting}"${c.on ? ' checked' : ''}${locked || c.off ? ' disabled' : ''}> ${c.label}</label>`;
    case 'mode':
      return `<span class="gr-mode" role="group" aria-label="How this rule holds">${MODES.map((m) =>
        `<button type="button" data-mode="${c.rule}:${m.id}" aria-pressed="${m.id === c.value}" data-tip="${esc(`${m.name}: ${m.tip}`)}" aria-label="${m.name}"${dis}>${icon(m.icon)}</button>`).join('')}</span>`;
    case 'select':
      return `<select data-set="${c.setting}"${dis}>${c.options.map((o) => `<option value="${o.id}"${o.id === c.value ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
    case 'action': {
      const ico: IconName = c.action === 'clearForms' ? 'trash' : 'pencil';
      return `<button type="button" class="gr-btn" data-act="${c.action}" data-tip="${esc(c.label)}" aria-label="${esc(c.label)}"${c.action === 'clearForms' ? dis : ''}>${icon(ico)}</button>`;
    }
  }
}

/** The tiers' key: each mark and colour, named. */
const legend = () => `<div class="gr-legend">${(Object.keys(TIERS) as Tier[]).map((k) =>
  `<span class="t-${k}" data-tip="${esc(`${TIERS[k].name}: ${TIERS[k].tip}`)}">${icon(TIERS[k].icon)}<b>${TIERS[k].name}</b><i>${TIERS[k].phrase}</i></span>`).join('')}</div>`;

/** The dialog's body: the rules by where they come from, each with its picture, tier, examples and control. */
export function gradedBody(drillName: string, rules: GradedRule[], locked: boolean, level: Strictness = 'strict'): string {
  const lv = STRICTNESS.find((x) => x.id === level)!;
  const head = `<div class="gr-level">${strictnessSwitch(level, locked)}<span>${esc(lv.tip)}${level === 'strict' ? '' : ' A rule that can break has a dashed edge.'}</span></div>`;
  return head + legend() + SOURCES.map((src) => {
    const rows = rules.filter((r) => r.source === src.id);
    if (!rows.length) return '';
    const head = src.id === 'drill' ? `${src.name}: ${esc(pretty(drillName))}` : src.name;
    return `<section class="gr-sec" data-src="${src.id}"><h3>${icon(src.icon)}${head}</h3><ul>${rows.map((r) =>
      `<li class="gr-row${r.bends ? ' bends' : ''}" data-rule="${r.id}" data-tier="${r.tier}">${tile(r)}`
      + `<span class="gr-text"><b><span class="gr-label">${esc(r.label)}</span> ${esc(pretty(r.text))}${r.bends ? ` <span class="gr-bend">breaks at ≥${BEND_AT[level as Exclude<Strictness, 'strict'>]}</span>` : ''}</b><span>${esc(r.detail)}</span></span>`
      + (r.sec ? `<button type="button" class="gr-btn" data-sec="${r.sec}" data-tip="See it on examples" aria-label="Examples">${icon('keys')}</button>` : '<span></span>')
      + `<span class="gr-ctl">${(r.controls ?? []).map((c) => control(c, locked)).join('')}</span>`
      + '</li>').join('')}</ul></section>`;
  }).join('') + (locked ? '<p class="help">Stop to change these.</p>' : '');
}
