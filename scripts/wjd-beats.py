"""The Weimar Jazz Database's beat tracks, for the solos the stitch bank has: public/data/wjd-beats.json.

WJD times every beat of the rhythm section by hand. The bank (wjd-stitch.json, exported by JazzSoloGenerator) keeps
each note's place against those beats as they were tapped, jitter and all; core/wjdBeats smooths the beats and re-times
the notes against the smoothed tempo, and lets the band follow the record's tempo.

  python3 -I scripts/wjd-beats.py path/to/wjazzd.db

(wjazzd.db: https://jazzomat.hfm-weimar.de/download/downloads/wjazzd.db.) Each solo, by its soloKey
("performer|title|tempo"): bar0, its first bar (WJD's numbering, as the bank's units have it); n, the beats of each bar
from there; d, every beat's time in ms, the first absolute, the rest as the step from the one before.
"""
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK = ROOT / 'public' / 'data' / 'wjd-stitch.json'
OUT = ROOT / 'public' / 'data' / 'wjd-beats.json'


def solo_key(performer, title, tempo):
    t = round(tempo * 10) / 10
    return f'{performer}|{title}|{int(t) if t == int(t) else t}'


def main(db_path):
    bank = json.loads(BANK.read_text())
    S = bank['solos']
    want = {solo_key(p, t, tp) for p, t, tp in zip(S['performer'], S['title'], S['tempo'])}
    db = sqlite3.connect(db_path)
    out, seen = {}, set()
    for melid, performer, title, tempo in db.execute('select melid, performer, title, avgtempo from solo_info order by melid'):
        key = solo_key(performer, title, tempo)
        if key not in want:
            continue
        if key in seen:
            raise SystemExit(f'two WJD solos share the key {key}')
        seen.add(key)
        rows = db.execute('select bar, beat, onset from beats where melid = ? order by onset', (melid,)).fetchall()
        bars = {}
        for bar, beat, onset in rows:
            bars.setdefault(bar, []).append((beat, onset))
        lo, hi = min(bars), max(bars)
        if any(b not in bars for b in range(lo, hi + 1)):
            print(f'skip {key}: a bar with no beats', file=sys.stderr)
            continue
        # a pickup bar has only its last beats: the ones before it at the tempo it starts in
        first = bars[lo]
        if first[0][0] > 1 and [x for x, _ in first] == list(range(first[0][0], first[0][0] + len(first))):
            all_on = [t for b in range(lo, hi + 1) for _, t in bars[b]]
            step = (all_on[4] - all_on[0]) / 4
            bars[lo] = [(k, first[0][1] - (first[0][0] - k) * step) for k in range(1, first[0][0])] + first
        n, times = [], []
        for b in range(lo, hi + 1):
            beats = bars[b]
            if [x for x, _ in beats] != list(range(1, len(beats) + 1)):
                raise SystemExit(f'{key}: bar {b} beats out of order')
            n.append(len(beats))
            times.extend(round(t * 1000) for _, t in beats)
        if any(b <= a for a, b in zip(times, times[1:])):
            print(f'skip {key}: beats not increasing', file=sys.stderr)
            continue
        out[key] = {'bar0': lo, 'n': n, 'd': [times[0]] + [b - a for a, b in zip(times, times[1:])]}
    missing = want - seen
    if missing:
        print(f'{len(missing)} bank solos not found in WJD: {sorted(missing)[:5]}', file=sys.stderr)
    data = {'version': 1, 'credit': 'Weimar Jazz Database 2.1, Jazzomat Research Project, HfM Franz Liszt Weimar (ODbL 1.0)', 'solos': out}
    OUT.write_text(json.dumps(data, separators=(',', ':')))
    print(f'{len(out)} solos, {sum(len(v["d"]) for v in out.values())} beats -> {OUT} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main(sys.argv[1])
