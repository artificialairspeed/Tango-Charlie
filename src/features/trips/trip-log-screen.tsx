import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { buildTripLogAnalytics } from '@/domain/trip-analytics';
import { formatFuelCostPerNm, logTotals } from '@/domain/trips';
import type { Trip } from '@/domain/types';
import { useAppState } from '@/store';

const TripAnalyticsCharts = lazy(async () => {
  const module = await import('./trip-analytics-charts');
  return { default: module.TripAnalyticsCharts };
});

const wholeNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});
const decimalFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
});
const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});
const logDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function currentCalendarYear(): string {
  return String(new Date().getFullYear());
}

function flownTripYears(trips: readonly Trip[]): string[] {
  const years = new Set<string>();

  for (const trip of trips) {
    if (trip.status === 'flown') {
      years.add(trip.date.slice(0, 4));
    }
  }

  return [...years].sort((left, right) => Number(right) - Number(left));
}

function formatLogDate(date: string): string {
  return logDateFormatter.format(new Date(`${date}T00:00:00.000Z`));
}

function formatDistance(distanceNm: number): string {
  return `${wholeNumberFormatter.format(distanceNm)} NM`;
}

function formatHours(hours: number): string {
  return `${decimalFormatter.format(hours)} hr`;
}

function formatFuel(fuelLb: number | undefined): string {
  return fuelLb === undefined ? '—' : `${wholeNumberFormatter.format(fuelLb)} lb`;
}

function formatFuelVariance(
  plannedFuelLb: number,
  burnedFuelLb: number | undefined,
): string {
  if (burnedFuelLb === undefined) {
    return '—';
  }

  const variance = burnedFuelLb - plannedFuelLb;
  if (variance === 0) {
    return '0 lb';
  }

  const sign = variance > 0 ? '+' : '−';
  return `${sign}${wholeNumberFormatter.format(Math.abs(variance))} lb`;
}

function formatCost(costUsd: number | undefined): string {
  return costUsd === undefined ? '—' : currencyFormatter.format(costUsd);
}

function tripsForYear(trips: readonly Trip[], year: string): Trip[] {
  const yearPrefix = `${year}-`;

  return [...trips]
    .filter((trip) => trip.status === 'flown' && trip.date.startsWith(yearPrefix))
    .sort((left, right) => right.date.localeCompare(left.date));
}

interface TotalMetricProps {
  label: string;
  value: string;
  detail?: string | undefined;
}

