// admin-client/src/api/bridge/workers.ts — Workers: list, CRUD, schedule, consent, portal access, enrollment and telemetry health.

import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  CollectionResponse,
  ConsentConfigResponse,
  ConsentDescriptions,
  ConsentFlags,
  ConsentRecord,
  CreatedWorker,
  CreateWorkerForm,
  EnrollmentView,
  ScheduleInput,
  ScheduleResponse,
  ScheduleUpdateResponse,
  TelemetryHealthQuery,
  TelemetryHealthResponse,
  TelemetryStatus,
  UpdateWorkerForm,
  WorkerListQuery,
  WorkerResponse,
  WorkerStatus,
} from '../types';
import { isDemoMode, KpiSummary, WorkerItem, WorkersPage } from './common';
import { demoWorker, seedDemoWorkers } from './demo';
import { vaultStatus } from './vault';

let demoWorkers: WorkerResponse[] = isDemoMode ? seedDemoWorkers() : [];

function demoPage(query: WorkerListQuery): CollectionResponse<WorkerResponse> {
  const search = (query.search || '').trim().toLowerCase();
  const filtered = demoWorkers.filter(w =>
    (search.length < 2 || w.name.toLowerCase().includes(search) || w.email.toLowerCase().includes(search)) &&
    (!query.role_type || w.role_type === query.role_type) &&
    (!query.status || w.status === query.status) &&
    (query.is_active === undefined || w.is_active === query.is_active)
  );
  const perPage = query.per_page || 20;
  const page = query.page || 1;
  return {
    data: filtered.slice((page - 1) * perPage, page * perPage),
    pagination: {
      total: filtered.length,
      page,
      per_page: perPage,
      total_pages: Math.max(1, Math.ceil(filtered.length / perPage)),
    },
  };
}

export function toWorkerItem(w: WorkerResponse): WorkerItem {
  return {
    id: w.id,
    name: w.name,
    email: w.personal_email || w.email,
    run: w.run || '',
    personalEmail: w.personal_email || w.email,
    jobTitle: w.job_title || '',
    workplace: w.workplace ?? null,
    workMode: w.work_mode || 'ON_SITE',
    art22Exempt: !!w.art22_exempt,
    schedule: w.schedule ?? null,
    telemetryStatus: w.telemetry_status || 'NOT_REQUESTED',
    termsAcceptedVersion: w.terms_accepted_version ?? null,
    warnings: w.warnings ?? null,
    role: w.role_type,
    isActive: w.is_active && w.status === 'ACTIVE',
    workHoursStart: (w.work_hours_start || '').slice(0, 5),
    workHoursEnd: (w.work_hours_end || '').slice(0, 5),
    timezone: w.timezone ?? '',
    consents: { ...w.consent_flags },
    status: w.status,
    consentDescriptions: w.consent_descriptions,
    consentVersion: w.consent_version,
    acceptedConsentVersion: w.accepted_consent_version,
    deviceHostname: w.device_info?.hostname ?? null,
    raw: w,
  };
}

/** Number of workers matching `query`, read from the API pagination total. */
async function countWorkers(query: WorkerListQuery): Promise<number> {
  const resp = await workersList({ ...query, page: 1, per_page: 1 });
  return resp.pagination?.total ?? resp.data.length;
}

const ALL_STATUSES: WorkerStatus[] = ['ACTIVE', 'PENDING_TERMS', 'PENDING_ENROLLMENT', 'REVOKED'];
const EXPIRING_WINDOW_MS = 2 * 3600 * 1000;

export async function fetchKpiSummary(): Promise<KpiSummary> {
  if (!isTauri() && !isDemoMode) {
    throw new Error('KPI summary requires the Tauri desktop client.');
  }
  const [total, counts, invited, allList] = await Promise.all([
    countWorkers({}),
    Promise.all(ALL_STATUSES.map(status => countWorkers({ status }))),
    workersList({ status: 'PENDING_ENROLLMENT', per_page: 100 }),
    workersList({ per_page: 100 }),
  ]);
  const byStatus = Object.fromEntries(ALL_STATUSES.map((st, i) => [st, counts[i]])) as Record<WorkerStatus, number>;
  const now = Date.now();
  const expiringCodes = invited.data.filter(w => {
    const exp = w.enrollment_expires_at ? new Date(w.enrollment_expires_at).getTime() : NaN;
    return exp > now && exp - now < EXPIRING_WINDOW_MS;
  }).length;

  const byTelemetryStatus: Record<TelemetryStatus, number> = {
    NOT_REQUESTED: 0,
    PENDING_DECISION: 0,
    ACCEPTED: 0,
    DECLINED: 0,
    PAUSED: 0,
  };
  for (const w of allList.data) {
    const ts = (w.telemetry_status as TelemetryStatus) || 'NOT_REQUESTED';
    if (byTelemetryStatus[ts] !== undefined) {
      byTelemetryStatus[ts]++;
    }
  }

  let keystoreProtected = false;
  let keyMismatch = false;
  let backupConfigured = false;
  try {
    const vault = await vaultStatus();
    keystoreProtected = vault.has_local_key;
    keyMismatch = vault.key_state === 'MISMATCH';
    backupConfigured = !!vault.server_backup?.key_backup_enabled;
  } catch (e) {
    console.warn('vault_status check failed:', e);
  }
  return {
    activeWorkers: byStatus.ACTIVE,
    totalWorkers: total,
    byStatus,
    byTelemetryStatus,
    expiringCodes,
    keystoreProtected,
    keyMismatch,
    backupConfigured,
  };
}

