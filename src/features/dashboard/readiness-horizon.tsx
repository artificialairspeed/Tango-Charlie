import { CalendarDaysIcon } from 'lucide-react';

import {
  StatusBadge,
  Timeline,
  TimelineItem,
  type StatusBadgeStatus,
  type TimelineTone,
} from '@/components/shared';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import type {
  OperationsRoadmapEntry,
  RoadmapStatus,
  RoadmapWindow,
} from '@/domain/operations-roadmap';
import type { LocalDate } from '@/domain/types';

const localDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

export interface ReadinessHorizonProps {
  entries: readonly OperationsRoadmapEntry[];
  window: RoadmapWindow;
}

function formatLocalDate(value: LocalDate): string {
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number);
  return localDateFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

function statusBadgeStatus(status: RoadmapStatus): StatusBadgeStatus {
  switch (status) {
    case 'notReady':
      return 'notReady';
    case 'caution':
      return 'caution';
    case 'clear':
      return 'clear';
    case 'current':
      return 'current';
    case 'dueSoon':
      return 'dueSoon';
    case 'overdue':
      return 'overdue';
    case 'informational':
      return 'informational';
  }
}

function timelineTone(status: RoadmapStatus): TimelineTone {
  switch (status) {
    case 'notReady':
    case 'overdue':
      return 'critical';
    case 'caution':
    case 'dueSoon':
      return 'caution';
    case 'clear':
    case 'current':
      return 'positive';
    case 'informational':
      return 'neutral';
  }
}

function displayTitle(entry: OperationsRoadmapEntry): string {
  switch (entry.itemType) {
    case 'trips':
      return `Planned Trip · ${entry.title}`;
    case 'maintenance':
      return entry.kind === 'bar' ? `${entry.title} scheduled downtime` : entry.title;
    case 'documents':
      return entry.title;
    case 'pilotValidity':
      return entry.title;
  }
}

function conflictTitles(
  entries: readonly OperationsRoadmapEntry[],
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();

  for (const entry of entries) {
    if (entry.kind === 'bar' || !labels.has(entry.sourceId)) {
      labels.set(entry.sourceId, displayTitle(entry));
    }
  }

  return labels;
}

/**
 * Presents a derived 90-day planning view. It intentionally does not change the Dashboard's
 * point-in-time readiness result or make an operational determination.
 */
export function ReadinessHorizon({ entries, window }: ReadinessHorizonProps) {
  const titlesBySourceId = conflictTitles(entries);

  return (
    <section aria-labelledby="readiness-horizon-title">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarDaysIcon aria-hidden="true" className="size-4" />
            <h2 id="readiness-horizon-title">90-day readiness horizon</h2>
          </CardTitle>
          <CardDescription>
            Planning milestones from {formatLocalDate(window.start)} through{' '}
            {formatLocalDate(window.end)}. This horizon is advisory and does not change
            current aircraft readiness.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <p
              className="rounded-md border border-dashed border-border bg-secondary/25 p-4 text-sm leading-6 text-muted-foreground"
              role="status"
            >
              No maintenance, document, downtime, or planned Trip milestones fall in
              this 90-day window.
            </p>
          ) : (
            <Timeline
              label={`90-day readiness horizon from ${formatLocalDate(window.start)} through ${formatLocalDate(window.end)}`}
            >
              {entries.map((entry) => {
                const conflicts = entry.conflictSourceIds
                  .map((sourceId) => titlesBySourceId.get(sourceId))
                  .filter((title): title is string => title !== undefined);
                const hasConflict = conflicts.length > 0;

                return (
                  <TimelineItem
                    date={entry.start}
                    description={
                      <div className="grid gap-2">
                        <p>{entry.description}</p>
                        {hasConflict ? (
                          <p className="font-medium text-status-caution">
                            Schedule conflict with {conflicts.join(', ')}.
                          </p>
                        ) : null}
                      </div>
                    }
                    {...(entry.end === entry.start ? {} : { endDate: entry.end })}
                    key={entry.id}
                    status={statusBadgeStatus(entry.status)}
                    title={displayTitle(entry)}
                    tone={hasConflict ? 'caution' : timelineTone(entry.status)}
                  >
                    {hasConflict ? (
                      <StatusBadge label="Schedule conflict" status="caution" />
                    ) : null}
                  </TimelineItem>
                );
              })}
            </Timeline>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
