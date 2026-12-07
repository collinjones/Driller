// Pure MIDI conversions for the bridge, with no CoreMIDI in them so they can be tested on a Mac
// (scripts/test-swift.sh): MIDI 1.0 bytes ↔ Universal MIDI Packet words (CoreMIDI's event lists, MIDI 1.0
// protocol), and the host clock's ticks ↔ milliseconds.
import Foundation

enum MidiCodec {
    /// Bytes a MIDI 1.0 message with this status takes, status included (0 = not one we pass on).
    static func length(status: UInt8) -> Int {
        if status < 0xF0 { return (status & 0xE0) == 0xC0 ? 2 : 3 }
        switch status {
        case 0xF1, 0xF3: return 2
        case 0xF2: return 3
        case 0xF6, 0xF8...0xFF: return 1
        default: return 0 // sysex and undefined
        }
    }

    /// Words a UMP takes, from its message type (top 4 bits of the first word).
    static func wordCount(messageType mt: UInt32) -> Int {
        switch mt {
        case 0x0, 0x1, 0x2, 0x6, 0x7: return 1
        case 0x3, 0x4, 0x8, 0x9, 0xA: return 2
        case 0xB, 0xC: return 3
        default: return 4
        }
    }

    /// MIDI 1.0 bytes from UMP words: system (type 1) and MIDI 1.0 channel voice (type 2) messages; the rest
    /// (sysex, MIDI 2.0, utility) are skipped.
    static func bytes(fromWords words: [UInt32]) -> [UInt8] {
        var out: [UInt8] = []
        var i = 0
        while i < words.count {
            let w = words[i]
            let mt = w >> 28
            if mt == 0x1 || mt == 0x2 {
                let status = UInt8((w >> 16) & 0xFF)
                let n = length(status: status)
                let all = [status, UInt8((w >> 8) & 0x7F), UInt8(w & 0x7F)]
                if n > 0 { out.append(contentsOf: all.prefix(n)) }
            }
            i += wordCount(messageType: mt)
        }
        return out
    }

    /// UMP words (group 0) from MIDI 1.0 bytes; running status filled in, sysex and stray bytes dropped.
    static func words(fromBytes bytes: [UInt8]) -> [UInt32] {
        var out: [UInt32] = []
        var running: UInt8 = 0
        var cur: [UInt8] = []
        var want = 0
        var inSysex = false
        func flush() {
            let s = UInt32(cur[0]), d1 = cur.count > 1 ? UInt32(cur[1]) : 0, d2 = cur.count > 2 ? UInt32(cur[2]) : 0
            out.append((cur[0] < 0xF0 ? 0x2000_0000 : 0x1000_0000) | s << 16 | d1 << 8 | d2)
            cur = []
        }
        for b in bytes {
            if b >= 0xF8 { let saved = cur; cur = [b]; flush(); cur = saved; continue }
            if b >= 0x80 {
                cur = []
                if b == 0xF0 { inSysex = true; running = 0; continue }
                inSysex = false
                if b == 0xF7 { continue }
                running = b < 0xF0 ? b : 0
                want = length(status: b)
                if want == 0 { continue }
                cur = [b]
            } else {
                if inSysex { continue }
                if cur.isEmpty {
                    if running == 0 { continue }
                    cur = [running]; want = length(status: running)
                }
                cur.append(b)
            }
            if !cur.isEmpty && cur.count == want { flush() }
        }
        return out
    }

    /// Host-clock ticks ↔ milliseconds, for a timebase (mach_timebase_info's numer/denom).
    struct Clock {
        let numer: UInt64
        let denom: UInt64
        func ms(ticks: UInt64) -> Double { Double(ticks) * Double(numer) / Double(denom) / 1_000_000 }
        func ticks(ms: Double) -> UInt64 { ms <= 0 ? 0 : UInt64(ms * 1_000_000 * Double(denom) / Double(numer)) }
    }
}
