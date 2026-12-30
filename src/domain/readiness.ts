import { addLocalMonths, compareLocalDates, isLocalDateWithinInclusive } from './dates';
import { documentStatus } from './documents';
import { dueStatus, isMaintenanceActive } from './maintenance';
import { squawkBlockingState } from './squawks';
import type {
  AppState,
  DocumentDueState,
  LocalDate,
  MaintenanceDueState,
  ReadinessStatus,
} from './types';

export type ReadinessReasonKind = 'squawk' | 'maintenance' | 'document' | 'consumable';

export interface ReadinessReason {
  kind: ReadinessReasonKind;
  id: string;
  label: string;
}

export interface ReadinessAssessment {
  status: ReadinessStatus;
  reasons: ReadinessReason[];
}

export type ReadinessTimelineEntryKind =
  'maintenance' | 'document' | 'downtime' | 'trip';

export interface ReadinessTimelineEntry {
  kind: ReadinessTimelineEntryKind;
  id: string;
  date: LocalDate;
  title: string;
  endDate?: LocalDate | undefined;
  dueState?: MaintenanceDueState | DocumentDueState | undefined;
}

export interface ReadinessHorizon {
  startDate: LocalDate;
  endDate: LocalDate;
  entries: ReadinessTimelineEntry[];
}

function sortReasons(reasons: ReadinessReason[]): ReadinessReason[] {
  return [...reasons].sort((left, right) => {
    const kindDifference = left.kind.localeCompare(right.kind);
    return kindDifference !== 0 ? kindDifference : left.id.localeCompare(right.id);
  });
}

function sortTimeline(entries: ReadinessTimelineEntry[]): ReadinessTimelineEntry[] {
  return [...entries].sort((left, right) => {
    const dateDifference = compareLocalDates(left.date, right.date);
    if (dateDifference !== 0) {
      return dateDifference;
    }

    const kindDifference = left.kind.localeCompare(right.kind);
    return kindDifference !== 0 ? kindDifference : left.id.localeCompare(right.id);
  });
}

/**
 * Derives aircraft readiness only. Pilot currency remains intentionally outside aircraft readiness
 * and is evaluated by the separate crew and Trip-check domain task.
 */
export function deriveReadiness(
  state: AppState,
  onDate: LocalDate,
): ReadinessAssessment {
  const groundingReasons: ReadinessReason[] = [];
  const cautionReasons: ReadinessReason[] = [];

  for (const squawk of state.squawks) {
    const assessment = squawkBlockingState(squawk, onDate);
    if (assessment.state === 'grounded') {
      groundingReasons.push({
        kind: 'squawk',
        id: squawk.id,
        label: `${squawk.title}: ${assessment.reasons.join(' ')}`,
      });
    } else if (assessment.state === 'caution') {
      cautionReasons.push({
        kind: 'squawk',
        id: squawk.id,
        label: `${squawk.title}: ${assessment.reasons.join(' ')}`,
      });
    }
  }

  for (const event of state.maintenance) {
    if (!isMaintenanceActive(event)) {
      continue;
    }

    const status = dueStatus(event, state.aircraft, state.settings, onDate);
    if (status.state === 'overdue') {
      groundingReasons.push({
        kind: 'maintenance',
        id: event.id,
        label: `${event.title} is overdue.`,
      });
    } else if (status.state === 'dueSoon') {
      cautionReasons.push({
        kind: 'maintenance',
        id: event.id,
        label: `${event.title} is due soon.`,
      });
    }
  }

  for (const document of state.documents) {
    const status = documentStatus(document, onDate);
    if (status.state === 'overdue' && document.requiredForFlight) {
      groundingReasons.push({
        kind: 'document',
        id: document.id,
        label: `${document.name} is overdue and required for flight.`,
      });
    } else if (status.state === 'attention' || status.state === 'overdue') {
      cautionReasons.push({
        kind: 'document',
        id: document.id,
        label:
          status.state === 'attention'
            ? `${document.name} needs attention.`
            : `${document.name} is overdue.`,
      });
    }
  }

  for (const consumable of state.consumables) {
    if (consumable.quantity < consumable.minimum) {
      cautionReasons.push({
        kind: 'consumable',
        id: consumable.id,
        label: `${consumable.name} is below its minimum quantity.`,
      });
    }
  }

  if (groundingReasons.length > 0) {
    return { status: 'grounded', reasons: sortReasons(groundingReasons) };
  }
  if (cautionReasons.length > 0) {
    return { status: 'caution', reasons: sortReasons(cautionReasons) };
  }
  return { status: 'ready', reasons: [] };
}

export const readinessStatus = deriveReadiness;

/** Builds the 18-calendar-month planning horizon used by the maintenance timeline. */
export function deriveEighteenMonthReadiness(
  state: AppState,
  startDate: LocalDate,
): ReadinessHorizon {
  const endDate = addLocalMonths(startDate, 18);
  const entries: ReadinessTimelineEntry[] = [];

  for (const event of state.maintenance) {
    if (!isMaintenanceActive(event)) {
      continue;
    }

    const status = dueStatus(event, state.aircraft, state.settings, startDate);
    if (
      status.projectedDate &&
      isLocalDateWithinInclusive(status.projectedDate, startDate, endDate)
    ) {
      entries.push({
        kind: 'maintenance',
        id: event.id,
        date: status.projectedDate,
        title: event.title,
        dueState: status.state,
      });
    }

    if (
      event.scheduled &&
      compareLocalDates(event.scheduled.end, startDate) >= 0 &&
      compareLocalDates(event.scheduled.start, endDate) <= 0
    ) {
      entries.push({
        kind: 'downtime',
        id: event.id,
        date:
          compareLocalDates(event.scheduled.start, startDate) < 0
            ? startDate
            : event.scheduled.start,
        endDate: event.scheduled.end,
        title: `${event.title} downtime at ${event.scheduled.facility}`,
      });
    }
  }

  for (const document of state.documents) {
    if (
      !document.expiresOn ||
      !isLocalDateWithinInclusive(document.expiresOn, startDate, endDate)
    ) {
      continue;
    }

    entries.push({
      kind: 'document',
      id: document.id,
      date: document.expiresOn,
      title: document.name,
      dueState: documentStatus(document, document.expiresOn).state,
    });
  }

  for (const trip of state.trips) {
    if (
      trip.status !== 'planned' ||
      !isLocalDateWithinInclusive(trip.date, startDate, endDate)
    ) {
      continue;
    }

    entries.push({
      kind: 'trip',
      id: trip.id,
      date: trip.date,
      title: `${trip.from}–${trip.to}`,
    });
  }

  return {
    startDate,
    endDate,
    entries: sortTimeline(entries),
  };
}

export const deriveReadinessTimeline = deriveEighteenMonthReadiness;
