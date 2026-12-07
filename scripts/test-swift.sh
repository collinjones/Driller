#!/bin/sh
# The iPad app's pure Swift (MIDI conversions), tested on the Mac: no simulator, no Xcode project.
set -e
cd "$(dirname "$0")/.."
out="${TMPDIR:-/tmp}/toolshed-swift-tests"
mkdir -p "$out"
cp ios/tests/MidiCodecTests.swift "$out/main.swift"
swiftc -O ios/App/App/MidiCodec.swift "$out/main.swift" -o "$out/run"
"$out/run"
