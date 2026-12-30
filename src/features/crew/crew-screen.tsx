import { useEffect, useId, useMemo, useState } from 'react';
import type { Control } from 'react-hook-form';
import { PencilIcon, PlusIcon } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { FormField, StatusBadge, useZodForm } from '@/components/shared';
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
import {
  advisoryCurrency,
  type AdvisoryCurrencyKey,
  type AdvisoryCurrencyResult,
  type AdvisoryCurrencyStatus,
} from '@/domain/currency';
import { localDateFromDate } from '@/domain/dates';
import {
  currencyActivityFormSchema,
  pilotFormSchema,
  type CurrencyActivityFormValues,
  type PilotFormValues,
} from '@/domain/schemas';
import type {
  CurrencyActivity,
  LocalDate,
  Pilot,
  PilotRole,
  TrainingKind,
  TrainingRecord,
} from '@/domain/types';
import { useAppState } from '@/store';

const trainingKinds: Array<{ value: TrainingKind; label: string }> = [
  { value: 'initial', label: 'Initial' },
  { value: 'recurrent', label: 'Recurrent' },
  { value: 'initialOrRecurrent', label: 'Initial or recurrent' },
  { value: 'unspecified', label: 'Unspecified' },
];

const roleLabels: Record<PilotRole, string> = {
  chiefPilot: 'Chief Pilot',
  pilot: 'Pilot',
};

const currencyRows: Array<{
  key: AdvisoryCurrencyKey;
  label: string;
  legalSensitive: boolean;
}> = [
  { key: 'medical', label: 'Medical', legalSensitive: true },
  {
    key: 'annual61_58',
    label: 'Annual 14 CFR 61.58 proficiency check',
    legalSensitive: true,
  },
  {
    key: 'phenomType61_58',
    label: 'Type proficiency check',
    legalSensitive: true,
  },
  { key: 'day', label: 'Day Landing_Currency', legalSensitive: false },
  { key: 'night', label: 'Night Landing_Currency', legalSensitive: false },
  { key: 'instrument', label: 'Instrument_Currency', legalSensitive: false },
];

interface PilotEditorValues {
  name: string;
  role: PilotRole;
  certificateLevel: 'ATP' | 'none';
  typeRatingsText: string;
  medicalExpiresOn?: string | undefined;
  annual61_58ValidThrough?: string | undefined;
  phenomType61_58ValidThrough?: string | undefined;
  trainingKind: TrainingKind;
  trainingCompletedOn?: string | undefined;
  trainingCompletedMonth?: string | undefined;
  trainingNotes?: string | undefined;
}

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function typeRatingsFromText(value: string): string[] {
  return value
    .split(',')
    .map((rating) => rating.trim())
    .filter((rating) => rating.length > 0);
}

function toPilotFormValues(values: PilotEditorValues): PilotFormValues {
  return {
    name: values.name,
    role: values.role,
    ...(values.certificateLevel === 'ATP' ? { certificateLevel: 'ATP' as const } : {}),
    typeRatings: typeRatingsFromText(values.typeRatingsText),
    ...(values.medicalExpiresOn ? { medicalExpiresOn: values.medicalExpiresOn } : {}),
    ...(values.annual61_58ValidThrough
      ? { annual61_58ValidThrough: values.annual61_58ValidThrough }
      : {}),
    ...(values.phenomType61_58ValidThrough
      ? { phenomType61_58ValidThrough: values.phenomType61_58ValidThrough }
      : {}),
    training: [
      {
        id: 'crew-training-form',
        kind: values.trainingKind,
        ...(values.trainingCompletedOn
          ? { completedOn: values.trainingCompletedOn }
          : {}),
        ...(values.trainingCompletedMonth
          ? { completedMonth: values.trainingCompletedMonth }
          : {}),
        ...(optionalText(values.trainingNotes)
          ? { notes: optionalText(values.trainingNotes) }
          : {}),
      },
    ],
  };
}

function pilotEditorPathForIssue(path: PropertyKey[]): keyof PilotEditorValues {
  const key = path.map(String).join('.');
  const mappedPaths: Record<string, keyof PilotEditorValues> = {
    'typeRatings.0': 'typeRatingsText',
    training: 'trainingCompletedOn',
    'training.0': 'trainingCompletedOn',
    'training.0.completedOn': 'trainingCompletedOn',
    'training.0.completedMonth': 'trainingCompletedMonth',
    'training.0.notes': 'trainingNotes',
  };

  return mappedPaths[key] ?? (path[0] as keyof PilotEditorValues) ?? 'name';
}

