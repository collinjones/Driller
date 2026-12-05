// One-line summaries for the folded sidebar sections: what each section is set to, at a glance. Pure.
import { EXERCISES } from '../core/exercises';
import { midiName } from '../core/notes';
import { PRESETS } from '../core/presets';
import { find, savedId, type SavedProgression } from '../core/progressions';
import { HAND_SPANS, isVoicingDrill, getVoicingDrill } from '../core/voicings';
import { noteLbl } from './format';
import type { Settings } from './settings';

export type Section = 'drill' | 'changes' | 'time' | 'playing';
export const SECTIONS: Section[] = ['drill', 'changes', 'time', 'playing'];

const note = (m: number) => noteLbl(midiName(m));

export function sectionSummaries(s: Settings, saved: readonly SavedProgression[] = []): Record<Section, string> {
  const comping = s.mode === 'comping';
  const wide = comping && s.compHands === 'wide';

  const drillName = isVoicingDrill(s.exercise) ? getVoicingDrill(s.exercise).name : EXERCISES[s.exercise]?.name ?? s.exercise;
  const drill = comping ? `${wide ? 'Two hands' : 'Left hand'} · ${drillName}` : drillName;

  const p = PRESETS.find((x) => x.id === s.preset);
  const key = !p || p.fixed ? '' : s.key === 'all' ? 'all keys' : s.key === 'default' ? `in ${noteLbl(p.defaultKey ?? 'C')}` : `in ${noteLbl(s.key)}`;
  const id = savedId(s.preset);
  const mine = id !== null ? find(saved, id) : undefined;
  const changes = [p ? p.name : mine ? mine.name : 'Custom chords', key].filter(Boolean).join(' · ');

  const choruses = s.choruses === 'inf' ? '∞ choruses' : s.choruses === '1' ? '1 chorus' : `${s.choruses} choruses`;
  const time = [`${s.tempo} bpm`, choruses, comping ? '' : `±${s.tol} ms`].filter(Boolean).join(' · ');

  const parts: string[] = [];
  if (comping && !wide) {
    const span = HAND_SPANS.find((h) => h.semis === s.handSpan)?.label ?? `${s.handSpan} st`;
    parts.push(`${note(s.compLo)}–${note(s.compHi)}`, `reach ${span.toLowerCase()}`);
  }
  if (!comping) parts.push(s.split ? `from ${note(s.split)}` : 'all notes');
  parts.push(s.hints ? (comping && s.suggest === 'smoothest' ? 'smoothest shown' : 'targets on') : 'targets off');
  if (s.walking) parts.push('walking bass');
  return { drill, changes, time, playing: parts.join(' · ') };
}
