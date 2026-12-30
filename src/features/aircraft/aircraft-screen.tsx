import { useEffect, useState } from 'react';
import { RotateCcwIcon, SaveIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { ZodType } from 'zod';

import { ConfirmationDialog, FormField, useZodForm } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { settingsSchema } from '@/domain/schemas';
import type { Settings } from '@/domain/types';
import { useAppState } from '@/store';

interface PlanningAssumptionField {
  name: keyof Settings;
  label: string;
  unit: string;
  min: number;
  step: string;
}

const planningAssumptionFields: readonly PlanningAssumptionField[] = [
  {
    name: 'usableFuelLb',
    label: 'Usable fuel',
    unit: 'lb',
    min: 0.01,
    step: '1',
  },
  {
    name: 'cruiseKts',
    label: 'Cruise speed',
    unit: 'kt',
    min: 0.01,
    step: '1',
  },
  {
    name: 'burnLbPerHr',
    label: 'Fuel burn',
    unit: 'lb/hr',
    min: 0.01,
    step: '1',
  },
  {
    name: 'climbDescentHr',
    label: 'Climb/descent allowance',
    unit: 'hr',
    min: 0,
    step: '0.01',
  },
  {
    name: 'planningReserveMinutes',
    label: 'Planning_Reserve',
    unit: 'min',
    min: 0,
    step: '1',
  },
  {
    name: 'seats',
    label: 'Passenger seats',
    unit: 'seats',
    min: 1,
    step: '1',
  },
  {
    name: 'hoursPerMonth',
    label: 'Monthly utilization',
    unit: 'hr/month',
    min: 0.01,
    step: '0.1',
  },
  {
    name: 'cyclesPerMonth',
    label: 'Monthly utilization',
    unit: 'cycles/month',
    min: 0.01,
    step: '1',
  },
  {
    name: 'taxiFuelLb',
    label: 'Taxi fuel',
    unit: 'lb',
    min: 0,
    step: '1',
  },
  {
    name: 'contingencyPercent',
    label: 'Contingency',
    unit: '%',
    min: 0,
    step: '0.1',
  },
  {
    name: 'defaultGroundTimeMinutes',
    label: 'Default ground time',
    unit: 'min',
    min: 0,
    step: '1',
  },
];

function numberFromInput(value: string): number | undefined {
  return value === '' ? undefined : Number(value);
}

/**
 * Displays the current aircraft record and editable planning settings.
 */
export function AircraftScreen() {
  const { dispatch, resetToSeed, state } = useAppState();
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const form = useZodForm<Settings, Settings>(
    settingsSchema as ZodType<Settings, Settings>,
    { defaultValues: state.settings },
  );

  useEffect(() => {
    form.reset(state.settings);
  }, [form, state.settings]);

  const aircraftFields = [
    { label: 'Tail number', value: state.aircraft.tail },
    { label: 'Model', value: state.aircraft.faaModel },
    { label: 'Serial number', value: state.aircraft.serial },
    { label: 'Manufacturer year', value: state.aircraft.manufacturerYear.toString() },
    { label: 'Engine model', value: state.aircraft.engineModel },
  ] as const;

  const handleSaveAssumptions = form.handleSubmit((settings) => {
    dispatch({ type: 'updateSettings', payload: settings });
    toast.success('Planning assumptions saved locally.');
  });

  function handleReset() {
    resetToSeed();
    setResetDialogOpen(false);
    toast.success('Local data has been reset.');
  }

  return (
    <section aria-labelledby="aircraft-title" className="grid gap-6">
      <header className="border-b border-border pb-5">
        <p className="text-sm font-medium tracking-wide text-muted-foreground">
          Aircraft records
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight" id="aircraft-title">
          Aircraft
        </h1>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{state.aircraft.tail} aircraft details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {aircraftFields.map((field) => (
              <div
                className="rounded-lg border border-border bg-secondary/35 p-3"
                key={field.label}
              >
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {field.label}
                </dt>
                <dd className="mt-1 font-medium">{field.value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Editable planning assumptions</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <form className="grid gap-6" noValidate onSubmit={handleSaveAssumptions}>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {planningAssumptionFields.map((definition) => (
                <FormField
                  control={form.control}
                  key={definition.name}
                  label={
                    <>
                      {definition.label}{' '}
                      <span className="text-muted-foreground">({definition.unit})</span>
                    </>
                  }
                  name={definition.name}
                >
                  {({ describedBy, field, inputId, invalid }) => (
                    <Input
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      id={inputId}
                      min={definition.min}
                      name={field.name}
                      onBlur={field.onBlur}
                      onChange={(event) =>
                        field.onChange(numberFromInput(event.currentTarget.value))
                      }
                      ref={field.ref}
                      step={definition.step}
                      type="number"
                      value={field.value ?? ''}
                    />
                  )}
                </FormField>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
              <Button type="submit">
                <SaveIcon aria-hidden="true" />
                Save planning assumptions
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reset local data</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            className="shrink-0"
            onClick={() => setResetDialogOpen(true)}
            type="button"
            variant="destructive"
          >
            <RotateCcwIcon aria-hidden="true" />
            Reset local data
          </Button>
        </CardContent>
      </Card>

      <ConfirmationDialog
        cancelLabel="Keep local data"
        confirmLabel="Reset local data"
        destructive
        description="This removes all locally saved changes and restores the complete seed state. This action cannot be undone."
        onConfirm={handleReset}
        onOpenChange={setResetDialogOpen}
        open={resetDialogOpen}
        title="Reset all local data?"
      />
    </section>
  );
}