const pilotEditorSchema = z
  .object({
    name: z.string(),
    role: z.enum(['chiefPilot', 'pilot']),
    certificateLevel: z.enum(['ATP', 'none']),
    typeRatingsText: z.string(),
    medicalExpiresOn: z.string().optional(),
    annual61_58ValidThrough: z.string().optional(),
    phenomType61_58ValidThrough: z.string().optional(),
    trainingKind: z.enum(['initial', 'recurrent', 'initialOrRecurrent', 'unspecified']),
    trainingCompletedOn: z.string().optional(),
    trainingCompletedMonth: z.string().optional(),
    trainingNotes: z.string().optional(),
  })
  .superRefine((values, context) => {
    const parsed = pilotFormSchema.safeParse(toPilotFormValues(values));

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        context.addIssue({
          code: 'custom',
          path: [pilotEditorPathForIssue(issue.path)],
          message: issue.message,
        });
      }
    }
  })
  .transform((values) => toPilotFormValues(values));

const currencyActivityEntryFormSchema = currencyActivityFormSchema.refine(
  (activity) =>
    activity.dayLandings > 0 ||
    activity.nightFullStopLandings > 0 ||
    activity.approaches > 0 ||
    activity.holdingProcedures ||
    activity.courseTracking,
  {
    message:
      'Record at least one qualifying landing, approach, holding procedure, or course-tracking activity.',
    path: ['dayLandings'],
  },
);

function latestTrainingRecord(
  records: readonly TrainingRecord[],
): TrainingRecord | undefined {
  return [...records].sort((left, right) => {
    const leftDate = left.completedOn ?? `${left.completedMonth ?? ''}-00`;
    const rightDate = right.completedOn ?? `${right.completedMonth ?? ''}-00`;
    return rightDate.localeCompare(leftDate) || right.id.localeCompare(left.id);
  })[0];
}

function pilotEditorDefaults(pilot?: Pilot): PilotEditorValues {
  const training = pilot ? latestTrainingRecord(pilot.training) : undefined;

  return {
    name: pilot?.name ?? '',
    role: pilot?.role ?? 'pilot',
    certificateLevel: pilot?.certificateLevel ?? 'none',
    typeRatingsText: pilot?.typeRatings.join(', ') ?? '',
    medicalExpiresOn: pilot?.medicalExpiresOn,
    annual61_58ValidThrough: pilot?.annual61_58ValidThrough,
    phenomType61_58ValidThrough: pilot?.phenomType61_58ValidThrough,
    trainingKind: training?.kind ?? 'unspecified',
    trainingCompletedOn: training?.completedOn,
    trainingCompletedMonth: training?.completedMonth,
    trainingNotes: training?.notes,
  };
}

function activityDefaults(today: LocalDate): CurrencyActivityFormValues {
  return {
    date: today,
    dayLandings: 0,
    nightFullStopLandings: 0,
    approaches: 0,
    holdingProcedures: false,
    courseTracking: false,
  };
}

