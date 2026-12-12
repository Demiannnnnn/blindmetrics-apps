// admin-client/src/api/bridge/common.ts — Shared view types and pure helpers of the admin bridge (PORT-06).

import type {
  ConsentDescriptions,
  ConsentFlags,
  PaginationMeta,
  ScheduleResponse,
  TelemetryStatus,
  WorkerResponse,
  WorkerStatus,
  WorkerWorkplace,
  WorkMode,
} from '../types';

export interface WorkerItem {
  id: string;
  name: string;
  email: string;
  run: string;
  personalEmail: string;
  jobTitle: string;
  workplace: WorkerWorkplace | null;
  workMode: WorkMode;
  art22Exempt: boolean;
  schedule: ScheduleResponse | null;
  telemetryStatus: TelemetryStatus;
  termsAcceptedVersion: string | null;
  warnings?: string[] | null;
  role: 'OFFICE' | 'FIELD';
  /** True only when the worker is ACTIVE on a bound device (collection allowed). */
  isActive: boolean;
  workHoursStart: string;
  workHoursEnd: string;
  timezone: string;
  /** Effective consent (what the worker accepted). */
  consents: ConsentFlags;
  status: WorkerStatus;
  consentDescriptions: ConsentDescriptions;
  consentVersion: number;
  acceptedConsentVersion: number | null;
  deviceHostname: string | null;
  raw: WorkerResponse;
}

export interface WorkersPage {
  items: WorkerItem[];
  pagination: PaginationMeta;
}

export interface DecryptedTelemetryRecord {
  id: string;
  client_timestamp: string;
  payload: any;
}

export interface KpiSummary {
  activeWorkers: number;
  totalWorkers: number;
  byStatus: Record<WorkerStatus, number>;
  byTelemetryStatus?: Record<TelemetryStatus, number>;
  /** Invited workers whose one-time code expires within 2 h (RF-ADMIN-08-9). */
  expiringCodes: number;
  keystoreProtected: boolean;
  /** Local key differs from the one registered on the server (K2). */
  keyMismatch: boolean;
  /** Zero-knowledge backup configured on the server (ADMIN-11). */
  backupConfigured: boolean;
}

export type TimeRangePreset = 'today' | 'yesterday' | '7days' | 'custom';

export interface TimeRangeFilter {
  preset: TimeRangePreset;
  from?: string;
  to?: string;
}

export function getTimeRangeIso(filter: TimeRangeFilter): { from?: string; to?: string } {
  const now = new Date();
  if (filter.preset === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    return { from: start.toISOString(), to: now.toISOString() };
  } else if (filter.preset === 'yesterday') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
    return { from: start.toISOString(), to: end.toISOString() };
  } else if (filter.preset === '7days') {
    const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { from: start.toISOString(), to: now.toISOString() };
  } else {
    return { from: filter.from, to: filter.to };
  }
}

export function sanitizeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function validateFqdnPrivacy(fqdn: string): { isValid: boolean; sanitized: string } {
  const hasForbiddenChars = /[\/?:#@]/.test(fqdn);
  let clean = fqdn.trim().toLowerCase();
  clean = clean.replace(/^[a-z]+:\/\//, '');
  clean = clean.split('@').pop() || clean;
  clean = clean.split('/')[0];
  clean = clean.split('?')[0];
  clean = clean.split('#')[0];
  clean = clean.split(':')[0];
  return {
    isValid: !hasForbiddenChars && clean === fqdn.trim().toLowerCase(),
    sanitized: clean,
  };
}

export const isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true';
