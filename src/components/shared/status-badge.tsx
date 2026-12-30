import * as React from 'react';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
  Clock3Icon,
  InfoIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';

export type StatusBadgeStatus =
  | 'grounded'
  | 'caution'
  | 'ready'
  | 'overdue'
  | 'dueSoon'
  | 'current'
  | 'notReady'
  | 'clear'
  | 'expired'
  | 'expiring'
  | 'open'
  | 'deferred'
  | 'closed'
  | 'low'
  | 'informational';

interface StatusBadgeDefinition {
  label: string;
  icon: LucideIcon;
  className: string;
}

const statusBadgeDefinitions: Record<StatusBadgeStatus, StatusBadgeDefinition> = {
  grounded: {
    label: 'Grounded',
    icon: CircleXIcon,
    className: 'border-status-grounded/60 bg-status-grounded/15 text-status-grounded',
  },
  caution: {
    label: 'Caution',
    icon: TriangleAlertIcon,
    className: 'border-status-caution/60 bg-status-caution/15 text-status-caution',
  },
  ready: {
    label: 'Ready',
    icon: CircleCheckIcon,
    className: 'border-status-ready/60 bg-status-ready/15 text-status-ready',
  },
  overdue: {
    label: 'Overdue',
    icon: CircleXIcon,
    className: 'border-status-grounded/60 bg-status-grounded/15 text-status-grounded',
  },
  dueSoon: {
    label: 'Due soon',
    icon: TriangleAlertIcon,
    className: 'border-status-caution/60 bg-status-caution/15 text-status-caution',
  },
  current: {
    label: 'Current',
    icon: CircleCheckIcon,
    className: 'border-status-ready/60 bg-status-ready/15 text-status-ready',
  },
  notReady: {
    label: 'Not ready',
    icon: CircleXIcon,
    className: 'border-status-grounded/60 bg-status-grounded/15 text-status-grounded',
  },
  clear: {
    label: 'Clear',
    icon: CircleCheckIcon,
    className: 'border-status-ready/60 bg-status-ready/15 text-status-ready',
  },
  expired: {
    label: 'Expired',
    icon: CircleXIcon,
    className: 'border-status-grounded/60 bg-status-grounded/15 text-status-grounded',
  },
  expiring: {
    label: 'Expiring',
    icon: TriangleAlertIcon,
    className: 'border-status-caution/60 bg-status-caution/15 text-status-caution',
  },
  open: {
    label: 'Open',
    icon: CircleAlertIcon,
    className: 'border-status-caution/60 bg-status-caution/15 text-status-caution',
  },
  deferred: {
    label: 'Deferred',
    icon: Clock3Icon,
    className: 'border-status-caution/60 bg-status-caution/15 text-status-caution',
  },
  closed: {
    label: 'Closed',
    icon: CircleCheckIcon,
    className: 'border-status-ready/60 bg-status-ready/15 text-status-ready',
  },
  low: {
    label: 'Low',
    icon: TriangleAlertIcon,
    className: 'border-status-caution/60 bg-status-caution/15 text-status-caution',
  },
  informational: {
    label: 'Informational',
    icon: InfoIcon,
    className: 'border-border bg-secondary text-secondary-foreground',
  },
};

export interface StatusBadgeProps
  extends Omit<React.ComponentProps<typeof Badge>, 'asChild' | 'children' | 'variant'> {
  status: StatusBadgeStatus;
  label?: string;
  showIcon?: boolean;
}

/**
 * Presents operational state with both a visible text label and a non-color icon.
 * The status mappings stay shared so every screen uses the same accessible language.
 */
export function StatusBadge({
  status,
  label,
  showIcon = true,
  className,
  'aria-label': ariaLabel,
  ...props
}: StatusBadgeProps) {
  const definition = statusBadgeDefinitions[status];
  const Icon = definition.icon;
  const text = label ?? definition.label;

  return (
    <Badge
      aria-label={ariaLabel ?? `${text} status`}
      className={cn(definition.className, className)}
      {...props}
    >
      {showIcon ? <Icon aria-hidden="true" /> : null}
      <span>{text}</span>
    </Badge>
  );
}
