// What the folded sidebar shows at a glance (an on/off flag on the cards that are switches), and the header's
// always-visible song and key. Pure.
import { chartKeys } from '../core/keys';
import { keyScale } from '../core/keyScales';
import { PRESETS } from '../core/presets';
import { hasSubs } from '../core/reharm';
import { find, savedId, type SavedProgression } from '../core/progressions';
import { noteLbl } from './format';
import { autoOn, type Settings } from './settings';

export type Section = 'monitor' | 'drill' | 'changes' | 'time' | 'tension' | 'auto';
export const SECTIONS: Section[] = ['monitor', 'drill', 'changes', 'time', 'tension', 'auto'];

/** A scale's name as it reads after a key: "D major", "C dorian", "F blues", "G altered". */
export function modeWord(id: string): string {
  const k = keyScale(id);
  return (id === 'major' ? 'major' : id === 'minor' ? 'minor' : k.name.replace(/^[A-Z][a-z]/, (w) => w.toLowerCase()));
}

/** The changes picked and the key they're played in: "Autumn Leaves", "in G" ("all keys"; "" for a fixed-key preset). */
export function songInfo(s: Settings, saved: readonly SavedProgression[] = []): { song: string; key: string } {
  const p = PRESETS.find((x) => x.id === s.preset);
  const id = savedId(s.preset);
  const mine = id !== null ? find(saved, id) : undefined;
  let key = '';
  if (p) key = p.fixed ? '' : s.key === 'all' ? 'all keys' : s.key === 'default' ? `in ${noteLbl(p.defaultKey ?? 'C')}` : `in ${noteLbl(s.key)}`;
  else {
    const k = mine ? chartKeys(mine.text, mine.key, mine.play) : chartKeys(s.customChart, s.customKey, s.customPlay);
    key = k.play === 'all' ? 'all keys' : `in ${noteLbl(k.play === 'default' ? k.written : k.play)}`;
  }
  return { song: p ? p.name : mine ? mine.name : 'Custom chords', key };
}

/**
 * The switches the folded cards show as lit or dark: Auto-play (this tab's), and Reharm's families (Comping):
 * Substitute, Embellish (approach chords), Color (sus, 13 → alt).
 */
export function sectionFlags(s: Settings): { auto: boolean; sub: boolean; approach: boolean; tension: boolean } {
  const comping = s.mode === 'comping';
  return { auto: s.mode !== 'play' && autoOn(s), sub: comping && hasSubs({ ...s, sus: false }), approach: comping && s.approach !== 'off', tension: comping && (s.tension || s.sus) };
}

/**
 * The MIDI pill's name for the inputs: the one in use (picked in Settings, else the last played on, else the only one),
 * or, with several and none in use yet, that they're there.
 */
export function midiInputLabel(devices: readonly { id: string; name: string }[], selected: string, active: string | null): string {
  const named = (id: string | null) => devices.find((d) => d.id === id)?.name;
  return (selected !== 'all' && named(selected)) || named(active) || (devices.length === 1 ? devices[0].name : 'Inputs available');
}
