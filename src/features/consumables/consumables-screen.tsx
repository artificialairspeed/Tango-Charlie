import { useMemo, useState } from 'react';
import { MinusIcon, PlusIcon } from 'lucide-react';
import { toast } from 'sonner';

import { FormField, StatusBadge, useZodForm } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { consumableFormSchema, type ConsumableFormValues } from '@/domain/schemas';
import type { Consumable } from '@/domain/types';
import { useAppState } from '@/store';

const newConsumableDefaults: ConsumableFormValues = {
  name: '',
  category: '',
  quantity: 0,
  unit: '',
  minimum: 0,
};

function createConsumableId(): string {
  return `consumable-${crypto.randomUUID()}`;
}

function formatQuantity(quantity: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(
    quantity,
  );
}

function isLowStock(consumable: Consumable): boolean {
  return consumable.quantity < consumable.minimum;
}

function ConsumableQuantityControls({ consumable }: { consumable: Consumable }) {
  const { dispatch } = useAppState();
  const lowStock = isLowStock(consumable);

  function changeQuantity(change: number) {
    const quantity = Math.max(0, consumable.quantity + change);

    if (quantity === consumable.quantity) {
      return;
    }

    dispatch({
      type: 'updateConsumable',
      payload: { ...consumable, quantity },
    });
  }

  return (
    <div className="flex items-center justify-between gap-4 sm:justify-end">
      <div
        aria-atomic="true"
        aria-live="polite"
        className="min-w-28 text-left sm:text-right"
      >
        <p className="text-lg font-semibold tabular-nums">
          {formatQuantity(consumable.quantity)}{' '}
          <span className="text-sm font-medium">{consumable.unit}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Minimum {formatQuantity(consumable.minimum)} {consumable.unit}
        </p>
      </div>
      <div
        aria-label={`Quantity controls for ${consumable.name}`}
        className="flex items-center gap-2"
        role="group"
      >
        <Button
          aria-label={`Decrease ${consumable.name} quantity by one ${consumable.unit}`}
          disabled={consumable.quantity <= 0}
          onClick={() => changeQuantity(-1)}
          size="icon-sm"
          type="button"
          variant="outline"
        >
          <MinusIcon aria-hidden="true" />
        </Button>
        <Button
          aria-label={`Increase ${consumable.name} quantity by one ${consumable.unit}`}
          onClick={() => changeQuantity(1)}
          size="icon-sm"
          type="button"
          variant="outline"
        >
          <PlusIcon aria-hidden="true" />
        </Button>
      </div>
      <StatusBadge
        label={lowStock ? 'Low stock' : 'Stocked'}
        status={lowStock ? 'low' : 'current'}
      />
    </div>
  );
}

function AddConsumableDialog() {
  const [open, setOpen] = useState(false);
  const { dispatch } = useAppState();
  const form = useZodForm<ConsumableFormValues, ConsumableFormValues>(
    consumableFormSchema,
    {
      defaultValues: newConsumableDefaults,
    },
  );

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);

    if (!nextOpen) {
      form.reset(newConsumableDefaults);
    }
  }

  function submitConsumable(values: ConsumableFormValues) {
    dispatch({
      type: 'createConsumable',
      payload: {
        id: createConsumableId(),
        ...values,
      },
    });
    toast.success(`${values.name} added to consumables.`);
    handleOpenChange(false);
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon aria-hidden="true" />
          Add consumable
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Add consumable</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-5"
          noValidate
          onSubmit={form.handleSubmit(submitConsumable)}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} label="Name" name="name">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  autoComplete="off"
                  id={inputId}
                  {...field}
                />
              )}
            </FormField>
            <FormField control={form.control} label="Category" name="category">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  autoComplete="off"
                  id={inputId}
                  {...field}
                />
              )}
            </FormField>
            <FormField control={form.control} label="Current quantity" name="quantity">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  id={inputId}
                  {...field}
                  min="0"
                  onChange={(event) =>
                    field.onChange(event.currentTarget.valueAsNumber)
                  }
                  step="any"
                  type="number"
                  value={field.value}
                />
              )}
            </FormField>
            <FormField control={form.control} label="Unit" name="unit">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  autoComplete="off"
                  id={inputId}
                  {...field}
                />
              )}
            </FormField>
            <FormField control={form.control} label="Minimum quantity" name="minimum">
              {({ describedBy, field, inputId, invalid }) => (
                <Input
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  id={inputId}
                  {...field}
                  min="0"
                  onChange={(event) =>
                    field.onChange(event.currentTarget.valueAsNumber)
                  }
                  step="any"
                  type="number"
                  value={field.value}
                />
              )}
            </FormField>
          </div>
          <DialogFooter>
            <Button type="submit">Save consumable</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Displays locally persisted aircraft supplies by category. Quantity controls dispatch validated
 * replacement records, while the add dialog validates all fields before creating a new record.
 */
export function ConsumablesScreen() {
  const { state } = useAppState();
  const groupedConsumables = useMemo(() => {
    const byCategory = new Map<string, Consumable[]>();

    for (const consumable of state.consumables) {
      const categoryItems = byCategory.get(consumable.category);
      if (categoryItems) {
        categoryItems.push(consumable);
      } else {
        byCategory.set(consumable.category, [consumable]);
      }
    }

    return [...byCategory.entries()]
      .sort(([firstCategory], [secondCategory]) =>
        firstCategory.localeCompare(secondCategory),
      )
      .map(
        ([category, consumables]) =>
          [
            category,
            [...consumables].sort((first, second) =>
              first.name.localeCompare(second.name),
            ),
          ] as const,
      );
  }, [state.consumables]);
  const lowStockCount = state.consumables.filter(isLowStock).length;

  return (
    <section aria-labelledby="consumables-title" className="grid gap-6">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium tracking-wide text-muted-foreground">
            Aircraft supplies
          </p>
          <h1
            className="mt-1 text-2xl font-semibold tracking-tight"
            id="consumables-title"
          >
            Consumables
          </h1>
        </div>
        <AddConsumableDialog />
      </header>

      <p aria-live="polite" className="text-sm text-muted-foreground">
        {lowStockCount === 0
          ? 'All tracked consumables meet their minimum stock level.'
          : `${lowStockCount} ${lowStockCount === 1 ? 'item is' : 'items are'} below minimum stock.`}
      </p>

      {groupedConsumables.length === 0 ? (
        <Card>
          <CardContent className="py-2">
            <p className="text-sm text-muted-foreground">
              No consumables are tracked yet.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5">
          {groupedConsumables.map(([category, consumables]) => (
            <Card key={category}>
              <CardHeader>
                <h2 className="leading-none font-semibold">{category}</h2>
                <CardDescription>
                  {consumables.length === 1
                    ? '1 tracked item'
                    : `${consumables.length} tracked items`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul
                  className="divide-y divide-border"
                  aria-label={`${category} consumables`}
                >
                  {consumables.map((consumable) => (
                    <li
                      className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                      key={consumable.id}
                    >
                      <div>
                        <h3 className="font-medium">{consumable.name}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {consumable.category}
                        </p>
                      </div>
                      <ConsumableQuantityControls consumable={consumable} />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
