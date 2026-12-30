import { compareLocalDates } from './dates';
import { advisoryCurrency } from './currency';
import { documentStatus } from './documents';
import {
  dueStatus,
  eventHasDowntimeConflict,
  isMaintenanceActive,
} from './maintenance';
import { isActiveSquawk, isExpiredDeferral, isGroundingSquawk } from './squawks';
import type { AppState, Equipment, FlightLeg, LocalDate } from './types';

export type TripCheckStatus = 'notReady' | 'caution' | 'clear';

export interface TripCheckResult {
  result: TripCheckStatus;
  reasons: string[];
}

interface OrderedReason {
  order: number;
  id: string;
  message: string;
}

function orderedMessages(reasons: readonly OrderedReason[]): string[] {
  return [...reasons]
    .sort((left, right) => {
      const orderDifference = left.order - right.order;
      if (orderDifference !== 0) {
        return orderDifference;
      }

      const idDifference = left.id.localeCompare(right.id);
      return idDifference !== 0
        ? idDifference
        : left.message.localeCompare(right.message);
    })
    .map((reason) => reason.message);
}

function evaluationDate(trip: FlightLeg, today: LocalDate): LocalDate {
  return compareLocalDates(trip.date, today) < 0 ? today : trip.date;
}

/**
 * Flight legs have no time-of-day ordering, so every planned leg on the evaluated Trip's date is
 * included. Completed legs are already represented by the stored aircraft totals.
 */
function aircraftThroughTrip(state: AppState, trip: FlightLeg): Equipment {
  const plannedTripsThroughTrip = state.trips.filter(
    (candidate) =>
      candidate.status === 'planned' &&
      compareLocalDates(candidate.date, trip.date) <= 0,
  );

  return {
    ...state.aircraft,
    hours:
      state.aircraft.hours +
      plannedTripsThroughTrip.reduce(
        (total, plannedTrip) => total + plannedTrip.plannedHours,
        0,
      ),
    cycles: state.aircraft.cycles + plannedTripsThroughTrip.length,
  };
}

function unavailableValidThroughReason(
  pilotName: string,
  label: string,
  through: LocalDate | undefined,
  onDate: LocalDate,
): string {
  if (!through) {
    return `${pilotName}'s ${label} valid-through date is missing.`;
  }

  return `${pilotName}'s ${label} valid-through date (${through}) does not cover ${onDate}.`;
}

function notReadyResultForUnavailableTrip(message: string): TripCheckResult {
  return { result: 'notReady', reasons: [message] };
}

/**
 * Evaluates a planned flight leg on its scheduled date, or today when that date has passed. The
 * result summarizes tracked records for the selected trip.
 */
