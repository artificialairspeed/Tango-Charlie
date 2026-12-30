import { parseLocalDate } from '@/domain/dates';
import type {
  OperationsRoadmapEntry,
  RoadmapItemType,
} from '@/domain/operations-roadmap';
import type { LocalDate } from '@/domain/types';

const longDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

const monthDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

const ROADMAP_ITEM_TYPE_LABELS: Record<RoadmapItemType, string> = {
  trips: 'Trips',
  maintenance: 'Maintenance',
  documents: 'Documents',
  pilotValidity: 'Pilot validity',
};

function dateForFormatting(value: LocalDate): Date | undefined {
  const parts = parseLocalDate(value);
  if (!parts) {
    return undefined;
  }

  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}

/** Formats a local calendar date without converting it through the viewer's time zone. */
export function formatRoadmapDate(value: LocalDate): string {
  const date = dateForFormatting(value);
  return date ? longDateFormatter.format(date) : value;
}

/** Formats the compact dates used in weekly timeline headers. */
export function formatRoadmapShortDate(value: LocalDate): string {
  const date = dateForFormatting(value);
  return date ? shortDateFormatter.format(date) : value;
}

/** Formats the compact month labels used for longer roadmap windows. */
export function formatRoadmapMonth(value: LocalDate): string {
  const date = dateForFormatting(value);
  return date ? monthDateFormatter.format(date) : value;
}

export function formatRoadmapInterval(start: LocalDate, end: LocalDate): string {
  return start === end
    ? formatRoadmapDate(start)
    : `${formatRoadmapDate(start)} through ${formatRoadmapDate(end)}`;
}

export function roadmapItemTypeLabel(itemType: RoadmapItemType): string {
  return ROADMAP_ITEM_TYPE_LABELS[itemType];
}

/** Gives each Gantt entry a concise text alternative. */
export function roadmapEntryAccessibleName(entry: OperationsRoadmapEntry): string {
  return `${entry.title}. ${formatRoadmapInterval(entry.start, entry.end)}.`;
}
