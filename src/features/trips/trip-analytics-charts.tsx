import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';

import { StatusBadge } from '@/components/shared';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import type {
  CostEfficiencyPoint,
  FuelPerformancePoint,
  MonthlyActivityPoint,
  TripLogAnalytics,
} from '@/domain/trip-analytics';
import { cn } from '@/lib/cn';

const wholeNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

const decimalNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
});

const currencyFormatter = new Intl.NumberFormat('en-US', {
  currency: 'USD',
  style: 'currency',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

interface FlightSelectionItem {
  tripId: string;
  label: string;
  detail: string;
}

export interface TripAnalyticsChartsProps {
  analytics: TripLogAnalytics;
  selectedTripId?: string | undefined;
  year: string;
  onSelectTrip: (tripId: string) => void;
}

function formatChartDate(value: string): string {
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number);
  return shortDateFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

function formatFuel(value: number | null): string {
  return value === null
    ? 'Actual not recorded'
    : `${wholeNumberFormatter.format(value)} lb`;
}

function formatHours(value: number | null): string {
  return value === null
    ? 'Actual hours not recorded'
    : `${decimalNumberFormatter.format(value)} hr`;
}

function valueOrDash(value: number | null): string {
  return value === null ? '—' : decimalNumberFormatter.format(value);
}

function MonthlyActivityTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as MonthlyActivityPoint | undefined;
  if (!active || !point) {
    return null;
  }

  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-sm shadow-sm">
      <p className="font-medium text-popover-foreground">{point.monthLabel}</p>
      <dl className="mt-2 grid gap-1 text-muted-foreground">
        <div className="flex items-center justify-between gap-4">
          <dt>Distance</dt>
          <dd className="font-medium text-popover-foreground">
            {wholeNumberFormatter.format(point.distanceNm)} NM
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt>Completed legs</dt>
          <dd className="font-medium text-popover-foreground">{point.tripCount}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt>Recorded actual hours</dt>
          <dd className="font-medium text-popover-foreground">
            {point.actualHours === null
              ? 'Not recorded'
              : `${decimalNumberFormatter.format(point.actualHours)} hr`}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function FuelPerformanceTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as FuelPerformancePoint | undefined;
  if (!active || !point) {
    return null;
  }

  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-sm shadow-sm">
      <p className="font-medium text-popover-foreground">
        {formatChartDate(point.date)} · {point.route}
      </p>
      <dl className="mt-2 grid gap-1 text-muted-foreground">
        <div className="flex items-center justify-between gap-4">
          <dt>Planned fuel</dt>
          <dd className="font-medium text-popover-foreground">
            {formatFuel(point.plannedFuelLb)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt>Actual fuel</dt>
          <dd className="font-medium text-popover-foreground">
            {formatFuel(point.actualFuelLb)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt>Variance</dt>
          <dd className="font-medium text-popover-foreground">
            {point.fuelVarianceLb === null
              ? 'Not recorded'
              : `${point.fuelVarianceLb >= 0 ? '+' : '−'}${wholeNumberFormatter.format(Math.abs(point.fuelVarianceLb))} lb`}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function CostEfficiencyTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as CostEfficiencyPoint | undefined;
  if (!active || !point) {
    return null;
  }

  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-sm shadow-sm">
      <p className="font-medium text-popover-foreground">
        {formatChartDate(point.date)} · {point.route}
      </p>
      <dl className="mt-2 grid gap-1 text-muted-foreground">
        <div className="flex items-center justify-between gap-4">
          <dt>Distance</dt>
          <dd className="font-medium text-popover-foreground">
            {wholeNumberFormatter.format(point.distanceNm)} NM
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt>Fuel cost per NM</dt>
          <dd className="font-medium text-popover-foreground">
            {currencyFormatter.format(point.fuelCostPerNm)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function FlightSelectionControls({
  items,
  label,
  onSelectTrip,
  selectedTripId,
}: {
  items: readonly FlightSelectionItem[];
  label: string;
  onSelectTrip: (tripId: string) => void;
  selectedTripId?: string | undefined;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <details className="rounded-md border border-border bg-secondary/25 p-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        {label}
      </summary>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.tripId}>
            <button
              aria-pressed={selectedTripId === item.tripId}
              className={cn(
                'w-full rounded-md border border-border bg-background/60 px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/50',
                selectedTripId === item.tripId &&
                  'border-primary bg-secondary ring-1 ring-primary/60',
              )}
              onClick={() => onSelectTrip(item.tripId)}
              type="button"
            >
              <span className="block font-medium text-foreground">{item.label}</span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                {item.detail}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function MonthlyActivityChart({
  analytics,
  year,
}: Pick<TripAnalyticsChartsProps, 'analytics' | 'year'>) {
  const recordedHours = analytics.monthlyActivity.reduce(
    (total, month) => total + (month.actualHours ?? 0),
    0,
  );
  const recordedHoursLegs = analytics.monthlyActivity.reduce(
    (total, month) => total + month.actualHoursRecordedLegs,
    0,
  );
  const missingHoursLegs = analytics.monthlyActivity.reduce(
    (total, month) => total + month.missingActualHoursLegs,
    0,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id="monthly-activity-title">Monthly activity</h2>
        </CardTitle>
        <CardDescription>
          Completed-leg distance by calendar month in {year}. Actual flight hours remain
          separate when they were not recorded.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {analytics.tripCount === 0 ? (
          <p
            className="rounded-md border border-dashed border-border bg-secondary/25 p-4 text-sm text-muted-foreground"
            role="status"
          >
            No completed flight legs were recorded in {year}, so there is no monthly
            activity to chart.
          </p>
        ) : (
          <figure aria-labelledby="monthly-activity-title" className="grid gap-4">
            <div
              className="h-64"
              role="img"
              aria-label={`Monthly completed-leg distance for ${year}`}
            >
              <ResponsiveContainer height="100%" width="100%">
                <BarChart
                  data={analytics.monthlyActivity}
                  margin={{ bottom: 4, left: 0, right: 12, top: 12 }}
                >
                  <CartesianGrid
                    stroke="var(--border)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="monthLabel"
                    stroke="var(--muted-foreground)"
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    stroke="var(--muted-foreground)"
                    tickFormatter={(value) =>
                      `${wholeNumberFormatter.format(value)} NM`
                    }
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip content={MonthlyActivityTooltip} />
                  <Bar
                    dataKey="distanceNm"
                    fill="var(--primary)"
                    isAnimationActive={false}
                    name="Distance"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <figcaption className="grid gap-1 text-sm leading-6 text-muted-foreground">
              <span>
                {wholeNumberFormatter.format(analytics.tripCount)} completed{' '}
                {analytics.tripCount === 1 ? 'leg' : 'legs'} appear in this selected
                year.
              </span>
              <span>
                {recordedHoursLegs > 0
                  ? `${formatHours(recordedHours)} recorded across ${recordedHoursLegs} ${recordedHoursLegs === 1 ? 'leg' : 'legs'}.`
                  : 'Actual flight hours were not recorded for the completed legs in this year.'}
                {missingHoursLegs > 0
                  ? ` Actual hours are unavailable for ${missingHoursLegs} ${missingHoursLegs === 1 ? 'leg' : 'legs'}.`
                  : ''}
              </span>
            </figcaption>
          </figure>
        )}
      </CardContent>
    </Card>
  );
}

function fuelSelectionItem(point: FuelPerformancePoint): FlightSelectionItem {
  const variance =
    point.fuelVarianceLb === null
      ? 'Actual fuel not recorded'
      : `${point.fuelVarianceLb >= 0 ? '+' : '−'}${wholeNumberFormatter.format(Math.abs(point.fuelVarianceLb))} lb versus plan`;

  return {
    tripId: point.tripId,
    label: `${formatChartDate(point.date)} · ${point.route}`,
    detail: `Planned ${formatFuel(point.plannedFuelLb)} · Actual ${formatFuel(point.actualFuelLb)} · ${variance}${point.isFuelOverPlan ? ' · Review: ≥10% over plan' : ''}`,
  };
}

function FuelPerformanceChart({
  analytics,
  onSelectTrip,
  selectedTripId,
}: Omit<TripAnalyticsChartsProps, 'year'>) {
  const missingActuals = analytics.fuelPerformance.filter(
    (point) => point.actualFuelLb === null,
  ).length;
  const overPlanFlights = analytics.fuelPerformance.filter(
    (point) => point.isFuelOverPlan,
  ).length;
  const chartMinimumWidth = Math.max(640, analytics.fuelPerformance.length * 90);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id="fuel-performance-title">Fuel performance</h2>
        </CardTitle>
        <CardDescription>
          Planned trip fuel compared with logged burned trip fuel for each completed
          leg. A review marker appears when actual burn is at least 10% above plan.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {analytics.fuelPerformance.length === 0 ? (
          <p
            className="rounded-md border border-dashed border-border bg-secondary/25 p-4 text-sm text-muted-foreground"
            role="status"
          >
            No completed flight legs are available for fuel-performance comparison.
          </p>
        ) : (
          <figure aria-labelledby="fuel-performance-title" className="grid gap-4">
            <div className="overflow-x-auto pb-2">
              <div className="h-80" style={{ minWidth: `${chartMinimumWidth}px` }}>
                <ResponsiveContainer height="100%" width="100%">
                  <BarChart
                    data={analytics.fuelPerformance}
                    margin={{ bottom: 4, left: 0, right: 12, top: 12 }}
                  >
                    <CartesianGrid
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
                      minTickGap={24}
                      stroke="var(--muted-foreground)"
                      tickFormatter={formatChartDate}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="var(--muted-foreground)"
                      tickFormatter={(value) =>
                        `${wholeNumberFormatter.format(value)} lb`
                      }
                      tickLine={false}
                      width={64}
                    />
                    <Tooltip content={FuelPerformanceTooltip} filterNull={false} />
                    <Legend />
                    <Bar
                      dataKey="plannedFuelLb"
                      fill="var(--muted-foreground)"
                      isAnimationActive={false}
                      name="Planned fuel"
                      radius={[4, 4, 0, 0]}
                    >
                      {analytics.fuelPerformance.map((point) => (
                        <Cell
                          cursor="pointer"
                          fill={
                            selectedTripId === point.tripId
                              ? 'var(--primary)'
                              : 'var(--muted-foreground)'
                          }
                          key={`planned-${point.tripId}`}
                          onClick={() => onSelectTrip(point.tripId)}
                        />
                      ))}
                    </Bar>
                    <Bar
                      dataKey="actualFuelLb"
                      fill="var(--status-ready)"
                      isAnimationActive={false}
                      name="Actual fuel"
                      radius={[4, 4, 0, 0]}
                    >
                      {analytics.fuelPerformance.map((point) => (
                        <Cell
                          cursor="pointer"
                          fill={
                            point.isFuelOverPlan
                              ? 'var(--status-caution)'
                              : selectedTripId === point.tripId
                                ? 'var(--primary)'
                                : 'var(--status-ready)'
                          }
                          key={`actual-${point.tripId}`}
                          onClick={() => onSelectTrip(point.tripId)}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <figcaption className="flex flex-wrap items-center gap-2 text-sm leading-6 text-muted-foreground">
              <span>
                Select a bar or use the flight selector to locate its Flight legs table
                row.
              </span>
              {overPlanFlights > 0 ? (
                <StatusBadge
                  label={`${overPlanFlights} ${overPlanFlights === 1 ? 'leg' : 'legs'} ≥10% over plan`}
                  status="caution"
                />
              ) : null}
              {missingActuals > 0 ? (
                <span>
                  Actual fuel is unavailable for {missingActuals}{' '}
                  {missingActuals === 1 ? 'leg' : 'legs'}.
                </span>
              ) : null}
            </figcaption>
            {missingActuals > 0 ? (
              <ul
                aria-label="Flight legs without recorded actual fuel"
                className="grid gap-2 rounded-md border border-border bg-secondary/25 p-3 text-sm text-muted-foreground"
              >
                {analytics.fuelPerformance
                  .filter((point) => point.actualFuelLb === null)
                  .map((point) => (
                    <li key={`missing-actual-${point.tripId}`}>
                      <span className="font-medium text-foreground">
                        {formatChartDate(point.date)} · {point.route}
                      </span>{' '}
                      · Actual fuel not recorded
                    </li>
                  ))}
              </ul>
            ) : null}
            <FlightSelectionControls
              items={analytics.fuelPerformance.map(fuelSelectionItem)}
              label="Select a fuel-performance flight leg"
              onSelectTrip={onSelectTrip}
              selectedTripId={selectedTripId}
            />
          </figure>
        )}
      </CardContent>
    </Card>
  );
}

function costSelectionItem(point: CostEfficiencyPoint): FlightSelectionItem {
  return {
    tripId: point.tripId,
    label: `${formatChartDate(point.date)} · ${point.route}`,
    detail: `${wholeNumberFormatter.format(point.distanceNm)} NM · ${currencyFormatter.format(point.fuelCostPerNm)}/NM${point.isAboveTypical ? ' · Above typical cost per NM' : ''}`,
  };
}

function CostEfficiencyChart({
  analytics,
  onSelectTrip,
  selectedTripId,
}: Omit<TripAnalyticsChartsProps, 'year'>) {
  const baselineAvailable = analytics.medianCostPerNm !== null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id="cost-efficiency-title">Cost efficiency relationship</h2>
        </CardTitle>
        <CardDescription>
          Flight distance compared with fuel cost per NM. This is an analytical review
          aid, not an operational or safety assessment.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {analytics.costEfficiency.length === 0 ? (
          <p
            className="rounded-md border border-dashed border-border bg-secondary/25 p-4 text-sm text-muted-foreground"
            role="status"
          >
            No completed legs have both a positive distance and recorded fuel cost, so
            cost per NM cannot be charted.
          </p>
        ) : (
          <figure aria-labelledby="cost-efficiency-title" className="grid gap-4">
            <div
              className="h-80"
              role="img"
              aria-label="Flight distance compared with fuel cost per nautical mile"
            >
              <ResponsiveContainer height="100%" width="100%">
                <ScatterChart margin={{ bottom: 4, left: 8, right: 16, top: 12 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="distanceNm"
                    name="Distance"
                    stroke="var(--muted-foreground)"
                    tickFormatter={(value) =>
                      `${wholeNumberFormatter.format(value)} NM`
                    }
                    tickLine={false}
                    type="number"
                  />
                  <YAxis
                    dataKey="fuelCostPerNm"
                    name="Fuel cost per NM"
                    stroke="var(--muted-foreground)"
                    tickFormatter={(value) => `$${valueOrDash(Number(value))}`}
                    tickLine={false}
                    type="number"
                    width={60}
                  />
                  <Tooltip
                    content={CostEfficiencyTooltip}
                    cursor={{ stroke: 'var(--border)' }}
                  />
                  {analytics.medianCostPerNm !== null ? (
                    <ReferenceLine
                      label="Typical"
                      stroke="var(--muted-foreground)"
                      strokeDasharray="4 4"
                      y={analytics.medianCostPerNm}
                    />
                  ) : null}
                  {analytics.costReviewThresholdPerNm !== null ? (
                    <ReferenceLine
                      label="20% above typical"
                      stroke="var(--status-caution)"
                      strokeDasharray="4 4"
                      y={analytics.costReviewThresholdPerNm}
                    />
                  ) : null}
                  <Scatter
                    data={analytics.costEfficiency}
                    fill="var(--status-ready)"
                    isAnimationActive={false}
                    name="Flights"
                  >
                    {analytics.costEfficiency.map((point) => (
                      <Cell
                        cursor="pointer"
                        fill={
                          point.isAboveTypical
                            ? 'var(--status-caution)'
                            : selectedTripId === point.tripId
                              ? 'var(--primary)'
                              : 'var(--status-ready)'
                        }
                        key={point.tripId}
                        onClick={() => onSelectTrip(point.tripId)}
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <figcaption className="grid gap-1 text-sm leading-6 text-muted-foreground">
              {baselineAvailable ? (
                <>
                  <span>
                    Typical selected-year fuel cost is{' '}
                    {currencyFormatter.format(analytics.medianCostPerNm ?? 0)}/NM.
                  </span>
                  <span>
                    Review begins at{' '}
                    {currencyFormatter.format(analytics.costReviewThresholdPerNm ?? 0)}
                    /NM, or 20% above the selected-year median.
                  </span>
                </>
              ) : (
                <span>
                  At least three completed legs with recorded fuel cost are needed
                  before this view can identify a typical cost per NM.
                </span>
              )}
              {analytics.unavailableCostLegs > 0 ? (
                <span>
                  Cost per NM is unavailable for {analytics.unavailableCostLegs}{' '}
                  {analytics.unavailableCostLegs === 1 ? 'leg' : 'legs'} because a
                  distance or fuel cost was not recorded.
                </span>
              ) : null}
            </figcaption>
            <FlightSelectionControls
              items={analytics.costEfficiency.map(costSelectionItem)}
              label="Select a cost-efficiency flight leg"
              onSelectTrip={onSelectTrip}
              selectedTripId={selectedTripId}
            />
          </figure>
        )}
      </CardContent>
    </Card>
  );
}

/** Renders executive-level selected-year flight trends with accessible data-selection controls. */
export function TripAnalyticsCharts({
  analytics,
  onSelectTrip,
  selectedTripId,
  year,
}: TripAnalyticsChartsProps) {
  return (
    <section aria-labelledby="trip-analytics-title" className="grid gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight" id="trip-analytics-title">
          Trip analytics
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          Trends use completed legs in the selected year. Missing actual records remain
          unavailable and are never estimated.
        </p>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <MonthlyActivityChart analytics={analytics} year={year} />
        <FuelPerformanceChart
          analytics={analytics}
          onSelectTrip={onSelectTrip}
          selectedTripId={selectedTripId}
        />
        <div className="xl:col-span-2">
          <CostEfficiencyChart
            analytics={analytics}
            onSelectTrip={onSelectTrip}
            selectedTripId={selectedTripId}
          />
        </div>
      </div>
    </section>
  );
}
