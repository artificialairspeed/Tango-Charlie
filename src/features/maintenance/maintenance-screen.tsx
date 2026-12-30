import { useEffect, useId, useMemo, useState } from 'react';
import {
  CalendarDaysIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  Clock3Icon,
  PencilIcon,
  PlusIcon,
  WrenchIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { FormField } from '@/components/shared/form-field';
import { StatusBadge, type StatusBadgeStatus } from '@/components/shared/status-badge';
import {
  Timeline,
  TimelineItem,
  type TimelineTone,
} from '@/components/shared/timeline';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useZodForm } from '@/components/shared/use-zod-form';
import { addLocalMonths, compareLocalDates, localDateFromDate } from '@/domain/dates';
import { documentStatus } from '@/domain/documents';
import {
  dueStatus,
  eventHasDowntimeConflict,
  isMaintenanceActive,
  type MaintenanceDueStatus,
} from '@/domain/maintenance';
import {
  maintenanceCompletionFormSchema,
  maintenanceEventFormSchema,
  type MaintenanceCompletionFormValues,
  type MaintenanceEventFormValues,
} from '@/domain/schemas';
import type { Document, LocalDate, MaintenanceEvent, Trip } from '@/domain/types';
import { useAppState } from '@/store';

const localDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

const numberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
});

interface MaintenanceEditorValues {
  title: string;
  ata?: string | undefined;
  recurring: boolean;
  intervalMonths?: number | undefined;
  intervalHours?: number | undefined;
  intervalCycles?: number | undefined;
  lastDate?: string | undefined;
  lastHours?: number | undefined;
  lastCycles?: number | undefined;
  dueDate?: string | undefined;
  downtimeStart?: string | undefined;
  downtimeEnd?: string | undefined;
  downtimeFacility?: string | undefined;
}

const optionalPositiveInteger = z
  .number()
  .int('Use a whole number.')
  .positive('Must be greater than zero.')
  .optional();

const optionalPositiveNumber = z
  .number()
  .finite('Enter a finite number.')
  .positive('Must be greater than zero.')
  .optional();

const optionalNonNegativeNumber = z
  .number()
  .finite('Enter a finite number.')
  .min(0, 'Must be zero or greater.')
  .optional();

const optionalNonNegativeInteger = z
  .number()
  .int('Use a whole number.')
  .min(0, 'Must be zero or greater.')
  .optional();

function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function inputNumber(value: string): number | undefined {
  return value.trim() === '' ? undefined : Number(value);
}

function toMaintenanceFormValues(
  values: MaintenanceEditorValues,
): MaintenanceEventFormValues {
  const ata = values.ata ? optionalText(values.ata) : undefined;
  const interval =
    values.intervalMonths !== undefined ||
    values.intervalHours !== undefined ||
    values.intervalCycles !== undefined
      ? {
          ...(values.intervalMonths !== undefined
            ? { months: values.intervalMonths }
            : {}),
          ...(values.intervalHours !== undefined
            ? { hours: values.intervalHours }
            : {}),
          ...(values.intervalCycles !== undefined
            ? { cycles: values.intervalCycles }
            : {}),
        }
      : undefined;
  const hasLastValue =
    values.lastDate !== undefined ||
    values.lastHours !== undefined ||
    values.lastCycles !== undefined;
  const hasDowntimeValue =
    values.downtimeStart !== undefined ||
    values.downtimeEnd !== undefined ||
    values.downtimeFacility !== undefined;

  return {
    title: values.title,
    ...(ata ? { ata } : {}),
    recurring: values.recurring,
    ...(interval ? { interval } : {}),
    ...(hasLastValue
      ? {
          last: {
            date: values.lastDate ?? '',
            hours: values.lastHours ?? Number.NaN,
            cycles: values.lastCycles ?? Number.NaN,
          },
        }
      : {}),
    ...(values.dueDate ? { dueDate: values.dueDate } : {}),
    ...(hasDowntimeValue
      ? {
          scheduled: {
            start: values.downtimeStart ?? '',
            end: values.downtimeEnd ?? '',
            facility: values.downtimeFacility ?? '',
          },
        }
      : {}),
  };
}

