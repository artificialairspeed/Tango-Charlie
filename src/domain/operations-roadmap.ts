import {
  addLocalDays,
  addLocalMonths,
  compareLocalDates,
  isLocalDateWithinInclusive,
} from './dates';
import { advisoryCurrency, type AdvisoryCurrencyKey, type AdvisoryCurrencyStatus } from './currency';
import { documentStatus, type DocumentDueStatus } from './documents';
import {
  dueStatus,
  eventHasDowntimeConflict,
  isMaintenanceActive,
  type MaintenanceDueStatus,
} from './maintenance';
import { tripCheck, type TripCheckResult } from './tripCheck';
import type { AppState, LocalDate, Pilot, Trip } from './types';

export type RoadmapItemType = 'trips' | 'maintenance' | 'documents' | 'pilotValidity';
export type RoadmapWindowPreset = '30d' | '90d' | '6m' | '18m';
export type RoadmapEntryKind = 'bar' | 'milestone';
export type RoadmapStatus =
  | 'clear'
  | 'caution'
  | 'notReady'
  | 'current'
  | 'dueSoon'
  | 'overdue'
  | 'informational';

export interface RoadmapWindow {
  preset: RoadmapWindowPreset;
  start: LocalDate;
  end: LocalDate;
}

export interface RoadmapFilter {
  itemTypes: readonly RoadmapItemType[];
  pilotId?: string | undefined;
}

export interface OperationsRoadmapEntry {
  id: string;
  sourceId: string;
  itemType: RoadmapItemType;
  kind: RoadmapEntryKind;
  start: LocalDate;
  end: LocalDate;
  title: string;
  description: string;
  status: RoadmapStatus;
  pilotId?: string | undefined;
  conflictSourceIds: readonly string[];
}

export const ROADMAP_ITEM_TYPES = [
  'trips',
  'maintenance',
  'documents',
  'pilotValidity',
] as const satisfies readonly RoadmapItemType[];

export const ROADMAP_WINDOW_PRESETS = ['30d', '90d', '6m', '18m'] as const satisfies readonly RoadmapWindowPreset[];

const PILOT_VALIDITY_LABELS: Record<AdvisoryCurrencyKey, string> = {
  medical: 'Medical',
  annual61_58: 'Annual 14 CFR 61.58 proficiency check',
  phenomType61_58: 'Phenom type 14 CFR 61.58 proficiency check',
  day: 'Day landing currency',
  night: 'Night landing currency',
  instrument: 'Instrument currency',
};

const ITEM_TYPE_ORDER: Record<RoadmapItemType, number> = {
  trips: 0,
  maintenance: 1,
  documents: 2,
  pilotValidity: 3,
};

function roadmapStatusLabel(status: RoadmapStatus): string {
  switch (status) {
    case 'notReady':
      return 'Not ready';
    case 'dueSoon':
      return 'Due soon';
    case 'clear':
      return 'Clear';
    case 'caution':
      return 'Caution';
    case 'current':
      return 'Current';
    case 'overdue':
      return 'Overdue';
    case 'informational':
      return 'Informational';
  }
}

function documentRoadmapStatus(status: DocumentDueStatus): RoadmapStatus {
  switch (status.state) {
    case 'compliant':
      return 'current';
    case 'attention':
      return 'dueSoon';
    case 'overdue':
      return 'overdue';
  }
}

function pilotRoadmapStatus(
  status: AdvisoryCurrencyStatus,
  today: LocalDate,
): RoadmapStatus {
  if (status.valid) {
    return 'current';
  }

  return status.through && compareLocalDates(status.through, today) < 0
    ? 'overdue'
    : 'caution';
}

function laterDate(left: LocalDate, right: LocalDate): LocalDate {
  return compareLocalDates(left, right) >= 0 ? left : right;
}

function earlierDate(left: LocalDate, right: LocalDate): LocalDate {
  return compareLocalDates(left, right) <= 0 ? left : right;
}

function rangesOverlap(
  firstStart: LocalDate,
  firstEnd: LocalDate,
  secondStart: LocalDate,
  secondEnd: LocalDate,
): boolean {
  return (
    compareLocalDates(firstStart, secondEnd) <= 0 &&
    compareLocalDates(firstEnd, secondStart) >= 0
  );
}

function assertValidWindow(window: RoadmapWindow): void {
  if (compareLocalDates(window.start, window.end) > 0) {
    throw new RangeError('A roadmap window must end on or after its start date.');
  }
}