/** One page of workers from `GET /workers` (RF-ADMIN-03-1). */
export async function getWorkersPage(query: WorkerListQuery): Promise<WorkersPage> {
  const resp = await workersList(query);
  const perPage = query.per_page || resp.data.length || 1;
  return {
    items: resp.data.map(toWorkerItem),
    pagination: resp.pagination ?? {
      total: resp.data.length,
      page: query.page || 1,
      per_page: perPage,
      total_pages: 1,
    },
  };
}

/** First 100 workers, for global selectors (telemetry views). */
export async function getWorkersList(): Promise<WorkerItem[]> {
  const page = await getWorkersPage({ page: 1, per_page: 100 });
  return page.items;
}

/**
 * Creates a worker with the admin-defined consent package and returns the
 * one-time enrollment view (QR with commitment). The code is never persisted.
 */
export async function createWorker(form: CreateWorkerForm): Promise<CreatedWorker> {
  if (isTauri()) {
    return await invoke<CreatedWorker>('workers_create', { form });
  }
  if (isDemoMode) {
    const worker = demoWorker(
      `01912345-6789-7abc-def0-${Date.now().toString().slice(-12)}`,
      form.name,
      form.personal_email,
      form.role_type,
      'PENDING_ENROLLMENT',
      form.consent_flags,
    );
    worker.consent_descriptions = form.consent_descriptions;
    demoWorkers = [worker, ...demoWorkers];
    return {
      worker,
      enrollment: {
        qr_payload: JSON.stringify({ t: 'telemetry-enroll', v: 1, demo: true }),
        code: 'DEMO-DEMO-DEMO',
        safety_code: '0000 0000 0000',
        commitment: '0'.repeat(64),
        expires_at: worker.enrollment_expires_at || new Date().toISOString(),
        api_url: 'demo',
      },
    };
  }
  throw new Error('workers_create IPC unavailable outside Tauri');
}

/** Pause or resume telemetry for a worker (RF-ADMIN-14-5). */
export async function pauseOrResumeWorker(worker: WorkerItem, reason?: string): Promise<WorkerResponse> {
  const next: 'PAUSED' | 'ACTIVE' = worker.telemetryStatus === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
  return workersSetTelemetryStatus(worker.id, next, reason);
}

export async function workersSetTelemetryStatus(
  id: string,
  status: 'PAUSED' | 'ACTIVE',
  reason?: string
): Promise<WorkerResponse> {
  if (isTauri()) {
    return await invoke<WorkerResponse>('workers_set_telemetry_status', { id, status, reason });
  }
  if (isDemoMode) {
    const worker = demoWorkers.find(w => w.id === id);
    if (worker) {
      worker.telemetry_status = status === 'PAUSED' ? 'PAUSED' : 'ACCEPTED';
    }
    return workersGet(id);
  }
  throw new Error('workers_set_telemetry_status IPC unavailable outside Tauri');
}

export async function workersUpdateSchedule(
  id: string,
  schedule: ScheduleInput
): Promise<ScheduleUpdateResponse> {
  if (isTauri()) {
    return await invoke<ScheduleUpdateResponse>('workers_update_schedule', { id, schedule });
  }
  if (isDemoMode) {
    const worker = demoWorkers.find(w => w.id === id);
    const respSchedule: ScheduleResponse = {
      id: `sched-${Date.now()}`,
      journey_type: schedule.journey_type,
      exceptional_resolution: schedule.exceptional_resolution ?? null,
      days: schedule.days,
      break_counts_as_work: schedule.break_counts_as_work,
      disconnection: schedule.disconnection ?? null,
      location_at_mark: schedule.location_at_mark ?? false,
      effective_from: schedule.effective_from,
      requested_by: schedule.requested_by,
      note: schedule.note ?? null,
      created_at: new Date().toISOString(),
      warnings: [],
    };
    if (worker) {
      worker.schedule = respSchedule;
    }
    return { schedule: respSchedule, warnings: [] };
  }
  throw new Error('workers_update_schedule IPC unavailable outside Tauri');
}

export async function workersList(query: WorkerListQuery = {}): Promise<CollectionResponse<WorkerResponse>> {
  if (isTauri()) {
    return await invoke<CollectionResponse<WorkerResponse>>('workers_list', { query });
  }
  if (isDemoMode) {
    return demoPage(query);
  }
  throw new Error('workers_list IPC unavailable outside Tauri');
}