function editorPathForMaintenanceIssue(
  path: PropertyKey[],
): (keyof MaintenanceEditorValues)[] {
  const key = path.map(String).join('.');
  const paths: Record<string, keyof MaintenanceEditorValues> = {
    interval: 'intervalMonths',
    'interval.months': 'intervalMonths',
    'interval.hours': 'intervalHours',
    'interval.cycles': 'intervalCycles',
    last: 'lastDate',
    'last.date': 'lastDate',
    'last.hours': 'lastHours',
    'last.cycles': 'lastCycles',
    scheduled: 'downtimeStart',
    'scheduled.start': 'downtimeStart',
    'scheduled.end': 'downtimeEnd',
    'scheduled.facility': 'downtimeFacility',
  };

  return [paths[key] ?? (path[0] as keyof MaintenanceEditorValues) ?? 'title'];
}

const maintenanceEditorSchema = z
  .object({
    title: z.string(),
    ata: z.string().optional(),
    recurring: z.boolean(),
    intervalMonths: optionalPositiveInteger,
    intervalHours: optionalPositiveNumber,
    intervalCycles: optionalPositiveInteger,
    lastDate: z.string().optional(),
    lastHours: optionalNonNegativeNumber,
    lastCycles: optionalNonNegativeInteger,
    dueDate: z.string().optional(),
    downtimeStart: z.string().optional(),
    downtimeEnd: z.string().optional(),
    downtimeFacility: z.string().optional(),
  })
  .superRefine((values, context) => {
    const hasInterval =
      values.intervalMonths !== undefined ||
      values.intervalHours !== undefined ||
      values.intervalCycles !== undefined;
    const hasCompleteBaseline =
      values.lastDate !== undefined &&
      values.lastHours !== undefined &&
      values.lastCycles !== undefined;

    if (values.recurring && !hasInterval) {
      context.addIssue({
        code: 'custom',
        path: ['intervalMonths'],
        message:
          'A recurring item needs at least one calendar, flight-hour, or cycle interval.',
      });
    }

    if (hasInterval && !hasCompleteBaseline) {
      context.addIssue({
        code: 'custom',
        path: ['lastDate'],
        message:
          'An interval needs the last completion date, flight hours, and cycles.',
      });
    }

    if (!values.recurring && !values.dueDate) {
      context.addIssue({
        code: 'custom',
        path: ['dueDate'],
        message: 'A one-time item needs a due date.',
      });
    }

    const parsed = maintenanceEventFormSchema.safeParse(
      toMaintenanceFormValues(values),
    );
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => {
        context.addIssue({
          code: 'custom',
          path: editorPathForMaintenanceIssue(issue.path),
          message: issue.message,
        });
      });
    }
  })
  .transform((values) => toMaintenanceFormValues(values));

function editorDefaults(item?: MaintenanceEvent): MaintenanceEditorValues {
  return {
    title: item?.title ?? '',
    ata: item?.ata,
    recurring: item?.recurring ?? true,
    intervalMonths: item?.interval?.months,
    intervalHours: item?.interval?.hours,
    intervalCycles: item?.interval?.cycles,
    lastDate: item?.last?.date,
    lastHours: item?.last?.hours,
    lastCycles: item?.last?.cycles,
    dueDate: item?.dueDate,
    downtimeStart: item?.scheduled?.start,
    downtimeEnd: item?.scheduled?.end,
    downtimeFacility: item?.scheduled?.facility,
  };
}

