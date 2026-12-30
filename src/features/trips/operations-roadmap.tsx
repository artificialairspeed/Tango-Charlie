import { useId } from 'react';
import type { CSSProperties } from 'react';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/cn';
import {
  addLocalDays,
  addLocalMonths,
  compareLocalDates,
  differenceInLocalDays,
  formatLocalDate,
  parseLocalDate,
} from '@/domain/dates';
import {
  ROADMAP_ITEM_TYPES,
  type OperationsRoadmapEntry,
  type RoadmapFilter,
  type RoadmapItemType,
  type RoadmapStatus,
  type RoadmapWindow,
  type RoadmapWindowPreset,
} from '@/domain/operations-roadmap';
import type { LocalDate, Pilot } from '@/domain/types';

import {
  formatRoadmapMonth,
  formatRoadmapShortDate,
  formatRoadmapInterval,
  roadmapEntryAccessibleName,
  roadmapItemTypeLabel,
} from './roadmap-presentation';

const ALL_PILOTS_VALUE = '__all-roadmap-pilots__';
const ENTRY_MINIMUM_WIDTH_PX = 176;
const COMPACT_TRACK_HEIGHT_PX = 80;
const TRACK_ENTRY_TOP_PX = 10;

const WINDOW_OPTIONS: readonly { preset: RoadmapWindowPreset; label: string }[] = [
  { preset: '30d', label: '30 days' },
  { preset: '90d', label: '90 days' },
  { preset: '6m', label: '6 months' },
  { preset: '18m', label: '18 months' },
];

const ROADMAP_LANES: readonly { itemType: RoadmapItemType; label: string }[] = [
  { itemType: 'trips', label: 'Trips' },
  { itemType: 'maintenance', label: 'Maintenance' },
  { itemType: 'documents', label: 'Documents' },
  { itemType: 'pilotValidity', label: 'Pilot validity' },
];

interface RoadmapCssProperties extends CSSProperties {
  '--roadmap-board-days-width'?: string;
  '--roadmap-entry-min-width'?: string;
  '--roadmap-offset'?: string;
  '--roadmap-offset-days'?: string;
  '--roadmap-span'?: string;
  '--roadmap-span-days'?: string;
  '--roadmap-track-offset'?: string;
}

interface RoadmapBoardMetrics {
  dayCount: number;
  dayWidth: number;
  minimumLabelSpanDays: number;
  style: RoadmapCssProperties;
}

interface RoadmapDateTick {
  date: LocalDate;
  offset: number;
  label: string;
  title: string;
}

interface PositionedRoadmapEntry {
  entry: OperationsRoadmapEntry;
  offset: number;
  span: number;
  track: number;
}

interface LaneLayout {
  entries: readonly PositionedRoadmapEntry[];
  trackCount: number;
}

export interface OperationsRoadmapProps {
  /** Entries already filtered by the Trip Planner's local roadmap state. */
  entries: readonly OperationsRoadmapEntry[];
  filter: RoadmapFilter;
  pilots: readonly Pick<Pilot, 'id' | 'name'>[];
  window: RoadmapWindow;
  onItemTypesChange: (itemTypes: readonly RoadmapItemType[]) => void;
  onPilotChange: (pilotId: string | undefined) => void;
  onWindowPresetChange: (preset: RoadmapWindowPreset) => void;
}

function dayWidthForPreset(preset: RoadmapWindowPreset): number {
  switch (preset) {
    case '30d':
      return 38;
    case '90d':
      return 24;
    case '6m':
      return 16;
    case '18m':
      return 12;
  }
}

function getBoardMetrics(window: RoadmapWindow): RoadmapBoardMetrics {
  const dayCount = differenceInLocalDays(window.start, window.end) + 1;
  const dayWidth = dayWidthForPreset(window.preset);
  const boardDaysWidth = dayCount * dayWidth;

  return {
    dayCount,
    dayWidth,
    minimumLabelSpanDays: Math.ceil(ENTRY_MINIMUM_WIDTH_PX / dayWidth),
    style: {
      '--roadmap-board-days-width': `${boardDaysWidth}px`,
      '--roadmap-entry-min-width': `${ENTRY_MINIMUM_WIDTH_PX}px`,
      width: `${Math.max(1152, boardDaysWidth + ENTRY_MINIMUM_WIDTH_PX)}px`,
    },
  };
}

