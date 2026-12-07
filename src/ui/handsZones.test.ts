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
});
