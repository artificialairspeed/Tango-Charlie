import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';

import { airportByCode, SEED_AIRPORTS } from '@/data/airports';
import { FormField } from '@/components/shared/form-field';
import { StatusBadge } from '@/components/shared/status-badge';
import { useZodForm } from '@/components/shared/use-zod-form';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import { Textarea } from '@/components/ui/textarea';
import { compareLocalDates, isLocalDate, localDateFromDate } from '@/domain/dates';
import {
  buildOperationsRoadmap,
  createRoadmapWindow,
  filterOperationsRoadmap,
  ROADMAP_ITEM_TYPES,
  type RoadmapFilter,
  type RoadmapWindow,
} from '@/domain/operations-roadmap';
import { localDateSchema, tripCompletionFormSchema, type TripCompletionFormValues } from '@/domain/schemas';
import {
  estimateTrip,
  formatFuelWeight,
  greatCircleNm,
  requiresFuelStop,
} from '@/domain/trips';
import { tripCheck, type TripCheckResult } from '@/domain/tripCheck';
import type { LocalDate, Settings, Trip } from '@/domain/types';
import { useAppState } from '@/store';

import { OperationsRoadmap } from './operations-roadmap';

const airportCodeSchema = z.string().trim().min(1, 'Required.').max(8);
const optionalAirportCodeSchema = z.string().trim().max(8);
const nonNegativeNumberSchema = z.number().finite().min(0, 'Must be zero or greater.');
const nonNegativeIntegerSchema = z
  .number()
  .finite()
  .int('Must be a whole number.')
  .min(0, 'Must be zero or greater.');

const tripPlannerFormSchema = z.object({
  date: localDateSchema,
  from: airportCodeSchema,
  to: airportCodeSchema,
  passengers: nonNegativeIntegerSchema,
  picId: z.string().trim().min(1, 'Select a PIC.'),
  arrival: z.enum(['day', 'night']),
  manualDistanceNm: nonNegativeNumberSchema.optional(),
  alternate: optionalAirportCodeSchema,
  alternateManualDistanceNm: nonNegativeNumberSchema.optional(),
  notes: z.string().trim().max(4000),
});

type TripPlannerFormValues = z.infer<typeof tripPlannerFormSchema>;

interface ResolvedDistance {
  distanceNm?: number | undefined;
  calculated: boolean;
}

interface PlannerDraft {
  date: LocalDate;
  from: string;
  to: string;
  passengers: number;
  picId: string;
  arrival: 'day' | 'night';
  distanceNm: number;
  alternate?: string | undefined;
  alternateNm?: number | undefined;
  notes?: string | undefined;
}

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeAirportCode(value: string): string {
  return value.trim().toUpperCase();
}

function numberFromInput(value: string): number | undefined {
  if (value === '') {
    return undefined;
  }

  return Number(value);
}

