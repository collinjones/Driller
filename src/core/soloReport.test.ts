// The solo report card: stitched solos over real tune forms at three tempos, measured against every real 4/4 solo in
// the Weimar Jazz Database, feature by feature (core/soloStats). Not a test: skipped by `npm test`, run by
// `npm run solo-report` (SOLO_SEEDS=n for more or fewer solos per tune and tempo; SOLO_STYLE='{"breath":"natural"}' for
// another stitch style over the default; SOLO_OUT=file.md to keep the table).
import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { parseChartText } from './chart';
import { chartScales } from './scales';
import { DEFAULT_STITCH_STYLE, familyOf, prepareStitch, stitchSolo, type StitchData } from './stitch';
import { cliffsDelta, FEATURES, quartiles, soloFeatures, wjdSolos, type Feature, type StatNote } from './soloStats';

const A_RHYTHM = '| Bb6 G7 | Cm7 F7 | Bb6 G7 | Cm7 F7 | Fm7 Bb7 | Eb6 Edim7 | Bb6 F7 | Bb6 |';
const TUNES: Record<string, string> = {
  'Autumn Leaves': '| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm6 | Gm6 | Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm6 | Gm6 | '
    + 'Am7b5 | D7 | Gm6 | Gm6 | Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 C7 | Fm7 Bb7 | Am7b5 | D7 | Gm6 | Gm6 |',
  'All the Things You Are': '| Fm7 | Bbm7 | Eb7 | Abmaj7 | Dbmaj7 | Dm7 G7 | Cmaj7 | Cmaj7 | Cm7 | Fm7 | Bb7 | Ebmaj7 | Abmaj7 | Am7 D7 | Gmaj7 | Gmaj7 | '
    + 'Am7 | D7 | Gmaj7 | Gmaj7 | F#m7 | B7 | Emaj7 | C7 | Fm7 | Bbm7 | Eb7 | Abmaj7 | Dbmaj7 | Dbm7 | Cm7 | Bdim7 | Bbm7 | Eb7 | Abmaj7 | Gm7 C7 |',
  'Rhythm changes': `${A_RHYTHM} ${A_RHYTHM} | D7 | D7 | G7 | G7 | C7 | C7 | F7 | F7 | ${A_RHYTHM}`.replace(/\| \|/g, '|'),
  'Blue Bossa': '| Cm6 | Cm6 | Fm7 | Fm7 | Dm7b5 | G7 | Cm6 | Cm6 | Ebm7 | Ab7 | Dbmaj7 | Dbmaj7 | Dm7b5 | G7 | Cm6 | Dm7b5 G7 |',
  'F blues': '| F7 | Bb7 | F7 | Cm7 F7 | Bb7 | Bdim7 | F7 | D7 | Gm7 | C7 | F7 D7 | Gm7 C7 |',
};
const TEMPOS = [120, 160, 220];

it.skipIf(!process.env.SOLO_REPORT)('solo report card', () => {
  const data = JSON.parse(readFileSync(new URL('../../public/data/wjd-stitch.json', import.meta.url), 'utf8')) as StitchData;
  const bank = prepareStitch(data);
  const real = wjdSolos(bank).map((s) => ({ tempo: s.tempo, f: soloFeatures(s.notes, s.chordAt) }));
  const seeds = Number(process.env.SOLO_SEEDS ?? 4);
  const style = { ...DEFAULT_STITCH_STYLE, ...(JSON.parse(process.env.SOLO_STYLE ?? '{}') as Partial<typeof DEFAULT_STITCH_STYLE>) };
  const made: { tempo: number; f: Record<Feature, number> }[] = [];
  for (const [, text] of Object.entries(TUNES)) {
    const chart = parseChartText(text);
    const scales = chartScales(chart).map((c) => [...c.scale.rels]);
    const choruses = Math.max(2, Math.ceil(64 / chart.bars.length)); // 64 bars at least, about a real solo's length
    for (const tempo of TEMPOS) for (let seed = 1; seed <= seeds; seed++) {
      const s = stitchSolo(bank, chart, { tempo, lo: 58, hi: 84, seed, choruses, scales, style });
      const notes: StatNote[] = [];
      s.choruses.forEach((ch, c) => ch.forEach((n) => {
        const beat = n.beat + c * chart.totalBeats;
        if (n.grace !== undefined) notes.push({ beat: beat - 0.06, dur: 0.06, pitch: n.grace }); // as the real lines have them
        notes.push({ beat, dur: n.len, pitch: n.midi, end: !!n.end });
      }));
      made.push({ tempo, f: soloFeatures(notes, (b) => { const c = chart.segAt(b).chord; return [c.root.pc, familyOf(c)]; }) });
    }
  }
  const near = (a: number, t: number) => Math.abs(a / t - 1) <= 0.2;
  const fmt = (x: number) => (Number.isNaN(x) ? '–' : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));
  const rows = [
    `Stitched: ${made.length} solos (${Object.keys(TUNES).length} tunes × tempos ${TEMPOS.join('/')} × ${seeds} seeds), style ${process.env.SOLO_STYLE ?? 'default'}. Real: ${real.length} WJD 4/4 solos.`,
    '',
    'Per tempo: stitched / real solos within 20% of that tempo (medians).',
    '',
    `| Feature | Real median [IQR] | Stitched median [IQR] | δ | ${TEMPOS.map((t) => `@${t} (n=${real.filter((x) => near(x.tempo, t)).length})`).join(' | ')} | In band |`,
    `|---|---|---|---|${TEMPOS.map(() => '---|').join('')}---|`,
  ];
  for (const k of Object.keys(FEATURES) as Feature[]) {
    const r = real.map((x) => x.f[k]), m = made.map((x) => x.f[k]);
    // a yes/no per solo: the share of solos, not a median
    const shareOf = (xs: number[]) => { const v = xs.filter((x) => !Number.isNaN(x)); return v.reduce((a, b) => a + b, 0) / v.length; };
    const yesNo = k === 'lastNoteRoot';
    const [r1, r2, r3] = quartiles(r), [m1, m2, m3] = quartiles(m);
    const centre = yesNo ? shareOf(m) : m2;
    const inBand = yesNo ? Math.abs(shareOf(m) - shareOf(r)) < 0.1 : m2 >= r1 && m2 <= r3;
    const centreOf = (xs: number[]) => fmt(yesNo ? shareOf(xs) : quartiles(xs)[1]);
    const perTempo = TEMPOS.map((t) => `${centreOf(made.filter((x) => x.tempo === t).map((x) => x.f[k]))} / ${centreOf(real.filter((x) => near(x.tempo, t)).map((x) => x.f[k]))}`);
    rows.push(`| ${FEATURES[k]} | ${yesNo ? fmt(shareOf(r)) : `${fmt(r2)} [${fmt(r1)}, ${fmt(r3)}]`} | ${yesNo ? fmt(centre) : `${fmt(m2)} [${fmt(m1)}, ${fmt(m3)}]`} | ${yesNo ? '' : fmt(cliffsDelta(r, m))} | ${perTempo.join(' | ')} | ${inBand ? 'yes' : '**no**'} |`);
  }
  const table = rows.join('\n');
  console.log('\n' + table + '\n');
  if (process.env.SOLO_OUT) writeFileSync(process.env.SOLO_OUT, table + '\n');
}, 1_200_000);
