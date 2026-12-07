// One-line summaries for the folded sidebar sections: what each section is set to, at a glance. Pure.
import { FEELS } from '../core/backing';
import { DEFAULT_RHYTHM, rhythmName } from '../core/compRhythms';
import { customId, findRhythm, type CustomRhythm } from '../core/customRhythms';
import { EXERCISES } from '../core/exercises';
import { getSoloDrill, isSoloDrill } from '../core/solo';
import { chartKeys } from '../core/keys';
import { tonicName } from '../core/chordId';
import { keyScale } from '../core/keyScales';
import { midiName } from '../core/notes';
import { ALT_COLOURS, APPROACHES } from '../core/reharm';
import { getRunDrill, isRunDrill } from '../core/runs';
import { PRESETS } from '../core/presets';
import { find, savedId, type SavedProgression } from '../core/progressions';
import { HAND_SPANS, isVoicingDrill, getVoicingDrill } from '../core/voicings';
import { noteLbl } from './format';
import { autoOn, runsOn, type Settings } from './settings';

export type Section = 'monitor' | 'drill' | 'changes' | 'time' | 'playing' | 'tension' | 'auto';
export const SECTIONS: Section[] = ['monitor', 'drill', 'changes', 'time', 'playing', 'tension', 'auto'];

const note = (m: number) => noteLbl(midiName(m));

/** A scale's name as it reads after a key: "D major", "C dorian", "F blues", "G altered". */
export function modeWord(id: string): string {
  const k = keyScale(id);
  return (id === 'major' ? 'major' : id === 'minor' ? 'minor' : k.name.replace(/^[A-Z][a-z]/, (w) => w.toLowerCase()));
}

export function sectionSummaries(s: Settings, saved: readonly SavedProgression[] = [], rhythms: readonly CustomRhythm[] = []): Record<Section, string> {
  const comping = s.mode === 'comping';
  const wide = comping && s.compHands === 'wide';

  const drillName = isVoicingDrill(s.exercise) ? getVoicingDrill(s.exercise).name : EXERCISES[s.exercise]?.name ?? (isSoloDrill(s.exercise) ? getSoloDrill(s.exercise).name : s.exercise);
  const together = s.mode === 'together';
  const lhName = isVoicingDrill(s.togetherLh) ? getVoicingDrill(s.togetherLh).name : s.togetherLh;
  const runs = runsOn(s); // Lines · Runs or Hands together
  const run = together ? s.runDrill : s.lineRun;
  const runName = isRunDrill(run) ? getRunDrill(run).name : run;
  const drill = together ? `${runName} · LH ${lhName}` : runs ? `Runs · ${runName}`
    : comping ? `${wide ? 'Two hands' : 'Left hand'} · ${drillName}` : drillName;

  const p = PRESETS.find((x) => x.id === s.preset);
  const id = savedId(s.preset);
  const mine = id !== null ? find(saved, id) : undefined;
  let key = '';
  if (p) key = p.fixed ? '' : s.key === 'all' ? 'all keys' : s.key === 'default' ? `in ${noteLbl(p.defaultKey ?? 'C')}` : `in ${noteLbl(s.key)}`;
  else {
    const k = mine ? chartKeys(mine.text, mine.key, mine.play) : chartKeys(s.customChart, s.customKey, s.customPlay);
    key = k.play === 'all' ? 'all keys' : `in ${noteLbl(k.play === 'default' ? k.written : k.play)}`;
  }
  const changes = [p ? p.name : mine ? mine.name : 'Custom chords', key].filter(Boolean).join(' · ');

  const choruses = s.choruses === 'inf' ? '∞ choruses' : s.choruses === '1' ? '1 chorus' : `${s.choruses} choruses`;
  const feel = s.feel === 'swing' ? '' : FEELS.find((f) => f.id === s.feel)?.name.replace(/ \(.*\)$/, '') ?? '';
  const loop = s.loop && s.loop.prog === s.preset ? `loop ${s.loop.from + 1}${s.loop.to > s.loop.from ? `–${s.loop.to + 1}` : ''}` : '';
  const time = [`${s.tempo} bpm`, feel, loop, choruses, comping ? '' : `±${s.tol} ms`].filter(Boolean).join(' · ');

  const parts: string[] = [];
  if (runs) {
    if (together) parts.push(`LH below ${note(s.runSplit)}`);
    parts.push(`RH ${note(s.runSplit)}–${note(s.runTop)}`, s.runNotes === 'eighths' ? '8ths' : 'quarters',
      s.runTurn === 'change' ? 'turn at each chord' : 'turn at the edges', s.runStart === 'down' ? 'start down' : 'start up');
  }
  if (comping && !wide) {
    const span = HAND_SPANS.find((h) => h.semis === s.handSpan)?.label ?? `${s.handSpan} st`;
    parts.push(`${note(s.compLo)}–${note(s.compHi)}`, `reach ${span.toLowerCase()}`);
  }
  if (comping && wide) parts.push(`${note(s.wideLo)}–${note(s.wideHi)}`);
  if (!comping && !runs) parts.push(s.split ? `from ${note(s.split)}` : 'all notes');
  parts.push(s.hints ? (comping && s.suggest === 'smoothest' ? 'smoothest shown' : 'targets on') : 'targets off');
  if (comping && s.stopGo && !s.autoPlay) parts.push('stop & go'); // auto-play turns it off
  if (comping && s.approach !== 'off') parts.push(`approach ${APPROACHES.find((a) => a.id === s.approach)!.name.toLowerCase()}`);
  if (s.walking && s.feel === 'swing') parts.push('walking bass');
  // Auto-play (Comping only)
  const cid = customId(s.autoRhythm);
  const rhythm = cid === null ? rhythmName(s.autoRhythm) : findRhythm(rhythms, cid)?.name ?? rhythmName(DEFAULT_RHYTHM);
  const auto = !autoOn(s) ? 'off' : [s.mode === 'lines' ? 'on' : `on · ${rhythm}`, s.autoOctave ? '8va' : ''].filter(Boolean).join(' · '); // the rhythm is the voicings'
  // 13 → alt (Comping only)
  const tension = !s.tension ? 'off' : ['on', ALT_COLOURS.find((a) => a.id === s.tensionAlt)!.name,
    s.tensionAt === 'half' ? '' : s.tensionAt === 'last' ? 'last beat' : 'last 2 beats',
    s.tensionWhich === 'all' ? 'every V' : '', s.tensionOver ? 'overrides' : ''].filter(Boolean).join(' · ');
  const monMode = modeWord(s.monMode);
  const monitor = [s.monKey < 0 ? 'no key' : `${noteLbl(tonicName({ tonic: s.monKey, mode: s.monMode }))} ${monMode}`,
    s.monHold ? 'hold' : '', s.monRootless ? 'rootless' : ''].filter(Boolean).join(' · ');

  return { monitor, drill, changes, time, playing: parts.join(' · '), tension, auto };
}