function roundPlanningValue(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

function formatNm(value: number): string {
  return `${formatNumber(value)} NM`;
}

function formatHours(value: number): string {
  return `${value.toFixed(2)} hr`;
}

function resolveDistance(
  fromCode: string,
  toCode: string,
  manuallyEnteredDistance: number | undefined,
): ResolvedDistance {
  const origin = airportByCode(fromCode);
  const destination = airportByCode(toCode);

  if (origin && destination) {
    return {
      distanceNm: greatCircleNm(origin, destination),
      calculated: true,
    };
  }

  return {
    ...(manuallyEnteredDistance !== undefined
      ? { distanceNm: manuallyEnteredDistance }
      : {}),
    calculated: false,
  };
}

function createPlannerDraft(values: TripPlannerFormValues): PlannerDraft | undefined {
  if (!isLocalDate(values.date)) {
    return undefined;
  }

  const from = normalizeAirportCode(values.from);
  const to = normalizeAirportCode(values.to);
  const routeDistance = resolveDistance(from, to, values.manualDistanceNm);
  if (routeDistance.distanceNm === undefined) {
    return undefined;
  }

  const alternate = optionalText(values.alternate);
  const alternateDistance = alternate
    ? resolveDistance(to, normalizeAirportCode(alternate), values.alternateManualDistanceNm)
    : undefined;
  if (alternate && alternateDistance?.distanceNm === undefined) {
    return undefined;
  }

  return {
    date: values.date,
    from,
    to,
    passengers: values.passengers,
    picId: values.picId,
    arrival: values.arrival,
    distanceNm: routeDistance.distanceNm,
    ...(alternate
      ? {
          alternate: normalizeAirportCode(alternate),
          alternateNm: alternateDistance?.distanceNm,
        }
      : {}),
    ...(optionalText(values.notes) ? { notes: optionalText(values.notes) } : {}),
  };
}

function createPlannedTrip(id: string, draft: PlannerDraft, settings: Settings): Trip {
  const estimate = estimateTrip(draft.distanceNm, settings, draft.alternateNm ?? 0);

  return {
    id,
    status: 'planned',
    date: draft.date,
    from: draft.from,
    to: draft.to,
    passengers: draft.passengers,
    distanceNm: roundPlanningValue(draft.distanceNm),
    plannedHours: roundPlanningValue(estimate.hours),
    plannedFuelLb: roundPlanningValue(estimate.tripFuelLb),
    planningFuelTotalLb: roundPlanningValue(estimate.planningFuelTotalLb),
    picId: draft.picId,
    arrival: draft.arrival,
    ...(draft.alternate
      ? { alternate: draft.alternate, alternateNm: roundPlanningValue(draft.alternateNm ?? 0) }
      : {}),
    ...(draft.notes ? { notes: draft.notes } : {}),
  };
}

function createRecordId(prefix: string): string {
  const randomPart = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${prefix}-${randomPart}`;
}

function plannerDefaults(location: string, picId: string, today: LocalDate): TripPlannerFormValues {
  return {
    date: today,
    from: location,
    to: '',
    passengers: 0,
    picId,
    arrival: 'day',
    alternate: '',
    notes: '',
  };
}

function completionDefaults(): Partial<TripCompletionFormValues> {
  return {
    notes: '',
    qualifyingDayLanding: false,
    qualifyingNightFullStopLanding: false,
    approaches: 0,
    holdingTracking: false,
  };
}

interface TripCheckSummaryProps {
  result: TripCheckResult;
}

function TripCheckSummary({ result }: TripCheckSummaryProps) {
  return (
    <div className="grid gap-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Trip_Check</span>
        <StatusBadge status={result.result} />
      </div>
      {result.reasons.length > 0 ? (
        <ul className="grid list-disc gap-1 pl-5 text-sm leading-6 text-muted-foreground">
          {result.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm leading-6 text-muted-foreground">No Trip_Check reasons were found.</p>
      )}
    </div>
  );
}

interface UpcomingTripCardProps {
  trip: Trip;
  picName: string;
  check: TripCheckResult;
  usableFuelLb: number;
  onComplete: (trip: Trip) => void;
}

function UpcomingTripCard({
  trip,
  picName,
  check,
  usableFuelLb,
  onComplete,
}: UpcomingTripCardProps) {
  const fuelStopNeeded = trip.planningFuelTotalLb > usableFuelLb;

  return (
    <article className="grid gap-5 rounded-lg border border-border bg-secondary/35 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{trip.date}</p>
          <h3 className="mt-1 text-lg font-semibold">
            {trip.from} to {trip.to}
          </h3>
        </div>
        <StatusBadge status={check.result} />
      </div>

      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">PIC</dt>
          <dd className="mt-1 font-medium">{picName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Passengers / arrival</dt>
          <dd className="mt-1 font-medium">
            {trip.passengers} / {trip.arrival}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Distance / planned time</dt>
          <dd className="mt-1 font-medium">
            {formatNm(trip.distanceNm)} / {formatHours(trip.plannedHours)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Planning fuel total</dt>
          <dd className="mt-1 font-medium">{formatFuelWeight(trip.planningFuelTotalLb)}</dd>
        </div>
        {trip.alternate ? (
          <div>
            <dt className="text-muted-foreground">Alternate segment</dt>
            <dd className="mt-1 font-medium">
              {trip.alternate} / {formatNm(trip.alternateNm ?? 0)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-muted-foreground">Planned Trip_Fuel</dt>
          <dd className="mt-1 font-medium">{formatFuelWeight(trip.plannedFuelLb)}</dd>
        </div>
      </dl>

      {fuelStopNeeded ? (
        <Alert variant="destructive">
          <AlertTitle>Fuel stop planning warning</AlertTitle>
          <AlertDescription>
            {formatFuelWeight(trip.planningFuelTotalLb)} exceeds the configured usable-fuel
            capacity of {formatFuelWeight(usableFuelLb)}.
          </AlertDescription>
        </Alert>
      ) : null}

      <TripCheckSummary result={check} />

      <div>
        <Button onClick={() => onComplete(trip)} type="button">
          Complete Trip
        </Button>
      </div>
    </article>
  );
}

interface TripCompletionDialogProps {
  trip?: Trip | undefined;
  onClose: () => void;
}

function TripCompletionDialog({ trip, onClose }: TripCompletionDialogProps) {
  const { dispatch } = useAppState();
  const form = useZodForm<TripCompletionFormValues, TripCompletionFormValues>(
    tripCompletionFormSchema,
    { defaultValues: completionDefaults() },
  );

  useEffect(() => {
    if (trip) {
      form.reset(completionDefaults());
    }
  }, [form, trip]);

  const handleComplete = form.handleSubmit((values) => {
    if (!trip) {
      return;
    }

    dispatch({
      type: 'completeTrip',
      payload: {
        id: trip.id,
        completion: {
          actualHours: values.actualHours,
          burnedFuelLb: values.burnedFuelLb,
          fuelCostUsd: values.fuelCostUsd,
          ...(optionalText(values.notes) ? { notes: optionalText(values.notes) } : {}),
          qualifyingDayLanding:
            trip.arrival === 'day' && values.qualifyingDayLanding === true,
          qualifyingNightFullStopLanding:
            trip.arrival === 'night' && values.qualifyingNightFullStopLanding === true,
          approaches: values.approaches ?? 0,
          holdingTracking: values.holdingTracking === true,
        },
      },
    });
    toast.success(`${trip.from} to ${trip.to} was recorded in the Trip Log.`);
    onClose();
  });

  return (
    <Dialog onOpenChange={(open) => (!open ? onClose() : undefined)} open={trip !== undefined}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Complete {trip ? `${trip.from} to ${trip.to}` : 'Trip'}</DialogTitle>
        </DialogHeader>

        {trip ? (
          <form className="grid gap-5" onSubmit={handleComplete} noValidate>
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} label="Actual flight hours" name="actualHours">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min="0"
                    onBlur={field.onBlur}
                    onChange={(event) => field.onChange(numberFromInput(event.currentTarget.value))}
                    ref={field.ref}
                    step="0.01"
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField control={form.control} label="Burned Trip_Fuel (lb)" name="burnedFuelLb">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min="0"
                    onBlur={field.onBlur}
                    onChange={(event) => field.onChange(numberFromInput(event.currentTarget.value))}
                    ref={field.ref}
                    step="1"
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
              <FormField control={form.control} label="Fuel cost (USD)" name="fuelCostUsd">
                {({ describedBy, field, inputId, invalid }) => (
                  <Input
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    min="0"
                    onBlur={field.onBlur}
                    onChange={(event) => field.onChange(numberFromInput(event.currentTarget.value))}
                    ref={field.ref}
                    step="0.01"
                    type="number"
                    value={field.value ?? ''}
                  />
                )}
              </FormField>
            </div>

            <div className="grid gap-4 rounded-lg border border-border bg-secondary/35 p-4">
              <div>
                <h3 className="font-medium">Confirmed Currency_Activity</h3>
              </div>

              {trip.arrival === 'day' ? (
                <FormField
                  control={form.control}
                  label="Confirm qualifying day landing"
                  name="qualifyingDayLanding"
                >
                  {({ describedBy, field, inputId, invalid }) => (
                    <Checkbox
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      checked={field.value === true}
                      id={inputId}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                  )}
                </FormField>
              ) : (
                <FormField
                  control={form.control}
                  label="Confirm qualifying night full-stop landing"
                  name="qualifyingNightFullStopLanding"
                >
                  {({ describedBy, field, inputId, invalid }) => (
                    <Checkbox
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      checked={field.value === true}
                      id={inputId}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                  )}
                </FormField>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  label="Confirmed qualifying instrument approaches"
                  name="approaches"
                >
                  {({ describedBy, field, inputId, invalid }) => (
                    <Input
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      id={inputId}
                      min="0"
                      onBlur={field.onBlur}
                      onChange={(event) => field.onChange(numberFromInput(event.currentTarget.value))}
                      ref={field.ref}
                      step="1"
                      type="number"
                      value={field.value ?? ''}
                    />
                  )}
                </FormField>
                <FormField
                  control={form.control}
                  label="Confirm qualifying holding procedures and course tracking"
                  name="holdingTracking"
                >
                  {({ describedBy, field, inputId, invalid }) => (
                    <Checkbox
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      checked={field.value === true}
                      id={inputId}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                  )}
                </FormField>
              </div>
            </div>

            <FormField control={form.control} label="Completion notes" name="notes">
              {({ describedBy, field, inputId, invalid }) => (
                <Textarea
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  id={inputId}
                  onBlur={field.onBlur}
                  onChange={field.onChange}
                  ref={field.ref}
                  value={field.value ?? ''}
                />
              )}
            </FormField>

            <DialogFooter>
              <Button onClick={onClose} type="button" variant="outline">
                Cancel
              </Button>
              <Button type="submit">Record completed Trip</Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Plans one flight leg at a time and records a completion through the shared state transaction. */
export function TripPlanner() {
  const { dispatch, state } = useAppState();
  const [today] = useState(() => localDateFromDate(new Date()));
  const [roadmapWindow, setRoadmapWindow] = useState<RoadmapWindow>(() =>
    createRoadmapWindow('18m', today),
  );
  const [roadmapFilter, setRoadmapFilter] = useState<RoadmapFilter>(() => ({
    itemTypes: ROADMAP_ITEM_TYPES,
  }));
  const [tripToCompleteId, setTripToCompleteId] = useState<string | undefined>(undefined);
  const initialPicId = state.pilots[0]?.id ?? '';
  const form = useZodForm<TripPlannerFormValues, TripPlannerFormValues>(tripPlannerFormSchema, {
    defaultValues: plannerDefaults(state.aircraft.location, initialPicId, today),
  });
  const values = form.watch();

  const draft = useMemo(() => createPlannerDraft(values), [values]);
  const previewTrip = useMemo(
    () =>
      draft
        ? createPlannedTrip('trip-planner-preview', draft, state.settings)
        : undefined,
    [draft, state.settings],
  );
  const previewCheck = useMemo(
    () =>
      previewTrip
        ? tripCheck(
            { ...state, trips: [...state.trips, previewTrip] },
            previewTrip.id,
            today,
          )
        : undefined,
    [previewTrip, state, today],
  );
  const plannedTrips = useMemo(
    () =>
      state.trips
        .filter((trip) => trip.status === 'planned')
        .sort((left, right) => compareLocalDates(left.date, right.date)),
    [state.trips],
  );
  const roadmapEntries = useMemo(
    () => buildOperationsRoadmap(state, today, roadmapWindow),
    [roadmapWindow, state, today],
  );
  const filteredRoadmapEntries = useMemo(
    () => filterOperationsRoadmap(roadmapEntries, roadmapFilter),
    [roadmapEntries, roadmapFilter],
  );
  const tripToComplete = plannedTrips.find((trip) => trip.id === tripToCompleteId);
  const routeDistance = resolveDistance(
    normalizeAirportCode(values.from ?? ''),
    normalizeAirportCode(values.to ?? ''),
    values.manualDistanceNm,
  );
  const alternate = optionalText(values.alternate);
  const alternateDistance = alternate
    ? resolveDistance(
        normalizeAirportCode(values.to ?? ''),
        normalizeAirportCode(alternate),
        values.alternateManualDistanceNm,
      )
    : undefined;
  const estimate = previewTrip
    ? estimateTrip(previewTrip.distanceNm, state.settings, previewTrip.alternateNm ?? 0)
    : undefined;
  const fuelStopNeeded = estimate
    ? requiresFuelStop(estimate, state.settings.usableFuelLb)
    : false;

  const handlePlanTrip = form.handleSubmit((submittedValues) => {
    if (submittedValues.passengers > state.settings.seats) {
      form.setError('passengers', {
        type: 'validate',
        message: `Passenger count exceeds the configured ${state.settings.seats}-seat capacity.`,
      });
      return;
    }

    const submittedDraft = createPlannerDraft(submittedValues);
    if (!submittedDraft) {
      const alternateCode = optionalText(submittedValues.alternate);
      if (alternateCode && alternateDistance?.distanceNm === undefined) {
        form.setError('alternateManualDistanceNm', {
          type: 'validate',
          message: 'Enter the alternate segment distance when both airports are not in the list.',
        });
      } else {
        form.setError('manualDistanceNm', {
          type: 'validate',
          message: 'Enter the route distance when both airports are not in the list.',
        });
      }
      return;
    }

    const plannedTrip = createPlannedTrip(createRecordId('trip'), submittedDraft, state.settings);
    dispatch({ type: 'createTrip', payload: plannedTrip });
    toast.success(`${plannedTrip.from} to ${plannedTrip.to} was added to upcoming Trips.`);
    form.reset(plannerDefaults(state.aircraft.location, submittedValues.picId, today));
  });

  return (
    <section aria-labelledby="trip-planner-title" className="grid gap-6">
      <div>
        <p className="text-sm font-medium tracking-wide text-muted-foreground">Flight leg planning</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight" id="trip-planner-title">
          Trip Planner
        </h1>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.78fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Plan a Trip</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="grid gap-5" noValidate onSubmit={handlePlanTrip}>
              <datalist id="planning-airports">
                {SEED_AIRPORTS.map((airport) => (
                  <option key={airport.code} value={airport.code}>
                    {airport.name}
                  </option>
                ))}
              </datalist>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <FormField control={form.control} label="Trip date" name="date">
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
                <FormField control={form.control} label="Departure airport" name="from">
                  {({ describedBy, field, inputId, invalid }) => (
                    <Input
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="uppercase"
                      id={inputId}
                      list="planning-airports"
                      maxLength={8}
                      onBlur={field.onBlur}
                      onChange={field.onChange}
                      ref={field.ref}
                      value={field.value}
                    />
                  )}
                </FormField>
                <FormField control={form.control} label="Arrival airport" name="to">
                  {({ describedBy, field, inputId, invalid }) => (
                    <Input
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="uppercase"
                      id={inputId}
                      list="planning-airports"
                      maxLength={8}
                      onBlur={field.onBlur}
                      onChange={field.onChange}
                      ref={field.ref}
                      value={field.value}
                    />
                  )}
                </FormField>
              </div>

              {!routeDistance.calculated ? (
                <FormField
                  control={form.control}
                  label="Entered route distance (NM)"
                  name="manualDistanceNm"
                >
                  {({ describedBy, field, inputId, invalid }) => (
                    <Input
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      id={inputId}
                      min="0"
                      onBlur={field.onBlur}
                      onChange={(event) => field.onChange(numberFromInput(event.currentTarget.value))}
                      ref={field.ref}
                      step="1"
                      type="number"
                      value={field.value ?? ''}
                    />
                  )}
                </FormField>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-3">
                <FormField control={form.control} label="Passengers" name="passengers">
                  {({ describedBy, field, inputId, invalid }) => (
                    <Input
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      id={inputId}
                      min="0"
                      onBlur={field.onBlur}
                      onChange={(event) => field.onChange(numberFromInput(event.currentTarget.value))}
                      ref={field.ref}
                      step="1"
                      type="number"
                      value={field.value ?? ''}
                    />
                  )}
                </FormField>
                <FormField control={form.control} label="PIC" name="picId">
                  {({ describedBy, field, inputId, invalid }) => (
                    <Select onValueChange={field.onChange} value={field.value}>
                      <SelectTrigger
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                        className="w-full"
                        id={inputId}
                      >
                        <SelectValue placeholder="Select a PIC" />
                      </SelectTrigger>
                      <SelectContent>
                        {state.pilots.map((pilot) => (
                          <SelectItem key={pilot.id} value={pilot.id}>
                            {pilot.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
                <FormField control={form.control} label="Arrival condition" name="arrival">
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
                        <SelectItem value="day">Day</SelectItem>
                        <SelectItem value="night">Night</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
              </div>

              <div className="grid gap-4 rounded-lg border border-border bg-secondary/35 p-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  label="Alternate airport"
                  name="alternate"
                >
                  {({ describedBy, field, inputId, invalid }) => (
                    <Input
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="uppercase"
                      id={inputId}
                      list="planning-airports"
                      maxLength={8}
                      onBlur={field.onBlur}
                      onChange={field.onChange}
                      ref={field.ref}
                      value={field.value}
                    />
                  )}
                </FormField>
                {alternate && !alternateDistance?.calculated ? (
                  <FormField
                    control={form.control}
                    label="Entered alternate segment distance (NM)"
                    name="alternateManualDistanceNm"
                  >
                    {({ describedBy, field, inputId, invalid }) => (
                      <Input
                        aria-describedby={describedBy}
                        aria-invalid={invalid}
                        id={inputId}
                        min="0"
                        onBlur={field.onBlur}
                        onChange={(event) =>
                          field.onChange(numberFromInput(event.currentTarget.value))
                        }
                        ref={field.ref}
                        step="1"
                        type="number"
                        value={field.value ?? ''}
                      />
                    )}
                  </FormField>
                ) : null}
              </div>

              <FormField control={form.control} label="Planning notes" name="notes">
                {({ describedBy, field, inputId, invalid }) => (
                  <Textarea
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    id={inputId}
                    onBlur={field.onBlur}
                    onChange={field.onChange}
                    ref={field.ref}
                    value={field.value}
                  />
                )}
              </FormField>

              <div>
                <Button type="submit">Plan Trip</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="grid gap-4 xl:sticky xl:top-28">
          <Card>
            <CardHeader>
              <CardTitle>Planning estimate</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5">
              {previewTrip && estimate ? (
                <>
                  <dl className="grid gap-3 text-sm">
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="text-muted-foreground">Route distance</dt>
                      <dd className="font-medium">
                        {formatNm(previewTrip.distanceNm)}{' '}
                        <span className="text-muted-foreground">
                          ({routeDistance.calculated ? 'calculated' : 'entered'})
                        </span>
                      </dd>
                    </div>
                    {previewTrip.alternate ? (
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-muted-foreground">Alternate segment</dt>
                        <dd className="font-medium">{formatNm(previewTrip.alternateNm ?? 0)}</dd>
                      </div>
                    ) : null}
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="text-muted-foreground">Estimated flight time</dt>
                      <dd className="font-medium">{formatHours(estimate.hours)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="text-muted-foreground">Planned Trip_Fuel</dt>
                      <dd className="font-medium">{formatFuelWeight(estimate.tripFuelLb)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="text-muted-foreground">Planning reserve</dt>
                      <dd className="font-medium">{formatFuelWeight(estimate.planningReserveLb)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
                      <dt className="font-medium">Planning_Fuel_Total</dt>
                      <dd className="font-semibold">{formatFuelWeight(estimate.planningFuelTotalLb)}</dd>
                    </div>
                  </dl>

                  {fuelStopNeeded ? (
                    <Alert variant="destructive">
                      <AlertTitle>Fuel stop planning warning</AlertTitle>
                      <AlertDescription>
                        The planning estimate exceeds configured usable fuel capacity of{' '}
                        {formatFuelWeight(state.settings.usableFuelLb)}.
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  {previewCheck ? <TripCheckSummary result={previewCheck} /> : null}
                </>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Upcoming Trips</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {plannedTrips.length > 0 ? (
            plannedTrips.map((trip) => {
              const picName =
                state.pilots.find((pilot) => pilot.id === trip.picId)?.name ?? 'Assigned PIC unavailable';
              const check = tripCheck(state, trip.id, today);

              return (
                <UpcomingTripCard
                  check={check}
                  key={trip.id}
                  onComplete={(selectedTrip) => setTripToCompleteId(selectedTrip.id)}
                  picName={picName}
                  trip={trip}
                  usableFuelLb={state.settings.usableFuelLb}
                />
              );
            })
          ) : (
            <p className="text-sm leading-6 text-muted-foreground">No upcoming Trips are planned.</p>
          )}
        </CardContent>
      </Card>

      <OperationsRoadmap
        entries={filteredRoadmapEntries}
        filter={roadmapFilter}
        onItemTypesChange={(itemTypes) =>
          setRoadmapFilter((currentFilter) => ({ ...currentFilter, itemTypes }))
        }
        onPilotChange={(pilotId) =>
          setRoadmapFilter((currentFilter) => ({ ...currentFilter, pilotId }))
        }
        onWindowPresetChange={(preset) =>
          setRoadmapWindow(createRoadmapWindow(preset, today))
        }
        pilots={state.pilots}
        window={roadmapWindow}
      />

      <TripCompletionDialog
        onClose={() => setTripToCompleteId(undefined)}
        trip={tripToComplete}
      />
    </section>
  );
}