function createUniqueId(prefix: string, existingIds: readonly string[]): string {
  const randomPart =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const base = `${prefix}-${randomPart}`;
  let candidate = base;
  let suffix = 2;

  while (existingIds.includes(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }

  return candidate;
}

function createPilotId(pilots: readonly Pilot[]): string {
  return createUniqueId(
    'pilot',
    pilots.map((pilot) => pilot.id),
  );
}

function createTrainingRecordId(pilots: readonly Pilot[]): string {
  return createUniqueId(
    'training',
    pilots.flatMap((pilot) => pilot.training.map((record) => record.id)),
  );
}

function createCurrencyActivityId(pilot: Pilot): string {
  return createUniqueId(
    'currency',
    pilot.activity.map((activity) => activity.id),
  );
}

function profileFromForm(
  values: PilotFormValues,
): Pick<
  Pilot,
  | 'name'
  | 'role'
  | 'certificateLevel'
  | 'typeRatings'
  | 'medicalExpiresOn'
  | 'annual61_58ValidThrough'
  | 'phenomType61_58ValidThrough'
> {
  return {
    name: values.name,
    role: values.role,
    certificateLevel: values.certificateLevel,
    typeRatings: values.typeRatings,
    medicalExpiresOn: values.medicalExpiresOn,
    annual61_58ValidThrough: values.annual61_58ValidThrough,
    phenomType61_58ValidThrough: values.phenomType61_58ValidThrough,
  };
}

function formatTrainingKind(kind: TrainingKind): string {
  return trainingKinds.find((entry) => entry.value === kind)?.label ?? 'Unspecified';
}

function formatTrainingCompletion(record: TrainingRecord): string {
  if (record.completedOn) {
    return `Completed ${record.completedOn}`;
  }

  if (record.completedMonth) {
    return `Completed ${record.completedMonth} (month recorded)`;
  }

  return 'Completion date not recorded';
}

function formatActivity(activity: CurrencyActivity): string {
  const entries: string[] = [];

  if (activity.dayLandings > 0) {
    entries.push(
      `${activity.dayLandings} day ${activity.dayLandings === 1 ? 'landing' : 'landings'}`,
    );
  }
  if (activity.nightFullStopLandings > 0) {
    entries.push(
      `${activity.nightFullStopLandings} night full-stop ${
        activity.nightFullStopLandings === 1 ? 'landing' : 'landings'
      }`,
    );
  }
  if (activity.approaches > 0) {
    entries.push(
      `${activity.approaches} ${activity.approaches === 1 ? 'approach' : 'approaches'}`,
    );
  }
  if (activity.holdingProcedures) {
    entries.push('holding procedures');
  }
  if (activity.courseTracking) {
    entries.push('course tracking');
  }

  return entries.join(' · ');
}

function currencyStatusBadge(status: AdvisoryCurrencyStatus) {
  if (status.valid) {
    return (
      <StatusBadge
        label={status.advisory ? 'Estimated current' : 'Current'}
        status="current"
      />
    );
  }

  if (status.through) {
    return (
      <StatusBadge
        label={status.advisory ? 'Estimated expired' : 'Expired'}
        status="expired"
      />
    );
  }

  return (
    <StatusBadge
      label={status.advisory ? 'Needs activity' : 'Not entered'}
      status="caution"
    />
  );
}

interface CurrencyTableProps {
  currency: AdvisoryCurrencyResult;
}

function CurrencyTable({ currency }: CurrencyTableProps) {
  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[46rem]">
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Valid through</TableHead>
            <TableHead>Source</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {currencyRows.map((row) => {
            const status = currency[row.key];

            return (
              <TableRow key={row.key}>
                <TableCell className="font-medium">{row.label}</TableCell>
                <TableCell>{currencyStatusBadge(status)}</TableCell>
                <TableCell className="tabular-nums">
                  {status.through ?? 'Not recorded'}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {row.legalSensitive
                    ? 'User-entered valid-through date'
                    : 'Estimate from qualifying Currency_Activity'}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

interface TrainingSummaryProps {
  training: readonly TrainingRecord[];
}

function TrainingSummary({ training }: TrainingSummaryProps) {
  const records = [...training].sort((left, right) => {
    const leftDate = left.completedOn ?? `${left.completedMonth ?? ''}-00`;
    const rightDate = right.completedOn ?? `${right.completedMonth ?? ''}-00`;
    return rightDate.localeCompare(leftDate) || right.id.localeCompare(left.id);
  });

  if (records.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No training records are stored.
      </p>
    );
  }

  return (
    <ul className="grid gap-3" aria-label="Training records">
      {records.map((record, index) => (
        <li
          className="rounded-md border border-border bg-background/35 p-3"
          key={record.id}
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">
              {index === 0 ? 'Latest training record' : 'Training record'} ·{' '}
              {formatTrainingKind(record.kind)}
            </p>
            <StatusBadge label="Informational" status="informational" />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatTrainingCompletion(record)}
          </p>
          {record.notes ? (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
              {record.notes}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

interface ActivityHistoryProps {
  activity: readonly CurrencyActivity[];
}

function ActivityHistory({ activity }: ActivityHistoryProps) {
  const recentActivity = [...activity]
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) || right.id.localeCompare(left.id),
    )
    .slice(0, 5);

  if (recentActivity.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No Currency_Activity has been logged for this pilot.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label="Recent Currency_Activity">
      {recentActivity.map((record) => (
        <li
          className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:justify-between"
          key={record.id}
        >
          <p className="font-medium tabular-nums">{record.date}</p>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            {formatActivity(record)}
          </p>
        </li>
      ))}
    </ul>
  );
}

interface PilotEditorDialogProps {
  open: boolean;
  pilot?: Pilot | undefined;
  onOpenChange: (open: boolean) => void;
}

function PilotEditorDialog({ open, pilot, onOpenChange }: PilotEditorDialogProps) {
  const { dispatch, state } = useAppState();
  const form = useZodForm<PilotEditorValues, PilotFormValues>(pilotEditorSchema, {
    defaultValues: pilotEditorDefaults(pilot),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });
  const formId = useId();
  const { control, formState, handleSubmit, reset } = form;
  const fieldControl = control as unknown as Control<PilotEditorValues>;

  useEffect(() => {
    if (open) {
      reset(pilotEditorDefaults(pilot));
    }
  }, [open, pilot, reset]);

  function savePilot(values: PilotFormValues) {
    const draftTraining = values.training[0];
    if (!draftTraining) {
      return;
    }

    const profile = profileFromForm(values);
    const currentTraining = pilot ? latestTrainingRecord(pilot.training) : undefined;
    const trainingRecord: TrainingRecord = {
      ...draftTraining,
      id: currentTraining?.id ?? createTrainingRecordId(state.pilots),
    };

    if (pilot) {
      const training = currentTraining
        ? pilot.training.map((record) =>
            record.id === currentTraining.id ? trainingRecord : record,
          )
        : [...pilot.training, trainingRecord];
      dispatch({
        type: 'updatePilot',
        payload: { ...pilot, ...profile, training },
      });
      toast.success(`${profile.name}'s qualification profile was updated.`);
    } else {
      dispatch({
        type: 'createPilot',
        payload: {
          id: createPilotId(state.pilots),
          ...profile,
          training: [trainingRecord],
          activity: [],
        },
      });
      toast.success(`${profile.name} was added to Crew.`);
    }

    onOpenChange(false);
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{pilot ? 'Edit pilot' : 'Add pilot'}</DialogTitle>
        </DialogHeader>

        <form
          className="grid gap-6"
          id={formId}
          noValidate
          onSubmit={handleSubmit(savePilot)}
        >
          <fieldset className="grid gap-4 rounded-lg border border-border p-4">
            <legend className="px-1 text-sm font-medium">Qualification profile</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={fieldControl} label="Pilot name" name="name">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    autoComplete="name"
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={field.onChange}
                    ref={field.ref}
                    value={field.value}
                  />
                )}
              </FormField>
              <FormField control={fieldControl} label="Crew role" name="role">
                {({ describedBy, field, inputId, invalid }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="w-full"
                      id={inputId}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="chiefPilot">Chief Pilot</SelectItem>
                      <SelectItem value="pilot">Pilot</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <FormField
                control={fieldControl}
                label="Certificate level"
                name="certificateLevel"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="w-full"
                      id={inputId}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        No certificate level recorded
                      </SelectItem>
                      <SelectItem value="ATP">ATP</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <FormField
                control={fieldControl}
                label="Type ratings"
                name="typeRatingsText"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    autoComplete="off"
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={field.onChange}
                    ref={field.ref}
                    value={field.value}
                  />
                )}
              </FormField>
            </div>
          </fieldset>

          <fieldset className="grid gap-4 rounded-lg border border-border p-4">
            <legend className="px-1 text-sm font-medium">
              User-entered valid-through dates
            </legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                control={fieldControl}
                label="Medical valid through"
                name="medicalExpiresOn"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.currentTarget.value))
                    }
                    ref={field.ref}
                    type="date"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField
                control={fieldControl}
                label="Annual 14 CFR 61.58 valid through"
                name="annual61_58ValidThrough"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.currentTarget.value))
                    }
                    ref={field.ref}
                    type="date"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField
                control={fieldControl}
                label="Type proficiency valid through"
                name="phenomType61_58ValidThrough"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.currentTarget.value))
                    }
                    ref={field.ref}
                    type="date"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
            </div>
          </fieldset>

          <fieldset className="grid gap-4 rounded-lg border border-border p-4">
            <legend className="px-1 text-sm font-medium">Latest training record</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                control={fieldControl}
                label="Training type"
                name="trainingKind"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="w-full"
                      id={inputId}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {trainingKinds.map((kind) => (
                        <SelectItem key={kind.value} value={kind.value}>
                          {kind.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              <FormField
                control={fieldControl}
                label="Completion date"
                name="trainingCompletedOn"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.currentTarget.value))
                    }
                    ref={field.ref}
                    type="date"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField
                control={fieldControl}
                label="Completion month"
                name="trainingCompletedMonth"
              >
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={(event) =>
                      field.onChange(optionalText(event.currentTarget.value))
                    }
                    ref={field.ref}
                    type="month"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
            </div>
            <FormField
              control={fieldControl}
              label="Training notes"
              name="trainingNotes"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  onBlur={field.onBlur}
                  onChange={(event) =>
                    field.onChange(optionalText(event.currentTarget.value))
                  }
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
            {pilot ? 'Save pilot' : 'Add pilot'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface CurrencyActivityDialogProps {
  pilot?: Pilot | undefined;
  today: LocalDate;
  onOpenChange: (open: boolean) => void;
}

function CurrencyActivityDialog({
  pilot,
  today,
  onOpenChange,
}: CurrencyActivityDialogProps) {
  const { dispatch } = useAppState();
  const form = useZodForm<CurrencyActivityFormValues, CurrencyActivityFormValues>(
    currencyActivityEntryFormSchema,
    {
      defaultValues: activityDefaults(today),
      mode: 'onSubmit',
      reValidateMode: 'onChange',
    },
  );
  const formId = useId();
  const { control, formState, handleSubmit, reset } = form;
  const fieldControl = control;
  const open = pilot !== undefined;

  useEffect(() => {
    if (open) {
      reset(activityDefaults(today));
    }
  }, [open, pilot?.id, reset, today]);

  function saveActivity(values: CurrencyActivityFormValues) {
    if (!pilot) {
      return;
    }

    dispatch({
      type: 'logCurrencyActivity',
      payload: {
        id: pilot.id,
        activity: {
          id: createCurrencyActivityId(pilot),
          ...values,
        },
      },
    });
    toast.success(`Currency_Activity was recorded for ${pilot.name}.`);
    onOpenChange(false);
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>Log Currency_Activity</DialogTitle>
        </DialogHeader>

        <form
          className="grid gap-6"
          id={formId}
          noValidate
          onSubmit={handleSubmit(saveActivity)}
        >
          <FormField control={fieldControl} label="Activity date" name="date">
            {({ describedBy, field, inputId, invalid }) => (
              <Input
                aria-describedby={describedBy}
                aria-invalid={invalid}
                id={inputId}
                onBlur={field.onBlur}
                onChange={field.onChange}
                ref={field.ref}
                type="date"
                value={field.value}
              />
            )}
          </FormField>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              control={fieldControl}
              label="Qualifying day landings"
              name="dayLandings"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  min="0"
                  onBlur={field.onBlur}
                  onChange={(event) =>
                    field.onChange(Number(event.currentTarget.value))
                  }
                  ref={field.ref}
                  step="1"
                  type="number"
                  value={field.value}
                />
              )}
            </FormField>
            <FormField
              control={fieldControl}
              label="Qualifying night full-stop landings"
              name="nightFullStopLandings"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  min="0"
                  onBlur={field.onBlur}
                  onChange={(event) =>
                    field.onChange(Number(event.currentTarget.value))
                  }
                  ref={field.ref}
                  step="1"
                  type="number"
                  value={field.value}
                />
              )}
            </FormField>
            <FormField
              control={fieldControl}
              label="Qualifying instrument approaches"
              name="approaches"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  min="0"
                  onBlur={field.onBlur}
                  onChange={(event) =>
                    field.onChange(Number(event.currentTarget.value))
                  }
                  ref={field.ref}
                  step="1"
                  type="number"
                  value={field.value}
                />
              )}
            </FormField>
          </div>

          <div className="grid gap-4 rounded-lg border border-border bg-secondary/35 p-4 sm:grid-cols-2">
            <FormField
              control={fieldControl}
              label="Qualifying holding procedures"
              name="holdingProcedures"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <div className="flex items-start gap-3">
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
            <FormField
              control={fieldControl}
              label="Qualifying course tracking"
              name="courseTracking"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <div className="flex items-start gap-3">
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
          </div>
        </form>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} type="button" variant="outline">
            Cancel
          </Button>
          <Button disabled={formState.isSubmitting} form={formId} type="submit">
            Save Currency_Activity
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface PilotCardProps {
  pilot: Pilot;
  today: LocalDate;
  onEdit: (pilot: Pilot) => void;
  onLogActivity: (pilot: Pilot) => void;
}

