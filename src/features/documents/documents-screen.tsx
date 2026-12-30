import { useEffect, useMemo, useState } from 'react';
import { PencilIcon, PlusIcon, RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';

import { FormDialog } from '@/components/shared/confirmation-dialog';
import { FormField } from '@/components/shared/form-field';
import { StatusBadge } from '@/components/shared/status-badge';
import { useZodForm } from '@/components/shared/use-zod-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { localDateFromDate } from '@/domain/dates';
import {
  DOCUMENT_ATTENTION_DAYS,
  documentStatus,
  documentTrackerLabel,
} from '@/domain/documents';
import {
  documentFormSchema,
  documentRenewalFormSchema,
  type DocumentFormValues,
  type DocumentRenewalFormValues,
} from '@/domain/schemas';
import type { Document, DocumentCategory, LocalDate } from '@/domain/types';
import { useAppState } from '@/store';

const documentCategories = [
  { value: 'certificate', label: 'Certificates' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'authorization', label: 'Authorizations' },
  { value: 'check', label: 'Checks' },
  { value: 'database', label: 'Databases' },
  { value: 'program', label: 'Programs' },
] as const satisfies ReadonlyArray<{ value: DocumentCategory; label: string }>;

const localDateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
  year: 'numeric',
});

interface DocumentGroup {
  category: DocumentCategory;
  label: string;
  documents: Document[];
}

interface DocumentStatusSummary {
  current: number;
  expired: number;
  expiring: number;
}

function currentLocalDate(): LocalDate {
  return localDateFromDate(new Date());
}

function formatLocalDate(value: LocalDate): string {
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number);
  return localDateFormatter.format(new Date(Date.UTC(year, month - 1, day)));
}

function categoryLabel(category: DocumentCategory): string {
  return (
    documentCategories.find((candidate) => candidate.value === category)?.label ??
    category
  );
}

function isDocumentCategory(value: string): value is DocumentCategory {
  return documentCategories.some((category) => category.value === value);
}

function documentFormDefaults(document?: Document): DocumentFormValues {
  return {
    name: document?.name ?? '',
    category: document?.category ?? 'certificate',
    expiresOn: document?.expiresOn,
    warningDays: document?.warningDays ?? DOCUMENT_ATTENTION_DAYS,
    requiredForFlight: document?.requiredForFlight ?? false,
  };
}

function createDocumentId(documents: readonly Document[]): string {
  const randomPart =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const baseId = `document-${randomPart}`;
  let candidate = baseId;
  let suffix = 2;

  while (documents.some((document) => document.id === candidate)) {
    candidate = `${baseId}-${suffix}`;
    suffix += 1;
  }

  return candidate;
}

function daysRemainingLabel(daysRemaining: number | undefined): string {
  if (daysRemaining === undefined) {
    return 'No expiry date';
  }

  if (daysRemaining === 0) {
    return 'Expires today';
  }

  const amount = `${Math.abs(daysRemaining)} ${Math.abs(daysRemaining) === 1 ? 'day' : 'days'}`;
  return daysRemaining > 0 ? `${amount} remaining` : `${amount} overdue`;
}

function statusSummary(
  documents: readonly Document[],
  onDate: LocalDate,
): DocumentStatusSummary {
  return documents.reduce<DocumentStatusSummary>(
    (summary, document) => {
      summary[documentTrackerLabel(document, onDate)] += 1;
      return summary;
    },
    { current: 0, expired: 0, expiring: 0 },
  );
}

function documentSort(first: Document, second: Document, onDate: LocalDate): number {
  const order = { expired: 0, expiring: 1, current: 2 } as const;
  const statusDifference =
    order[documentTrackerLabel(first, onDate)] -
    order[documentTrackerLabel(second, onDate)];

  if (statusDifference !== 0) {
    return statusDifference;
  }

  const firstExpiry = first.expiresOn ?? '9999-12-31';
  const secondExpiry = second.expiresOn ?? '9999-12-31';
  return (
    firstExpiry.localeCompare(secondExpiry) || first.name.localeCompare(second.name)
  );
}

function summaryText(summary: DocumentStatusSummary): string {
  const parts: string[] = [];

  if (summary.expired > 0) {
    parts.push(
      `${summary.expired} ${summary.expired === 1 ? 'document is' : 'documents are'} expired`,
    );
  }

  if (summary.expiring > 0) {
    parts.push(
      `${summary.expiring} ${summary.expiring === 1 ? 'document is' : 'documents are'} expiring`,
    );
  }

  if (summary.current > 0) {
    parts.push(
      `${summary.current} ${summary.current === 1 ? 'document is' : 'documents are'} current`,
    );
  }

  return parts.length > 0
    ? `${parts.join('. ')}.`
    : 'No documents are being tracked yet.';
}