function routeLabel(trip: Trip): string {
  return `${trip.from}–${trip.to}`;
}

function tripDescription(
  trip: Trip,
  pilot: Pilot | undefined,
  check: TripCheckResult,
): string {
  const pic = pilot ? pilot.name : `Unavailable (${trip.picId})`;
  const status = roadmapStatusLabel(check.result);
  const reasons = check.reasons.length > 0 ? ` ${check.reasons.join(' ')}` : '';

  return `${trip.date} · PIC: ${pic} · Trip_Check: ${status}.${reasons}`;
}

function maintenanceDueDescription(
  due: MaintenanceDueStatus,
  projectedDate: LocalDate,
): string {
  return `Projected due date: ${projectedDate} · Due status: ${roadmapStatusLabel(due.state)}.`;
}

function documentDescription(
  requiredForFlight: boolean,
  expiresOn: LocalDate,
  status: RoadmapStatus,
): string {
  return `${requiredForFlight ? 'Required for flight' : 'Not required for flight'} · Expires ${expiresOn} · ${roadmapStatusLabel(status)}.`;
}

function pilotValidityDescription(
  status: AdvisoryCurrencyStatus,
  through: LocalDate,
  roadmapStatus: RoadmapStatus,
): string {
  const source = status.advisory ? 'Advisory estimate' : 'User-entered validity';
  return `${source} · Valid through ${through} · ${roadmapStatusLabel(roadmapStatus)}.`;
}

function addConflict(
  conflicts: Map<string, Set<string>>,
  sourceId: string,
  conflictSourceId: string,
): void {
  const sourceConflicts = conflicts.get(sourceId) ?? new Set<string>();
  sourceConflicts.add(conflictSourceId);
  conflicts.set(sourceId, sourceConflicts);
}

function conflictSourceIdsFor(
  conflicts: ReadonlyMap<string, ReadonlySet<string>>,
  sourceId: string,
): readonly string[] {
  return [...(conflicts.get(sourceId) ?? [])].sort((left, right) => left.localeCompare(right));
}

function compareEntries(left: OperationsRoadmapEntry, right: OperationsRoadmapEntry): number {
  const startDifference = compareLocalDates(left.start, right.start);
  if (startDifference !== 0) {
    return startDifference;
  }

  const endDifference = compareLocalDates(left.end, right.end);
  if (endDifference !== 0) {
    return endDifference;
  }

  const typeDifference = ITEM_TYPE_ORDER[left.itemType] - ITEM_TYPE_ORDER[right.itemType];
  if (typeDifference !== 0) {
    return typeDifference;
  }

  return left.id.localeCompare(right.id);
}

/** Returns the inclusive window for a roadmap preset anchored at the supplied local date. */
export function createRoadmapWindow(
  preset: RoadmapWindowPreset,
  today: LocalDate,
): RoadmapWindow {
  const end = (() => {
    switch (preset) {
      case '30d':
        return addLocalDays(today, 29);
      case '90d':
        return addLocalDays(today, 89);
      case '6m':
        return addLocalMonths(today, 6);
      case '18m':
        return addLocalMonths(today, 18);
    }
  })();

  return { preset, start: today, end };
}

/**
 * Builds presentation-neutral entries from current state without changing any persisted record.
 * Every returned date lies in the inclusive selected window; maintenance bars are clipped only in
 * this derived view.
 */
