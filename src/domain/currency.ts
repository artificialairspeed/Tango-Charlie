import { addLocalDays, addLocalMonths, compareLocalDates } from './dates';
import type { CurrencyActivity, LocalDate, Pilot } from './types';

export const LANDING_CURRENCY_DAYS = 90;
export const REQUIRED_LANDING_COUNT = 3;
export const INSTRUMENT_CURRENCY_MONTHS = 6;
export const REQUIRED_INSTRUMENT_APPROACHES = 6;

export type AdvisoryCurrencyKey =
  'medical' | 'annual61_58' | 'phenomType61_58' | 'day' | 'night' | 'instrument';

export interface AdvisoryCurrencyStatus {
  valid: boolean;
  through?: LocalDate | undefined;
  /** True only for a status calculated from logged activity. */
  advisory: boolean;
}

export type AdvisoryCurrencyResult = Record<
  AdvisoryCurrencyKey,
  AdvisoryCurrencyStatus
>;

function activitiesWithin(
  activities: readonly CurrencyActivity[],
  start: LocalDate,
  end: LocalDate,
): CurrencyActivity[] {
  return activities
    .filter(
      (activity) =>
        compareLocalDates(activity.date, start) >= 0 &&
        compareLocalDates(activity.date, end) <= 0,
    )
    .sort((left, right) => {
      const dateDifference = compareLocalDates(right.date, left.date);
      return dateDifference !== 0 ? dateDifference : left.id.localeCompare(right.id);
    });
}

/** Returns the date of the activity that supplies the final required quantity. */
function dateAtRequiredQuantity(
  activities: readonly CurrencyActivity[],
  requiredQuantity: number,
  quantity: (activity: CurrencyActivity) => number,
): LocalDate | undefined {
  let accumulated = 0;

  for (const activity of activities) {
    accumulated += quantity(activity);
    if (accumulated >= requiredQuantity) {
      return activity.date;
    }
  }

  return undefined;
}

function latestDateFor(
  activities: readonly CurrencyActivity[],
  predicate: (activity: CurrencyActivity) => boolean,
): LocalDate | undefined {
  return activities.find(predicate)?.date;
}

function earliestDate(dates: readonly LocalDate[]): LocalDate {
  return dates.reduce((earliest, candidate) =>
    compareLocalDates(candidate, earliest) < 0 ? candidate : earliest,
  );
}

function userEnteredValidThrough(
  through: LocalDate | undefined,
  onDate: LocalDate,
): AdvisoryCurrencyStatus {
  return {
    valid: through !== undefined && compareLocalDates(through, onDate) >= 0,
    ...(through !== undefined ? { through } : {}),
    advisory: false,
  };
}

function landingCurrencyStatus(
  activities: readonly CurrencyActivity[],
  landingCount: (activity: CurrencyActivity) => number,
  onDate: LocalDate,
): AdvisoryCurrencyStatus {
  const qualifyingDate = dateAtRequiredQuantity(
    activities,
    REQUIRED_LANDING_COUNT,
    landingCount,
  );

  if (!qualifyingDate) {
    return { valid: false, advisory: true };
  }

  const through = addLocalDays(qualifyingDate, LANDING_CURRENCY_DAYS);
  return {
    valid: compareLocalDates(through, onDate) >= 0,
    through,
    advisory: true,
  };
}

function instrumentCurrencyStatus(
  activities: readonly CurrencyActivity[],
  onDate: LocalDate,
): AdvisoryCurrencyStatus {
  const approachDate = dateAtRequiredQuantity(
    activities,
    REQUIRED_INSTRUMENT_APPROACHES,
    (activity) => activity.approaches,
  );
  const holdingDate = latestDateFor(
    activities,
    (activity) => activity.holdingProcedures,
  );
  const courseTrackingDate = latestDateFor(
    activities,
    (activity) => activity.courseTracking,
  );

  if (!approachDate || !holdingDate || !courseTrackingDate) {
    return { valid: false, advisory: true };
  }

  const through = earliestDate(
    [approachDate, holdingDate, courseTrackingDate].map((date) =>
      addLocalMonths(date, INSTRUMENT_CURRENCY_MONTHS),
    ),
  );

  return {
    valid: compareLocalDates(through, onDate) >= 0,
    through,
    advisory: true,
  };
}

/**
 * Evaluates the user-entered Medical and 61.58 valid-through dates separately from
 * activity-based landing and instrument estimates. Training records intentionally do not affect
 * any result.
 */
export function advisoryCurrency(
  pilot: Pilot,
  onDate: LocalDate,
): AdvisoryCurrencyResult {
  const landingWindowStart = addLocalDays(onDate, -LANDING_CURRENCY_DAYS);
  const instrumentWindowStart = addLocalMonths(onDate, -INSTRUMENT_CURRENCY_MONTHS);
  const landingActivities = activitiesWithin(
    pilot.activity,
    landingWindowStart,
    onDate,
  );
  const instrumentActivities = activitiesWithin(
    pilot.activity,
    instrumentWindowStart,
    onDate,
  );

  return {
    medical: userEnteredValidThrough(pilot.medicalExpiresOn, onDate),
    annual61_58: userEnteredValidThrough(pilot.annual61_58ValidThrough, onDate),
    phenomType61_58: userEnteredValidThrough(pilot.phenomType61_58ValidThrough, onDate),
    day: landingCurrencyStatus(
      landingActivities,
      (activity) => activity.dayLandings,
      onDate,
    ),
    night: landingCurrencyStatus(
      landingActivities,
      (activity) => activity.nightFullStopLandings,
      onDate,
    ),
    instrument: instrumentCurrencyStatus(instrumentActivities, onDate),
  };
}
