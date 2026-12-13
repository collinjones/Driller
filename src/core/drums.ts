// The drummer: a style per feel, as backing events one beat at a time. Pure data; the engine sounds them.
import type { BackingEvent, Feel } from './backing';

/** A drum style. Each belongs to one feel. */
export type DrumStyle = 'sticks' | 'rideBrush' | 'brushes' | 'bebop' | 'bossa' | 'bossaHat';

export const DRUM_STYLES: { id: DrumStyle; feel: Feel; name: string; description: string }[] = [
  { id: 'sticks', feel: 'swing', name: 'Ride & hi-hat', description: 'Spang-a-lang on the ride, hi-hat foot on 2 and 4.' },
  {
    id: 'rideBrush', feel: 'swing', name: 'Ride & brush (So What)',
    description: 'Quarter notes on the ride, hi-hat foot closed and held on 2 and 4, a brush sweeping and tapping the snare, the bass drum feathered. As on Kind of Blue.',
  },
  { id: 'brushes', feel: 'swing', name: 'Brushes', description: 'Both hands on the snare: one brush sweeping in circles, the other tapping the swung pattern. Hi-hat foot on 2 and 4, the bass drum feathered.' },
  { id: 'bebop', feel: 'swing', name: 'Sticks, comping', description: 'Spang-a-lang on the ride, hi-hat on 2 and 4, the bass drum feathered, and the snare comping: swung kicks and ghost notes, different every bar.' },
  { id: 'bossa', feel: 'brazilian', name: 'Cymbal', description: 'Even eighths on the cymbal, cross-stick on a bossa clave, bass drum on 1 and 3 with pickups.' },
  { id: 'bossaHat', feel: 'brazilian', name: 'Closed hi-hat', description: 'Even eighths on a closed hi-hat, cross-stick on a bossa clave, bass drum on 1 and 3 with pickups.' },
];

/** The style a feel starts with. */
export const defaultDrums = (feel: Feel): DrumStyle => (feel === 'brazilian' ? 'bossa' : 'sticks');

/** The style to play in a feel: the one asked for if it's that feel's, else the feel's first. */
export function drumStyleFor(feel: Feel, style: DrumStyle | undefined): DrumStyle {
  return DRUM_STYLES.some((d) => d.id === style && d.feel === feel) ? style! : defaultDrums(feel);
}

export const isDrumStyle = (v: unknown): v is DrumStyle => DRUM_STYLES.some((d) => d.id === v);

