import { compareLocalDates } from './dates';
import type { LocalDate, Squawk, SquawkBlockingState } from './types';

export interface SquawkBlockingAssessment {
  state: SquawkBlockingState;
  blocking: boolean;
  expiredDeferral: boolean;
  reasons: string[];
}

export interface DeferralEligibility {
  allowed: boolean;
  reason?: string | undefined;
}

export function isActiveSquawk(squawk: Squawk): boolean {
  return squawk.status === 'open' || squawk.status === 'deferred';
}

export function isGroundingSquawk(squawk: Squawk): boolean {
  return squawk.grounding || squawk.severity === 'grounding';
}

export function isExpiredDeferral(squawk: Squawk, onDate: LocalDate): boolean {
  return (
    squawk.status === 'deferred' &&
    squawk.deadline !== undefined &&
    compareLocalDates(squawk.deadline, onDate) < 0
  );
}

export function canDeferSquawk(squawk: Squawk): DeferralEligibility {
  if (isGroundingSquawk(squawk)) {
    return {
      allowed: false,
      reason: 'A grounding Squawk cannot be deferred.',
    };
  }

  if (squawk.status === 'closed') {
    return {
      allowed: false,
      reason: 'A closed Squawk cannot be deferred.',
    };
  }

  return { allowed: true };
}

/**
 * Derives a blocking result from the persisted operational fields. A grounding condition,
 * expired Deferral, or an unairworthy required item with no documented Deferral blocks readiness.
 * Other open and deferred Squawks remain caution items.
 */
export function squawkBlockingState(squawk: Squawk, onDate: LocalDate): SquawkBlockingAssessment {
  if (!isActiveSquawk(squawk)) {
    return {
      state: 'clear',
      blocking: false,
      expiredDeferral: false,
      reasons: [],
    };
  }

  const expiredDeferral = isExpiredDeferral(squawk, onDate);
  const grounding = isGroundingSquawk(squawk);
  const hasDeferralReason = Boolean(squawk.deferralReason?.trim());
  const unairworthyRequiredItem = !squawk.airworthy && squawk.required;
  const undocumentedRequiredDeferral =
    squawk.status === 'deferred' && squawk.required && !hasDeferralReason;
  const reasons: string[] = [];

  if (grounding) {
    reasons.push('Grounding severity is recorded.');
  }
  if (expiredDeferral) {
    reasons.push('The user-entered repair deadline has passed.');
  }
  if (unairworthyRequiredItem && (squawk.status === 'open' || !hasDeferralReason)) {
    reasons.push('A required item is recorded as not airworthy without a documented Deferral.');
  }
  if (undocumentedRequiredDeferral) {
    reasons.push('A required deferred item has no documented Deferral reason.');
  }

  const blocking = reasons.length > 0;
  if (blocking) {
    return {
      state: 'grounded',
      blocking: true,
      expiredDeferral,
      reasons,
    };
  }

  return {
    state: 'caution',
    blocking: false,
    expiredDeferral: false,
    reasons: ['Open or deferred Squawk needs review.'],
  };
}

export const deriveSquawkBlockingState = squawkBlockingState;
