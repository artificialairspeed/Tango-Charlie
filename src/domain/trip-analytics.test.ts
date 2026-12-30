import { describe, expect, it } from 'vitest';

import { createSeedState } from '@/data/seed';
import type { Trip } from '@/domain/types';

import { buildTripLogAnalytics } from './trip-analytics';

function flownTrip(id: string, date: string, overrides: Partial<Trip> = {}): Trip {
  const baseTrip = createSeedState().trips[0];
  if (!baseTrip) {
    throw new Error('Expected a seed flight leg.');
  }

  return {
    ...baseTrip,
    ...overrides,
    date,
    id,
    status: 'flown',
  };
}

describe('buildTripLogAnalytics', () => {
  it('builds twelve chronological monthly buckets from flown legs in the selected year', () => {
    const state = createSeedState();

    const analytics = buildTripLogAnalytics(state.trips, 2026);

    expect(analytics.monthlyActivity).toHaveLength(12);
    expect(analytics.monthlyActivity[0]).toMatchObject({
      monthLabel: 'Jan',
      tripCount: 0,
      distanceNm: 0,
      actualHours: null,
    });
    expect(analytics.monthlyActivity[10]).toMatchObject({
      monthLabel: 'Nov',
      tripCount: 1,
      actualHours: 0.7,
    });
    expect(analytics.monthlyActivity[11]).toMatchObject({
      monthLabel: 'Dec',
      tripCount: 1,
      actualHours: 0.72,
    });
    expect(analytics.tripCount).toBe(2);
  });

  it('filters raw input to flown legs in the requested year', () => {
    const analytics = buildTripLogAnalytics(
      [
        flownTrip('selected-year', '2026-01-01'),
        flownTrip('different-year', '2025-01-01'),
        { ...flownTrip('planned-leg', '2026-01-02'), status: 'planned' },
      ],
      2026,
    );

    expect(analytics.tripCount).toBe(1);
    expect(analytics.fuelPerformance.map((point) => point.tripId)).toEqual([
      'selected-year',
    ]);
  });

  it('keeps missing actuals unavailable instead of treating them as zero', () => {
    const seedTrip = createSeedState().trips[0];
    if (!seedTrip) {
      throw new Error('Expected a seed flight leg.');
    }
    const incompleteTrip = { ...seedTrip };
    delete incompleteTrip.actualHours;
    delete incompleteTrip.burnedFuelLb;
    delete incompleteTrip.fuelCostUsd;

    const analytics = buildTripLogAnalytics(
      [
        {
          ...incompleteTrip,
          date: '2026-01-12',
          id: 'incomplete-flight',
          status: 'flown',
        },
      ],
      2026,
    );

    expect(analytics.monthlyActivity[0]).toMatchObject({
      actualHours: null,
      actualHoursRecordedLegs: 0,
      missingActualHoursLegs: 1,
      tripCount: 1,
    });
    expect(analytics.fuelPerformance[0]).toMatchObject({
      actualFuelLb: null,
      fuelVarianceLb: null,
      isFuelOverPlan: false,
    });
    expect(analytics.missingActualHoursLegs).toBe(1);
    expect(analytics.missingActualFuelLegs).toBe(1);
    expect(analytics.missingFuelCostLegs).toBe(1);
  });

  it('flags actual fuel at or above ten percent over plan', () => {
    const atThreshold = flownTrip('at-threshold', '2026-02-01', {
      burnedFuelLb: 110,
      plannedFuelLb: 100,
    });
    const belowThreshold = flownTrip('below-threshold', '2026-02-02', {
      burnedFuelLb: 109.99,
      plannedFuelLb: 100,
    });

    const analytics = buildTripLogAnalytics([atThreshold, belowThreshold], 2026);

    expect(
      analytics.fuelPerformance.find((point) => point.tripId === 'at-threshold'),
    ).toMatchObject({ isFuelOverPlan: true });
    expect(
      analytics.fuelPerformance.find((point) => point.tripId === 'below-threshold'),
    ).toMatchObject({ isFuelOverPlan: false });
  });

  it('uses the selected-year median cost per NM and a twenty-percent review threshold', () => {
    const flights = [
      flownTrip('cost-one', '2026-03-01', { distanceNm: 100, fuelCostUsd: 100 }),
      flownTrip('cost-two', '2026-03-02', { distanceNm: 100, fuelCostUsd: 200 }),
      flownTrip('cost-threshold', '2026-03-03', { distanceNm: 100, fuelCostUsd: 240 }),
    ];

    const analytics = buildTripLogAnalytics(flights, 2026);

    expect(analytics.medianCostPerNm).toBe(2);
    expect(analytics.costReviewThresholdPerNm).toBe(2.4);
    expect(
      analytics.costEfficiency.find((point) => point.tripId === 'cost-threshold'),
    ).toMatchObject({ isAboveTypical: true });
    expect(
      analytics.costEfficiency.find((point) => point.tripId === 'cost-two'),
    ).toMatchObject({ isAboveTypical: false });
  });

  it('withholds the typical-cost judgment until at least three eligible legs exist', () => {
    const flights = [
      flownTrip('one', '2026-04-01', { distanceNm: 100, fuelCostUsd: 100 }),
      flownTrip('two', '2026-04-02', { distanceNm: 100, fuelCostUsd: 300 }),
    ];

    const analytics = buildTripLogAnalytics(flights, 2026);

    expect(analytics.medianCostPerNm).toBeNull();
    expect(analytics.costReviewThresholdPerNm).toBeNull();
    expect(analytics.costEfficiency.every((point) => !point.isAboveTypical)).toBe(true);
  });

  it('excludes zero-distance and missing-cost legs from cost-per-NM values', () => {
    const seedTrip = createSeedState().trips[0];
    if (!seedTrip) {
      throw new Error('Expected a seed flight leg.');
    }
    const missingCost = { ...seedTrip };
    delete missingCost.fuelCostUsd;

    const analytics = buildTripLogAnalytics(
      [
        flownTrip('zero-distance', '2026-05-01', { distanceNm: 0, fuelCostUsd: 50 }),
        { ...missingCost, date: '2026-05-02', id: 'missing-cost', status: 'flown' },
        flownTrip('eligible', '2026-05-03', { distanceNm: 100, fuelCostUsd: 200 }),
      ],
      2026,
    );

    expect(analytics.costEfficiency.map((point) => point.tripId)).toEqual(['eligible']);
    expect(analytics.unavailableCostLegs).toBe(2);
  });
});
