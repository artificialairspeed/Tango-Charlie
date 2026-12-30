import { createSeedState } from '@/data/seed';
import { completeMaintenanceEvent } from '@/domain/maintenance';
import {
  reducerActionSchema,
  type ReducerAction,
  type TripCompletionFormValues,
} from '@/domain/schemas';
import { canDeferSquawk } from '@/domain/squawks';
import { completeTrip } from '@/domain/trips';
import type { AppState, CurrencyActivity, Pilot, Trip } from '@/domain/types';

function appendWithUniqueId<T extends { id: string }>(
  records: readonly T[],
  record: T,
): T[] | undefined {
  if (records.some((existing) => existing.id === record.id)) {
    return undefined;
  }

  return [...records, record];
}

function replaceById<T extends { id: string }>(
  records: readonly T[],
  record: T,
): T[] | undefined {
  if (!records.some((existing) => existing.id === record.id)) {
    return undefined;
  }

  return records.map((existing) => (existing.id === record.id ? record : existing));
}

function replacePilot(state: AppState, pilot: Pilot): AppState {
  const pilots = replaceById(state.pilots, pilot);
  return pilots ? { ...state, pilots } : state;
}

function completionActivityId(activities: readonly CurrencyActivity[], tripId: string): string {
  const base = `trip-${tripId.slice(0, 180)}-completion`;
  let candidate = base;
  let suffixNumber = 2;

  while (activities.some((activity) => activity.id === candidate)) {
    const suffix = `-${suffixNumber}`;
    candidate = `${base.slice(0, 200 - suffix.length)}${suffix}`;
    suffixNumber += 1;
  }

  return candidate;
}

function currencyActivityFromCompletedTrip(
  trip: Trip,
  pilot: Pilot,
): CurrencyActivity | undefined {
  const dayLandings = trip.qualifyingDayLanding ? 1 : 0;
  const nightFullStopLandings = trip.qualifyingNightFullStopLanding ? 1 : 0;
  const approaches = trip.approaches ?? 0;
  const holdingTracking = trip.holdingTracking ?? false;

  if (
    dayLandings === 0 &&
    nightFullStopLandings === 0 &&
    approaches === 0 &&
    !holdingTracking
  ) {
    return undefined;
  }

  return {
    id: completionActivityId(pilot.activity, trip.id),
    date: trip.date,
    dayLandings,
    nightFullStopLandings,
    approaches,
    holdingProcedures: holdingTracking,
    courseTracking: holdingTracking,
  };
}

function tripWithConfirmedActivity(
  trip: Trip,
  completion: TripCompletionFormValues,
): Trip {
  return {
    ...trip,
    ...(completion.qualifyingDayLanding !== undefined
      ? { qualifyingDayLanding: completion.qualifyingDayLanding }
      : {}),
    ...(completion.qualifyingNightFullStopLanding !== undefined
      ? { qualifyingNightFullStopLanding: completion.qualifyingNightFullStopLanding }
      : {}),
    ...(completion.approaches !== undefined ? { approaches: completion.approaches } : {}),
    ...(completion.holdingTracking !== undefined
      ? { holdingTracking: completion.holdingTracking }
      : {}),
  };
}

/**
 * Completes a planned flight leg in one state transition. The guard in completeTrip makes a
 * repeated completion a no-op, so aircraft totals and derived activity cannot be double-counted.
 */
function completeTripTransaction(
  state: AppState,
  tripId: string,
  completion: TripCompletionFormValues,
): AppState {
  const tripIndex = state.trips.findIndex((trip) => trip.id === tripId);
  if (tripIndex < 0) {
    return state;
  }

  const plannedTrip = state.trips[tripIndex];
  if (!plannedTrip) {
    return state;
  }

  const result = completeTrip(
    tripWithConfirmedActivity(plannedTrip, completion),
    state.aircraft,
    completion,
  );
  if (!result.applied) {
    return state;
  }

  const trips = state.trips.map((trip) => (trip.id === tripId ? result.trip : trip));
  const pilotIndex = state.pilots.findIndex((pilot) => pilot.id === result.trip.picId);
  let pilots = state.pilots;

  if (pilotIndex >= 0) {
    const pilot = state.pilots[pilotIndex];
    if (pilot) {
      const activity = currencyActivityFromCompletedTrip(result.trip, pilot);
      if (activity) {
        pilots = state.pilots.map((candidate, index) =>
          index === pilotIndex
            ? { ...candidate, activity: [...candidate.activity, activity] }
            : candidate,
        );
      }
    }
  }

  return {
    ...state,
    aircraft: result.equipment,
    trips,
    pilots,
  };
}

