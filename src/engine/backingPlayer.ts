// Renders backing events (beats) to sound (seconds) through a tempo map.
import type { BackingEvent } from '../core/backing';
import type { TempoMap } from '../core/tempoMap';
import type { AudioEngine, SessionOutput } from './audio';

export function playBackingEvents(audio: AudioEngine, out: SessionOutput, map: TempoMap, events: BackingEvent[]): void {
  for (const e of events) {
    const t = map.beatToTime(e.beat);
    const dur = map.beatToTime(e.beat + e.dur) - t;
    switch (e.instrument) {
      case 'bass': audio.bass(t, e.midi!, dur, out.bass); break;
      case 'comp': audio.ep(t, e.midi!, dur, e.vel, out.comp); break;
      case 'lead': audio.lead(e.voice ?? 'piano', t, e.midi!, dur, e.vel, out.lead); break;
      case 'ride': audio.ride(t, e.vel, out.drums); break;
      case 'hat': audio.hat(t, out.drums, e.vel); break;
      case 'kick': audio.kick(t, e.vel, out.drums); break;
      case 'rim': audio.rim(t, e.vel, out.drums); break;
      case 'hatFoot': audio.hatFoot(t, e.vel, out.drums); break;
      case 'snare': audio.snare(t, e.vel, out.drums); break;
      case 'brushTap': audio.brushTap(t, e.vel, out.drums); break;
      case 'brushSweep': audio.brushSweep(t, dur, e.vel, out.drums); break;
      case 'click': audio.click(t, !!e.accent, out.click); break;
    }
  }
}