export function buildOperationsRoadmap(
  state: AppState,
  today: LocalDate,
  window: RoadmapWindow,
): readonly OperationsRoadmapEntry[] {
  assertValidWindow(window);

  const plannedTrips = state.trips.filter(
    (trip) => trip.status === 'planned' && isLocalDateWithinInclusive(trip.date, window.start, window.end),
  );
  const activeMaintenance = state.maintenance.filter(isMaintenanceActive);
  const scheduledMaintenance = activeMaintenance.filter(
    (item) =>
      item.scheduled !== undefined &&
      rangesOverlap(item.scheduled.start, item.scheduled.end, window.start, window.end),
  );

  const tripConflicts = new Map<string, Set<string>>();
  const maintenanceConflicts = new Map<string, Set<string>>();
  for (const trip of plannedTrips) {
    for (const item of scheduledMaintenance) {
      if (eventHasDowntimeConflict(item, trip.date)) {
        addConflict(tripConflicts, trip.id, item.id);
        addConflict(maintenanceConflicts, item.id, trip.id);
      }
    }
  }

  const entries: OperationsRoadmapEntry[] = [];

  for (const trip of plannedTrips) {
    const check = tripCheck(state, trip.id, today);
    const pilot = state.pilots.find((candidate) => candidate.id === trip.picId);

    entries.push({
      id: `trip-${trip.id}`,
      sourceId: trip.id,
      itemType: 'trips',
      kind: 'bar',
      start: trip.date,
      end: trip.date,
      title: routeLabel(trip),
      description: tripDescription(trip, pilot, check),
      status: check.result,
      pilotId: trip.picId,
      conflictSourceIds: conflictSourceIdsFor(tripConflicts, trip.id),
    });
  }

  for (const item of scheduledMaintenance) {
    const scheduled = item.scheduled;
    if (!scheduled) {
      continue;
    }

    const conflicts = conflictSourceIdsFor(maintenanceConflicts, item.id);
    entries.push({
      id: `maintenance-downtime-${item.id}`,
      sourceId: item.id,
      itemType: 'maintenance',
      kind: 'bar',
      start: laterDate(scheduled.start, window.start),
      end: earlierDate(scheduled.end, window.end),
      title: item.title,
      description: `Scheduled downtime · Facility: ${scheduled.facility}.`,
      status: conflicts.length > 0 ? 'caution' : 'informational',
      conflictSourceIds: conflicts,
    });
  }

  for (const item of activeMaintenance) {
    const due = dueStatus(item, state.aircraft, state.settings, today);
    const projectedDate = due.projectedDate;
    if (!projectedDate || !isLocalDateWithinInclusive(projectedDate, window.start, window.end)) {
      continue;
    }

    entries.push({
      id: `maintenance-due-${item.id}`,
      sourceId: item.id,
      itemType: 'maintenance',
      kind: 'milestone',
      start: projectedDate,
      end: projectedDate,
      title: `${item.title} due`,
      description: maintenanceDueDescription(due, projectedDate),
      status: due.state,
      conflictSourceIds: [],
    });
  }

  for (const document of state.documents) {
    const expiresOn = document.expiresOn;
    if (!expiresOn || !isLocalDateWithinInclusive(expiresOn, window.start, window.end)) {
      continue;
    }

    const sourceStatus = documentStatus(document, today);
    const status = documentRoadmapStatus(sourceStatus);
    entries.push({
      id: `document-${document.id}`,
      sourceId: document.id,
      itemType: 'documents',
      kind: 'milestone',
      start: expiresOn,
      end: expiresOn,
      title: `${document.name} expires`,
      description: documentDescription(document.requiredForFlight, expiresOn, status),
      status,
      conflictSourceIds: [],
    });
  }

  for (const pilot of state.pilots) {
    const currency = advisoryCurrency(pilot, today);
    for (const key of Object.keys(currency) as AdvisoryCurrencyKey[]) {
      const sourceStatus = currency[key];
      const through = sourceStatus.through;
      if (!through || !isLocalDateWithinInclusive(through, window.start, window.end)) {
        continue;
      }

      const status = pilotRoadmapStatus(sourceStatus, today);
      entries.push({
        id: `pilot-validity-${pilot.id}-${key}`,
        sourceId: pilot.id,
        itemType: 'pilotValidity',
        kind: 'milestone',
        start: through,
        end: through,
        title: `${pilot.name} · ${PILOT_VALIDITY_LABELS[key]}`,
        description: pilotValidityDescription(sourceStatus, through, status),
        status,
        pilotId: pilot.id,
        conflictSourceIds: [],
      });
    }
  }

  return entries.sort(compareEntries);
}

/**
 * Applies item-type and optional pilot filters as an intersection. A pilot filter retains only
 * that pilot's planned Trips and validity milestones because maintenance and Documents have no
 * pilot association.
 */
export function filterOperationsRoadmap(
  entries: readonly OperationsRoadmapEntry[],
  filter: RoadmapFilter,
): readonly OperationsRoadmapEntry[] {
  const selectedItemTypes = new Set<RoadmapItemType>(filter.itemTypes);

  return entries.filter(
    (entry) =>
      selectedItemTypes.has(entry.itemType) &&
      (filter.pilotId === undefined || entry.pilotId === filter.pilotId),
  );
}
