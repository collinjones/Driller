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