export function tripCheck(
  state: AppState,
  tripId: string,
  today: LocalDate,
): TripCheckResult {
  const trip = state.trips.find((candidate) => candidate.id === tripId);
  if (!trip) {
    return notReadyResultForUnavailableTrip('The requested Trip was not found.');
  }
  if (trip.status !== 'planned') {
    return notReadyResultForUnavailableTrip(
      'Trip_Check is available only for planned Trips.',
    );
  }

  const onDate = evaluationDate(trip, today);
  const projectedAircraft = aircraftThroughTrip(state, trip);
  const notReadyReasons: OrderedReason[] = [];

  for (const event of state.maintenance) {
    if (
      isMaintenanceActive(event) &&
      dueStatus(event, projectedAircraft, state.settings, onDate).state === 'overdue'
    ) {
      notReadyReasons.push({
        order: 10,
        id: event.id,
        message: `${event.title} is overdue on ${onDate}.`,
      });
    }
  }

  for (const document of state.documents) {
    if (
      document.requiredForFlight &&
      documentStatus(document, onDate).state === 'overdue'
    ) {
      notReadyReasons.push({
        order: 20,
        id: document.id,
        message: `${document.name} is expired and required for flight on ${onDate}.`,
      });
    }
  }

  for (const squawk of state.squawks) {
    if (isExpiredDeferral(squawk, onDate)) {
      notReadyReasons.push({
        order: 30,
        id: squawk.id,
        message: `${squawk.title} has an expired user-entered Deferral deadline.`,
      });
    }

    if (squawk.status === 'open' && isGroundingSquawk(squawk)) {
      notReadyReasons.push({
        order: 40,
        id: squawk.id,
        message: `${squawk.title} is an open grounding Squawk.`,
      });
    }
  }

  const pilot = state.pilots.find((candidate) => candidate.id === trip.picId);
  if (!pilot) {
    notReadyReasons.push({
      order: 50,
      id: trip.picId,
      message: 'The assigned PIC was not found.',
    });
  } else {
    const currency = advisoryCurrency(pilot, onDate);

    if (!currency.medical.valid) {
      notReadyReasons.push({
        order: 60,
        id: pilot.id,
        message: unavailableValidThroughReason(
          pilot.name,
          'Medical',
          currency.medical.through,
          onDate,
        ),
      });
    }
    if (!currency.annual61_58.valid) {
      notReadyReasons.push({
        order: 70,
        id: pilot.id,
        message: unavailableValidThroughReason(
          pilot.name,
          'annual 14 CFR 61.58 proficiency check',
          currency.annual61_58.through,
          onDate,
        ),
      });
    }
    if (!currency.phenomType61_58.valid) {
      notReadyReasons.push({
        order: 80,
        id: pilot.id,
        message: unavailableValidThroughReason(
          pilot.name,
          'type proficiency check',
          currency.phenomType61_58.through,
          onDate,
        ),
      });
    }
    if (!currency.instrument.valid) {
      notReadyReasons.push({
        order: 90,
        id: pilot.id,
        message: `${pilot.name} lacks an instrument-currency estimate on ${onDate}.`,
      });
    }
    if (trip.passengers > 0 && !currency[trip.arrival].valid) {
      notReadyReasons.push({
        order: 100,
        id: pilot.id,
        message: `${pilot.name} lacks a ${trip.arrival} landing-currency estimate for this passenger-carrying Trip.`,
      });
    }
  }

  for (const event of state.maintenance) {
    if (isMaintenanceActive(event) && eventHasDowntimeConflict(event, onDate)) {
      notReadyReasons.push({
        order: 110,
        id: event.id,
        message: `${event.title} has scheduled downtime on ${onDate}.`,
      });
    }
  }

  if (notReadyReasons.length > 0) {
    return { result: 'notReady', reasons: orderedMessages(notReadyReasons) };
  }

  const cautionReasons: OrderedReason[] = [];
  if (trip.planningFuelTotalLb > state.settings.usableFuelLb) {
    cautionReasons.push({
      order: 10,
      id: trip.id,
      message:
        'The planning fuel estimate exceeds usable fuel capacity; a fuel stop is needed.',
    });
  }

  for (const consumable of state.consumables) {
    if (consumable.quantity < consumable.minimum) {
      cautionReasons.push({
        order: 20,
        id: consumable.id,
        message: `${consumable.name} is below its minimum quantity.`,
      });
    }
  }

  for (const squawk of state.squawks) {
    if (isActiveSquawk(squawk)) {
      cautionReasons.push({
        order: 30,
        id: squawk.id,
        message: `${squawk.title} is ${squawk.status} and needs review.`,
      });
    }
  }

  for (const document of state.documents) {
    const status = documentStatus(document, onDate).state;
    if (status === 'attention' || status === 'overdue') {
      cautionReasons.push({
        order: 40,
        id: document.id,
        message: `${document.name} is ${status === 'attention' ? 'expiring' : 'expired'} on ${onDate}.`,
      });
    }
  }

  if (cautionReasons.length > 0) {
    return { result: 'caution', reasons: orderedMessages(cautionReasons) };
  }

  return { result: 'clear', reasons: [] };
}

export const evaluateTripCheck = tripCheck;
