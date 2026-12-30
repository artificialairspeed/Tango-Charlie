import { useState } from 'react';
import { CircleAlertIcon, PlusIcon, WrenchIcon } from 'lucide-react';
import { toast } from 'sonner';

import { FormDialog } from '@/components/shared/confirmation-dialog';
import { FormField } from '@/components/shared/form-field';
import { StatusBadge } from '@/components/shared/status-badge';
import { useZodForm } from '@/components/shared/use-zod-form';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { localDateFromDate } from '@/domain/dates';
import {
  closeSquawkFormSchema,
  deferralFormSchema,
  squawkFormSchema,
  type CloseSquawkFormValues,
  type DeferralFormValues,
  type SquawkFormValues,
} from '@/domain/schemas';
import { canDeferSquawk } from '@/domain/squawks';
import type { Squawk, SquawkSeverity, SquawkStatus } from '@/domain/types';
import { useAppState } from '@/store';

type SquawkFilter = 'all' | SquawkStatus;

interface ValidationFeedback {
  title: string;
  description: string;
}

const squawkFilters: Array<{ value: SquawkFilter; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'open', label: 'Open' },
  { value: 'deferred', label: 'Deferred' },
  { value: 'closed', label: 'Closed' },
];

function today(): string {
  return localDateFromDate(new Date());
}

function createSquawkDefaults(): SquawkFormValues {
  return {
    title: '',
    description: '',
    ata: '',
    severity: 'minor',
    reportedOn: today(),
    airworthy: true,
    required: false,
    grounding: false,
  };
}

function createDeferralDefaults(): DeferralFormValues {
  const currentDate = today();

  return {
    deferredOn: currentDate,
    deadline: currentDate,
    deferralReason: '',
    melCategory: undefined,
  };
}

function createClosureDefaults(): CloseSquawkFormValues {
  return {
    closedOn: today(),
    correctiveAction: '',
  };
}

function createSquawkId(existingSquawks: readonly Squawk[]): string {
  const randomPart =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const baseId = `squawk-${randomPart}`;
  let candidate = baseId;
  let suffix = 2;

  while (existingSquawks.some((squawk) => squawk.id === candidate)) {
    candidate = `${baseId}-${suffix}`;
    suffix += 1;
  }

  return candidate;
}

function isSquawkFilter(value: string): value is SquawkFilter {
  return squawkFilters.some((filter) => filter.value === value);
}

function formatSeverity(severity: SquawkSeverity): string {
  return `${severity.charAt(0).toUpperCase()}${severity.slice(1)}`;
}

