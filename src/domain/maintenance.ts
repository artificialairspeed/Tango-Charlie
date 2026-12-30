import {
  addLocalDays,
  addLocalMonths,
  compareLocalDates,
  differenceInLocalDays,
  isLocalDateWithinInclusive,
} from './dates';
import type {
  Equipment,
  LocalDate,
  MaintenanceDueState,
  MaintenanceEvent,
  MaintenanceInterval,
  MaintenanceLimit,
  Settings,
} from './types';

export const MAINTENANCE_DUE_SOON_DAYS = 30;
export const MAINTENANCE_DUE_SOON_HOURS = 50;
export const MAINTENANCE_DUE_SOON_CYCLES = 50;
const AVERAGE_DAYS_PER_MONTH = 30.4375;

export interface MaintenanceDueStatus {
  state: MaintenanceDueState;
  daysLeft?: number | undefined;
  hoursLeft?: number | undefined;
  cyclesLeft?: number | undefined;
  calendarDueDate?: LocalDate | undefined;
  projectedDate?: LocalDate | undefined;
  limitingMetric?: MaintenanceLimit | undefined;
}

export interface MaintenanceCompletionResult {
  event: MaintenanceEvent;
  movedToHistory: boolean;
}

interface MaintenanceMetric {
  metric: MaintenanceLimit;
  remaining: number;
  threshold: number;
}

function earliestDate(candidates: LocalDate[]): LocalDate | undefined {
  return candidates.reduce<LocalDate | undefined>((earliest, candidate) => {
    if (!earliest || compareLocalDates(candidate, earliest) < 0) {
      return candidate;
    }

    return earliest;
  }, undefined);
}

function intervalCalendarDueDate(event: MaintenanceEvent): LocalDate | undefined {
  const months = event.interval?.months;
  if (!event.last || months === undefined) {
    return undefined;
  }

  return addLocalMonths(event.last.date, months);
}

/** Returns the earliest explicitly stored or interval-derived calendar limit. */
export function maintenanceCalendarDueDate(event: MaintenanceEvent): LocalDate | undefined {
  const candidates: LocalDate[] = [];
  if (event.dueDate) {
    candidates.push(event.dueDate);
  }

  const intervalDate = intervalCalendarDueDate(event);
  if (intervalDate) {
    candidates.push(intervalDate);
  }

  return earliestDate(candidates);
}

function remainingForInterval(
  interval: MaintenanceInterval | undefined,
  event: MaintenanceEvent,
  equipment: Equipment,
): Pick<MaintenanceDueStatus, 'hoursLeft' | 'cyclesLeft'> {
  const hoursLeft =
    event.last && interval?.hours !== undefined
      ? event.last.hours + interval.hours - equipment.hours
      : undefined;
  const cyclesLeft =
    event.last && interval?.cycles !== undefined
      ? event.last.cycles + interval.cycles - equipment.cycles
      : undefined;

  return {
    ...(hoursLeft !== undefined ? { hoursLeft } : {}),
    ...(cyclesLeft !== undefined ? { cyclesLeft } : {}),
  };
}

/** Projects an hours- or cycles-based limit using the editable monthly utilization. */
export function projectUsageDueDate(
  onDate: LocalDate,
  remaining: number,
  utilizationPerMonth: number,
): LocalDate | undefined {
  if (!Number.isFinite(remaining) || !Number.isFinite(utilizationPerMonth) || utilizationPerMonth <= 0) {
    return undefined;
  }

  const projectedDays = Math.floor((remaining / utilizationPerMonth) * AVERAGE_DAYS_PER_MONTH);
  return addLocalDays(onDate, projectedDays);
}

/**
 * Projects the earliest date at which a calendar, flight-hour, or cycle limit becomes due.
 */
export function projectMaintenanceDueDate(
  event: MaintenanceEvent,
  equipment: Equipment,
  settings: Settings,
  onDate: LocalDate,
): LocalDate | undefined {
  const candidates: LocalDate[] = [];
  const calendarDate = maintenanceCalendarDueDate(event);
  if (calendarDate) {
    candidates.push(calendarDate);
  }

  const { hoursLeft, cyclesLeft } = remainingForInterval(event.interval, event, equipment);
  if (hoursLeft !== undefined) {
    const projectedHoursDate = projectUsageDueDate(onDate, hoursLeft, settings.hoursPerMonth);
    if (projectedHoursDate) {
      candidates.push(projectedHoursDate);
    }
  }
  if (cyclesLeft !== undefined) {
    const projectedCyclesDate = projectUsageDueDate(onDate, cyclesLeft, settings.cyclesPerMonth);
    if (projectedCyclesDate) {
      candidates.push(projectedCyclesDate);
    }
  }

  return earliestDate(candidates);
}