function makeDateTick(
  date: LocalDate,
  window: RoadmapWindow,
  label: string,
): RoadmapDateTick {
  return {
    date,
    offset: differenceInLocalDays(window.start, date),
    label,
    title: formatRoadmapInterval(date, date),
  };
}

function createWeeklyTicks(window: RoadmapWindow): readonly RoadmapDateTick[] {
  const lastOffset = differenceInLocalDays(window.start, window.end);
  const offsets = new Set<number>([0, lastOffset]);

  for (let offset = 7; offset < lastOffset; offset += 7) {
    offsets.add(offset);
  }

  return [...offsets]
    .sort((left, right) => left - right)
    .map((offset) => {
      const date = addLocalDays(window.start, offset);
      return makeDateTick(date, window, formatRoadmapShortDate(date));
    });
}

function createMonthlyTicks(window: RoadmapWindow): readonly RoadmapDateTick[] {
  const startParts = parseLocalDate(window.start);
  if (!startParts) {
    return createWeeklyTicks(window);
  }

  const ticks = [makeDateTick(window.start, window, formatRoadmapMonth(window.start))];
  const currentMonthStart = formatLocalDate({
    year: startParts.year,
    month: startParts.month,
    day: 1,
  });
  let nextMonthStart = addLocalMonths(currentMonthStart, 1);

  while (compareLocalDates(nextMonthStart, window.end) <= 0) {
    ticks.push(makeDateTick(nextMonthStart, window, formatRoadmapMonth(nextMonthStart)));
    nextMonthStart = addLocalMonths(nextMonthStart, 1);
  }

  if (ticks[ticks.length - 1]?.date !== window.end) {
    ticks.push(makeDateTick(window.end, window, formatRoadmapMonth(window.end)));
  }

  return ticks;
}

function createDateTicks(window: RoadmapWindow): readonly RoadmapDateTick[] {
  return window.preset === '30d' || window.preset === '90d'
    ? createWeeklyTicks(window)
    : createMonthlyTicks(window);
}

function compareEntriesForLayout(
  left: OperationsRoadmapEntry,
  right: OperationsRoadmapEntry,
): number {
  const startDifference = compareLocalDates(left.start, right.start);
  if (startDifference !== 0) {
    return startDifference;
  }

  const endDifference = compareLocalDates(left.end, right.end);
  if (endDifference !== 0) {
    return endDifference;
  }

  return left.id.localeCompare(right.id);
}

/** Places entries in separate tracks whenever their visible labels would otherwise overlap. */
function createLaneLayout(
  entries: readonly OperationsRoadmapEntry[],
  window: RoadmapWindow,
  minimumLabelSpanDays: number,
): LaneLayout {
  const trackEnds: number[] = [];
  const positionedEntries = [...entries]
    .sort(compareEntriesForLayout)
    .map((entry) => {
      const offset = differenceInLocalDays(window.start, entry.start);
      const span = differenceInLocalDays(entry.start, entry.end) + 1;
      const visibleSpan = Math.max(span, minimumLabelSpanDays);
      const track = trackEnds.findIndex((lastVisibleDay) => lastVisibleDay < offset);
      const assignedTrack = track === -1 ? trackEnds.length : track;

      trackEnds[assignedTrack] = offset + visibleSpan - 1;

      return { entry, offset, span, track: assignedTrack };
    });

  return { entries: positionedEntries, trackCount: trackEnds.length };
}

function roadmapEntryStyle(
  positionedEntry: PositionedRoadmapEntry,
  metrics: RoadmapBoardMetrics,
  trackHeight: number,
): RoadmapCssProperties {
  return {
    '--roadmap-offset-days': String(positionedEntry.offset),
    '--roadmap-span-days': String(positionedEntry.span),
    '--roadmap-offset': `${positionedEntry.offset * metrics.dayWidth}px`,
    '--roadmap-span': `${positionedEntry.span * metrics.dayWidth}px`,
    '--roadmap-track-offset': `${
      positionedEntry.track * trackHeight + TRACK_ENTRY_TOP_PX
    }px`,
    left: 'var(--roadmap-offset)',
    top: 'var(--roadmap-track-offset)',
    width: 'max(var(--roadmap-span), var(--roadmap-entry-min-width))',
  };
}

