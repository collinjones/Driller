// The jazz words' colours and short names, shared by the score's word bands and the chart ribbon's word chips, so a
// word reads the same everywhere. Pure.

/** Each word's colour. */
export const WORD_INK: Record<string, string> = {
  enclosure: '#2563c9', chromatic: '#c0392b', arpeggio: '#1e8a4c', pivot: '#b8336a', digital: '#7b3fb8', dominant: '#c46a00',
  bebop: '#0f7c86', blues: '#3949ab', fourths: '#8d5a2b', pentatonic: '#6b7d1d', triplets: '#5b6472', grace: '#7a7f88',
};

/** Each word as a chip says it: a few letters. */
export const WORD_SHORT: Record<string, string> = {
  enclosure: 'encl', chromatic: 'chrom', arpeggio: 'arp', pivot: 'pivot', digital: '1235', dominant: '♭9',
  bebop: 'bebop', blues: 'blues', fourths: '4ths', pentatonic: 'pent', triplets: 'trip', grace: 'grace',
};

export const wordInk = (w: string): string => WORD_INK[w] ?? '#555';