function stateForMetric(remaining: number, threshold: number): MaintenanceDueState {
  if (remaining < 0) {
    return 'overdue';
  }
  if (remaining <= threshold) {
    return 'dueSoon';
  }
  return 'current';
}

function stateRank(state: MaintenanceDueState): number {
  switch (state) {
    case 'overdue':
      return 0;
    case 'dueSoon':
      return 1;
    case 'current':
      return 2;
  }
}

/**
 * Selects the limit with the highest urgency. The status therefore follows the most urgent
 * remaining days, hours, or cycles rather than whichever limit happens to be rendered first.
 */
function mostUrgentMetric(metrics: MaintenanceMetric[]): MaintenanceMetric | undefined {
  return [...metrics].sort((left, right) => {
    const stateDifference =
      stateRank(stateForMetric(left.remaining, left.threshold)) -
      stateRank(stateForMetric(right.remaining, right.threshold));
    if (stateDifference !== 0) {
      return stateDifference;
    }

    const urgencyDifference = left.remaining / left.threshold - right.remaining / right.threshold;
    if (urgencyDifference !== 0) {
      return urgencyDifference;
    }

    return left.metric.localeCompare(right.metric);
  })[0];
}

export function isMaintenanceActive(event: MaintenanceEvent): boolean {
  return event.recurring || event.completedOn === undefined;
}

export function dueStatus(
  event: MaintenanceEvent,
  equipment: Equipment,
  settings: Settings,
  onDate: LocalDate,
): MaintenanceDueStatus {
  if (!isMaintenanceActive(event)) {
    return { state: 'current' };
  }

  const calendarDueDate = maintenanceCalendarDueDate(event);
  const daysLeft = calendarDueDate ? differenceInLocalDays(onDate, calendarDueDate) : undefined;
  const { hoursLeft, cyclesLeft } = remainingForInterval(event.interval, event, equipment);
  const metrics: MaintenanceMetric[] = [];

  if (daysLeft !== undefined) {
    metrics.push({ metric: 'date', remaining: daysLeft, threshold: MAINTENANCE_DUE_SOON_DAYS });
  }
  if (hoursLeft !== undefined) {
    metrics.push({ metric: 'hours', remaining: hoursLeft, threshold: MAINTENANCE_DUE_SOON_HOURS });
  }
  if (cyclesLeft !== undefined) {
    metrics.push({ metric: 'cycles', remaining: cyclesLeft, threshold: MAINTENANCE_DUE_SOON_CYCLES });
  }

  const limitingMetric = mostUrgentMetric(metrics);
  const projectedDate = projectMaintenanceDueDate(event, equipment, settings, onDate);

  return {
    state: limitingMetric ? stateForMetric(limitingMetric.remaining, limitingMetric.threshold) : 'current',
    ...(daysLeft !== undefined ? { daysLeft } : {}),
    ...(hoursLeft !== undefined ? { hoursLeft } : {}),
    ...(cyclesLeft !== undefined ? { cyclesLeft } : {}),
    ...(calendarDueDate ? { calendarDueDate } : {}),
    ...(projectedDate ? { projectedDate } : {}),
    ...(limitingMetric ? { limitingMetric: limitingMetric.metric } : {}),
  };
}

export const maintenanceDueStatus = dueStatus;

export function isMaintenanceOverdue(
  event: MaintenanceEvent,
  equipment: Equipment,
  settings: Settings,
  onDate: LocalDate,
): boolean {
  return dueStatus(event, equipment, settings, onDate).state === 'overdue';
}

export function hasDowntimeConflict(tripDate: LocalDate, downtime: { start: LocalDate; end: LocalDate }): boolean {
  return isLocalDateWithinInclusive(tripDate, downtime.start, downtime.end);
}

export function eventHasDowntimeConflict(event: MaintenanceEvent, tripDate: LocalDate): boolean {
  return event.scheduled ? hasDowntimeConflict(tripDate, event.scheduled) : false;
}

/**
 * Calculates the next stored maintenance baseline. Moving a one-time event to a history bucket
 * remains a state-layer concern, represented by movedToHistory here without mutating state.
 */
export function completeMaintenanceEvent(
  event: MaintenanceEvent,
  completedOn: LocalDate,
  equipment: Equipment,
): MaintenanceCompletionResult {
  if (!event.recurring) {
    return {
      event: { ...event, completedOn },
      movedToHistory: true,
    };
  }

  return {
    event: {
      ...event,
      last: {
        date: completedOn,
        hours: equipment.hours,
        cycles: equipment.cycles,
      },
      ...(event.interval ? { dueDate: undefined } : {}),
      completedOn,
    },
    movedToHistory: false,
  };
}
