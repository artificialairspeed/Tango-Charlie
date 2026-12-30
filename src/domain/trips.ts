import { differenceInLocalMinutes, type LocalDateTime } from './dates';
import type { Equipment, FlightLeg, Settings, Trip } from './types';

export const COMPLETED_TRIP_CYCLES = 1;

export interface FlightPlanningEstimate {
  hours: number;
  cruiseHours: number;
  tripFuelLb: number;
  cruiseFuelLb: number;
  climbDescentFuelLb: number;
  taxiFuelLb: number;
  contingencyFuelLb: number;
  alternateFuelLb: number;
  planningReserveLb: number;
  thirtyMinuteReserveLb: number;
  planningFuelTotalLb: number;
  totalPlannedFuelLb: number;
}

export interface TripCompletionInput {
  actualHours: number;
  burnedFuelLb: number;
  fuelCostUsd: number;
  notes?: string | undefined;
}

export interface TripCompletionResult {
  applied: boolean;
  trip: Trip;
  equipment: Equipment;
}

export interface TripLogTotals {
  trips: number;
  distanceNm: number;
  flightHours: number;
  burnedFuelLb: number;
  fuelCostUsd: number;
  fuelCostPerNm: number | null;
}

function assertFiniteNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a finite value of zero or greater.`);
  }
}

function assertFinitePositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a finite value greater than zero.`);
  }
}

/**
 * Returns a planning-only fuel estimate. It intentionally does not make a regulatory fuel,
 * dispatch, or airworthiness determination.
 */
export function estimateTrip(
  distanceNm: number,
  settings: Settings,
  alternateNm = 0,
): FlightPlanningEstimate {
  assertFiniteNonNegative(distanceNm, 'Distance');
  assertFiniteNonNegative(alternateNm, 'Alternate distance');
  assertFinitePositive(settings.cruiseKts, 'Cruise speed');
  assertFinitePositive(settings.burnLbPerHr, 'Fuel burn');
  assertFiniteNonNegative(settings.climbDescentHr, 'Climb/descent allowance');
  assertFiniteNonNegative(settings.taxiFuelLb, 'Taxi fuel');
  assertFiniteNonNegative(settings.contingencyPercent, 'Contingency percentage');
  assertFiniteNonNegative(settings.planningReserveMinutes, 'Planning reserve');

  const cruiseHours = distanceNm / settings.cruiseKts;
  const hours = cruiseHours + settings.climbDescentHr;
  const cruiseFuelLb = cruiseHours * settings.burnLbPerHr;
  const climbDescentFuelLb = settings.climbDescentHr * settings.burnLbPerHr;
  const tripFuelLb = cruiseFuelLb + climbDescentFuelLb;
  const taxiFuelLb = settings.taxiFuelLb;
  const alternateFuelLb = (alternateNm / settings.cruiseKts) * settings.burnLbPerHr;
  const contingencyFuelLb =
    (tripFuelLb + taxiFuelLb + alternateFuelLb) * (settings.contingencyPercent / 100);
  const planningReserveLb = (settings.planningReserveMinutes / 60) * settings.burnLbPerHr;
  const thirtyMinuteReserveLb = 0.5 * settings.burnLbPerHr;
  const planningFuelTotalLb =
    tripFuelLb + taxiFuelLb + contingencyFuelLb + alternateFuelLb + planningReserveLb;

  return {
    hours,
    cruiseHours,
    tripFuelLb,
    cruiseFuelLb,
    climbDescentFuelLb,
    taxiFuelLb,
    contingencyFuelLb,
    alternateFuelLb,
    planningReserveLb,
    thirtyMinuteReserveLb,
    planningFuelTotalLb,
    totalPlannedFuelLb: planningFuelTotalLb,
  };
}

export const estimateTripFuel = estimateTrip;

export function requiresFuelStop(estimate: FlightPlanningEstimate, usableFuelLb: number): boolean {
  assertFiniteNonNegative(usableFuelLb, 'Usable fuel capacity');
  return estimate.planningFuelTotalLb > usableFuelLb;
}

export function thirtyMinuteReserveDisplay(settings: Pick<Settings, 'burnLbPerHr'>): string {
  assertFinitePositive(settings.burnLbPerHr, 'Fuel burn');
  return `30 min reserve: ${formatFuelWeight(0.5 * settings.burnLbPerHr)}`;
}

export function formatFuelWeight(pounds: number): string {
  assertFiniteNonNegative(pounds, 'Fuel weight');
  return `${Math.round(pounds).toLocaleString('en-US')} lb`;
}

