// What's graded: every rule a voicing is held to right now, in one list, each with where it comes from (the drill,
// the player's settings, this chart, or the app itself) and how firm it is (fixed: the hand and the range; style:
// what makes the drill that style; preference: how the style is usually played). A one-line strip above the chart
// sums it up; its dialog lists it all, with the switches that change it. Read off the same DrillRules the grader
// and the rules chips use. Pure: no DOM.
import { APPROACHES, type Approach } from '../core/reharm';
import { BEND_AT, handSpanName, STRICTNESS, type Strictness, type VoicingDrill } from '../core/voicings';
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

/** A rule's control in the dialog: a switch or a select mirroring the sidebar's, or a button. */
export type GradedControl =
  | { kind: 'switch'; setting: 'rootOk' | 'tension'; label: string; on: boolean; off?: string }
  | { kind: 'select'; setting: 'approach'; value: string; options: { id: string; name: string }[] }
  | { kind: 'action'; action: 'clearForms' | 'range' | 'editVoicing'; label: string };

export interface GradedRule {
  id: string;
  source: GradedSource;
  tier: Tier;
  /** Its picture, on the strip and in the dialog (tinted by tier). */
  icon: IconName;
  /** A few words: the rule as it stands. */
  text: string;
  /** One line more, for the dialog and the hover. */
  detail: string;
  /** Its words on the strip above the chart, next to its icon: as few as tell it at a glance (none: not on the strip). */
  short?: string;
  /** The rules dialog's section with its examples. */
  sec?: RuleSection;
  control?: GradedControl;
  /** At the strictness chosen, this rule may bend where keeping it costs a big move. */
  bends?: boolean;
}

export interface GradedInput {
  /** The drill as graded (with Root OK's shapes, when it's on). */
  drill: VoicingDrill;
  rules: DrillRules;
  /** The player's own voicing (Mine): its rules set the root, and it can be edited. */
  mine: boolean;
  rootOk: boolean;
  /** Chords of the chart as played with an A/B pick. */
  forms: number;
  /** 13 → alt (Comping only; null elsewhere): on, whether the drill has colours for it, dominants it splits. */
  tension: { on: boolean; matters: boolean; split: number } | null;
  /** Approach chords (Comping only): the setting and how many it added. */
  approach: { id: Approach; added: number } | null;
  /** Chords of this chart with no voicing that keeps every rule in range. */
  exceptions: number;
  /** A session is running: the switches wait for it to end. */
  locked: boolean;
  /** How firmly the drill's preference rules hold (see voicings' Strictness). */
  strictness: Strictness;
}

const ROOT: Record<RootRule, [string, string]> = {
  bottom: ['root on the bottom', 'Every voicing stands on its root.'],
  none: ['no root', 'The bass has the root: leave it out.'],
  inside: ['root inside', 'The root may sit inside the voicing, never on the bottom.'],
  optional: ['root optional', 'The root may be played or left out.'],
};

const ROOT_SHORT: Record<RootRule, string> = { bottom: 'root low', none: 'no root', inside: 'root inside', optional: 'root any' };

