// admin-client/src/components/TelemetryHealthAlerts.ts — Telemetry health alerts (TASK-ADMIN-25, PORT-06).
// Built with React.createElement (no JSX) so the Node test runner can load it as a plain `.ts` module.

import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import type { TelemetryHealthResponse } from '../api/types';
import { DEFAULT_TIMEZONE } from '../jurisdiction/labourRules.ts';
import {
  formatLastTelemetry,
  formatRejectionDetail,
  formatRejectionsAlertLabel,
  formatRemainingCount,
  formatWithoutDataAlertLabel,
} from '../lib/telemetryHealth.ts';

export interface TelemetryHealthAlertsProps {
  telemetryHealth: TelemetryHealthResponse | null;
  expandedWithoutData?: boolean;
  onToggleWithoutData?: () => void;
  expandedRejections?: boolean;
  onToggleRejections?: () => void;
  onOpenWorker?: (workerId: string) => void;
  timezone?: string;
  now?: number;
}

/**
 * Telemetry health alerts component implemented with React.createElement (RF-ADMIN-25-2, RF-ADMIN-25-3, RF-ADMIN-25-4).
 */
export function TelemetryHealthAlerts(props: TelemetryHealthAlertsProps): React.ReactElement {
  const {
    telemetryHealth,
    expandedWithoutData,
    onToggleWithoutData,
    expandedRejections,
    onToggleRejections,
    onOpenWorker,
    timezone = DEFAULT_TIMEZONE,
    now = Date.now(),
  } = props;

  const [internalExpandedWithoutData, setInternalExpandedWithoutData] = React.useState(false);
  const [internalExpandedRejections, setInternalExpandedRejections] = React.useState(false);

  const isWithoutDataExpanded =
    expandedWithoutData !== undefined ? expandedWithoutData : internalExpandedWithoutData;
  const isRejectionsExpanded =
    expandedRejections !== undefined ? expandedRejections : internalExpandedRejections;

  const handleToggleWithoutData = () => {
    if (onToggleWithoutData) {
      onToggleWithoutData();
    } else {
      setInternalExpandedWithoutData(v => !v);
    }
  };

  const handleToggleRejections = () => {
    if (onToggleRejections) {
      onToggleRejections();
    } else {
      setInternalExpandedRejections(v => !v);
    }
  };

  // RF-ADMIN-25-4: Fault tolerance - if telemetryHealth is null/error, render "—" with descriptive title
  if (!telemetryHealth) {
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(
        'p',
        {
          className: 'text-fg cursor-help',
          title: 'No se pudo cargar la información de salud de telemetría',
        },
        formatWithoutDataAlertLabel(null, 24)
      ),
      React.createElement(
        'p',
        {
          className: 'text-fg cursor-help',
          title: 'No se pudo cargar la información de salud de telemetría',
        },
        formatRejectionsAlertLabel(null, 7)
      )
    );
  }

  // Active without data section
  const withoutDataChildren: React.ReactNode[] = [];
  if (telemetryHealth.active_without_data.total > 0) {
    withoutDataChildren.push(
      React.createElement(
        'button',
        {
          key: 'btn-without-data',
          type: 'button',
          'aria-expanded': isWithoutDataExpanded,
          onClick: handleToggleWithoutData,
          className:
            'text-left text-warning font-semibold hover:underline flex items-center gap-1 cursor-pointer w-full',
        },
        React.createElement(
          'span',
          null,
          formatWithoutDataAlertLabel(
            telemetryHealth.active_without_data.total,
            telemetryHealth.stale_hours
          )
        ),
        React.createElement(isWithoutDataExpanded ? ChevronDown : ChevronRight, {
          className: 'w-3 h-3 shrink-0',
        })
      )
    );

    if (isWithoutDataExpanded) {
      const listItems: React.ReactNode[] = telemetryHealth.active_without_data.workers.map(w =>
        React.createElement(
          'li',
          { key: w.id },
          React.createElement(
            'button',
            {
              type: 'button',
              onClick: () => onOpenWorker?.(w.id),
              className: 'text-left hover:underline text-fg font-medium cursor-pointer',
            },
            w.name,
            React.createElement(
              'span',
              { className: 'text-muted font-normal ml-1' },
              `(${formatLastTelemetry(w.last_telemetry_at, now)})`
            )
          )
        )
      );

      const remaining = formatRemainingCount(
        telemetryHealth.active_without_data.total,
        telemetryHealth.active_without_data.workers.length
      );
      if (remaining) {
        listItems.push(
          React.createElement(
            'li',
            { key: 'remaining', className: 'text-muted italic' },
            remaining
          )
        );
      }

      withoutDataChildren.push(
        React.createElement(
          'ul',
          {
            key: 'list-without-data',
            className:
              'mt-1 space-y-1 pl-2 border-l border-default text-[11px] max-h-40 overflow-y-auto',
          },
          ...listItems
        )
      );
    }
  } else {
    withoutDataChildren.push(
      React.createElement(
        'p',
        { key: 'p-without-data', className: 'text-fg' },
        formatWithoutDataAlertLabel(0, telemetryHealth.stale_hours)
      )
    );
  }

  // Recent rejections section
  const rejectionsChildren: React.ReactNode[] = [];
  if (telemetryHealth.recent_rejections.total > 0) {
    rejectionsChildren.push(
      React.createElement(
        'button',
        {
          key: 'btn-rejections',
          type: 'button',
          'aria-expanded': isRejectionsExpanded,
          onClick: handleToggleRejections,
          className:
            'text-left text-warning font-semibold hover:underline flex items-center gap-1 cursor-pointer w-full',
        },
        React.createElement(
          'span',
          null,
          formatRejectionsAlertLabel(
            telemetryHealth.recent_rejections.total,
            telemetryHealth.since_days
          )
        ),
        React.createElement(isRejectionsExpanded ? ChevronDown : ChevronRight, {
          className: 'w-3 h-3 shrink-0',
        })
      )
    );

    if (isRejectionsExpanded) {
      const listItems: React.ReactNode[] = telemetryHealth.recent_rejections.workers.map(w =>
        React.createElement(
          'li',
          { key: w.id },
          React.createElement(
            'button',
            {
              type: 'button',
              onClick: () => onOpenWorker?.(w.id),
              className: 'text-left hover:underline text-fg font-medium cursor-pointer',
            },
            w.name,
            React.createElement(
              'span',
              { className: 'text-muted font-normal ml-1' },
              `(${formatRejectionDetail(w, timezone)})`
            )
          )
        )
      );

      const remaining = formatRemainingCount(
        telemetryHealth.recent_rejections.total,
        telemetryHealth.recent_rejections.workers.length
      );
      if (remaining) {
        listItems.push(
          React.createElement(
            'li',
            { key: 'remaining', className: 'text-muted italic' },
            remaining
          )
        );
      }

      rejectionsChildren.push(
        React.createElement(
          'ul',
          {
            key: 'list-rejections',
            className:
              'mt-1 space-y-1 pl-2 border-l border-default text-[11px] max-h-40 overflow-y-auto',
          },
          ...listItems
        )
      );
    }
  } else {
    rejectionsChildren.push(
      React.createElement(
        'p',
        { key: 'p-rejections', className: 'text-fg' },
        formatRejectionsAlertLabel(0, telemetryHealth.since_days)
      )
    );
  }

  return React.createElement(
    React.Fragment,
    null,
    React.createElement('div', { key: 'block-without-data' }, ...withoutDataChildren),
    React.createElement('div', { key: 'block-rejections' }, ...rejectionsChildren)
  );
}

/**
 * Render helper for TelemetryHealthAlerts using React.createElement.
 */
export function renderTelemetryHealthAlerts(props: TelemetryHealthAlertsProps): React.ReactElement {
  return React.createElement(TelemetryHealthAlerts, props);
}
