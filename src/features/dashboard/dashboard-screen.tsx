import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRightIcon,
  FileTextIcon,
  FuelIcon,
  PlaneIcon,
  RouteIcon,
  ShieldAlertIcon,
  UsersIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { AircraftHeaderImage, StatusBadge } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  advisoryCurrency,
  type AdvisoryCurrencyKey,
  type AdvisoryCurrencyStatus,
} from '@/domain/currency';
import { compareLocalDates, localDateFromDate } from '@/domain/dates';
import { documentStatus } from '@/domain/documents';
import {
  dueStatus,
  isMaintenanceActive,
  type MaintenanceDueStatus,
} from '@/domain/maintenance';
import {
  buildOperationsRoadmap,
  createRoadmapWindow,
  filterOperationsRoadmap,
} from '@/domain/operations-roadmap';
import { deriveReadiness } from '@/domain/readiness';
import { isActiveSquawk } from '@/domain/squawks';
import { tripCheck, type TripCheckResult } from '@/domain/tripCheck';
import type {
  Consumable,
  Document,
  LocalDate,
  MaintenanceEvent,
  Pilot,
  ReadinessStatus,
  Squawk,
  Trip,
} from '@/domain/types';
import { useAppState } from '@/store';
import n648meAircraft from '@/assets/n648me-aircraft.webp';

import { ReadinessHorizon } from './readiness-horizon';

const localDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

const wholeNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

const decimalNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
});

const maintenanceStateOrder = {
  overdue: 0,
  dueSoon: 1,
  current: 2,
} as const;

const currencyLabels: Record<AdvisoryCurrencyKey, string> = {
  medical: 'Medical',
  annual61_58: 'Annual 14 CFR 61.58 proficiency check',
  phenomType61_58: 'Phenom type 14 CFR 61.58 proficiency check',
  day: 'Day Landing_Currency',
  night: 'Night Landing_Currency',
  instrument: 'Instrument_Currency',
};

const currencyKeys: readonly AdvisoryCurrencyKey[] = [
  'medical',
  'annual61_58',
  'phenomType61_58',
  'day',
  'night',
  'instrument',
];

const dashboardHorizonItemTypes = ['trips', 'maintenance', 'documents'] as const;

interface EvaluatedMaintenanceItem {
  item: MaintenanceEvent;
  due: MaintenanceDueStatus;
}

interface AttentionDocument {
  document: Document;
  state: 'attention' | 'overdue';
  daysRemaining?: number | undefined;
}

interface CurrencyException {
  id: string;
  pilotName: string;
  label: string;
  detail: string;
}

interface DashboardSummaryCardProps {
  actionLabel: string;
  actionTo: string;
  children: ReactNode;
  icon: LucideIcon;
  title: string;
  className?: string;
}

interface UpcomingTripCheckCardProps {
  check: TripCheckResult;
  picName: string;
  trip: Trip;
}

function formatLocalDate(value: LocalDate): string {
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number);
  return localDateFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

function formatMetric(value: number, singularLabel: string): string {
  const absolute = Math.abs(value);
  const label = absolute === 1 ? singularLabel : `${singularLabel}s`;
  const formatted = decimalNumberFormatter.format(absolute);
  return value < 0
    ? `${formatted} ${label} overdue`
    : `${formatted} ${label} remaining`;
}

function maintenanceLimitSummary(due: MaintenanceDueStatus): string {
  const limits = [
    due.daysLeft === undefined ? undefined : formatMetric(due.daysLeft, 'day'),
    due.hoursLeft === undefined
      ? undefined
      : formatMetric(due.hoursLeft, 'flight hour'),
    due.cyclesLeft === undefined ? undefined : formatMetric(due.cyclesLeft, 'cycle'),
  ].filter((value): value is string => value !== undefined);

  return limits.length > 0 ? limits.join(' · ') : 'No due limit recorded.';
}

function documentDaysSummary(daysRemaining: number | undefined): string {
  if (daysRemaining === undefined) {
    return 'No expiry date';
  }

  if (daysRemaining === 0) {
    return 'Expires today';
  }

  return formatMetric(daysRemaining, 'day');
}

