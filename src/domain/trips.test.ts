import { describe, expect, it } from 'vitest';

import { createSeedState } from '@/data/seed';

import { logTotals } from './trips';

describe('logTotals', () => {
  it('includes only flown legs from the selected calendar year', () => {
    const state = createSeedState();

    const totals = logTotals(state.trips, 2026);

    expect(totals.trips).toBe(2);
    expect(totals.distanceNm).toBeCloseTo(322.66);
    expect(totals.flightHours).toBeCloseTo(1.42);
    expect(totals.burnedFuelLb).toBe(1640);
    expect(totals.fuelCostUsd).toBe(8692);
  });
});
