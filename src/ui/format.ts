// Display formatting: real accidentals, timing strings.

/** Chord symbols and interval labels with ♭ ♯ 𝄫. */
export const pretty = (s: string): string =>
  s.replace(/^bb7$/, '𝄫7')
    .replace(/^([A-G])b/, '$1♭')
    .replace(/^([A-G])#/, '$1♯')
    .replace(/b(?=\d)/g, '♭')
    .replace(/#(?=\d)/g, '♯');

/** Note names: "Bb4" -> "B♭4". */
export const noteLbl = (name: string): string =>
  name.replace(/^([A-G])bb/, '$1𝄫').replace(/^([A-G])b/, '$1♭').replace(/^([A-G])##/, '$1𝄪').replace(/^([A-G])#/, '$1♯');

export const signedMs = (sec: number): string => (sec >= 0 ? '+' : '−') + Math.abs(Math.round(sec * 1000)) + ' ms';

/** A rootless voicing's form as a small badge: A (3rd at the bottom) or B (7th at the bottom). '' for neither. */
export const abBadge = (form: 'A' | 'B' | null | undefined): string => !form ? '' :
  `<span class="ab ab-${form.toLowerCase()}" title="${form === 'A' ? 'A voicing: the 3rd at the bottom (3 · 5/13 · 7 · 9)' : 'B voicing: the 7th at the bottom (7 · 9 · 3 · 5/13)'}">${form}</span>`;
