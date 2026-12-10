// Play's band: what the app's own piano and bass play under the player when nothing is a drill. Pure data.
import type { Feel } from './backing';
import type { RhythmId } from './compRhythms';
import type { Range } from './voicings';

/** The piano comps in rootless A/B voicings (3rd and 7th with a colour or two): the plainest jazz piano sound. */
export const BAND_COMP_DRILL = 'lh-rootless-4';

/**
 * E3 to E5: clear of the bass below (nothing under E3, where even a 3rd starts to thicken on the band's piano) and
 * not up in the soloist's way.
 */
export const BAND_COMP_RANGE: Range = { lo: 52, hi: 76, reach: 14 };

/** The piano's rhythm: varied bar by bar (and chorus by chorus) as a comper would, or the bossa pattern in a Brazilian feel. */
export const bandRhythm = (feel: Feel | undefined): RhythmId => (feel === 'brazilian' ? 'bossa' : 'mixed');

/** The walking bass (Time's Walking bass, swing): Walking's Mixed patterns with every device in its vocabulary. */
export const BAND_WALK = 'walk-mix';
