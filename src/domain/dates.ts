import type { LocalDate, LocalTime } from './types';

const CALENDAR_DAY_MS = 24 * 60 * 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;
const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_TIME_PATTERN = /^(\d{2}):(\d{2})$/;

export interface LocalDateParts {
  year: number;
  month: number;
  day: number;
}

export interface LocalDateTime {
  date: LocalDate;
  time: LocalTime;
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInLocalMonth(year: number, month: number): number {
  if (month < 1 || month > 12 || !Number.isInteger(month)) {
    throw new RangeError(`Month must be an integer from 1 through 12; received ${month}.`);
  }

  const monthLengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return monthLengths[month - 1] ?? 0;
}

export function parseLocalDate(value: string): LocalDateParts | undefined {
  const match = LOCAL_DATE_PATTERN.exec(value);
  if (!match) {
    return undefined;
  }

  const [, yearText, monthText, dayText] = match;
  if (!yearText || !monthText || !dayText) {
    return undefined;
  }

  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);

  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > daysInLocalMonth(year, month)) {
    return undefined;
  }

  return { year, month, day };
}

export function isLocalDate(value: string): value is LocalDate {
  return parseLocalDate(value) !== undefined;
}

export function assertLocalDate(value: string): asserts value is LocalDate {
  if (!isLocalDate(value)) {
    throw new RangeError(`Expected a valid local date in YYYY-MM-DD format; received ${value}.`);
  }
}

export function formatLocalDate(parts: LocalDateParts): LocalDate {
  if (
    parts.year < 1000 ||
    !Number.isInteger(parts.year) ||
    !Number.isInteger(parts.month) ||
    !Number.isInteger(parts.day) ||
    parts.month < 1 ||
    parts.month > 12 ||
    parts.day < 1 ||
    parts.day > daysInLocalMonth(parts.year, parts.month)
  ) {
    throw new RangeError('Cannot format invalid local date parts.');
  }

  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(
    parts.day,
  ).padStart(2, '0')}`;
}

/** Converts a Date to its calendar date in the machine's local time zone. */
export function localDateFromDate(value: Date): LocalDate {
  return formatLocalDate({
    year: value.getFullYear(),
    month: value.getMonth() + 1,
    day: value.getDate(),
  });
}

/**
 * Uses UTC only as a stable ordinal representation of a local calendar day.
 * It never parses a YYYY-MM-DD value as an instant in time.
 */
export function localDateToOrdinal(value: LocalDate): number {
  const parts = parseLocalDate(value);
  if (!parts) {
    throw new RangeError(`Expected a valid local date; received ${value}.`);
  }

  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / CALENDAR_DAY_MS);
}

function ordinalToLocalDate(ordinal: number): LocalDate {
  if (!Number.isInteger(ordinal)) {
    throw new RangeError(`Expected a whole local-day ordinal; received ${ordinal}.`);
  }

  const value = new Date(ordinal * CALENDAR_DAY_MS);
  return formatLocalDate({
    year: value.getUTCFullYear(),
    month: value.getUTCMonth() + 1,
    day: value.getUTCDate(),
  });
}

export function compareLocalDates(left: LocalDate, right: LocalDate): number {
  return localDateToOrdinal(left) - localDateToOrdinal(right);
}

/** Returns end minus start in whole local calendar days. */
export function differenceInLocalDays(start: LocalDate, end: LocalDate): number {
  return localDateToOrdinal(end) - localDateToOrdinal(start);
}

export function addLocalDays(value: LocalDate, days: number): LocalDate {
  if (!Number.isInteger(days)) {
    throw new RangeError(`Days must be a whole number; received ${days}.`);
  }

  return ordinalToLocalDate(localDateToOrdinal(value) + days);
}

export function addLocalMonths(value: LocalDate, months: number): LocalDate {
  if (!Number.isInteger(months)) {
    throw new RangeError(`Months must be a whole number; received ${months}.`);
  }

  const parts = parseLocalDate(value);
  if (!parts) {
    throw new RangeError(`Expected a valid local date; received ${value}.`);
  }

  const zeroBasedMonth = parts.month - 1 + months;
  const year = parts.year + Math.floor(zeroBasedMonth / 12);
  const month = ((zeroBasedMonth % 12) + 12) % 12 + 1;

  return formatLocalDate({
    year,
    month,
    day: Math.min(parts.day, daysInLocalMonth(year, month)),
  });
}

export function isLocalDateWithinInclusive(
  value: LocalDate,
  start: LocalDate,
  end: LocalDate,
): boolean {
  if (compareLocalDates(start, end) > 0) {
    throw new RangeError('A date range must end on or after its start date.');
  }

  return compareLocalDates(value, start) >= 0 && compareLocalDates(value, end) <= 0;
}

export function isLocalTime(value: string): value is LocalTime {
  const match = LOCAL_TIME_PATTERN.exec(value);
  if (!match) {
    return false;
  }

  const [, hoursText, minutesText] = match;
  if (!hoursText || !minutesText) {
    return false;
  }

  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  return hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60;
}

export function localTimeToMinutes(value: LocalTime): number {
  if (!isLocalTime(value)) {
    throw new RangeError(`Expected a valid local time in HH:mm format; received ${value}.`);
  }

  const [hoursText = '', minutesText = ''] = value.split(':');
  return Number(hoursText) * 60 + Number(minutesText);
}

export function localDateTimeToMinutes(value: LocalDateTime): number {
  return localDateToOrdinal(value.date) * MINUTES_PER_DAY + localTimeToMinutes(value.time);
}

/** Returns end minus start in whole local minutes, without time-zone conversion. */
export function differenceInLocalMinutes(start: LocalDateTime, end: LocalDateTime): number {
  return localDateTimeToMinutes(end) - localDateTimeToMinutes(start);
}
