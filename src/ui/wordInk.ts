// The jazz words' colours and short names, shared by the score's word bands and the chart ribbon's word chips, so a
// word reads the same everywhere. Pure.

/** Each word's colour. */
export const WORD_INK: Record<string, string> = {
  enclosure: '#2563c9', chromatic: '#c0392b', arpeggio: '#1e8a4c', pivot: '#b8336a', digital: '#7b3fb8', dominant: '#c46a00',
  bebop: '#0f7c86', blues: '#3949ab', fourths: '#8d5a2b', pentatonic: '#6b7d1d', triplets: '#5b6472', grace: '#7a7f88',
  // walking bass (core/walking)
  sixth: '#0f7c86', descending: '#3949ab', fifths: '#6b7d1d', octaves: '#8d5a2b', climb: '#b8336a', run: '#8e2c48', step: '#2f8f9d',
  skip: '#a0527a', octskip: '#7a5c00', leap: '#4b6fae',
};

/** Each word as a chip says it: a few letters. */
export const WORD_SHORT: Record<string, string> = {
  enclosure: 'encl', chromatic: 'chrom', arpeggio: 'arp', pivot: 'pivot', digital: '1235', dominant: '♭9',
  bebop: 'bebop', blues: 'blues', fourths: '4ths', pentatonic: 'pent', triplets: 'trip', grace: 'grace',
  sixth: '1365', descending: '8765', fifths: '1585', octaves: '8va', climb: '♯4', run: 'run', step: 'step',
  skip: 'skip', octskip: '8 skip', leap: 'leap',
};

export const wordInk = (w: string): string => WORD_INK[w] ?? '#555';