function createMaintenanceId(): string {
  const identifier = globalThis.crypto?.randomUUID?.();
  return identifier
    ? `maintenance-${identifier}`
    : `maintenance-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatLocalDate(value: LocalDate): string {
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number);
  return localDateFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

function formatRemaining(value: number | undefined, unit: string): string {
  if (value === undefined) {
    return '—';
  }

  const quantity = `${numberFormatter.format(Math.abs(value))} ${unit}`;
  return value < 0 ? `${quantity} overdue` : `${quantity} remaining`;
}

function dueProjectionDescription(due: MaintenanceDueStatus): string {
  if (!due.projectedDate) {
    return 'No due limit recorded.';
  }

  if (!due.calendarDueDate) {
    return 'Projected from configured monthly utilization.';
  }

  return due.projectedDate === due.calendarDueDate
    ? 'Calendar due date.'
    : 'Earlier projected limit from configured monthly utilization.';
}

function statusTone(status: StatusBadgeStatus): TimelineTone {
  switch (status) {
    case 'overdue':
    case 'grounded':
    case 'notReady':
      return 'critical';
    case 'dueSoon':
    case 'caution':
    case 'open':
    case 'deferred':
    case 'expiring':
      return 'caution';
    case 'current':
    case 'ready':
    case 'clear':
    case 'closed':
      return 'positive';
    default:
      return 'neutral';
  }
}

function dateIsInRange(date: LocalDate, start: LocalDate, end: LocalDate): boolean {
  return compareLocalDates(date, start) >= 0 && compareLocalDates(date, end) <= 0;
}

function rangesOverlap(
  firstStart: LocalDate,
  firstEnd: LocalDate,
  secondStart: LocalDate,
  secondEnd: LocalDate,
): boolean {
  return (
    compareLocalDates(firstStart, secondEnd) <= 0 &&
    compareLocalDates(firstEnd, secondStart) >= 0
  );
}

function laterDate(left: LocalDate, right: LocalDate): LocalDate {
  return compareLocalDates(left, right) >= 0 ? left : right;
}

function earlierDate(left: LocalDate, right: LocalDate): LocalDate {
  return compareLocalDates(left, right) <= 0 ? left : right;
}

interface EvaluatedMaintenanceItem {
  item: MaintenanceEvent;
  due: MaintenanceDueStatus;
}

interface DowntimeConflict {
  item: MaintenanceEvent;
  trip: Trip;
}

interface TimelineEntry {
  id: string;
  date: LocalDate;
  endDate?: LocalDate | undefined;
  title: string;
  description: string;
  status: StatusBadgeStatus;
  tone: TimelineTone;
}

function sortMaintenanceItems(
  left: EvaluatedMaintenanceItem,
  right: EvaluatedMaintenanceItem,
): number {
  const stateOrder = { overdue: 0, dueSoon: 1, current: 2 } as const;
  const stateDifference = stateOrder[left.due.state] - stateOrder[right.due.state];
  if (stateDifference !== 0) {
    return stateDifference;
  }

  if (left.due.projectedDate && right.due.projectedDate) {
    const dateDifference = compareLocalDates(
      left.due.projectedDate,
      right.due.projectedDate,
    );
    if (dateDifference !== 0) {
      return dateDifference;
    }
  } else if (left.due.projectedDate) {
    return -1;
  } else if (right.due.projectedDate) {
    return 1;
  }

  return left.item.title.localeCompare(right.item.title);
}

function collectDowntimeConflicts(
  maintenance: readonly MaintenanceEvent[],
  trips: readonly Trip[],
  today: LocalDate,
): DowntimeConflict[] {
  const upcomingTrips = trips.filter(
    (trip) => trip.status === 'planned' && compareLocalDates(trip.date, today) >= 0,
  );

  return maintenance.flatMap((item) => {
    if (!isMaintenanceActive(item) || !item.scheduled) {
      return [];
    }

    return upcomingTrips
      .filter((trip) => eventHasDowntimeConflict(item, trip.date))
      .map((trip) => ({ item, trip }));
  });
}

function documentTimelineStatus(
  document: Document,
  today: LocalDate,
): StatusBadgeStatus {
  switch (documentStatus(document, today).state) {
    case 'overdue':
      return 'overdue';
    case 'attention':
      return 'dueSoon';
    case 'compliant':
      return 'current';
  }
}

function createTimelineEntries(
  maintenance: readonly EvaluatedMaintenanceItem[],
  documents: readonly Document[],
  trips: readonly Trip[],
  conflicts: readonly DowntimeConflict[],
  start: LocalDate,
  end: LocalDate,
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];

  maintenance.forEach(({ item, due }) => {
    if (due.projectedDate && dateIsInRange(due.projectedDate, start, end)) {
      entries.push({
        id: `maintenance-due-${item.id}`,
        date: due.projectedDate,
        title: `${item.title} due`,
        description: dueProjectionDescription(due),
        status: due.state,
        tone: statusTone(due.state),
      });
    }

    if (
      item.scheduled &&
      rangesOverlap(item.scheduled.start, item.scheduled.end, start, end)
    ) {
      const conflictingTrips = conflicts.filter(
        (conflict) => conflict.item.id === item.id,
      );
      entries.push({
        id: `downtime-${item.id}`,
        date: laterDate(item.scheduled.start, start),
        endDate: earlierDate(item.scheduled.end, end),
        title: `${item.title} scheduled downtime`,
        description:
          conflictingTrips.length > 0
            ? `Scheduled at ${item.scheduled.facility}. Conflicts with ${conflictingTrips
                .map((conflict) => `${conflict.trip.from}–${conflict.trip.to}`)
                .join(', ')}.`
            : `Scheduled at ${item.scheduled.facility}.`,
        status: conflictingTrips.length > 0 ? 'caution' : 'informational',
        tone: conflictingTrips.length > 0 ? 'caution' : 'neutral',
      });
    }
  });

  documents.forEach((document) => {
    if (!document.expiresOn || !dateIsInRange(document.expiresOn, start, end)) {
      return;
    }

    const status = documentTimelineStatus(document, start);
    entries.push({
      id: `document-${document.id}`,
      date: document.expiresOn,
      title: `${document.name} expires`,
      description: `${document.category}${document.requiredForFlight ? ' · Required for flight' : ''}`,
      status,
      tone: statusTone(status),
    });
  });

  trips.forEach((trip) => {
    if (trip.status !== 'planned' || !dateIsInRange(trip.date, start, end)) {
      return;
    }

    const tripConflicts = conflicts.filter((conflict) => conflict.trip.id === trip.id);
    entries.push({
      id: `trip-${trip.id}`,
      date: trip.date,
      title: `Planned Trip · ${trip.from}–${trip.to}`,
      description:
        tripConflicts.length > 0
          ? `${trip.passengers} passengers. Downtime conflict with ${tripConflicts
              .map((conflict) => conflict.item.title)
              .join(', ')}.`
          : `${trip.passengers} passengers.`,
      status: tripConflicts.length > 0 ? 'caution' : 'current',
      tone: tripConflicts.length > 0 ? 'caution' : 'positive',
    });
  });

  return entries.sort(
    (left, right) =>
      compareLocalDates(left.date, right.date) || left.title.localeCompare(right.title),
  );
}

interface MaintenanceEditorDialogProps {
  item?: MaintenanceEvent | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function MaintenanceEditorDialog({
  item,
  open,
  onOpenChange,
}: MaintenanceEditorDialogProps) {
  const { dispatch } = useAppState();
  const form = useZodForm<MaintenanceEditorValues, MaintenanceEventFormValues>(
    maintenanceEditorSchema,
    {
      defaultValues: editorDefaults(item),
      mode: 'onSubmit',
      reValidateMode: 'onChange',
    },
  );
  const formId = useId();
  const { control, formState, handleSubmit, reset } = form;

  useEffect(() => {
    if (open) {
      reset(editorDefaults(item));
    }
  }, [item, open, reset]);

  const submit = (values: MaintenanceEventFormValues) => {
    const record: MaintenanceEvent = {
      ...(item ?? { id: createMaintenanceId() }),
      ...values,
    };

    if (item) {
      dispatch({ type: 'updateMaintenance', payload: record });
      toast.success('Maintenance item updated.');
    } else {
      dispatch({ type: 'createMaintenance', payload: record });
      toast.success('Maintenance item added.');
    }

    onOpenChange(false);
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>
            {item ? 'Edit maintenance item' : 'Add maintenance item'}
          </DialogTitle>
        </DialogHeader>

        <form
          className="grid gap-6"
          id={formId}
          onSubmit={handleSubmit(submit)}
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField control={control} label="Maintenance item" name="title">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  onBlur={field.onBlur}
                  onChange={(event) => field.onChange(event.target.value)}
                  ref={field.ref}
                  value={field.value}
                />
              )}
            </FormField>

            <FormField control={control} label="ATA chapter" name="ata">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  onBlur={field.onBlur}
                  onChange={(event) => field.onChange(optionalText(event.target.value))}
                  ref={field.ref}
                  value={field.value ?? ''}
                />
              )}
            </FormField>
          </div>

          <FormField control={control} label="Recurring item" name="recurring">
            {({ describedBy, field, inputId, invalid }) => (
              <div className="flex items-center gap-3">
                <Checkbox
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  checked={field.value}
                  id={inputId}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  ref={field.ref}
                />
              </div>
            )}
          </FormField>

          <fieldset className="grid gap-4 rounded-lg border border-border p-4">
            <legend className="px-1 text-sm font-medium">Interval limits</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                control={control}
                label="Calendar months"
                name="intervalMonths"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min={1}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(inputNumber(event.target.value))
                    }
                    ref={field.ref}
                    step={1}
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField control={control} label="Flight hours" name="intervalHours">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min={0}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(inputNumber(event.target.value))
                    }
                    ref={field.ref}
                    step={0.1}
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField control={control} label="Cycles" name="intervalCycles">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min={1}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(inputNumber(event.target.value))
                    }
                    ref={field.ref}
                    step={1}
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
            </div>
          </fieldset>

          <fieldset className="grid gap-4 rounded-lg border border-border p-4">
            <legend className="px-1 text-sm font-medium">
              Last completion baseline
            </legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField control={control} label="Completion date" name="lastDate">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.target.value))
                    }
                    ref={field.ref}
                    type="date"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField
                control={control}
                label="Aircraft flight hours"
                name="lastHours"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min={0}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(inputNumber(event.target.value))
                    }
                    ref={field.ref}
                    step={0.1}
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField control={control} label="Aircraft cycles" name="lastCycles">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min={0}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(inputNumber(event.target.value))
                    }
                    ref={field.ref}
                    step={1}
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
            </div>
          </fieldset>

          <FormField control={control} label="Explicit due date" name="dueDate">
            {({ describedBy, field, inputId, invalid }) => (
              <Input
                aria-describedby={describedBy}
                aria-invalid={invalid}
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={(event) => field.onChange(optionalText(event.target.value))}
                ref={field.ref}
                type="date"
                value={field.value ?? ''}
              />
            )}
          </FormField>

          <fieldset className="grid gap-4 rounded-lg border border-border p-4">
            <legend className="px-1 text-sm font-medium">Scheduled downtime</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={control} label="Downtime starts" name="downtimeStart">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.target.value))
                    }
                    ref={field.ref}
                    type="date"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField control={control} label="Downtime ends" name="downtimeEnd">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    name={field.name}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.target.value))
                    }
                    ref={field.ref}
                    type="date"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
            </div>
            <FormField control={control} label="Facility" name="downtimeFacility">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  name={field.name}
                  onBlur={field.onBlur}
                  onChange={(event) => field.onChange(optionalText(event.target.value))}
                  ref={field.ref}
                  value={field.value ?? ''}
                />
              )}
            </FormField>
          </fieldset>
        </form>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} type="button" variant="outline">
            Cancel
          </Button>
          <Button disabled={formState.isSubmitting} form={formId} type="submit">
            {item ? 'Save changes' : 'Add maintenance item'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface MaintenanceCompletionDialogProps {
  item?: MaintenanceEvent | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: LocalDate;
}

function MaintenanceCompletionDialog({
  item,
  open,
  onOpenChange,
  today,
}: MaintenanceCompletionDialogProps) {
  const { dispatch, state } = useAppState();
  const form = useZodForm<
    MaintenanceCompletionFormValues,
    MaintenanceCompletionFormValues
  >(maintenanceCompletionFormSchema, {
    defaultValues: { completedOn: today },
    mode: 'onSubmit',
  });
  const formId = useId();
  const { control, formState, handleSubmit, reset } = form;

  useEffect(() => {
    if (open) {
      reset({ completedOn: today });
    }
  }, [open, reset, today]);

  if (!item) {
    return null;
  }

  const submit = (values: MaintenanceCompletionFormValues) => {
    dispatch({
      type: 'completeMaintenance',
      payload: { id: item.id, completion: values },
    });
    toast.success(
      item.recurring
        ? 'Recurring maintenance completed and next limits calculated.'
        : 'One-time maintenance moved to history.',
    );
    onOpenChange(false);
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Complete maintenance item</DialogTitle>
        </DialogHeader>

        <form
          className="grid gap-4"
          id={formId}
          onSubmit={handleSubmit(submit)}
          noValidate
        >
          <p className="rounded-md border border-border bg-secondary/50 p-3 text-sm text-muted-foreground">
            Current aircraft totals: {numberFormatter.format(state.aircraft.hours)}{' '}
            flight hours · {numberFormatter.format(state.aircraft.cycles)} cycles
          </p>
          <FormField control={control} label="Completion date" name="completedOn">
            {({ describedBy, field, inputId, invalid }) => (
              <Input
                aria-describedby={describedBy}
                aria-invalid={invalid}
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={(event) => field.onChange(event.target.value)}
                ref={field.ref}
                type="date"
                value={field.value}
              />
            )}
          </FormField>
        </form>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} type="button" variant="outline">
            Cancel
          </Button>
          <Button disabled={formState.isSubmitting} form={formId} type="submit">
            Complete item
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface DueListProps {
  items: readonly EvaluatedMaintenanceItem[];
  conflictsByItemId: ReadonlyMap<string, readonly DowntimeConflict[]>;
  onComplete: (item: MaintenanceEvent) => void;
  onEdit: (item: MaintenanceEvent) => void;
}

function MaintenanceDueList({
  items,
  conflictsByItemId,
  onComplete,
  onEdit,
}: DueListProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Due maintenance</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {items.length === 0 ? (
          <p className="px-6 text-sm text-muted-foreground">
            No active maintenance items.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Item</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Days</TableHead>
                <TableHead>Flight hours</TableHead>
                <TableHead>Cycles</TableHead>
                <TableHead>Projected due</TableHead>
                <TableHead className="pr-6 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map(({ item, due }) => {
                const conflicts = conflictsByItemId.get(item.id) ?? [];
                return (
                  <TableRow key={item.id}>
                    <TableCell className="pl-6 whitespace-normal">
                      <p className="font-medium text-foreground">{item.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.ata ? `ATA ${item.ata}` : 'No ATA chapter'}
                        {item.recurring ? ' · Recurring' : ' · One-time'}
                      </p>
                      {conflicts.length > 0 ? (
                        <p className="mt-2 flex items-start gap-1.5 text-xs text-status-caution">
                          <CircleAlertIcon
                            aria-hidden="true"
                            className="mt-0.5 size-3.5 shrink-0"
                          />
                          Downtime conflicts with {conflicts.length} upcoming{' '}
                          {conflicts.length === 1 ? 'Trip' : 'Trips'}.
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={due.state} />
                    </TableCell>
                    <TableCell>{formatRemaining(due.daysLeft, 'days')}</TableCell>
                    <TableCell>{formatRemaining(due.hoursLeft, 'hours')}</TableCell>
                    <TableCell>{formatRemaining(due.cyclesLeft, 'cycles')}</TableCell>
                    <TableCell className="whitespace-normal">
                      {due.projectedDate ? (
                        <div>
                          <time
                            className="font-medium text-foreground"
                            dateTime={due.projectedDate}
                          >
                            {formatLocalDate(due.projectedDate)}
                          </time>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {dueProjectionDescription(due)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">No due limit</span>
                      )}
                    </TableCell>
                    <TableCell className="pr-6">
                      <div className="flex justify-end gap-2">
                        <Button
                          aria-label={`Edit ${item.title}`}
                          onClick={() => onEdit(item)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          <PencilIcon aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          aria-label={`Complete ${item.title}`}
                          onClick={() => onComplete(item)}
                          size="sm"
                          type="button"
                        >
                          <CheckCircle2Icon aria-hidden="true" />
                          Complete
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

interface TimelinePanelProps {
  entries: readonly TimelineEntry[];
  start: LocalDate;
  end: LocalDate;
}

function MaintenanceTimeline({ entries, start, end }: TimelinePanelProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDaysIcon aria-hidden="true" className="size-4" />
          18-month planning timeline
        </CardTitle>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No planning milestones in this window.
          </p>
        ) : (
          <Timeline
            label={`Maintenance planning timeline from ${start} through ${end}`}
          >
            {entries.map((entry) => (
              <TimelineItem
                date={entry.date}
                description={entry.description}
                {...(entry.endDate ? { endDate: entry.endDate } : {})}
                key={entry.id}
                status={entry.status}
                title={entry.title}
                tone={entry.tone}
              />
            ))}
          </Timeline>
        )}
      </CardContent>
    </Card>
  );
}

interface HistoryPanelProps {
  items: readonly MaintenanceEvent[];
}

function MaintenanceHistory({ items }: HistoryPanelProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock3Icon aria-hidden="true" className="size-4" />
          One-time maintenance history
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No completed one-time maintenance items.
          </p>
        ) : (
          <ul
            className="divide-y divide-border"
            aria-label="Completed one-time maintenance items"
          >
            {items.map((item) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                key={item.id}
              >
                <div>
                  <p className="font-medium text-foreground">{item.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {item.ata ? `ATA ${item.ata} · ` : ''}
                    Completed{' '}
                    {item.completedOn ? (
                      <time dateTime={item.completedOn}>
                        {formatLocalDate(item.completedOn)}
                      </time>
                    ) : (
                      'on an unrecorded date'
                    )}
                  </p>
                </div>
                <StatusBadge label="Completed" status="informational" />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Maintenance planning screen. It derives due status, utilization projections, and conflict
 * warnings from stored records so planning results cannot drift from the underlying state.
 */
export function MaintenanceScreen() {
  const { state } = useAppState();
  const today = localDateFromDate(new Date());
  const timelineEnd = addLocalMonths(today, 18);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTarget, setEditorTarget] = useState<MaintenanceEvent | undefined>(
    undefined,
  );
  const [completionTarget, setCompletionTarget] = useState<
    MaintenanceEvent | undefined
  >(undefined);

  const activeMaintenance = useMemo(
    () =>
      state.maintenance
        .filter(isMaintenanceActive)
        .map((item) => ({
          item,
          due: dueStatus(item, state.aircraft, state.settings, today),
        }))
        .sort(sortMaintenanceItems),
    [state.aircraft, state.maintenance, state.settings, today],
  );

  const history = useMemo(
    () =>
      state.maintenance
        .filter((item) => !isMaintenanceActive(item))
        .sort((left, right) => {
          if (left.completedOn && right.completedOn) {
            return compareLocalDates(right.completedOn, left.completedOn);
          }
          if (left.completedOn) {
            return -1;
          }
          if (right.completedOn) {
            return 1;
          }
          return left.title.localeCompare(right.title);
        }),
    [state.maintenance],
  );

  const downtimeConflicts = useMemo(
    () => collectDowntimeConflicts(state.maintenance, state.trips, today),
    [state.maintenance, state.trips, today],
  );

  const conflictsByItemId = useMemo(() => {
    const conflicts = new Map<string, readonly DowntimeConflict[]>();
    downtimeConflicts.forEach((conflict) => {
      const existing = conflicts.get(conflict.item.id) ?? [];
      conflicts.set(conflict.item.id, [...existing, conflict]);
    });
    return conflicts;
  }, [downtimeConflicts]);

  const timelineEntries = useMemo(
    () =>
      createTimelineEntries(
        activeMaintenance,
        state.documents,
        state.trips,
        downtimeConflicts,
        today,
        timelineEnd,
      ),
    [
      activeMaintenance,
      downtimeConflicts,
      state.documents,
      state.trips,
      timelineEnd,
      today,
    ],
  );

  const openNewItem = () => {
    setEditorTarget(undefined);
    setEditorOpen(true);
  };

  const openEditItem = (item: MaintenanceEvent) => {
    setEditorTarget(item);
    setEditorOpen(true);
  };

  return (
    <section aria-labelledby="maintenance-title" className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium tracking-wide text-muted-foreground">
            <WrenchIcon aria-hidden="true" className="size-4" />
            {state.aircraft.tail} maintenance planning
          </div>
          <h1
            className="mt-2 text-2xl font-semibold tracking-tight"
            id="maintenance-title"
          >
            Maintenance
          </h1>
        </div>
        <Button onClick={openNewItem} type="button">
          <PlusIcon aria-hidden="true" />
          Add maintenance
        </Button>
      </div>

      {downtimeConflicts.length > 0 ? (
        <Alert className="border-status-caution/60 bg-status-caution/10 text-status-caution">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>Scheduled downtime conflicts with upcoming Trips</AlertTitle>
          <AlertDescription className="text-status-caution/90">
            <ul className="list-disc space-y-1 pl-5">
              {downtimeConflicts.map((conflict) => (
                <li key={`${conflict.item.id}-${conflict.trip.id}`}>
                  <time dateTime={conflict.trip.date}>
                    {formatLocalDate(conflict.trip.date)}
                  </time>{' '}
                  · {conflict.trip.from}–{conflict.trip.to} overlaps{' '}
                  {conflict.item.title} at {conflict.item.scheduled?.facility}.
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <MaintenanceDueList
        conflictsByItemId={conflictsByItemId}
        items={activeMaintenance}
        onComplete={setCompletionTarget}
        onEdit={openEditItem}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(20rem,0.8fr)]">
        <MaintenanceTimeline
          entries={timelineEntries}
          end={timelineEnd}
          start={today}
        />
        <MaintenanceHistory items={history} />
      </div>

      <MaintenanceEditorDialog
        item={editorTarget}
        onOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) {
            setEditorTarget(undefined);
          }
        }}
        open={editorOpen}
      />
      <MaintenanceCompletionDialog
        item={completionTarget}
        onOpenChange={(open) => {
          if (!open) {
            setCompletionTarget(undefined);
          }
        }}
        open={completionTarget !== undefined}
        today={today}
      />
    </section>
  );
}

export default MaintenanceScreen;