/** A steady 0..1 from a beat and a salt: the same bar sounds the same each time it's generated (windows overlap). */
export function hash01(beat: number, salt = 0): number {
  let h = Math.imul(Math.round(beat * 12) + 0x9e37 * (salt + 1), 0x85ebca6b) ^ 0x27d4eb2d;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** A human touch on a velocity: ±`amt` around it, steady per beat and part. */
const human = (vel: number, beat: number, salt: number, amt = 0.08): number => Math.max(0.05, Math.min(1, vel * (1 + amt * (2 * hash01(beat, salt) - 1))));

/** Cross-stick on a 3-2 bossa clave over two bars of 4: beats 1, 2&, 4 | 2, 3&. */
const CLAVE: [number[], number[]] = [[0, 1.5, 3], [1, 2.5]];

/**
 * Brazilian drums for one beat: even eighths on the cymbal (or closed hi-hat), hi-hat foot on 2 and 4, kick on 1 and 3
 * with a pickup on the "and" before each (the surdo's "ba-boom"), cross-stick on the clave. `barIndex` picks the clave bar.
 */
export function brazilianDrumEvents(g: number, beatInBar: number, barIndex: number, style: DrumStyle = 'bossa'): BackingEvent[] {
  const top = style === 'bossaHat' ? 'hat' : 'ride';
  const ev: BackingEvent[] = top === 'hat'
    ? [{ beat: g, dur: 0.5, instrument: 'hat', vel: 0.55 }, { beat: g + 0.5, dur: 0.5, instrument: 'hat', vel: 0.35 }]
    : [{ beat: g, dur: 0.5, instrument: 'ride', vel: 0.7 }, { beat: g + 0.5, dur: 0.5, instrument: 'ride', vel: 0.35 }];
  if (beatInBar % 2 === 1) ev.push({ beat: g, dur: 0.25, instrument: top === 'hat' ? 'hatFoot' : 'hat', vel: 0.6 });
  if (beatInBar % 2 === 0) ev.push({ beat: g, dur: 0.5, instrument: 'kick', vel: 0.9 });
  else ev.push({ beat: g + 0.5, dur: 0.5, instrument: 'kick', vel: 0.55 });
  for (const at of CLAVE[barIndex % 2]) {
    if (at >= beatInBar && at < beatInBar + 1) ev.push({ beat: g + at - beatInBar, dur: 0.25, instrument: 'rim', vel: 0.8 });
  }
  return ev;
}

/** The ride's strokes: even and under the band (the hi-hat foot is the pulse), and the skip, light, a lift into 3 and 1. */
export const RIDE_BEAT = 0.72;
export const RIDE_SKIP = 0.42;

/**
 * Ride / hi-hat for one beat of a bar: spang-a-lang. The ride on every beat and the swung skip (the triplet's last
 * third) after 2 and 4; the hi-hat foot's chink on 2 and 4 is the pulse: 1 TWO 3 FOUR.
 */
export function drumEvents(g: number, beatInBar: number, swing = 2 / 3): BackingEvent[] {
  const ev: BackingEvent[] = [{ beat: g, dur: 1, instrument: 'ride', vel: RIDE_BEAT }];
  if (beatInBar % 2 === 1) {
    ev.push({ beat: g, dur: 0.25, instrument: 'hatFoot', vel: 1 });
    ev.push({ beat: g + swing, dur: 1 - swing, instrument: 'ride', vel: RIDE_SKIP }); // spang-a-LANG's "a"
  }
  return ev;
}

/**
 * Swing drums for one beat in a style. `beatsInBar` lets a brush sweep span the bar's halves (or the whole of a 3/4 bar).
 * Velocities vary a little, steadily per beat, so it doesn't sound like a machine.
 */
export function swingDrumEvents(g: number, beatInBar: number, beatsInBar: number, style: DrumStyle, swing = 2 / 3): BackingEvent[] {
  if (style === 'sticks') return drumEvents(g, beatInBar, swing);
  const ev: BackingEvent[] = [];
  const backbeat = beatInBar % 2 === 1;
  const skip = g + swing; // the swung "and" of this beat
  const push = (e: BackingEvent, salt: number) => ev.push({ ...e, vel: human(e.vel, e.beat, salt) });
  // hi-hat foot, closed and held on 2 and 4 (in 3/4: on 2 and 3)
  const foot = beatsInBar === 3 ? beatInBar > 0 : backbeat;
  if (foot) push({ beat: g, dur: 0.5, instrument: 'hatFoot', vel: style === 'bebop' ? 1 : 0.85 }, 1); // the pulse, under sticks
  // the bass drum feathered on every beat: felt more than heard
  push({ beat: g, dur: 0.5, instrument: 'kick', vel: 0.22 }, 2);
  // a brush sweep: from the bar's start (and its middle, in 4) across to the next
  const sweepAt = beatsInBar === 4 ? beatInBar % 2 === 0 : beatInBar === 0;
  const sweepLen = beatsInBar === 4 ? 2 : beatsInBar;

  if (style === 'rideBrush') {
    // even quarters on the ride, 2 and 4 leaning a touch
    push({ beat: g, dur: 1, instrument: 'ride', vel: backbeat ? 0.9 : 0.78 }, 3);
    if (sweepAt) push({ beat: g, dur: sweepLen, instrument: 'brushSweep', vel: 0.7 }, 4);
    // the brush taps with the hi-hat on 2 and 4, now and then a swung lead-in before it
    if (backbeat) push({ beat: g, dur: 0.25, instrument: 'brushTap', vel: 0.55 }, 5);
    else if (hash01(g, 6) < 0.35) push({ beat: skip, dur: 0.25, instrument: 'brushTap', vel: 0.3 }, 7);
    // and a little fill on the "and" of 4 into some bars
    if (beatInBar === beatsInBar - 1 && hash01(g, 8) < 0.2) push({ beat: skip, dur: 0.25, instrument: 'brushTap', vel: 0.5 }, 9);
    return ev;
  }

  if (style === 'brushes') {
    if (sweepAt) push({ beat: g, dur: sweepLen, instrument: 'brushSweep', vel: 0.9 }, 4);
    // the other brush taps the ride's pattern on the snare: every beat, the swung skip after 2 and 4
    push({ beat: g, dur: 0.25, instrument: 'brushTap', vel: backbeat ? 0.7 : 0.5 }, 5);
    if (backbeat) push({ beat: skip, dur: 0.25, instrument: 'brushTap', vel: 0.35 }, 7);
    return ev;
  }

  // bebop: spang-a-lang, and the snare comping
  push({ beat: g, dur: 1, instrument: 'ride', vel: RIDE_BEAT }, 3);
  if (backbeat) push({ beat: skip, dur: 1 - swing, instrument: 'ride', vel: RIDE_SKIP }, 10); // spang-a-LANG's "a"
  const r = hash01(g, 11);
  if (r < 0.22) push({ beat: skip, dur: 0.25, instrument: 'snare', vel: 0.6 }, 12); // a kick on the "and"
  else if (r < 0.32) push({ beat: g, dur: 0.25, instrument: 'snare', vel: 0.5 }, 12); // on the beat
  else if (r < 0.62) push({ beat: skip, dur: 0.25, instrument: 'snare', vel: 0.18 }, 12); // a ghost note
  // now and then a bomb on the bass drum, on the "and" of 4 into the next bar
  if (beatInBar === beatsInBar - 1 && hash01(g, 13) < 0.12) push({ beat: skip, dur: 0.25, instrument: 'kick', vel: 0.75 }, 14);
  return ev;
}

/** The drums for one beat, in a feel and style. */
export function drumsFor(feel: Feel, style: DrumStyle | undefined, g: number, beatInBar: number, beatsInBar: number, barIndex: number, swing?: number): BackingEvent[] {
  const s = drumStyleFor(feel, style);
  return feel === 'brazilian' ? brazilianDrumEvents(g, beatInBar, barIndex, s) : swingDrumEvents(g, beatInBar, beatsInBar, s, swing);
}