const DOMINANT = {
  alter: ['resolving V altered', 'A plain dominant that resolves takes ♭9, ♯9 or ♭13.'],
  natural: ['plain V natural', 'A plain dominant keeps natural colours (9, 13) unless altered ones are written.'],
  free: ['plain V: any colour', 'A plain dominant may take natural or altered colours.'],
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
    id: 'notes', icon: 'stack', source: 'drill', tier: 'style', sec: 'shapes', text: `${usual.size} notes`, short: String(usual.size),
    detail: other.length ? `${usual.size} notes; ${other.map((o) => `${o.size} on ${o.syms.map(pretty).join(', ')}`).join('; ')}.` : `Every voicing has ${usual.size} notes.`,
  });
  const hold = r.hold.some((h) => h.labels.length);
  if (hold) {
    const all = common(r.hold), more = r.hold.some((h) => h.labels.length > all.length);
    out.push({ id: 'hold', icon: 'guide', source: 'drill', tier: 'style', sec: 'shapes', text: all.length ? `holds ${all.map(pretty).join(' + ')}${more ? ' (+ more by chord)' : ''}` : 'holds its chord tones', detail: `Every voicing keeps ${perFamily(r.hold)}.` });
  }
  out.push(r.shapes
    ? { id: 'shapes', icon: 'shape', source: 'drill', tier: 'pref', sec: 'shapes', text: 'its shapes only', detail: `Only the drill's shapes count, stacked as listed (${r.shapes.map((f) => `${pretty(f.sym)}: ${f.shapes.length + f.more}`).join(', ')}).` }
    : { id: 'shapes', icon: 'shape', source: 'drill', tier: 'pref', sec: 'shapes', text: 'any spacing', detail: 'Any stacking of the right notes counts, within the width and spacing rules.' });
  const [rootText, rootDetail] = ROOT[r.root.rule];
  const rootException = r.root.except.length ? ` (${r.root.except.map((e) => `${pretty(e.sym)}: ${ROOT[e.rule][0]}`).join(', ')})` : '';
  out.push({
    id: 'root', icon: r.root.rule === 'none' ? 'noRoot' : 'root', source: 'drill', tier: 'pref', sec: 'shapes', text: rootText, short: ROOT_SHORT[r.root.rule],
    detail: rootDetail + rootException + (i.mine ? ' Your voicing sets this in its rules.' : i.rootOk ? ' Root OK is on: a free colour may give way to the root.' : ''),
    control: i.mine ? { kind: 'action', action: 'editVoicing', label: 'Edit your voicing' }
      : { kind: 'switch', setting: 'rootOk', label: 'Root OK', on: i.rootOk },
  });
  if (r.colours.some((c) => c.labels.some((l) => l !== 'R'))) {
    out.push({ id: 'colours', icon: 'palette', source: 'drill', tier: 'pref', sec: 'shapes', text: 'may add colours', detail: `${perFamily(r.colours.map((c) => ({ ...c, labels: c.labels.filter((l) => l !== 'R') })))}. A written colour is always played.` });
  }
  if (r.dominants !== 'none') {
    const [text, detail] = DOMINANT[r.dominants];
    out.push({ id: 'dominants', icon: 'resolve', source: 'drill', tier: 'pref', sec: 'dominants', text, detail });
  }
  out.push({
    id: 'width', icon: 'width', source: 'drill', tier: 'style', sec: 'width', text: `≤ ${r.width} semitones wide`,
    detail: `Bottom to top at most ${r.width} semitones${r.handSpan !== undefined && r.handSpan < r.maxSpan ? ' (your hand span is narrower than the drill allows)' : ''}.`,
  });
  out.push({ id: 'moves', icon: 'moves', source: 'drill', tier: 'pref', sec: 'moves', text: `moves within ${r.leeway} of the smoothest`, short: `±${r.leeway}`, detail: `A voicing counts as a smooth move if it moves at most ${r.leeway} semitones more than the smoothest one (or the best plan ahead).` });

  // ---- the player's settings
  out.push({
    id: 'range', icon: 'range', source: 'yours', tier: 'fixed', text: rangeText(r.range), short: rangeText(r.range),
    detail: `Every note between ${rangeText(r.range)}${left ? ' (the left hand)' : ' (both hands)'}.`,
    control: { kind: 'action', action: 'range', label: 'Change the range' },
  });
  if (left && r.handSpan !== undefined) {
    out.push({ id: 'span', icon: 'hand', source: 'yours', tier: 'fixed', text: `hand span ${handSpanName(r.handSpan)}`, short: handSpanName(r.handSpan).replace(/^an? /, ''), detail: 'Nothing wider is suggested or accepted.', control: { kind: 'action', action: 'range', label: 'Change the hand span' } });
  }

  // ---- this chart
  if (i.forms) {
    out.push({ id: 'forms', icon: 'ab', source: 'chart', tier: 'pref', text: `${s(i.forms, 'chord')} with an A/B pick`, short: String(i.forms), detail: 'These chords take only the form you picked from the A/B badge under their shape.', control: { kind: 'action', action: 'clearForms', label: 'Clear the A/B picks' } });
  }
  if (i.tension) {
    const t = i.tension;
    out.push({
      id: 'tension', icon: 'spark', source: 'chart', tier: 'pref', text: !t.matters ? '13 → alt: no colours to alter' : t.on ? `13 → alt: ${s(t.split, 'dominant')} split` : '13 → alt off',
      short: t.on && t.matters ? 'alt' : undefined,
      detail: 'Each resolving dominant split in two, natural then altered.',
      control: { kind: 'switch', setting: 'tension', label: 'Split', on: t.on, off: t.matters ? undefined : 'This drill has no colours: natural and altered sound the same.' },
    });
  }
  if (i.approach) {
    const a = i.approach, name = APPROACHES.find((x) => x.id === a.id)?.name ?? a.id;
    out.push({
      id: 'approach', icon: 'approach', source: 'chart', tier: 'pref', text: a.id === 'off' ? 'approach chords off' : `approach chords: ${name.toLowerCase()} (${a.added} added)`,
      short: a.id === 'off' ? undefined : name.toLowerCase(),
      detail: 'An extra chord on the last beat before each change.',
      control: { kind: 'select', setting: 'approach', value: a.id, options: APPROACHES.map((x) => ({ id: x.id, name: x.name })) },
    });
  }

  // ---- the app's own
  out.push({ id: 'mud', icon: 'mud', source: 'auto', tier: 'fixed', sec: 'mud', text: 'no muddy bottom', detail: 'Close intervals blur low down: each has a lowest note it may start on.' });
  if (i.exceptions) {
    out.push({ id: 'exceptions', icon: 'warn', source: 'auto', tier: 'fixed', sec: 'exceptions', text: `${s(i.exceptions, 'chord')} stretch the range`, short: String(i.exceptions), detail: `Nothing keeping every rule fits ${rangeText(r.range)} for ${i.exceptions === 1 ? 'this chord' : 'these chords'}, so the register stretches (the notes and the shape never do).` });
  }
  // which preference rules bend at this strictness, and what bending must save
  if (i.strictness !== 'strict') {
    const at = BEND_AT[i.strictness];
    const base = i.drill.strict ?? i.drill;
    const can: Record<string, boolean> = {
      root: !i.mine && !i.rootOk && !!base.shapes,
      shapes: !!base.looseShapes,
      forms: true,
      dominants: !!base.alterResolving,
    };
    for (const r of out) {
      if (!can[r.id]) continue;
      r.bends = true;
      r.detail += ` Bends where it saves ${at} semitones or more.`;
      r.short ??= BEND_SHORT[r.id]; // a rule that can bend is on the strip, so it shows at a glance
    }
  }
  return out;
}