function PilotCard({ pilot, today, onEdit, onLogActivity }: PilotCardProps) {
  const currency = advisoryCurrency(pilot, today);
  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{pilot.name}</CardTitle>
            <StatusBadge label={roleLabels[pilot.role]} status="informational" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => onLogActivity(pilot)}
            size="sm"
            type="button"
            variant="outline"
          >
            Log Currency_Activity
          </Button>
          <Button
            onClick={() => onEdit(pilot)}
            size="sm"
            type="button"
            variant="secondary"
          >
            <PencilIcon aria-hidden="true" />
            Edit pilot
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section aria-labelledby={`${pilot.id}-profile`} className="grid gap-3">
          <h2 className="font-semibold" id={`${pilot.id}-profile`}>
            Qualification profile
          </h2>
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Role
              </dt>
              <dd className="mt-1 font-medium">{roleLabels[pilot.role]}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Certificate
              </dt>
              <dd className="mt-1 font-medium">
                {pilot.certificateLevel ?? 'Not recorded'}
              </dd>
            </div>
            <div className="sm:col-span-1">
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Type ratings
              </dt>
              <dd className="mt-1 font-medium">
                {pilot.typeRatings.length > 0
                  ? pilot.typeRatings.join(', ')
                  : 'Not recorded'}
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby={`${pilot.id}-training`} className="grid gap-3">
          <div>
            <h2 className="font-semibold" id={`${pilot.id}-training`}>
              Training summaries
            </h2>
          </div>
          <TrainingSummary training={pilot.training} />
        </section>

        <section aria-labelledby={`${pilot.id}-currency`} className="grid gap-3">
          <div>
            <h2 className="font-semibold" id={`${pilot.id}-currency`}>
              Currency review
            </h2>
          </div>
          <CurrencyTable currency={currency} />
        </section>

        <section aria-labelledby={`${pilot.id}-activity`} className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold" id={`${pilot.id}-activity`}>
                Recent Currency_Activity
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {pilot.activity.length === 1
                  ? '1 saved activity record.'
                  : `${pilot.activity.length} saved activity records.`}
              </p>
            </div>
          </div>
          <ActivityHistory activity={pilot.activity} />
        </section>
      </CardContent>
    </Card>
  );
}