function sortMaintenance(
  left: EvaluatedMaintenanceItem,
  right: EvaluatedMaintenanceItem,
): number {
  const stateDifference =
    maintenanceStateOrder[left.due.state] - maintenanceStateOrder[right.due.state];
  if (stateDifference !== 0) {
    return stateDifference;
  }

  const leftDueDate = left.due.projectedDate;
  const rightDueDate = right.due.projectedDate;
  if (leftDueDate && rightDueDate) {
    const dateDifference = compareLocalDates(leftDueDate, rightDueDate);
    if (dateDifference !== 0) {
      return dateDifference;
    }
  } else if (leftDueDate) {
    return -1;
  } else if (rightDueDate) {
    return 1;
  }

  return left.item.title.localeCompare(right.item.title);
}

function sortSquawks(left: Squawk, right: Squawk): number {
  const stateOrder: Record<Squawk['status'], number> = {
    open: 0,
    deferred: 1,
    closed: 2,
  };
  const statusDifference = stateOrder[left.status] - stateOrder[right.status];
  if (statusDifference !== 0) {
    return statusDifference;
  }

  return (
    left.reportedOn.localeCompare(right.reportedOn) ||
    left.title.localeCompare(right.title)
  );
}

function sortDocuments(left: AttentionDocument, right: AttentionDocument): number {
  const stateOrder = { overdue: 0, attention: 1 } as const;
  const stateDifference = stateOrder[left.state] - stateOrder[right.state];
  if (stateDifference !== 0) {
    return stateDifference;
  }

  return (
    (left.document.expiresOn ?? '9999-12-31').localeCompare(
      right.document.expiresOn ?? '9999-12-31',
    ) || left.document.name.localeCompare(right.document.name)
  );
}

function readinessSurfaceClass(status: ReadinessStatus): string {
  switch (status) {
    case 'grounded':
      return 'border-status-grounded/60 bg-status-grounded/10';
    case 'caution':
      return 'border-status-caution/60 bg-status-caution/10';
    case 'ready':
      return 'border-status-ready/60 bg-status-ready/10';
  }
}

function currencyExceptionDetail(status: AdvisoryCurrencyStatus): string {
  if (status.advisory) {
    return status.through
      ? `Estimate through ${formatLocalDate(status.through)} needs review.`
      : 'No qualifying Currency_Activity supports a current estimate.';
  }

  return status.through
    ? `User-entered valid-through date ${formatLocalDate(status.through)} needs review.`
    : 'No user-entered valid-through date is recorded.';
}

function collectCurrencyExceptions(
  pilots: readonly Pilot[],
  today: LocalDate,
): CurrencyException[] {
  const exceptions: CurrencyException[] = [];

  for (const pilot of pilots) {
    const currency = advisoryCurrency(pilot, today);

    for (const key of currencyKeys) {
      const status = currency[key];
      if (!status.valid) {
        exceptions.push({
          id: `${pilot.id}-${key}`,
          pilotName: pilot.name,
          label: currencyLabels[key],
          detail: currencyExceptionDetail(status),
        });
      }
    }
  }

  return exceptions.sort(
    (left, right) =>
      left.pilotName.localeCompare(right.pilotName) ||
      left.label.localeCompare(right.label),
  );
}