interface DocumentEditorDialogProps {
  document?: Document | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function DocumentEditorDialog({
  document,
  open,
  onOpenChange,
}: DocumentEditorDialogProps) {
  const { dispatch, state } = useAppState();
  const form = useZodForm<DocumentFormValues, DocumentFormValues>(documentFormSchema, {
    defaultValues: documentFormDefaults(document),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });
  const { control, formState, handleSubmit, reset } = form;

  useEffect(() => {
    if (open) {
      reset(documentFormDefaults(document));
    }
  }, [document, open, reset]);

  function submit(values: DocumentFormValues) {
    const record: Document = {
      ...(document ?? { id: createDocumentId(state.documents) }),
      ...values,
    };

    dispatch({
      type: document ? 'updateDocument' : 'createDocument',
      payload: record,
    });
    toast.success(document ? 'Document updated.' : 'Document added.');
    onOpenChange(false);
  }

  return (
    <FormDialog
      onOpenChange={onOpenChange}
      onSubmit={(event) => void handleSubmit(submit)(event)}
      open={open}
      submitDisabled={formState.isSubmitting}
      submitLabel={document ? 'Save changes' : 'Add document'}
      title={document ? 'Edit document' : 'Add document'}
    >
      <div className="grid gap-5">
        <FormField control={control} label="Document name" name="name">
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

        <div className="grid gap-5 sm:grid-cols-2">
          <FormField control={control} label="Category" name="category">
            {({ describedBy, field, inputId, invalid }) => (
              <Select
                onValueChange={(value) => {
                  if (isDocumentCategory(value)) {
                    field.onChange(value);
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
                  {documentCategories.map((category) => (
                    <SelectItem key={category.value} value={category.value}>
                      {category.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>

          <FormField control={control} label="Expiry date" name="expiresOn">
            {({ describedBy, field, inputId, invalid }) => (
              <Input
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                id={inputId}
                name={field.name}
                onBlur={field.onBlur}
                onChange={(event) =>
                  field.onChange(event.currentTarget.value || undefined)
                }
                type="date"
                value={field.value ?? ''}
              />
            )}
          </FormField>
        </div>

        <FormField control={control} label="Warning period (days)" name="warningDays">
          {({ describedBy, field, inputId, invalid }) => (
            <Input
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              id={inputId}
              min={0}
              name={field.name}
              onBlur={field.onBlur}
              onChange={(event) => field.onChange(event.currentTarget.valueAsNumber)}
              required
              step={1}
              type="number"
              value={field.value}
            />
          )}
        </FormField>

        <FormField
          control={control}
          label="Required for flight"
          name="requiredForFlight"
        >
          {({ describedBy, field, inputId, invalid }) => (
            <div className="flex items-start gap-3 rounded-md border border-border bg-secondary/30 p-3">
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
    </FormDialog>
  );
}

interface DocumentRenewalDialogProps {
  document?: Document | undefined;
  onOpenChange: (open: boolean) => void;
}

function DocumentRenewalDialog({ document, onOpenChange }: DocumentRenewalDialogProps) {
  const { dispatch } = useAppState();
  const form = useZodForm<DocumentRenewalFormValues, DocumentRenewalFormValues>(
    documentRenewalFormSchema,
    {
      defaultValues: { expiresOn: document?.expiresOn ?? currentLocalDate() },
      mode: 'onSubmit',
      reValidateMode: 'onChange',
    },
  );
  const { control, formState, handleSubmit, reset } = form;

  useEffect(() => {
    if (document) {
      reset({ expiresOn: document.expiresOn ?? currentLocalDate() });
    }
  }, [document, reset]);

  function submit(values: DocumentRenewalFormValues) {
    if (!document) {
      return;
    }

    dispatch({
      type: 'renewDocument',
      payload: { id: document.id, renewal: values },
    });
    toast.success('Document renewal recorded.');
    onOpenChange(false);
  }

  return (
    <FormDialog
      onOpenChange={onOpenChange}
      onSubmit={(event) => void handleSubmit(submit)(event)}
      open={document !== undefined}
      submitDisabled={formState.isSubmitting}
      submitLabel="Save renewal"
      title="Renew document"
    >
      <FormField control={control} label="New expiry date" name="expiresOn">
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
    </FormDialog>
  );
}

interface DocumentRecordProps {
  document: Document;
  onEdit: (document: Document) => void;
  onRenew: (document: Document) => void;
  today: LocalDate;
}

function DocumentRecord({ document, onEdit, onRenew, today }: DocumentRecordProps) {
  const due = documentStatus(document, today);
  const status = documentTrackerLabel(document, today);

  return (
    <li className="grid gap-4 py-4 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium">{document.name}</h3>
          <StatusBadge status={status} />
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Category
            </dt>
            <dd className="mt-1">{categoryLabel(document.category)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Expiry date
            </dt>
            <dd className="mt-1">
              {document.expiresOn
                ? formatLocalDate(document.expiresOn)
                : 'No expiry date'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Days remaining
            </dt>
            <dd className="mt-1 tabular-nums">
              {daysRemainingLabel(due.daysRemaining)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Flight setting
            </dt>
            <dd className="mt-1">
              <Badge variant={document.requiredForFlight ? 'outline' : 'secondary'}>
                {document.requiredForFlight
                  ? 'Required for flight'
                  : 'Not required for flight'}
              </Badge>
            </dd>
          </div>
        </dl>
      </div>
      <div className="flex flex-wrap gap-2 lg:justify-end">
        <Button
          aria-label={`Edit ${document.name}`}
          onClick={() => onEdit(document)}
          size="sm"
          type="button"
          variant="outline"
        >
          <PencilIcon aria-hidden="true" />
          Edit
        </Button>
        <Button
          aria-label={`Renew ${document.name}`}
          onClick={() => onRenew(document)}
          size="sm"
          type="button"
          variant="secondary"
        >
          <RefreshCwIcon aria-hidden="true" />
          Renew
        </Button>
      </div>
    </li>
  );
}

/**
 * Displays locally stored compliance and subscription records grouped by category. Every form
 * validates through the document schemas before saving through the application's state layer.
 */
export function DocumentsScreen() {
  const { state } = useAppState();
  const [editorDocument, setEditorDocument] = useState<Document | undefined>(undefined);
  const [editorOpen, setEditorOpen] = useState(false);
  const [renewalDocument, setRenewalDocument] = useState<Document | undefined>(
    undefined,
  );
  const today = currentLocalDate();

  const groups = useMemo<DocumentGroup[]>(
    () =>
      documentCategories
        .map(({ value, label }) => ({
          category: value,
          label,
          documents: state.documents
            .filter((document) => document.category === value)
            .sort((first, second) => documentSort(first, second, today)),
        }))
        .filter((group) => group.documents.length > 0),
    [state.documents, today],
  );
  const summary = useMemo(
    () => statusSummary(state.documents, today),
    [state.documents, today],
  );

  function openAddDialog() {
    setEditorDocument(undefined);
    setEditorOpen(true);
  }

  function handleEditorOpenChange(open: boolean) {
    setEditorOpen(open);
    if (!open) {
      setEditorDocument(undefined);
    }
  }

  function handleRenewalOpenChange(open: boolean) {
    if (!open) {
      setRenewalDocument(undefined);
    }
  }

  return (
    <section aria-labelledby="documents-title" className="grid gap-6">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium tracking-wide text-muted-foreground">
            Compliance records
          </p>
          <h1
            className="mt-1 text-2xl font-semibold tracking-tight"
            id="documents-title"
          >
            Documents
          </h1>
        </div>
        <Button onClick={openAddDialog} type="button">
          <PlusIcon aria-hidden="true" />
          Add document
        </Button>
      </header>

      <p aria-live="polite" className="text-sm text-muted-foreground">
        {summaryText(summary)}
      </p>

      {groups.length === 0 ? (
        <Card>
          <CardContent className="py-2">
            <p className="text-sm text-muted-foreground">
              No documents are tracked yet.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5">
          {groups.map((group) => (
            <Card key={group.category}>
              <CardHeader>
                <CardTitle>{group.label}</CardTitle>
                <CardDescription>
                  {group.documents.length === 1
                    ? '1 tracked document'
                    : `${group.documents.length} tracked documents`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul
                  aria-label={`${group.label} documents`}
                  className="divide-y divide-border"
                >
                  {group.documents.map((document) => (
                    <DocumentRecord
                      document={document}
                      key={document.id}
                      onEdit={(selectedDocument) => {
                        setEditorDocument(selectedDocument);
                        setEditorOpen(true);
                      }}
                      onRenew={setRenewalDocument}
                      today={today}
                    />
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <DocumentEditorDialog
        document={editorDocument}
        onOpenChange={handleEditorOpenChange}
        open={editorOpen}
      />
      <DocumentRenewalDialog
        document={renewalDocument}
        onOpenChange={handleRenewalOpenChange}
      />
    </section>
  );
}