function SquawkDetails({ squawk }: { squawk: Squawk }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
      <div>
        <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          ATA chapter
        </dt>
        <dd className="mt-1 font-medium">{squawk.ata}</dd>
      </div>
      <div>
        <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Severity
        </dt>
        <dd className="mt-1">{formatSeverity(squawk.severity)}</dd>
      </div>
      <div>
        <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Reported
        </dt>
        <dd className="mt-1">{squawk.reportedOn}</dd>
      </div>
      <div>
        <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Review flags
        </dt>
        <dd className="mt-1">
          {squawk.grounding || squawk.severity === 'grounding'
            ? 'Grounding'
            : squawk.required
              ? 'Required item'
              : squawk.airworthy
                ? 'Airworthy recorded'
                : 'Airworthiness review needed'}
        </dd>
      </div>
      {squawk.status === 'deferred' ? (
        <>
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Deferred
            </dt>
            <dd className="mt-1">{squawk.deferredOn ?? 'Not recorded'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Repair deadline
            </dt>
            <dd className="mt-1">{squawk.deadline ?? 'Not recorded'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              MEL category
            </dt>
            <dd className="mt-1">{squawk.melCategory ?? 'Not recorded'}</dd>
          </div>
          <div className="sm:col-span-2 xl:col-span-4">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Deferral reason
            </dt>
            <dd className="mt-1 whitespace-pre-wrap">
              {squawk.deferralReason ?? 'Not recorded'}
            </dd>
          </div>
        </>
      ) : null}
      {squawk.status === 'closed' ? (
        <>
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Closed
            </dt>
            <dd className="mt-1">{squawk.closedOn ?? 'Not recorded'}</dd>
          </div>
          <div className="sm:col-span-2 xl:col-span-3">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Corrective action
            </dt>
            <dd className="mt-1 whitespace-pre-wrap">
              {squawk.correctiveAction ?? 'Not recorded'}
            </dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}

/**
 * Records local Squawk tracking data. Deferral and closure transitions are validated with the
 * domain schemas before the state reducer receives them.
 */
export function SquawksScreen() {
  const { dispatch, state } = useAppState();
  const [filter, setFilter] = useState<SquawkFilter>('all');
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [deferralTargetId, setDeferralTargetId] = useState<string | undefined>(
    undefined,
  );
  const [closureTargetId, setClosureTargetId] = useState<string | undefined>(undefined);
  const [validationFeedback, setValidationFeedback] = useState<
    ValidationFeedback | undefined
  >(undefined);

  const addForm = useZodForm<SquawkFormValues, SquawkFormValues>(squawkFormSchema, {
    defaultValues: createSquawkDefaults(),
  });
  const deferralForm = useZodForm<DeferralFormValues, DeferralFormValues>(
    deferralFormSchema,
    {
      defaultValues: createDeferralDefaults(),
    },
  );
  const closureForm = useZodForm<CloseSquawkFormValues, CloseSquawkFormValues>(
    closeSquawkFormSchema,
    { defaultValues: createClosureDefaults() },
  );

  const filteredSquawks = state.squawks
    .filter((squawk) => filter === 'all' || squawk.status === filter)
    .sort((left, right) => right.reportedOn.localeCompare(left.reportedOn));

  function handleAddDialogOpenChange(open: boolean) {
    setAddDialogOpen(open);

    if (open) {
      setValidationFeedback(undefined);
      addForm.reset(createSquawkDefaults());
    }
  }

  function handleDeferralDialogOpenChange(open: boolean) {
    if (!open) {
      setDeferralTargetId(undefined);
      deferralForm.reset(createDeferralDefaults());
    }
  }

  function handleClosureDialogOpenChange(open: boolean) {
    if (!open) {
      setClosureTargetId(undefined);
      closureForm.reset(createClosureDefaults());
    }
  }

  function showDeferralRejection(description: string) {
    setValidationFeedback({
      title: 'Deferral was not recorded',
      description,
    });
    toast.error('Deferral was not recorded', { description });
  }

  function handleRequestDeferral(squawk: Squawk) {
    const eligibility = canDeferSquawk(squawk);
    if (!eligibility.allowed) {
      showDeferralRejection(
        eligibility.reason ?? 'This Squawk is not eligible for a recorded Deferral.',
      );
      return;
    }

    setValidationFeedback(undefined);
    deferralForm.reset({
      deferredOn: squawk.deferredOn ?? today(),
      deadline: squawk.deadline ?? today(),
      deferralReason: squawk.deferralReason ?? '',
      melCategory: squawk.melCategory,
    });
    setDeferralTargetId(squawk.id);
  }

  function handleAddSquawk(values: SquawkFormValues) {
    dispatch({
      type: 'createSquawk',
      payload: {
        ...values,
        id: createSquawkId(state.squawks),
        status: 'open',
      },
    });
    setAddDialogOpen(false);
    addForm.reset(createSquawkDefaults());
    toast.success('Squawk added');
  }

  function handleRecordDeferral(values: DeferralFormValues) {
    if (!deferralTargetId) {
      return;
    }

    const currentSquawk = state.squawks.find(
      (squawk) => squawk.id === deferralTargetId,
    );
    if (!currentSquawk) {
      showDeferralRejection('The selected Squawk is no longer available.');
      setDeferralTargetId(undefined);
      return;
    }

    const eligibility = canDeferSquawk(currentSquawk);
    if (!eligibility.allowed) {
      showDeferralRejection(
        eligibility.reason ?? 'This Squawk is not eligible for a recorded Deferral.',
      );
      setDeferralTargetId(undefined);
      return;
    }

    dispatch({
      type: 'recordDeferral',
      payload: { id: currentSquawk.id, deferral: values },
    });
    setDeferralTargetId(undefined);
    deferralForm.reset(createDeferralDefaults());
    toast.success('Deferral recorded');
  }

  function handleCloseSquawk(values: CloseSquawkFormValues) {
    if (!closureTargetId) {
      return;
    }

    const currentSquawk = state.squawks.find((squawk) => squawk.id === closureTargetId);
    if (!currentSquawk || currentSquawk.status === 'closed') {
      setValidationFeedback({
        title: 'Squawk was not closed',
        description: 'The selected Squawk is no longer available to close.',
      });
      setClosureTargetId(undefined);
      return;
    }

    dispatch({
      type: 'closeSquawk',
      payload: { id: currentSquawk.id, closure: values },
    });
    setClosureTargetId(undefined);
    closureForm.reset(createClosureDefaults());
    toast.success('Squawk closed');
  }

  return (
    <section aria-labelledby="squawks-title" className="grid gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium tracking-wide text-muted-foreground">
            {state.aircraft.tail}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight" id="squawks-title">
            Squawks
          </h1>
        </div>
        <Button onClick={() => handleAddDialogOpenChange(true)}>
          <PlusIcon aria-hidden="true" />
          Add Squawk
        </Button>
      </div>

      {validationFeedback ? (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>{validationFeedback.title}</AlertTitle>
          <AlertDescription>{validationFeedback.description}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid gap-2">
            <CardTitle>Tracked Squawks</CardTitle>
          </div>
          <div className="grid gap-2 sm:w-48">
            <label className="text-sm font-medium" htmlFor="squawk-status-filter">
              Status filter
            </label>
            <Select
              onValueChange={(value) => {
                if (isSquawkFilter(value)) {
                  setFilter(value);
                }
              }}
              value={filter}
            >
              <SelectTrigger className="w-full" id="squawk-status-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {squawkFilters.map((statusFilter) => (
                  <SelectItem key={statusFilter.value} value={statusFilter.value}>
                    {statusFilter.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {filteredSquawks.length > 0 ? (
            <ul className="grid gap-4" aria-label="Squawk records">
              {filteredSquawks.map((squawk) => (
                <li
                  className="rounded-lg border border-border bg-secondary/35 p-4 sm:p-5"
                  key={squawk.id}
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold">{squawk.title}</h2>
                          <StatusBadge status={squawk.status} />
                        </div>
                        {squawk.description ? (
                          <p className="mt-2 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                            {squawk.description}
                          </p>
                        ) : null}
                      </div>
                      {squawk.status !== 'closed' ? (
                        <div className="flex flex-wrap gap-2 sm:justify-end">
                          <Button
                            onClick={() => handleRequestDeferral(squawk)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            {squawk.status === 'deferred'
                              ? 'Update Deferral'
                              : 'Record Deferral'}
                          </Button>
                          <Button
                            onClick={() => {
                              setValidationFeedback(undefined);
                              closureForm.reset({
                                closedOn: today(),
                                correctiveAction: '',
                              });
                              setClosureTargetId(squawk.id);
                            }}
                            size="sm"
                            type="button"
                            variant="secondary"
                          >
                            <WrenchIcon aria-hidden="true" />
                            Close
                          </Button>
                        </div>
                      ) : null}
                    </div>
                    <SquawkDetails squawk={squawk} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
              <p className="font-medium">
                No {filter === 'all' ? '' : `${filter} `}Squawks found.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <FormDialog
        onOpenChange={handleAddDialogOpenChange}
        onSubmit={(event) => void addForm.handleSubmit(handleAddSquawk)(event)}
        open={addDialogOpen}
        submitLabel="Add Squawk"
        title="Add Squawk"
      >
        <div className="grid gap-5">
          <FormField control={addForm.control} label="Title" name="title">
            {({ describedBy, field, inputId, invalid }) => (
              <Input
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                autoComplete="off"
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={field.onChange}
                required
                value={field.value}
              />
            )}
          </FormField>
          <FormField control={addForm.control} label="Description" name="description">
            {({ describedBy, field, inputId, invalid }) => (
              <Textarea
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={field.onChange}
                rows={3}
                value={field.value}
              />
            )}
          </FormField>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField control={addForm.control} label="ATA chapter" name="ata">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  autoComplete="off"
                  id={inputId}
                  name={field.name}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                  required
                  value={field.value}
                />
              )}
            </FormField>
            <FormField control={addForm.control} label="Severity" name="severity">
              {({ describedBy, field, inputId, invalid }) => (
                <Select
                  onValueChange={(value) => {
                    const severity = value as SquawkSeverity;
                    field.onChange(severity);
                    if (severity === 'grounding') {
                      addForm.setValue('grounding', true, { shouldDirty: true });
                    }
                  }}
                  value={field.value}
                >
                  <SelectTrigger
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    className="w-full"
                    id={inputId}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minor">Minor</SelectItem>
                    <SelectItem value="major">Major</SelectItem>
                    <SelectItem value="grounding">Grounding</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </FormField>
            <FormField
              control={addForm.control}
              label="Reported date"
              name="reportedOn"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  id={inputId}
                  name={field.name}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                  required
                  type="date"
                  value={field.value}
                />
              )}
            </FormField>
          </div>
          <div className="grid gap-4 rounded-md border border-border bg-secondary/30 p-4">
            <FormField
              control={addForm.control}
              label="Grounding flag"
              name="grounding"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <div className="flex items-start gap-3">
                  <Checkbox
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    checked={field.value}
                    id={inputId}
                    name={field.name}
                    onBlur={field.onBlur}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                </div>
              )}
            </FormField>
            <FormField
              control={addForm.control}
              label="Airworthy recorded"
              name="airworthy"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <div className="flex items-start gap-3">
                  <Checkbox
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    checked={field.value}
                    id={inputId}
                    name={field.name}
                    onBlur={field.onBlur}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                </div>
              )}
            </FormField>
            <FormField control={addForm.control} label="Required item" name="required">
              {({ describedBy, field, inputId, invalid }) => (
                <div className="flex items-start gap-3">
                  <Checkbox
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    checked={field.value}
                    id={inputId}
                    name={field.name}
                    onBlur={field.onBlur}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                </div>
              )}
            </FormField>
          </div>
        </div>
      </FormDialog>

      <FormDialog
        onOpenChange={handleDeferralDialogOpenChange}
        onSubmit={(event) =>
          void deferralForm.handleSubmit(handleRecordDeferral)(event)
        }
        open={deferralTargetId !== undefined}
        submitLabel="Record Deferral"
        title="Record Deferral"
      >
        <div className="grid gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              control={deferralForm.control}
              label="Deferral date"
              name="deferredOn"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  id={inputId}
                  name={field.name}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                  required
                  type="date"
                  value={field.value}
                />
              )}
            </FormField>
            <FormField
              control={deferralForm.control}
              label="User-entered repair deadline"
              name="deadline"
            >
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  id={inputId}
                  name={field.name}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                  required
                  type="date"
                  value={field.value}
                />
              )}
            </FormField>
          </div>
          <FormField
            control={deferralForm.control}
            label="Deferral reason"
            name="deferralReason"
          >
            {({ describedBy, field, inputId, invalid }) => (
              <Textarea
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={field.onChange}
                required
                rows={4}
                value={field.value}
              />
            )}
          </FormField>
          <FormField
            control={deferralForm.control}
            label="MEL category"
            name="melCategory"
          >
            {({ describedBy, field, inputId, invalid }) => (
              <Select
                onValueChange={(value) =>
                  field.onChange(value === 'none' ? undefined : value)
                }
                value={field.value ?? 'none'}
              >
                <SelectTrigger
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className="w-full"
                  id={inputId}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No MEL category recorded</SelectItem>
                  <SelectItem value="A">A</SelectItem>
                  <SelectItem value="B">B</SelectItem>
                  <SelectItem value="C">C</SelectItem>
                  <SelectItem value="D">D</SelectItem>
                </SelectContent>
              </Select>
            )}
          </FormField>
        </div>
      </FormDialog>

      <FormDialog
        onOpenChange={handleClosureDialogOpenChange}
        onSubmit={(event) => void closureForm.handleSubmit(handleCloseSquawk)(event)}
        open={closureTargetId !== undefined}
        submitLabel="Close Squawk"
        title="Close Squawk"
      >
        <div className="grid gap-5">
          <FormField control={closureForm.control} label="Closure date" name="closedOn">
            {({ describedBy, field, inputId, invalid }) => (
              <Input
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={field.onChange}
                required
                type="date"
                value={field.value}
              />
            )}
          </FormField>
          <FormField
            control={closureForm.control}
            label="Corrective action"
            name="correctiveAction"
          >
            {({ describedBy, field, inputId, invalid }) => (
              <Textarea
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={field.onChange}
                required
                rows={4}
                value={field.value}
              />
            )}
          </FormField>
        </div>
      </FormDialog>
    </section>
  );
}