function DashboardSummaryCard({
  actionLabel,
  actionTo,
  children,
  className,
  icon: Icon,
  title,
}: DashboardSummaryCardProps) {
  return (
    <Card className={className}>
      <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
            <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
            <h2 className="font-semibold">{title}</h2>
          </div>
        </div>
        <Button asChild className="shrink-0" size="sm" type="button" variant="outline">
          <Link to={actionTo}>
            {actionLabel}
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function UpcomingTripCheckCard({ check, picName, trip }: UpcomingTripCheckCardProps) {
  return (
    <article className="grid gap-4 rounded-lg border border-border bg-secondary/35 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <time className="text-sm text-muted-foreground" dateTime={trip.date}>
            {formatLocalDate(trip.date)}
          </time>
          <h3 className="mt-1 font-semibold">
            {trip.from} <span aria-hidden="true">→</span> {trip.to}
          </h3>
        </div>
        <StatusBadge status={check.result} />
      </div>

      <dl className="grid gap-x-5 gap-y-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            PIC
          </dt>
          <dd className="mt-1 font-medium">{picName}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Passengers / arrival
          </dt>
          <dd className="mt-1 font-medium">
            {trip.passengers} / {trip.arrival}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Planning fuel
          </dt>
          <dd className="mt-1 font-medium">
            {wholeNumberFormatter.format(trip.planningFuelTotalLb)} lb
          </dd>
        </div>
      </dl>

      {check.reasons.length > 0 ? (
        <ul className="grid list-disc gap-1 pl-5 text-sm leading-6 text-muted-foreground">
          {check.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-6 text-muted-foreground">
          No Trip_Check reasons were found.
        </p>
      )}
    </article>
  );
}

function SquawkSummary({ squawks }: { squawks: readonly Squawk[] }) {
  if (squawks.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No open or deferred Squawks need review.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label="Open and deferred Squawks">
      {squawks.map((squawk) => (
        <li className="grid gap-2 py-3 first:pt-0 last:pb-0" key={squawk.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{squawk.title}</h3>
            <StatusBadge status={squawk.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            ATA {squawk.ata} · {squawk.severity} severity · Reported{' '}
            {formatLocalDate(squawk.reportedOn)}
          </p>
          {squawk.status === 'deferred' ? (
            <p className="text-sm text-muted-foreground">
              User-entered repair deadline:{' '}
              {squawk.deadline ? formatLocalDate(squawk.deadline) : 'not recorded'}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function MaintenanceSummary({ items }: { items: readonly EvaluatedMaintenanceItem[] }) {
  if (items.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No active maintenance items are being tracked.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label="Next maintenance items due">
      {items.map(({ item, due }) => (
        <li className="grid gap-3 py-3 first:pt-0 last:pb-0" key={item.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">{item.title}</h3>
            <StatusBadge status={due.state} />
          </div>
          <p className="text-sm text-muted-foreground">
            {maintenanceLimitSummary(due)}
          </p>
          <p className="text-sm text-muted-foreground">
            {due.projectedDate ? (
              <>
                Projected due{' '}
                <time dateTime={due.projectedDate}>
                  {formatLocalDate(due.projectedDate)}
                </time>
              </>
            ) : (
              'No projected due date is available.'
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

function LowConsumablesSummary({
  consumables,
}: {
  consumables: readonly Consumable[];
}) {
  if (consumables.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        All tracked consumables meet their minimum quantities.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label="Low consumables">
      {consumables.map((consumable) => (
        <li
          className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
          key={consumable.id}
        >
          <div>
            <h3 className="font-medium">{consumable.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{consumable.category}</p>
          </div>
          <div className="flex items-center gap-2">
            <p className="text-right text-sm tabular-nums text-muted-foreground">
              {decimalNumberFormatter.format(consumable.quantity)} {consumable.unit} /
              minimum {decimalNumberFormatter.format(consumable.minimum)}{' '}
              {consumable.unit}
            </p>
            <StatusBadge label="Low stock" status="low" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function DocumentsAttentionSummary({
  documents,
}: {
  documents: readonly AttentionDocument[];
}) {
  if (documents.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No tracked Documents are expiring or expired.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label="Expiring and expired Documents">
      {documents.map(({ document, daysRemaining, state }) => (
        <li className="grid gap-2 py-3 first:pt-0 last:pb-0" key={document.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{document.name}</h3>
            <StatusBadge status={state === 'overdue' ? 'expired' : 'expiring'} />
          </div>
          <p className="text-sm text-muted-foreground">
            {document.expiresOn ? (
              <>
                <time dateTime={document.expiresOn}>
                  {formatLocalDate(document.expiresOn)}
                </time>{' '}
                · {documentDaysSummary(daysRemaining)}
              </>
            ) : (
              'No expiry date'
            )}
            {document.requiredForFlight ? ' · Required for flight' : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

function CurrencyExceptionsSummary({
  exceptions,
}: {
  exceptions: readonly CurrencyException[];
}) {
  if (exceptions.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No Medical, proficiency-check, or currency exceptions need review.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label="Currency exceptions">
      {exceptions.map((exception) => (
        <li className="grid gap-2 py-3 first:pt-0 last:pb-0" key={exception.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">
              {exception.pilotName} · {exception.label}
            </h3>
            <StatusBadge label="Needs attention" status="caution" />
          </div>
          <p className="text-sm leading-6 text-muted-foreground">{exception.detail}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * Shows a concise aircraft-status overview. Every operational status in this view is derived
 * from the local records at render time, so the dashboard cannot drift from tracker state.
 */
export function DashboardScreen() {
  const { state } = useAppState();
  const [today] = useState(() => localDateFromDate(new Date()));

  const readiness = useMemo(() => deriveReadiness(state, today), [state, today]);
  const readinessWindow = useMemo(() => createRoadmapWindow('90d', today), [today]);
  const readinessHorizonEntries = useMemo(
    () =>
      filterOperationsRoadmap(buildOperationsRoadmap(state, today, readinessWindow), {
        itemTypes: dashboardHorizonItemTypes,
      }),
    [readinessWindow, state, today],
  );
  const activeSquawks = useMemo(
    () => state.squawks.filter(isActiveSquawk).sort(sortSquawks),
    [state.squawks],
  );
  const maintenanceDue = useMemo(
    () =>
      state.maintenance
        .filter(isMaintenanceActive)
        .map((item) => ({
          item,
          due: dueStatus(item, state.aircraft, state.settings, today),
        }))
        .sort(sortMaintenance)
        .slice(0, 3),
    [state.aircraft, state.maintenance, state.settings, today],
  );
  const upcomingTrips = useMemo(
    () =>
      state.trips
        .filter(
          (trip) =>
            trip.status === 'planned' && compareLocalDates(trip.date, today) >= 0,
        )
        .sort((left, right) => compareLocalDates(left.date, right.date))
        .slice(0, 3)
        .map((trip) => ({
          trip,
          check: tripCheck(state, trip.id, today),
          picName:
            state.pilots.find((pilot) => pilot.id === trip.picId)?.name ??
            'Assigned PIC unavailable',
        })),
    [state, today],
  );
  const lowConsumables = useMemo(
    () =>
      state.consumables
        .filter((consumable) => consumable.quantity < consumable.minimum)
        .sort((left, right) => left.name.localeCompare(right.name)),
    [state.consumables],
  );
  const documentsNeedingAttention = useMemo(() => {
    const documents: AttentionDocument[] = [];

    for (const document of state.documents) {
      const due = documentStatus(document, today);
      if (due.state !== 'compliant') {
        documents.push({
          document,
          state: due.state,
          ...(due.daysRemaining === undefined
            ? {}
            : { daysRemaining: due.daysRemaining }),
        });
      }
    }

    return documents.sort(sortDocuments);
  }, [state.documents, today]);
  const currencyExceptions = useMemo(
    () => collectCurrencyExceptions(state.pilots, today),
    [state.pilots, today],
  );

  return (
    <section aria-labelledby="dashboard-title" className="grid gap-6">
      <header className="border-b border-border pb-5">
        <h1 className="text-2xl font-semibold tracking-tight" id="dashboard-title">
          Dashboard
        </h1>
      </header>

      <Card>
        <CardContent className="grid gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,0.9fr)] lg:items-stretch">
          <div className="grid content-start gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-medium tracking-wide text-muted-foreground">
                <PlaneIcon aria-hidden="true" className="size-4" />
                Aircraft status
              </div>
              <StatusBadge
                label={`Readiness: ${readiness.status}`}
                status={readiness.status}
              />
            </div>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">
                {state.aircraft.tail} aircraft status
              </h2>
            </div>

            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-lg border border-border bg-secondary/35 p-3">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Model
                </dt>
                <dd className="mt-1 font-medium">{state.aircraft.faaModel}</dd>
              </div>
              <div className="rounded-lg border border-border bg-secondary/35 p-3">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Manufacturer year
                </dt>
                <dd className="mt-1 font-medium">{state.aircraft.manufacturerYear}</dd>
              </div>
              <div className="rounded-lg border border-border bg-secondary/35 p-3">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Serial number
                </dt>
                <dd className="mt-1 font-medium">{state.aircraft.serial}</dd>
              </div>
              <div className="rounded-lg border border-border bg-secondary/35 p-3">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Flight hours
                </dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {decimalNumberFormatter.format(state.aircraft.hours)} hr
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-secondary/35 p-3">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Cycles
                </dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {wholeNumberFormatter.format(state.aircraft.cycles)}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-secondary/35 p-3">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Current location
                </dt>
                <dd className="mt-1 font-medium">{state.aircraft.location}</dd>
              </div>
            </dl>

            <section
              aria-labelledby="readiness-summary-title"
              className={`rounded-lg border p-4 ${readinessSurfaceClass(readiness.status)}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold" id="readiness-summary-title">
                    Aircraft readiness
                  </h3>
                </div>
                <StatusBadge status={readiness.status} />
              </div>
              {readiness.reasons.length > 0 ? (
                <ul className="mt-4 grid list-disc gap-1 pl-5 text-sm leading-6 text-muted-foreground">
                  {readiness.reasons.map((reason) => (
                    <li key={`${reason.kind}-${reason.id}`}>{reason.label}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm leading-6 text-muted-foreground">
                  No local readiness conditions need attention.
                </p>
              )}
            </section>
          </div>

          <AircraftHeaderImage
            alt="N648ME Phenom 300 aircraft profile"
            className="min-h-64 lg:min-h-full"
            src={n648meAircraft}
            tail={state.aircraft.tail}
          />
        </CardContent>
      </Card>

      <ReadinessHorizon entries={readinessHorizonEntries} window={readinessWindow} />

      <div className="grid gap-6 xl:grid-cols-2">
        <DashboardSummaryCard
          actionLabel="Review Squawks"
          actionTo="/squawks"
          icon={ShieldAlertIcon}
          title="Open & deferred Squawks"
        >
          <SquawkSummary squawks={activeSquawks} />
        </DashboardSummaryCard>

        <DashboardSummaryCard
          actionLabel="Review Maintenance"
          actionTo="/maintenance"
          icon={WrenchIcon}
          title="Next maintenance due"
        >
          <MaintenanceSummary items={maintenanceDue} />
        </DashboardSummaryCard>

        <DashboardSummaryCard
          actionLabel="Open Trip Planner"
          actionTo="/trips"
          className="xl:col-span-2"
          icon={RouteIcon}
          title="Upcoming Trips"
        >
          {upcomingTrips.length > 0 ? (
            <div className="grid gap-4">
              {upcomingTrips.map(({ check, picName, trip }) => (
                <UpcomingTripCheckCard
                  check={check}
                  key={trip.id}
                  picName={picName}
                  trip={trip}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">
              No upcoming Trips are planned.
            </p>
          )}
        </DashboardSummaryCard>

        <DashboardSummaryCard
          actionLabel="Review Consumables"
          actionTo="/consumables"
          icon={FuelIcon}
          title="Low consumables"
        >
          <LowConsumablesSummary consumables={lowConsumables} />
        </DashboardSummaryCard>

        <DashboardSummaryCard
          actionLabel="Review Documents"
          actionTo="/documents"
          icon={FileTextIcon}
          title="Document attention"
        >
          <DocumentsAttentionSummary documents={documentsNeedingAttention} />
        </DashboardSummaryCard>

        <DashboardSummaryCard
          actionLabel="Review Crew"
          actionTo="/crew"
          className="xl:col-span-2"
          icon={UsersIcon}
          title="Currency exceptions"
        >
          <CurrencyExceptionsSummary exceptions={currencyExceptions} />
        </DashboardSummaryCard>
      </div>
    </section>
  );
}
