// Tests for MidiCodec, run on the Mac without Xcode's simulator: scripts/test-swift.sh compiles this file
// with ios/App/App/MidiCodec.swift into a small program.
import Foundation

var failures = 0
var passes = 0
func check<T: Equatable>(_ got: T, _ want: T, _ what: String) {
    if got == want { passes += 1 } else { failures += 1; print("FAIL \(what): got \(got), want \(want)") }
}

// bytes → words: channel voice as type 2, running status, 2-byte messages, real-time mid-message as type 1
check(MidiCodec.words(fromBytes: [0x90, 60, 100]), [0x2090_3C64], "note on")
check(MidiCodec.words(fromBytes: [0x90, 60, 100, 62, 0]), [0x2090_3C64, 0x2090_3E00], "running status")
check(MidiCodec.words(fromBytes: [0xC3, 5]), [0x20C3_0500], "program change")
check(MidiCodec.words(fromBytes: [0x90, 0xF8, 60, 100]), [0x10F8_0000, 0x2090_3C64], "clock mid-message")
check(MidiCodec.words(fromBytes: [0xB0, 123, 0]), [0x20B0_7B00], "all notes off")
check(MidiCodec.words(fromBytes: [0xF0, 1, 2, 0xF7, 0x80, 60, 0]), [0x2080_3C00], "sysex dropped")
check(MidiCodec.words(fromBytes: [60, 100]), [], "stray data dropped")

// words → bytes: and back; sysex (type 3, 2 words) and MIDI 2.0 (type 4, 2 words) skipped whole
check(MidiCodec.bytes(fromWords: [0x2090_3C64]), [0x90, 60, 100], "note on back")
check(MidiCodec.bytes(fromWords: [0x20D0_4000]), [0xD0, 0x40], "channel pressure: 2 bytes")
check(MidiCodec.bytes(fromWords: [0x3016_0102, 0x0304_0506, 0x10FE_0000, 0x4090_3C00, 0xFFFF_0000, 0x2080_3C00]),
      [0xFE, 0x80, 60, 0], "skips sysex and MIDI 2.0 words")
let round: [UInt8] = [0x90, 60, 100, 0xE0, 0, 64, 0xF2, 1, 2, 0xC0, 7]
check(MidiCodec.bytes(fromWords: MidiCodec.words(fromBytes: round)), round, "round trip")

// clock: ms ↔ ticks for an Apple-silicon timebase (125/3) and a 1/1 one
let c = MidiCodec.Clock(numer: 125, denom: 3)
check(c.ms(ticks: 24_000_000), 1000, "ticks to ms")
check(c.ticks(ms: 1000), 24_000_000, "ms to ticks")
check(MidiCodec.Clock(numer: 1, denom: 1).ticks(ms: -5), 0, "past = now")

print(failures == 0 ? "passed: \(passes) ok" : "FAILED: \(failures) of \(passes + failures)")
exit(failures == 0 ? 0 : 1)