/** The strip's words for rules shown there only while they can bend. */
const BEND_SHORT: Record<string, string> = { shapes: 'shape', dominants: 'alt V' };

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

export const TIERS: Record<Tier, { name: string; tip: string; icon: IconName }> = {
  fixed: { name: 'Fixed', tip: 'never bends: your hand and your range', icon: 'lock' },
  style: { name: 'Style', tip: 'what makes the voicing this style', icon: 'gem' },
  pref: { name: 'Preference', tip: 'how the style is usually played, not what makes it the style', icon: 'dial' },
};

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A rule's picture in its tier's colour, the tier's own mark in the corner. */
const tile = (r: GradedRule) =>
  `<span class="gr-ico t-${r.tier}">${icon(r.icon)}<span class="gr-mark">${icon(TIERS[r.tier].icon)}</span></span>`;

/** The strip's markup: each rule as its icon (in its tier's colour) and a word or two; the words are in the hover. */
export function gradedStripHtml(name: string, rules: GradedRule[], level: Strictness = 'strict', locked = false): string {
  return `<span class="gs-item gs-name">${icon('target')}<span>${esc(pretty(name))}</span></span>`
    + rules.filter((r) => r.short).map((r) =>
      `<span class="gs-item t-${r.tier}${r.bends ? ' bends' : ''}" data-rule="${r.id}" data-tip="${esc(`${r.text}. ${r.detail}`)}">${icon(r.icon)}<span>${esc(pretty(r.short!))}</span></span>`).join('')
    + strictnessSwitch(level, locked) + `<span class="gs-more">${icon('info')}</span>`;
}

function control(c: GradedControl, locked: boolean): string {
  const dis = locked ? ' disabled' : '';
  switch (c.kind) {
    case 'switch':
      return `<label class="gr-switch"${c.off ? ` data-tip="${esc(c.off)}"` : ''}><input type="checkbox" data-set="${c.setting}"${c.on ? ' checked' : ''}${locked || c.off ? ' disabled' : ''}> ${c.label}</label>`;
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
  `<span class="t-${k}" data-tip="${esc(`${TIERS[k].name}: ${TIERS[k].tip}`)}">${icon(TIERS[k].icon)}${TIERS[k].name}</span>`).join('')}</div>`;

/** The dialog's body: the rules by where they come from, each with its picture, tier, examples and control. */
export function gradedBody(drillName: string, rules: GradedRule[], locked: boolean, level: Strictness = 'strict'): string {
  const lv = STRICTNESS.find((x) => x.id === level)!;
  const head = `<div class="gr-level">${strictnessSwitch(level, locked)}<span>${esc(lv.tip)}${level === 'strict' ? '' : ' A rule that can bend has a dashed edge.'}</span></div>`;
  return head + legend() + SOURCES.map((src) => {
    const rows = rules.filter((r) => r.source === src.id);
    if (!rows.length) return '';
    const head = src.id === 'drill' ? `${src.name}: ${esc(pretty(drillName))}` : src.name;
    return `<section class="gr-sec" data-src="${src.id}"><h3>${icon(src.icon)}${head}</h3><ul>${rows.map((r) =>
      `<li class="gr-row${r.bends ? ' bends' : ''}" data-rule="${r.id}" data-tier="${r.tier}">${tile(r)}`
      + `<span class="gr-text"><b>${esc(pretty(r.text))}${r.bends ? ` <span class="gr-bend">bends at ≥${BEND_AT[level as Exclude<Strictness, 'strict'>]}</span>` : ''}</b><span>${esc(r.detail)}</span></span>`
      + (r.sec ? `<button type="button" class="gr-btn" data-sec="${r.sec}" data-tip="See it on examples" aria-label="Examples">${icon('keys')}</button>` : '<span></span>')
      + (r.control ? control(r.control, locked) : '<span></span>')
      + '</li>').join('')}</ul></section>`;
  }).join('') + (locked ? '<p class="help">Stop to change these.</p>' : '');
}