export async function workersGet(id: string): Promise<WorkerResponse> {
  if (isTauri()) {
    return await invoke<WorkerResponse>('workers_get', { id });
  }
  const demo = isDemoMode ? demoWorkers.find(w => w.id === id) : undefined;
  if (demo) return demo;
  throw new Error('workers_get IPC unavailable outside Tauri');
}

export async function workersUpdate(id: string, form: UpdateWorkerForm): Promise<WorkerResponse> {
  if (isTauri()) {
    return await invoke<WorkerResponse>('workers_update', { id, form });
  }
  if (isDemoMode) {
    demoWorkers = demoWorkers.map(w => (w.id === id ? { ...w, ...form, updated_at: new Date().toISOString() } : w));
    return workersGet(id);
  }
  throw new Error('workers_update IPC unavailable outside Tauri');
}

export async function workersSetStatus(id: string, status: WorkerStatus, reason?: string): Promise<WorkerResponse> {
  if (status !== 'REVOKED') {
    throw new Error('workersSetStatus solo acepta REVOKED. Para pausar telemetría use workersSetTelemetryStatus.');
  }
  if (isTauri()) {
    return await invoke<WorkerResponse>('workers_set_status', { id, status, reason });
  }
  if (isDemoMode) {
    demoWorkers = demoWorkers.map(w => (w.id === id ? { ...w, status: 'REVOKED', is_active: false } : w));
    return workersGet(id);
  }
  throw new Error('workers_set_status IPC unavailable outside Tauri');
}

/** Enables read-only portal access for an ex-worker for 90 days (TASK-ADMIN-20, R38 art. 22.1). */
export async function workersGrantPortalAccess(id: string, email: string): Promise<WorkerResponse> {
  if (isTauri()) {
    return await invoke<WorkerResponse>('workers_grant_portal_access', { id, email });
  }
  if (isDemoMode) {
    const until = new Date(Date.now() + 90 * 86400000).toISOString();
    demoWorkers = demoWorkers.map(w => (w.id === id ? { ...w, portal_access_until: until } : w));
    return workersGet(id);
  }
  throw new Error('workers_grant_portal_access IPC unavailable outside Tauri');
}

/** Removes an ex-worker's portal access before it expires (TASK-ADMIN-20). */
export async function workersRevokePortalAccess(id: string): Promise<void> {
  if (isTauri()) {
    await invoke<void>('workers_revoke_portal_access', { id });
    return;
  }
  if (isDemoMode) {
    demoWorkers = demoWorkers.map(w => (w.id === id ? { ...w, portal_access_until: null } : w));
    return;
  }
  throw new Error('workers_revoke_portal_access IPC unavailable outside Tauri');
}

/** Queries telemetry health for active workers without recent data and recent rejections (TASK-ADMIN-25, API TASK-35). */
export async function workersTelemetryHealth(
  query?: TelemetryHealthQuery,
): Promise<TelemetryHealthResponse> {
  if (isTauri()) {
    return await invoke<TelemetryHealthResponse>('workers_telemetry_health', { query });
  }
  if (isDemoMode) {
    return {
      generated_at: new Date().toISOString(),
      stale_hours: query?.stale_hours ?? 24,
      since_days: query?.since_days ?? 7,
      active_without_data: {
        total: 0,
        workers: [],
      },
      recent_rejections: {
        total: 0,
        workers: [],
      },
    };
  }
  throw new Error('workers_telemetry_health IPC unavailable outside Tauri');
}

export async function workersRegenerateToken(id: string, ttlHours?: number): Promise<EnrollmentView> {
  if (isTauri()) {
    return await invoke<EnrollmentView>('workers_regenerate_token', { id, ttlHours });
  }
  throw new Error('workers_regenerate_token IPC unavailable outside Tauri');
}

export async function workersUpdateConsentConfig(
  id: string,
  consentFlags: ConsentFlags,
  consentDescriptions: ConsentDescriptions
): Promise<ConsentConfigResponse> {
  if (isTauri()) {
    return await invoke<ConsentConfigResponse>('workers_update_consent_config', {
      id,
      consentFlags,
      consentDescriptions,
    });
  }
  throw new Error('workers_update_consent_config IPC unavailable outside Tauri');
}

export async function workersGetConsentRecords(id: string): Promise<ConsentRecord[]> {
  if (isTauri()) {
    return await invoke<ConsentRecord[]>('workers_get_consent_records', { id });
  }
  if (isDemoMode) return [];
  throw new Error('workers_get_consent_records IPC unavailable outside Tauri');
}

export async function workersDelete(id: string): Promise<void> {
  if (isTauri()) {
    return await invoke<void>('workers_delete', { id });
  }
  if (isDemoMode) {
    demoWorkers = demoWorkers.filter(w => w.id !== id);
    return;
  }
  throw new Error('workers_delete IPC unavailable outside Tauri');
}