function TotalMetric({ detail, label, value }: TotalMetricProps) {
  return (
    <div className="rounded-lg border border-border bg-background/35 p-4">
      <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="mt-2 text-xl font-semibold tracking-tight tabular-nums">
        {value}
      </dd>
      {detail ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

function incompleteMetricDetail(count: number, metric: string): string {
  return `${metric} unavailable for ${count} ${count === 1 ? 'leg' : 'legs'}.`;
}

/** Displays completed flight legs and computed annual usage and fuel-spending totals. */
export function TripLogScreen() {
  const { state } = useAppState();
  const [selectedTripId, setSelectedTripId] = useState<string | undefined>(undefined);
  const tripRowRefs = useRef(new Map<string, HTMLTableRowElement>());
  const availableYears = useMemo(() => {
    const years = flownTripYears(state.trips);
    return years.length > 0 ? years : [currentCalendarYear()];
  }, [state.trips]);
  const [selectedYear, setSelectedYear] = useState(
    () => availableYears[0] ?? currentCalendarYear(),
  );
  const activeYear = availableYears.includes(selectedYear)
    ? selectedYear
    : (availableYears[0] ?? currentCalendarYear());
  const selectedTrips = useMemo(
    () => tripsForYear(state.trips, activeYear),
    [activeYear, state.trips],
  );
  const totals = useMemo(
    () => logTotals(state.trips, Number(activeYear)),
    [activeYear, state.trips],
  );
  const analytics = useMemo(
    () => buildTripLogAnalytics(selectedTrips, Number(activeYear)),
    [activeYear, selectedTrips],
  );
  const selectedTrip = selectedTrips.find((trip) => trip.id === selectedTripId);

  const selectYear = (year: string) => {
    setSelectedTripId(undefined);
    setSelectedYear(year);
  };

  useEffect(() => {
    if (!selectedTripId) {
      return;
    }

    const row = tripRowRefs.current.get(selectedTripId);
    if (!row) {
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'center',
      inline: 'nearest',
    });
    row.focus({ preventScroll: true });
  }, [selectedTripId, selectedTrips]);

  return (
    <section aria-labelledby="trip-log-title" className="grid gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium tracking-wide text-muted-foreground">
            {state.aircraft.tail} operations
          </p>
          <h1
            className="mt-1 text-2xl font-semibold tracking-tight"
            id="trip-log-title"
          >
            Trip Log
          </h1>
        </div>

        <div className="grid gap-2">
          <label className="text-sm font-medium" htmlFor="trip-log-year">
            Log year
          </label>
          <Select onValueChange={selectYear} value={activeYear}>
            <SelectTrigger
              aria-label="Select Trip Log year"
              id="trip-log-year"
              className="w-36"
            >
              <SelectValue placeholder="Select year" />
            </SelectTrigger>
            <SelectContent>
              {availableYears.map((year) => (
                <SelectItem key={year} value={year}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Annual totals</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <TotalMetric
              label="Trips"
              value={wholeNumberFormatter.format(totals.trips)}
            />
            <TotalMetric label="Distance" value={formatDistance(totals.distanceNm)} />
            <TotalMetric
              detail={
                analytics.missingActualHoursLegs > 0
                  ? incompleteMetricDetail(analytics.missingActualHoursLegs, 'Actual hours')
                  : undefined
              }
              label="Flight hours"
              value={
                analytics.missingActualHoursLegs > 0
                  ? 'Incomplete'
                  : formatHours(totals.flightHours)
              }
            />
            <TotalMetric
              detail={
                analytics.missingActualFuelLegs > 0
                  ? incompleteMetricDetail(analytics.missingActualFuelLegs, 'Actual fuel')
                  : undefined
              }
              label="Burned fuel"
              value={
                analytics.missingActualFuelLegs > 0
                  ? 'Incomplete'
                  : formatFuel(totals.burnedFuelLb)
              }
            />
            <TotalMetric
              detail={
                analytics.missingFuelCostLegs > 0
                  ? incompleteMetricDetail(analytics.missingFuelCostLegs, 'Fuel cost')
                  : undefined
              }
              label="Fuel cost"
              value={
                analytics.missingFuelCostLegs > 0
                  ? 'Incomplete'
                  : formatCost(totals.fuelCostUsd)
              }
            />
            <TotalMetric
              detail={
                analytics.missingFuelCostLegs > 0
                  ? incompleteMetricDetail(analytics.missingFuelCostLegs, 'Fuel cost')
                  : undefined
              }
              label="Fuel cost per NM"
              value={
                analytics.missingFuelCostLegs > 0
                  ? '—'
                  : formatFuelCostPerNm(totals.fuelCostPerNm)
              }
            />
          </dl>
        </CardContent>
      </Card>

      <Suspense
        fallback={
          <Card>
            <CardContent className="py-6 text-sm text-muted-foreground">
              Loading selected-year trip analytics…
            </CardContent>
          </Card>
        }
      >
        <TripAnalyticsCharts
          analytics={analytics}
          onSelectTrip={setSelectedTripId}
          selectedTripId={selectedTripId}
          year={activeYear}
        />
      </Suspense>

      <p aria-live="polite" className="sr-only">
        {selectedTrip
          ? `Selected ${selectedTrip.from} to ${selectedTrip.to} on ${formatLogDate(selectedTrip.date)}. The matching Flight legs row is highlighted.`
          : ''}
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Flight legs</CardTitle>
        </CardHeader>
        <CardContent className="px-0 sm:px-6">
          <Table className="min-w-[56rem]">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Route</TableHead>
                <TableHead className="text-right">Distance</TableHead>
                <TableHead className="text-right">Planned Trip Fuel</TableHead>
                <TableHead className="text-right">Burned Trip Fuel</TableHead>
                <TableHead className="text-right">Fuel variance</TableHead>
                <TableHead className="text-right">Fuel cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {selectedTrips.length === 0 ? (
                <TableRow>
                  <TableCell
                    className="h-28 text-center text-muted-foreground"
                    colSpan={7}
                  >
                    No completed flight legs were recorded in {activeYear}.
                  </TableCell>
                </TableRow>
              ) : (
                selectedTrips.map((trip) => (
                  <TableRow
                    aria-label={
                      selectedTripId === trip.id
                        ? `${trip.from} to ${trip.to} selected flight leg`
                        : undefined
                    }
                    className={
                      selectedTripId === trip.id
                        ? 'bg-secondary/70 outline outline-1 outline-primary/70'
                        : undefined
                    }
                    id={`flight-leg-${trip.id}`}
                    key={trip.id}
                    ref={(node) => {
                      if (node) {
                        tripRowRefs.current.set(trip.id, node);
                      } else {
                        tripRowRefs.current.delete(trip.id);
                      }
                    }}
                    tabIndex={-1}
                  >
                    <TableCell className="tabular-nums">
                      {formatLogDate(trip.date)}
                    </TableCell>
                    <TableCell className="font-medium">
                      {trip.from} <span aria-hidden="true">→</span> {trip.to}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDistance(trip.distanceNm)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatFuel(trip.plannedFuelLb)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatFuel(trip.burnedFuelLb)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatFuelVariance(trip.plannedFuelLb, trip.burnedFuelLb)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCost(trip.fuelCostUsd)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </section>
  );
}
