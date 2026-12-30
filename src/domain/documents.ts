import { differenceInLocalDays } from './dates';
import type { Document, DocumentDueState, LocalDate } from './types';

/** Default warning period for a new document. Each record controls its own alert threshold. */
export const DOCUMENT_ATTENTION_DAYS = 30;

export interface DocumentDueStatus {
  state: DocumentDueState;
  daysRemaining?: number | undefined;
}

export function documentDaysRemaining(document: Document, onDate: LocalDate): number | undefined {
  return document.expiresOn ? differenceInLocalDays(onDate, document.expiresOn) : undefined;
}

/**
 * No expiry date is current. Otherwise, a document is current above its user-entered warning
 * period, expiring from zero through that period, and expired below zero days.
 */
export function documentStatus(document: Document, onDate: LocalDate): DocumentDueStatus {
  const daysRemaining = documentDaysRemaining(document, onDate);
  if (daysRemaining === undefined || daysRemaining > document.warningDays) {
    return {
      state: 'compliant',
      ...(daysRemaining !== undefined ? { daysRemaining } : {}),
    };
  }

  if (daysRemaining >= 0) {
    return { state: 'attention', daysRemaining };
  }

  return { state: 'overdue', daysRemaining };
}

export function isDocumentOverdue(document: Document, onDate: LocalDate): boolean {
  return documentStatus(document, onDate).state === 'overdue';
}

export function isRequiredDocumentOverdue(document: Document, onDate: LocalDate): boolean {
  return document.requiredForFlight && isDocumentOverdue(document, onDate);
}

/** Design-document terminology for UI copy that still uses current/expiring/expired. */
export function documentTrackerLabel(
  document: Document,
  onDate: LocalDate,
): 'current' | 'expiring' | 'expired' {
  switch (documentStatus(document, onDate).state) {
    case 'compliant':
      return 'current';
    case 'attention':
      return 'expiring';
    case 'overdue':
      return 'expired';
  }
}