/** Safely parses an untrusted action before it enters the typed reducer. */
export function parseReducerAction(action: unknown): ReducerAction | undefined {
  const parsed = reducerActionSchema.safeParse(action);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Applies only schema-validated actions. The application provider exposes this reducer through a
 * typed dispatch function, while parseReducerAction is available at untyped boundaries.
 */
export function reducer(state: AppState, action: ReducerAction): AppState {
  switch (action.type) {
    case 'replaceState':
      return action.payload;

    case 'resetToSeed':
      return createSeedState();

    case 'updateEquipment':
      return { ...state, aircraft: action.payload };

    case 'updateSettings':
      return { ...state, settings: action.payload };

    case 'createSquawk': {
      if (action.payload.status !== 'open') {
        return state;
      }

      const squawks = appendWithUniqueId(state.squawks, action.payload);
      return squawks ? { ...state, squawks } : state;
    }

    case 'updateSquawk': {
      const squawks = replaceById(state.squawks, action.payload);
      return squawks ? { ...state, squawks } : state;
    }

    case 'recordDeferral': {
      const target = state.squawks.find((squawk) => squawk.id === action.payload.id);
      if (!target || !canDeferSquawk(target).allowed) {
        return state;
      }

      const squawks = state.squawks.map((squawk) =>
        squawk.id === target.id
          ? {
              ...squawk,
              status: 'deferred' as const,
              ...action.payload.deferral,
            }
          : squawk,
      );
      return { ...state, squawks };
    }

    case 'closeSquawk': {
      const target = state.squawks.find((squawk) => squawk.id === action.payload.id);
      if (!target) {
        return state;
      }

      const squawks = state.squawks.map((squawk) =>
        squawk.id === target.id
          ? {
              ...squawk,
              status: 'closed' as const,
              ...action.payload.closure,
            }
          : squawk,
      );
      return { ...state, squawks };
    }

    case 'createMaintenance': {
      const maintenance = appendWithUniqueId(state.maintenance, action.payload);
      return maintenance ? { ...state, maintenance } : state;
    }

    case 'updateMaintenance': {
      const maintenance = replaceById(state.maintenance, action.payload);
      return maintenance ? { ...state, maintenance } : state;
    }

    case 'completeMaintenance': {
      const target = state.maintenance.find((item) => item.id === action.payload.id);
      if (!target) {
        return state;
      }

      const result = completeMaintenanceEvent(
        target,
        action.payload.completion.completedOn,
        state.aircraft,
      );
      const maintenance = state.maintenance.map((item) =>
        item.id === target.id ? result.event : item,
      );
      return { ...state, maintenance };
    }

    case 'createTrip': {
      if (action.payload.status !== 'planned') {
        return state;
      }

      const trips = appendWithUniqueId(state.trips, action.payload);
      return trips ? { ...state, trips } : state;
    }

    case 'updateTrip': {
      const current = state.trips.find((trip) => trip.id === action.payload.id);
      if (!current || current.status !== 'planned' || action.payload.status !== 'planned') {
        return state;
      }

      const trips = replaceById(state.trips, action.payload);
      return trips ? { ...state, trips } : state;
    }

    case 'completeTrip':
      return completeTripTransaction(state, action.payload.id, action.payload.completion);

    case 'createConsumable': {
      const consumables = appendWithUniqueId(state.consumables, action.payload);
      return consumables ? { ...state, consumables } : state;
    }

    case 'updateConsumable': {
      const consumables = replaceById(state.consumables, action.payload);
      return consumables ? { ...state, consumables } : state;
    }

    case 'createDocument': {
      const documents = appendWithUniqueId(state.documents, action.payload);
      return documents ? { ...state, documents } : state;
    }

    case 'updateDocument': {
      const documents = replaceById(state.documents, action.payload);
      return documents ? { ...state, documents } : state;
    }

    case 'renewDocument': {
      const target = state.documents.find((document) => document.id === action.payload.id);
      if (!target) {
        return state;
      }

      const documents = state.documents.map((document) =>
        document.id === target.id
          ? { ...document, expiresOn: action.payload.renewal.expiresOn }
          : document,
      );
      return { ...state, documents };
    }

    case 'createPilot': {
      const pilots = appendWithUniqueId(state.pilots, action.payload);
      return pilots ? { ...state, pilots } : state;
    }

    case 'updatePilot':
      return replacePilot(state, action.payload);

    case 'updateQualificationProfile': {
      const pilot = state.pilots.find((candidate) => candidate.id === action.payload.id);
      if (!pilot) {
        return state;
      }

      return replacePilot(state, { ...pilot, ...action.payload.profile });
    }

    case 'createTrainingRecord': {
      const pilot = state.pilots.find((candidate) => candidate.id === action.payload.id);
      if (!pilot) {
        return state;
      }

      const training = appendWithUniqueId(pilot.training, action.payload.record);
      return training ? replacePilot(state, { ...pilot, training }) : state;
    }

    case 'updateTrainingRecord': {
      const pilot = state.pilots.find((candidate) => candidate.id === action.payload.id);
      if (!pilot) {
        return state;
      }

      const training = replaceById(pilot.training, action.payload.record);
      return training ? replacePilot(state, { ...pilot, training }) : state;
    }

    case 'logCurrencyActivity': {
      const pilot = state.pilots.find((candidate) => candidate.id === action.payload.id);
      if (!pilot) {
        return state;
      }

      const activity = appendWithUniqueId(pilot.activity, action.payload.activity);
      return activity ? replacePilot(state, { ...pilot, activity }) : state;
    }
  }
}

export const appReducer = reducer;

/** Parses untrusted input before reducing it, leaving state untouched on validation failure. */
export function reduceAction(state: AppState, action: unknown): AppState {
  const parsed = parseReducerAction(action);
  return parsed ? reducer(state, parsed) : state;
}