/**
 * Displays local pilot qualification records and calculated currency summaries.
 */
export function CrewScreen() {
  const { state } = useAppState();
  const [today] = useState(() => localDateFromDate(new Date()));
  const [pilotEditorOpen, setPilotEditorOpen] = useState(false);
  const [editingPilotId, setEditingPilotId] = useState<string | undefined>(undefined);
  const [activityPilotId, setActivityPilotId] = useState<string | undefined>(undefined);

  const pilots = useMemo(
    () =>
      [...state.pilots].sort(
        (left, right) =>
          Number(left.role !== 'chiefPilot') - Number(right.role !== 'chiefPilot') ||
          left.name.localeCompare(right.name),
      ),
    [state.pilots],
  );
  const editingPilot = state.pilots.find((pilot) => pilot.id === editingPilotId);
  const activityPilot = state.pilots.find((pilot) => pilot.id === activityPilotId);

  function openAddPilot() {
    setEditingPilotId(undefined);
    setPilotEditorOpen(true);
  }

  function openEditPilot(pilot: Pilot) {
    setEditingPilotId(pilot.id);
    setPilotEditorOpen(true);
  }

  function handlePilotEditorOpenChange(open: boolean) {
    setPilotEditorOpen(open);
    if (!open) {
      setEditingPilotId(undefined);
    }
  }

  function handleActivityDialogOpenChange(open: boolean) {
    if (!open) {
      setActivityPilotId(undefined);
    }
  }

  return (
    <section aria-labelledby="crew-title" className="grid gap-6">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium tracking-wide text-muted-foreground">
            Pilot records
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight" id="crew-title">
            Crew
          </h1>
        </div>
        <Button onClick={openAddPilot} type="button">
          <PlusIcon aria-hidden="true" />
          Add pilot
        </Button>
      </header>

      {pilots.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="font-medium">No pilot profiles are stored.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6">
          {pilots.map((pilot) => (
            <PilotCard
              key={pilot.id}
              onEdit={openEditPilot}
              onLogActivity={(selectedPilot) => setActivityPilotId(selectedPilot.id)}
              pilot={pilot}
              today={today}
            />
          ))}
        </div>
      )}

      <PilotEditorDialog
        onOpenChange={handlePilotEditorOpenChange}
        open={pilotEditorOpen}
        pilot={editingPilot}
      />
      <CurrencyActivityDialog
        onOpenChange={handleActivityDialogOpenChange}
        pilot={activityPilot}
        today={today}
      />
    </section>
  );
}
