import { APPROVED_AIRCRAFT_IDENTITY, createSeedState } from '@/data/seed';
import { appStateSchema } from '@/domain/schemas';
import type { AppState } from '@/domain/types';

export const APP_STATE_STORAGE_KEY = 'tango-charlie-flight-ops:app-state:v2';
export const UNREADABLE_APP_STATE_BACKUP_KEY = `${APP_STATE_STORAGE_KEY}:unreadable-backup`;

export const UNREADABLE_DATA_RECOVERY_NOTICE =
  'Saved data could not be read. Seed data was loaded, and the unreadable saved value was preserved as a backup.';
export const UNREADABLE_DATA_BACKUP_FAILURE_NOTICE =
  'Saved data could not be read. Seed data was loaded, but the unreadable saved value could not be backed up.';
export const STORAGE_READ_FAILURE_NOTICE =
  'Saved data could not be accessed. Seed data was loaded for this session.';
export const STORAGE_SAVE_FAILURE_NOTICE =
  'Changes are available for this session but could not be saved in browser storage.';
export const INVALID_STATE_SAVE_NOTICE =
  'The current data did not pass validation and was not saved in browser storage.';

const KNOWN_DEFECTIVE_AIRCRAFT_IDENTITY = {
  tail: 'N300TC',
  faaModel: 'TC-300',
  serial: 'TC300-042',
  manufacturerYear: 2022,
  engineModel: 'TCF-540',
} as const;

const CANCELLED_UPCOMING_TRIP_IDS = new Set([
  'trip-planned-ktcl-kmra',
  'trip-planned-kmra-ktcl',
]);

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type LoadAppStateResult =
  | { state: AppState; source: 'storage' }
  | { state: AppState; source: 'seed'; recoveryNotice?: string | undefined };

export type SaveAppStateResult =
  | { saved: true }
  | {
      saved: false;
      reason: 'invalidState' | 'storageUnavailable' | 'storageWriteFailed';
      notice: string;
    };

/** Returns local storage only when it can be safely accessed in the current browser context. */
export function getBrowserStorage(): StorageAdapter | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }

  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Replaces only the exact five-field identity from the defective seed. All operational values
 * and every non-aircraft record remain untouched so the migration is safe to apply repeatedly.
 */
function migrateKnownDefectiveAircraftProfile(state: AppState): AppState {
  const { aircraft } = state;

  if (
    aircraft.tail !== KNOWN_DEFECTIVE_AIRCRAFT_IDENTITY.tail ||
    aircraft.faaModel !== KNOWN_DEFECTIVE_AIRCRAFT_IDENTITY.faaModel ||
    aircraft.serial !== KNOWN_DEFECTIVE_AIRCRAFT_IDENTITY.serial ||
    aircraft.manufacturerYear !== KNOWN_DEFECTIVE_AIRCRAFT_IDENTITY.manufacturerYear ||
    aircraft.engineModel !== KNOWN_DEFECTIVE_AIRCRAFT_IDENTITY.engineModel
  ) {
    return state;
  }

  return {
    ...state,
    aircraft: {
      ...aircraft,
      ...APPROVED_AIRCRAFT_IDENTITY,
    },
  };
}

/** Removes the canceled seed itinerary while preserving every other saved record. */
function migrateCancelledUpcomingTrip(state: AppState): AppState {
  const trips = state.trips.filter((trip) => !CANCELLED_UPCOMING_TRIP_IDS.has(trip.id));

  if (trips.length === state.trips.length) {
    return state;
  }

  return { ...state, trips };
}

function recoverFromUnreadableValue(
  storage: StorageAdapter,
  value: string,
): LoadAppStateResult {
  let backupSucceeded = false;

  try {
    storage.setItem(UNREADABLE_APP_STATE_BACKUP_KEY, value);
    backupSucceeded = true;
  } catch {
    // The original value remains untouched when the backup location is unavailable.
  }

  return {
    state: createSeedState(),
    source: 'seed',
    recoveryNotice: backupSucceeded
      ? UNREADABLE_DATA_RECOVERY_NOTICE
      : UNREADABLE_DATA_BACKUP_FAILURE_NOTICE,
  };
}

/**
 * Hydrates only a Zod-validated AppState. Invalid JSON, invalid shape, and version mismatches
 * retain their original serialized value under the backup key before seed data is returned.
 */
export function loadAppState(
  storage: StorageAdapter | undefined = getBrowserStorage(),
): LoadAppStateResult {
  if (!storage) {
    return { state: createSeedState(), source: 'seed' };
  }

  let storedValue: string | null;
  try {
    storedValue = storage.getItem(APP_STATE_STORAGE_KEY);
  } catch {
    return {
      state: createSeedState(),
      source: 'seed',
      recoveryNotice: STORAGE_READ_FAILURE_NOTICE,
    };
  }

  if (storedValue === null) {
    return { state: createSeedState(), source: 'seed' };
  }

  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(storedValue);
  } catch {
    return recoverFromUnreadableValue(storage, storedValue);
  }

  const parsedState = appStateSchema.safeParse(parsedValue);
  if (!parsedState.success) {
    return recoverFromUnreadableValue(storage, storedValue);
  }

  return {
    state: migrateCancelledUpcomingTrip(
      migrateKnownDefectiveAircraftProfile(parsedState.data),
    ),
    source: 'storage',
  };
}

/** Validates state before serializing it, leaving an in-memory session usable after failures. */
export function saveAppState(
  state: AppState,
  storage: StorageAdapter | undefined = getBrowserStorage(),
): SaveAppStateResult {
  const parsedState = appStateSchema.safeParse(state);
  if (!parsedState.success) {
    return {
      saved: false,
      reason: 'invalidState',
      notice: INVALID_STATE_SAVE_NOTICE,
    };
  }

  if (!storage) {
    return {
      saved: false,
      reason: 'storageUnavailable',
      notice: STORAGE_SAVE_FAILURE_NOTICE,
    };
  }

  try {
    storage.setItem(APP_STATE_STORAGE_KEY, JSON.stringify(parsedState.data));
    return { saved: true };
  } catch {
    return {
      saved: false,
      reason: 'storageWriteFailed',
      notice: STORAGE_SAVE_FAILURE_NOTICE,
    };
  }
}