export interface GeographicPoint {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_NM = 3440.065;

function assertGeographicPoint(point: GeographicPoint, label: string): void {
  if (
    !Number.isFinite(point.latitude) ||
    !Number.isFinite(point.longitude) ||
    point.latitude < -90 ||
    point.latitude > 90 ||
    point.longitude < -180 ||
    point.longitude > 180
  ) {
    throw new RangeError(`${label} must contain valid latitude and longitude coordinates.`);
  }
}

/** Calculates the great-circle distance between two decimal-degree coordinates in nautical miles. */
export function greatCircleNm(origin: GeographicPoint, destination: GeographicPoint): number {
  assertGeographicPoint(origin, 'Origin');
  assertGeographicPoint(destination, 'Destination');

  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = toRadians(destination.latitude - origin.latitude);
  const longitudeDelta = toRadians(destination.longitude - origin.longitude);
  const originLatitude = toRadians(origin.latitude);
  const destinationLatitude = toRadians(destination.latitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(originLatitude) * Math.cos(destinationLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  const angularDistance = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));

  return EARTH_RADIUS_NM * angularDistance;
}

/** Returns a local-calendar duration and rejects an arrival before its departure. */
export function localFlightDuration(departure: LocalDateTime, arrival: LocalDateTime): number {
  const minutes = differenceInLocalMinutes(departure, arrival);
  if (minutes < 0) {
    throw new RangeError('Arrival must not precede departure in local calendar time.');
  }
  return minutes;
}

/** Returns the turn time between a leg arrival and the next leg departure. */
export function groundTime(arrival: LocalDateTime, nextDeparture: LocalDateTime): number {
  const minutes = differenceInLocalMinutes(arrival, nextDeparture);
  if (minutes < 0) {
    throw new RangeError('The next departure must not precede the previous arrival.');
  }
  return minutes;
}

export const calculateLocalFlightDuration = localFlightDuration;
export const calculateGroundTime = groundTime;

export function formatDuration(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes < 0) {
    throw new RangeError('Duration must be a finite value of zero or greater.');
  }

  const roundedMinutes = Math.round(totalMinutes);
  const hours = Math.floor(roundedMinutes / 60);
  const minutes = roundedMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export function completeTrip(
  trip: Trip,
  equipment: Equipment,
  completion: TripCompletionInput,
): TripCompletionResult {
  assertFiniteNonNegative(completion.actualHours, 'Actual flight hours');
  assertFiniteNonNegative(completion.burnedFuelLb, 'Burned fuel');
  assertFiniteNonNegative(completion.fuelCostUsd, 'Fuel cost');

  if (trip.status === 'flown') {
    return { applied: false, trip, equipment };
  }

  const completedTrip: FlightLeg = {
    ...trip,
    status: 'flown',
    actualHours: completion.actualHours,
    burnedFuelLb: completion.burnedFuelLb,
    fuelCostUsd: completion.fuelCostUsd,
    ...(completion.notes !== undefined ? { notes: completion.notes } : {}),
  };

  return {
    applied: true,
    trip: completedTrip,
    equipment: {
      ...equipment,
      hours: equipment.hours + completion.actualHours,
      cycles: equipment.cycles + COMPLETED_TRIP_CYCLES,
      location: trip.to,
    },
  };
}

export const completeTripOnce = completeTrip;

export function logTotals(trips: readonly Trip[], year: number): TripLogTotals {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new RangeError('A selected year must be a four-digit integer.');
  }

  const yearPrefix = `${year}-`;
  const totals = trips.reduce<TripLogTotals>(
    (current, trip) => {
      if (trip.status !== 'flown' || !trip.date.startsWith(yearPrefix)) {
        return current;
      }

      return {
        trips: current.trips + 1,
        distanceNm: current.distanceNm + trip.distanceNm,
        flightHours: current.flightHours + (trip.actualHours ?? 0),
        burnedFuelLb: current.burnedFuelLb + (trip.burnedFuelLb ?? 0),
        fuelCostUsd: current.fuelCostUsd + (trip.fuelCostUsd ?? 0),
        fuelCostPerNm: null,
      };
    },
    {
      trips: 0,
      distanceNm: 0,
      flightHours: 0,
      burnedFuelLb: 0,
      fuelCostUsd: 0,
      fuelCostPerNm: null,
    },
  );

  return {
    ...totals,
    fuelCostPerNm: totals.distanceNm === 0 ? null : totals.fuelCostUsd / totals.distanceNm,
  };
}

export const annualTripLogTotals = logTotals;

export function formatFuelCostPerNm(value: number | null): string {
  return value === null ? '—' : `$${value.toFixed(2)}`;
}
