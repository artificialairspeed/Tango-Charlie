import type { Trip } from './types';

export const FUEL_OVER_PLAN_PERCENT = 0.1;
export const COST_ABOVE_TYPICAL_PERCENT = 0.2;
export const MINIMUM_COST_BASELINE_LEGS = 3;

const monthFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
});

export interface MonthlyActivityPoint {
  month: number;
  monthKey: string;
  monthLabel: string;
  tripCount: number;
  distanceNm: number;
  actualHours: number | null;
  actualHoursRecordedLegs: number;
  missingActualHoursLegs: number;
}

export interface FuelPerformancePoint {
  tripId: string;
  date: string;
  route: string;
  plannedFuelLb: number;
  actualFuelLb: number | null;
  fuelVarianceLb: number | null;
  isFuelOverPlan: boolean;
}

export interface CostEfficiencyPoint {
  tripId: string;
  date: string;
  route: string;
  distanceNm: number;
  fuelCostUsd: number;
  fuelCostPerNm: number;
  isAboveTypical: boolean;
}

export interface TripLogAnalytics {
  tripCount: number;
  monthlyActivity: readonly MonthlyActivityPoint[];
  fuelPerformance: readonly FuelPerformancePoint[];
  costEfficiency: readonly CostEfficiencyPoint[];
  missingActualHoursLegs: number;
  missingActualFuelLegs: number;
  missingFuelCostLegs: number;
  unavailableCostLegs: number;
  medianCostPerNm: number | null;
  costReviewThresholdPerNm: number | null;
}

function assertCalendarYear(year: number): void {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new RangeError('A selected year must be a four-digit integer.');
  }
}

function monthActivityPoint(year: number, month: number): MonthlyActivityPoint {
  const date = new Date(Date.UTC(year, month, 1));

  return {
    month,
    monthKey: `${year}-${String(month + 1).padStart(2, '0')}`,
    monthLabel: monthFormatter.format(date),
    tripCount: 0,
    distanceNm: 0,
    actualHours: null,
    actualHoursRecordedLegs: 0,
    missingActualHoursLegs: 0,
  };
}

function sortedSelectedTrips(trips: readonly Trip[], year: number): Trip[] {
  const yearPrefix = `${year}-`;

  return trips
    .filter((trip) => trip.status === 'flown' && trip.date.startsWith(yearPrefix))
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) || left.id.localeCompare(right.id),
    );
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const middleValue = sorted[middle];

  if (middleValue === undefined) {
    return null;
  }

  if (sorted.length % 2 === 1) {
    return middleValue;
  }

  const lowerValue = sorted[middle - 1];
  return lowerValue === undefined ? null : (lowerValue + middleValue) / 2;
}

function routeLabel(trip: Trip): string {
  return `${trip.from}–${trip.to}`;
}

/**
 * Builds selected-year presentation data without mutating persisted flight records. Missing actual
 * values remain nullable so charts do not silently turn unknown performance into zero performance.
 */
export function buildTripLogAnalytics(
  trips: readonly Trip[],
  year: number,
): TripLogAnalytics {
  assertCalendarYear(year);

  const selectedTrips = sortedSelectedTrips(trips, year);
  const monthlyActivity = Array.from({ length: 12 }, (_, month) =>
    monthActivityPoint(year, month),
  );

  for (const trip of selectedTrips) {
    const month = Number(trip.date.slice(5, 7)) - 1;
    const activity = monthlyActivity[month];
    if (!activity) {
      continue;
    }

    activity.tripCount += 1;
    activity.distanceNm += trip.distanceNm;
    if (trip.actualHours === undefined) {
      activity.missingActualHoursLegs += 1;
    } else {
      activity.actualHoursRecordedLegs += 1;
      activity.actualHours = (activity.actualHours ?? 0) + trip.actualHours;
    }
  }

  const fuelPerformance = selectedTrips.map<FuelPerformancePoint>((trip) => {
    const actualFuelLb = trip.burnedFuelLb ?? null;
    const fuelVarianceLb =
      actualFuelLb === null ? null : actualFuelLb - trip.plannedFuelLb;
    const isFuelOverPlan =
      actualFuelLb !== null &&
      fuelVarianceLb !== null &&
      trip.plannedFuelLb > 0 &&
      fuelVarianceLb / trip.plannedFuelLb >= FUEL_OVER_PLAN_PERCENT - Number.EPSILON;

    return {
      tripId: trip.id,
      date: trip.date,
      route: routeLabel(trip),
      plannedFuelLb: trip.plannedFuelLb,
      actualFuelLb,
      fuelVarianceLb,
      isFuelOverPlan,
    };
  });

  const missingActualHoursLegs = selectedTrips.filter(
    (trip) => trip.actualHours === undefined,
  ).length;
  const missingActualFuelLegs = selectedTrips.filter(
    (trip) => trip.burnedFuelLb === undefined,
  ).length;
  const missingFuelCostLegs = selectedTrips.filter(
    (trip) => trip.fuelCostUsd === undefined,
  ).length;
  const preliminaryCostPoints = selectedTrips.flatMap<
    Omit<CostEfficiencyPoint, 'isAboveTypical'>
  >((trip) => {
    if (trip.distanceNm <= 0 || trip.fuelCostUsd === undefined) {
      return [];
    }

    return [
      {
        tripId: trip.id,
        date: trip.date,
        route: routeLabel(trip),
        distanceNm: trip.distanceNm,
        fuelCostUsd: trip.fuelCostUsd,
        fuelCostPerNm: trip.fuelCostUsd / trip.distanceNm,
      },
    ];
  });

  const medianCostPerNm =
    preliminaryCostPoints.length >= MINIMUM_COST_BASELINE_LEGS
      ? median(preliminaryCostPoints.map((point) => point.fuelCostPerNm))
      : null;
  const costReviewThresholdPerNm =
    medianCostPerNm === null
      ? null
      : medianCostPerNm * (1 + COST_ABOVE_TYPICAL_PERCENT);
  const costEfficiency = preliminaryCostPoints.map<CostEfficiencyPoint>((point) => ({
    ...point,
    isAboveTypical:
      costReviewThresholdPerNm !== null &&
      point.fuelCostPerNm >=
        costReviewThresholdPerNm -
          Number.EPSILON * Math.max(1, costReviewThresholdPerNm),
  }));

  return {
    tripCount: selectedTrips.length,
    monthlyActivity,
    fuelPerformance,
    costEfficiency,
    missingActualHoursLegs,
    missingActualFuelLegs,
    missingFuelCostLegs,
    unavailableCostLegs: selectedTrips.length - costEfficiency.length,
    medianCostPerNm,
    costReviewThresholdPerNm,
  };
}
