import { describe, expect, it } from 'vitest';
import { handHandles, handZones } from './handsZones';
import { DEFAULTS, type Settings } from './settings';

const with_ = (o: Partial<Settings>): Settings => ({ ...DEFAULTS, ...o });

describe('handZones', () => {
  it('Hands together: the left hand below the split, the run above it', () => {
    expect(handZones(with_({ mode: 'together', runSplit: 60, runTop: 84 })).map((z) => z.cls)).toEqual(['lh', 'rh']);
  });
  it("Lines' runs: the right hand alone, no left-hand zone", () => {
    const z = handZones(with_({ mode: 'lines', lineKind: 'runs', runSplit: 60, runTop: 84 }));
    expect(z.map((x) => x.cls)).toEqual(['rh']);
    expect(handHandles(with_({ mode: 'lines', lineKind: 'runs' }))[0].aria).not.toMatch(/left hand/);
  });
  it("Together's targets and solo: both hands' zones, only the split to drag (no run to turn at a top)", () => {
    for (const togetherKind of ['targets', 'solo'] as const) {
      expect(handZones(with_({ mode: 'together', togetherKind })).map((z) => z.cls)).toEqual(['lh', 'rh']);
      expect(handHandles(with_({ mode: 'together', togetherKind })).map((h) => h.id)).toEqual(['runSplit']);
    }
    expect(handHandles(with_({ mode: 'together', togetherKind: 'runs' })).map((h) => h.id)).toEqual(['runSplit', 'runTop']);
  });
});
