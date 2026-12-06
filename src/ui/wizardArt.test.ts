import { describe, expect, it } from 'vitest';
import { artHands, artRange, artRhythm, artSpan, artSplit, artSuggest, artTiming, artWalking, keyGeometry, keysBody } from './wizardArt';

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

describe('wizard pictures', () => {
  it('lays out a keyboard: whites side by side, blacks between them', () => {
    const { ww, x } = keyGeometry(60, 72, 80); // C4..C5: 8 whites
    expect(ww).toBe(10);
    expect(x(60)).toBe(5); // C centre
    expect(x(61)).toBe(10); // C# sits on the C/D line
    expect(x(72)).toBe(75);
    const body = keysBody(60, 72);
    expect(count(body, /class="w /g)).toBe(8);
    expect(count(body, /class="b /g)).toBe(5);
  });

  it('draws the timing window to scale', () => {
    const width = (s: string) => +s.match(/class="zone"[^>]*width="([\d.]+)"/)![1];
    expect(width(artTiming(200))).toBeCloseTo(2 * width(artTiming(100)), 0);
    expect(artTiming(100)).toContain('±100');
  });

  it('dims the keys below the split, none when off', () => {
    expect(artSplit(0)).not.toContain('dim');
    expect(artSplit(0)).not.toContain('class="mark"');
    expect(count(artSplit(60), /class="w dim"/g)).toBe(14); // C2..B3
    expect(artSplit(60)).toContain('class="mark"');
  });

  it('lights the comping range', () => {
    expect(count(artRange(48, 72), /class="w on"/g)).toBe(15); // C3..C5
  });

  it('marks both ends of the hand span', () => {
    expect(count(artSpan(14), /rose/g)).toBe(2); // C3 and D4
    expect(count(artSpan(12), /rose/g)).toBe(2);
  });

  it('plans further ahead than the smoothest move', () => {
    expect(count(artSuggest('plan'), /path ahead/g)).toBe(6);
    expect(artSuggest('smoothest')).not.toContain('ahead"');
  });

  it('walks four to the bar, two-feel otherwise', () => {
    expect(count(artWalking(true), /class="note"/g)).toBe(4);
    expect(count(artWalking(false), /class="note"/g)).toBe(2);
  });

  it('draws a rhythm: a stab short, a held chord ringing to the next strike', () => {
    const one = artRhythm([[1, 0, 0, 2, 0, 0, 0, 0]]); // Charleston
    expect(count(one, /class="note"/g)).toBe(1);
    expect(count(one, /class="note held"/g)).toBe(1);
    const held = +one.match(/class="note held"[^>]*width="([\d.]+)"/)![1];
    const stab = +one.match(/class="note"[^>]*width="([\d.]+)"/)![1];
    expect(held).toBeGreaterThan(4 * stab); // from the "and" of 2 to the bar's end
    expect(count(artRhythm([[1, 0, 0, 0, 0, 0, 0, 0], [0, 0, 1, 0, 0, 0, 0, 0]]), /class="track"/g)).toBe(2);
  });

  it('draws the left hand lit, the right hand lit only for two hands', () => {
    const left = artHands('left'), both = artHands('wide');
    expect(count(left, /class="hand on"/g)).toBe(1);
    expect(count(left, /class="hand off"/g)).toBe(1);
    expect(count(both, /class="hand on"/g)).toBe(2);
    expect(left).toMatch(/class="hand on" transform="translate\(38 0\) scale\(-1 1\)"/); // the left hand is the mirrored one, on the left
  });
});