function dateTickStyle(tick: RoadmapDateTick, metrics: RoadmapBoardMetrics): RoadmapCssProperties {
  return {
    '--roadmap-offset': `${tick.offset * metrics.dayWidth}px`,
    left: 'var(--roadmap-offset)',
  };
}

function entrySurfaceClass(status: RoadmapStatus): string {
  switch (status) {
    case 'notReady':
    case 'overdue':
      return 'border-status-grounded/75 bg-status-grounded/10';
    case 'caution':
    case 'dueSoon':
      return 'border-status-caution/75 bg-status-caution/10';
    case 'clear':
    case 'current':
      return 'border-status-ready/75 bg-status-ready/10';
    case 'informational':
      return 'border-border bg-secondary/70';
  }
}

function RoadmapLane({
  entries,
  lane,
  metrics,
  ticks,
  window,
}: {
  entries: readonly OperationsRoadmapEntry[];
  lane: (typeof ROADMAP_LANES)[number];
  metrics: RoadmapBoardMetrics;
  ticks: readonly RoadmapDateTick[];
  window: RoadmapWindow;
}) {
  const laneHeadingId = useId();
  const layout = createLaneLayout(entries, window, metrics.minimumLabelSpanDays);
  const visibleTrackCount = Math.max(layout.trackCount, 1);
  const trackHeight = COMPACT_TRACK_HEIGHT_PX;
  const laneHeight = `${visibleTrackCount * trackHeight}px`;

  return (
    <section aria-labelledby={laneHeadingId} className="border-b border-border last:border-b-0">
      <header className="flex items-center justify-between gap-4 border-b border-border bg-secondary/30 px-4 py-2">
        <h3 className="font-medium" id={laneHeadingId}>
          {lane.label}
        </h3>
        <p className="text-xs text-muted-foreground">
          {entries.length === 1 ? '1 entry' : `${entries.length} entries`}
        </p>
      </header>
      <div className="relative" style={{ height: laneHeight }}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {ticks.map((tick) => (
            <span
              className="absolute inset-y-0 border-l border-border/70"
              key={tick.date}
              style={dateTickStyle(tick, metrics)}
            />
          ))}
          {Array.from({ length: visibleTrackCount }, (_, track) => (
            <span
              className="absolute right-0 left-0 border-t border-border/60"
              key={track}
              style={{ top: `${track * trackHeight}px` }}
            />
          ))}
        </div>

        {layout.entries.length === 0 ? (
          <p className="absolute top-4 left-4 text-sm text-muted-foreground">
            No matching {lane.label.toLowerCase()} entries.
          </p>
        ) : (
          layout.entries.map((positionedEntry) => {
            const { entry } = positionedEntry;

            return (
              <article
                aria-label={roadmapEntryAccessibleName(entry)}
                className={cn(
                  'absolute z-10 grid gap-1 overflow-hidden rounded-md border p-2 text-left shadow-sm',
                  entrySurfaceClass(entry.status),
                  entry.kind === 'milestone' && 'border-l-4',
                )}
                key={entry.id}
                style={roadmapEntryStyle(positionedEntry, metrics, trackHeight)}
              >
                <span className="text-sm leading-4 font-semibold text-foreground">
                  {entry.title}
                </span>
                <span className="text-xs leading-4 text-muted-foreground">
                  {formatRoadmapInterval(entry.start, entry.end)}
                </span>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

/**
 * Renders local roadmap controls and a CSS-positioned Gantt board. The Trip Planner owns all
 * view state and supplies the already-filtered entries.
 */
export function OperationsRoadmap({
  entries,
  filter,
  pilots,
  window,
  onItemTypesChange,
  onPilotChange,
  onWindowPresetChange,
}: OperationsRoadmapProps) {
  const controlId = useId();
  const boardDescriptionId = useId();
  const metrics = getBoardMetrics(window);
  const ticks = createDateTicks(window);
  const selectedItemTypes = new Set<RoadmapItemType>(filter.itemTypes);

  const updateItemType = (itemType: RoadmapItemType, checked: boolean) => {
    const nextItemTypes = new Set(selectedItemTypes);
    if (checked) {
      nextItemTypes.add(itemType);
    } else {
      nextItemTypes.delete(itemType);
    }

    onItemTypesChange(ROADMAP_ITEM_TYPES.filter((type) => nextItemTypes.has(type)));
  };

  return (
    <section aria-labelledby="operations-roadmap-title">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id="operations-roadmap-title">Operations Roadmap</h2>
          </CardTitle>
          <CardDescription>
            Advisory planning view. It does not determine airworthiness, dispatchability, or legal
            operating eligibility.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="grid gap-5 rounded-lg border border-border bg-secondary/20 p-4">
            <fieldset className="grid gap-3">
              <legend className="text-sm font-medium">Roadmap window</legend>
              <div aria-label="Roadmap window presets" className="flex flex-wrap gap-2" role="group">
                {WINDOW_OPTIONS.map((option) => (
                  <Button
                    aria-pressed={window.preset === option.preset}
                    key={option.preset}
                    onClick={() => onWindowPresetChange(option.preset)}
                    size="sm"
                    type="button"
                    variant={window.preset === option.preset ? 'default' : 'outline'}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,0.65fr)]">
              <fieldset className="grid gap-3">
                <legend className="text-sm font-medium">Entry types</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {ROADMAP_ITEM_TYPES.map((itemType) => {
                    const inputId = `${controlId}-${itemType}`;

                    return (
                      <div className="flex items-center gap-3" key={itemType}>
                        <Checkbox
                          checked={selectedItemTypes.has(itemType)}
                          id={inputId}
                          onCheckedChange={(checked) =>
                            updateItemType(itemType, checked === true)
                          }
                        />
                        <Label htmlFor={inputId}>{roadmapItemTypeLabel(itemType)}</Label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid content-start gap-3">
                <Label htmlFor={`${controlId}-pilot`}>Assigned pilot</Label>
                <Select
                  onValueChange={(value) =>
                    onPilotChange(value === ALL_PILOTS_VALUE ? undefined : value)
                  }
                  value={filter.pilotId ?? ALL_PILOTS_VALUE}
                >
                  <SelectTrigger className="w-full" id={`${controlId}-pilot`}>
                    <SelectValue placeholder="All pilots" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_PILOTS_VALUE}>All pilots</SelectItem>
                    {pilots.map((pilot) => (
                      <SelectItem key={pilot.id} value={pilot.id}>
                        {pilot.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {entries.length === 0 ? (
            <p className="rounded-md border border-dashed border-border bg-secondary/30 p-4 text-sm leading-6 text-muted-foreground" role="status">
              No roadmap entries match the selected window and filters. Adjust the range or filters
              to see planned activity.
            </p>
          ) : null}

          <p className="sr-only" id={boardDescriptionId}>
            The Gantt board has four category lanes. Each entry shows its title and scheduled date
            or date range.
          </p>
          <div
            aria-describedby={boardDescriptionId}
            aria-label="Scrollable operations roadmap Gantt board"
            className="overflow-x-auto rounded-lg border border-border bg-background/70"
            tabIndex={0}
          >
            <div style={metrics.style}>
              <header aria-label="Roadmap date ticks" className="relative h-12 border-b border-border">
                {ticks.map((tick) => (
                  <time
                    className="absolute top-2 whitespace-nowrap border-l border-border pl-2 text-xs font-medium text-muted-foreground"
                    dateTime={tick.date}
                    key={tick.date}
                    style={dateTickStyle(tick, metrics)}
                    title={tick.title}
                  >
                    {tick.label}
                  </time>
                ))}
              </header>

              {ROADMAP_LANES.map((lane) => (
                <RoadmapLane
                  entries={entries.filter((entry) => entry.itemType === lane.itemType)}
                  key={lane.itemType}
                  lane={lane}
                  metrics={metrics}
                  ticks={ticks}
                  window={window}
                />
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
