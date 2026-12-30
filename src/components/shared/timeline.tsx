import type { ReactNode } from 'react';

import { StatusBadge, type StatusBadgeStatus } from '@/components/shared/status-badge';
import { cn } from '@/lib/cn';

export type TimelineTone = 'neutral' | 'caution' | 'critical' | 'positive';

const timelineToneClasses: Record<TimelineTone, string> = {
  neutral: 'bg-muted-foreground',
  caution: 'bg-status-caution',
  critical: 'bg-status-grounded',
  positive: 'bg-status-ready',
};

export interface TimelineProps extends Omit<React.ComponentProps<'ol'>, 'children'> {
  label: string;
  children: ReactNode;
}

/** A semantic ordered-list container for maintenance and operations planning events. */
export function Timeline({ label, className, children, ...props }: TimelineProps) {
  return (
    <ol aria-label={label} className={cn('space-y-0', className)} {...props}>
      {children}
    </ol>
  );
}

export interface TimelineItemProps extends Omit<React.ComponentProps<'li'>, 'children'> {
  date: string;
  endDate?: string;
  title: string;
  description?: ReactNode;
  status?: StatusBadgeStatus;
  tone?: TimelineTone;
  children?: ReactNode;
}

/** A dated timeline entry with a text label and optional status that does not rely on color alone. */
export function TimelineItem({
  date,
  endDate,
  title,
  description,
  status,
  tone = 'neutral',
  className,
  children,
  ...props
}: TimelineItemProps) {
  const dateLabel = endDate ? `${date} through ${endDate}` : date;

  return (
    <li
      className={cn(
        'relative grid grid-cols-[1rem_minmax(0,1fr)] gap-3 pb-6 before:absolute before:top-4 before:bottom-0 before:left-[0.47rem] before:w-px before:bg-border last:pb-0 last:before:hidden',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn('relative z-10 mt-1 size-4 rounded-full border-4 border-background', timelineToneClasses[tone])}
      />
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <time className="text-xs font-medium tracking-wide text-muted-foreground" dateTime={date}>
            {dateLabel}
          </time>
          {status ? <StatusBadge status={status} /> : null}
        </div>
        <h3 className="font-medium text-foreground">{title}</h3>
        {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        {children}
      </div>
    </li>
  );
}
