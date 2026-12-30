import { type ReactNode, useId } from 'react';
import {
  useController,
  type ControllerFieldState,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
  type UseControllerProps,
} from 'react-hook-form';

import { Label } from '@/components/ui/label';
import { cn } from '@/lib/cn';

export interface FormFieldRenderProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
> {
  field: ControllerRenderProps<TFieldValues, TName>;
  fieldState: ControllerFieldState;
  inputId: string;
  describedBy?: string | undefined;
  invalid: boolean;
}

export interface FormFieldProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
> extends UseControllerProps<TFieldValues, TName> {
  label: ReactNode;
  description?: ReactNode;
  className?: string;
  children: (props: FormFieldRenderProps<TFieldValues, TName>) => ReactNode;
}

/**
 * Connects an arbitrary owned input to React Hook Form with a label, description,
 * field-level error message, and the corresponding ARIA relationships.
 */
export function FormField<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
>({ label, description, className, children, ...controllerProps }: FormFieldProps<TFieldValues, TName>) {
  const { field, fieldState } = useController<TFieldValues, TName>(controllerProps);
  const inputId = useId();
  const descriptionId = description ? `${inputId}-description` : undefined;
  const errorMessage =
    fieldState.error?.message ?? (fieldState.invalid ? 'Check this field and try again.' : undefined);
  const errorId = errorMessage ? `${inputId}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('grid gap-2', className)}>
      <Label htmlFor={inputId}>{label}</Label>
      {description ? (
        <p className="text-sm text-muted-foreground" id={descriptionId}>
          {description}
        </p>
      ) : null}
      {children({
        field,
        fieldState,
        inputId,
        describedBy,
        invalid: fieldState.invalid,
      })}
      {errorMessage ? (
        <p className="text-sm text-destructive" id={errorId} role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
