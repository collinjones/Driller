// A scale's fingering as a small fretboard box (SVG markup): the strings from the low E up (lowest at the bottom, as
// you look down at the neck, like the big neck and tab), the box's frets numbered under it, each scale note a dot
// labelled by degree: the root filled, the 3rd, 5th and 7th ringed (as on the Monitor's neck), notes under the root
// it starts on faint. Pure.
import type { RootFingering } from '../core/fretboard';
import type { Instrument } from '../core/instrument';
import { simpleName } from '../core/notes';
import { pretty } from './format';

const COL = 38, ROW = 23, LEFT = 20, TOP = 12, BOTTOM = 16, R = 9.5;

export function fretDiagram(inst: Pick<Instrument, 'strings' | 'anchor'>, f: RootFingering, labels: readonly string[], seven: boolean): string {
  const strings = inst.strings.slice(inst.anchor);
  const n = strings.length;
  const { lo, hi } = f.box;
  const cols = hi - lo + 1;
  const w = LEFT + cols * COL + 6, h = TOP + (n - 1) * ROW + BOTTOM + 8;
  const y = (s: number) => TOP + (n - 1 - (s - inst.anchor)) * ROW; // the lowest string at the bottom
  const x = (fret: number) => LEFT + (fret - lo + 0.5) * COL; // a fret's cell, its dot in the middle
  let svg = `<svg class="fd" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Frets ${lo} to ${hi}">`;
  // fret wires: each cell's right edge, and the left edge of the first (the nut when the box starts at the open strings)
  for (let k = lo === 0 ? 1 : 0; k <= cols; k++) { // the open strings' cell has no wire on its left
    const at = LEFT + k * COL;
    svg += `<line class="${lo === 0 && k === 1 ? 'nut' : 'wire'}" x1="${at}" y1="${TOP - 4}" x2="${at}" y2="${TOP + (n - 1) * ROW + 4}"/>`;
  }
  strings.forEach((open, i) => {
    const yy = y(i + inst.anchor);
    svg += `<line class="str" x1="${LEFT}" y1="${yy}" x2="${LEFT + cols * COL}" y2="${yy}" style="stroke-width:${(1 + (n - 1 - i) * 0.4).toFixed(1)}"/>`;
    svg += `<text class="sn" x="${LEFT - 6}" y="${yy + 3.5}">${simpleName(open)}</text>`;
  });
  for (let fret = lo; fret <= hi; fret++) {
    const mark = [3, 5, 7, 9, 12, 15, 17, 19].includes(fret);
    svg += `<text class="fn${mark ? ' mk' : ''}" x="${x(fret)}" y="${h - 4}">${fret}</text>`;
  }
  for (const sp of f.spots) {
    const cls = ['dot', sp.deg === 0 ? 'root' : '', seven && (sp.deg === 2 || sp.deg === 4 || sp.deg === 6) ? 'ct' : '', sp.low ? 'low' : ''].filter(Boolean).join(' ');
    svg += `<g class="${cls}"><circle cx="${x(sp.fret)}" cy="${y(sp.string)}" r="${R}"/><text x="${x(sp.fret)}" y="${y(sp.string) + 3.5}">${pretty(labels[sp.deg])}</text></g>`;
  }
  return svg + '</svg>';
}
