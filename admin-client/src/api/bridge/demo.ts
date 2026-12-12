// admin-client/src/api/bridge/demo.ts — Demo fixtures for VITE_DEMO_MODE=true only; production builds drop them (PLAT-02).

import type {
  ConsentDescriptions,
  ConsentFlags,
  TelemetryStatus,
  WorkerResponse,
  WorkerStatus,
  WorkMode,
} from '../types';
import { DEFAULT_TIMEZONE } from '../../jurisdiction/labourRules';

// Demo store strictly guarded behind VITE_DEMO_MODE=true
const EMPTY_DESCRIPTIONS: ConsentDescriptions = {
  system_activity: null,
  network_activity: null,
  productivity_basic: null,
  productivity_screenshots: null,
  file_activity: null,
  location: null,
};

const ALL_FALSE: ConsentFlags = {
  system_activity: false,
  network_activity: false,
  productivity_basic: false,
  productivity_screenshots: false,
  file_activity: false,
  location: false,
};

export function demoWorker(
  id: string,
  name: string,
  email: string,
  role: 'OFFICE' | 'FIELD',
  status: WorkerStatus,
  flags: ConsentFlags,
  run = '12.345.678-5',
  telemetryStatus: TelemetryStatus = 'NOT_REQUESTED',
  workMode: WorkMode = 'ON_SITE',
): WorkerResponse {
  const now = new Date().toISOString();
  const bound = status !== 'PENDING_ENROLLMENT';
  return {
    id,
    admin_id: 'admin-demo',
    email,
    personal_email: email,
    run,
    name,
    job_title: role === 'FIELD' ? 'Técnico en terreno' : 'Analista de operaciones',
    workplace: { id: 'wp-demo-1', name: 'Casa matriz', address: null },
    work_mode: workMode,
    art22_exempt: false,
    schedule: null,
    telemetry_status: telemetryStatus,
    terms_accepted_version: bound && status === 'ACTIVE' ? '2026-10-11' : null,
    warnings: null,
    device_identifier: bound ? 'demo-device' : null,
    device_info: bound ? { hostname: `${name.split(' ')[0].toUpperCase()}-PC`, os: 'demo', app_version: '0.1.0' } : null,
    role_type: role,
    is_active: status === 'ACTIVE',
    status,
    status_changed_at: now,
    consent_flags: telemetryStatus === 'ACCEPTED' || telemetryStatus === 'PAUSED' ? flags : { ...flags, ...ALL_FALSE },
    requested_consent_flags: flags,
    consent_descriptions: EMPTY_DESCRIPTIONS,
    consent_version: 1,
    accepted_consent_version: telemetryStatus === 'ACCEPTED' || telemetryStatus === 'PAUSED' ? 1 : null,
    consent_accepted_at: telemetryStatus === 'ACCEPTED' ? now : null,
    enrollment_completed_at: bound ? now : null,
    enrollment_redeemed_at: bound ? now : null,
    enrollment_expires_at: bound ? null : new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    enrollment_expired: false,
    work_hours_start: '09:00:00',
    work_hours_end: '18:00:00',
    timezone: DEFAULT_TIMEZONE,
    created_at: now,
    updated_at: now,
  };
}

/** Seed worker list shown in demo mode (VITE_DEMO_MODE=true). */
export function seedDemoWorkers(): WorkerResponse[] {
  return [
    demoWorker(
      '01912345-6789-7abc-def0-000000000001',
      'Carlos Valenzuela',
      'carlos.valenzuela@acme.cl',
      'OFFICE',
      'ACTIVE',
      {
        ...ALL_FALSE,
        system_activity: true,
        network_activity: true,
        productivity_basic: true,
      },
      '11.222.333-4',
      'ACCEPTED',
      'ON_SITE',
    ),
    demoWorker(
      '01912345-6789-7abc-def0-000000000002',
      'Fernanda Morales',
      'fernanda.morales@acme.cl',
      'FIELD',
      'ACTIVE',
      {
        ...ALL_FALSE,
        system_activity: true,
        location: true,
      },
      '14.555.666-7',
      'PAUSED',
      'ON_SITE',
    ),
    demoWorker(
      '01912345-6789-7abc-def0-000000000003',
      'Rodrigo Tapia',
      'rodrigo.tapia@acme.cl',
      'OFFICE',
      'PENDING_TERMS',
      ALL_FALSE,
      '16.777.888-9',
      'NOT_REQUESTED',
      'REMOTE',
    ),
    demoWorker(
      '01912345-6789-7abc-def0-000000000004',
      'Camila Fuentes',
      'camila.fuentes@acme.cl',
      'OFFICE',
      'PENDING_ENROLLMENT',
      ALL_FALSE,
      '18.999.000-1',
      'NOT_REQUESTED',
      'HYBRID',
    ),
  ];
}
