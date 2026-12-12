import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { REGULATORY_NOTICE } from '../jurisdiction/cl/notices';

/**
 * Regulatory notice LEG-07 (marco-legal-cl.md §7), shared by the terms gate and the legal
 * documents panel (PORT-05). `compact` keeps the tighter spacing of the panel.
 */
export const RegulatoryNoticeBanner: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div
    className={`${compact ? 'p-3 gap-2.5' : 'p-3.5 gap-3'} bg-warning-subtle border border-default rounded-card flex items-start text-xs text-warning`}
  >
    <AlertTriangle className="w-4 h-4 shrink-0 text-warning mt-0.5" />
    <div className="leading-relaxed">
      <strong>{REGULATORY_NOTICE.label}</strong> {REGULATORY_NOTICE.lead}{' '}
      <strong>{REGULATORY_NOTICE.emphasis}</strong> {REGULATORY_NOTICE.tail}
    </div>
  </div>
);
