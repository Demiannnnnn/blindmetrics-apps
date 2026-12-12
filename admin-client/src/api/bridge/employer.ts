// admin-client/src/api/bridge/employer.ts — Employer profile, workplaces, attendance settings and technical incidents (ADMIN-13).

import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  AttendanceSettings,
  CreateIncidentForm,
  EmployerProfile,
  TechnicalIncident,
  Workplace,
  WorkplaceForm,
} from '../types';
import { isDemoMode } from './common';
import { requireTauri } from './internal';

// ---------------------------------------------------------------- employer (TASK-ADMIN-13)

let demoEmployer: EmployerProfile | null = isDemoMode
  ? {
      kind: 'LEGAL_ENTITY',
      legal_name: 'Acme SpA',
      rut: '76.123.456-7',
      address: {
        street: 'Av. Apoquindo',
        number: '1234',
        floor: '5',
        office: '501',
        commune: 'Las Condes',
        city: 'Santiago',
        region: 'Región Metropolitana de Santiago',
      },
    }
  : null;

let demoWorkplaces: Workplace[] = isDemoMode
  ? [
      {
        id: 'wp-demo-1',
        name: 'Casa Matriz',
        address: {
          street: 'Av. Apoquindo',
          number: '1234',
          floor: '5',
          office: '501',
          commune: 'Las Condes',
          city: 'Santiago',
          region: 'Región Metropolitana de Santiago',
        },
        assigned_workers_count: 2,
      },
    ]
  : [];

let demoAttendanceSettings: AttendanceSettings = {
  missing_mark_alerts: true,
};

let demoIncidents: TechnicalIncident[] = isDemoMode
  ? [
      {
        id: 'inc-demo-1',
        started_at: '2026-10-01T08:00:00Z',
        ended_at: '2026-10-01T08:45:00Z',
        description: 'Corte de fibra óptica en data center principal.',
        created_at: '2026-10-01T08:45:00Z',
      },
    ]
  : [];

export async function employerGet(): Promise<EmployerProfile | null> {
  if (isTauri()) return await invoke<EmployerProfile | null>('employer_get');
  if (isDemoMode) return demoEmployer;
  return requireTauri('employer_get');
}

export async function employerUpdate(form: EmployerProfile): Promise<EmployerProfile> {
  if (isTauri()) return await invoke<EmployerProfile>('employer_update', { form });
  if (isDemoMode) {
    demoEmployer = { ...form };
    return demoEmployer;
  }
  return requireTauri('employer_update');
}

export async function workplacesList(): Promise<Workplace[]> {
  if (isTauri()) return await invoke<Workplace[]>('workplaces_list');
  if (isDemoMode) return demoWorkplaces;
  return requireTauri('workplaces_list');
}

export async function workplacesCreate(form: WorkplaceForm): Promise<Workplace> {
  if (isTauri()) return await invoke<Workplace>('workplaces_create', { form });
  if (isDemoMode) {
    const created: Workplace = {
      id: `wp-demo-${Date.now()}`,
      name: form.name,
      address: form.address,
      assigned_workers_count: 0,
    };
    demoWorkplaces = [...demoWorkplaces, created];
    return created;
  }
  return requireTauri('workplaces_create');
}

export async function workplacesUpdate(id: string, form: WorkplaceForm): Promise<Workplace> {
  if (isTauri()) return await invoke<Workplace>('workplaces_update', { id, form });
  if (isDemoMode) {
    const idx = demoWorkplaces.findIndex(w => w.id === id);
    if (idx >= 0) {
      demoWorkplaces[idx] = {
        ...demoWorkplaces[idx],
        name: form.name,
        address: form.address,
      };
      return demoWorkplaces[idx];
    }
    throw new Error('Workplace not found');
  }
  return requireTauri('workplaces_update');
}

export async function workplacesDelete(id: string): Promise<boolean> {
  if (isTauri()) return await invoke<boolean>('workplaces_delete', { id });
  if (isDemoMode) {
    demoWorkplaces = demoWorkplaces.filter(w => w.id !== id);
    return true;
  }
  return requireTauri('workplaces_delete');
}

export async function attendanceSettingsGet(): Promise<AttendanceSettings> {
  if (isTauri()) return await invoke<AttendanceSettings>('attendance_settings_get');
  if (isDemoMode) return demoAttendanceSettings;
  return requireTauri('attendance_settings_get');
}

export async function attendanceSettingsUpdate(missing_mark_alerts: boolean): Promise<AttendanceSettings> {
  if (isTauri()) {
    return await invoke<AttendanceSettings>('attendance_settings_update', {
      missingMarkAlerts: missing_mark_alerts,
    });
  }
  if (isDemoMode) {
    demoAttendanceSettings = { missing_mark_alerts };
    return demoAttendanceSettings;
  }
  return requireTauri('attendance_settings_update');
}

export async function incidentsList(): Promise<TechnicalIncident[]> {
  if (isTauri()) return await invoke<TechnicalIncident[]>('incidents_list');
  if (isDemoMode) return demoIncidents;
  return requireTauri('incidents_list');
}

export async function incidentsCreate(form: CreateIncidentForm): Promise<TechnicalIncident> {
  if (isTauri()) return await invoke<TechnicalIncident>('incidents_create', { form });
  if (isDemoMode) {
    const created: TechnicalIncident = {
      id: `inc-demo-${Date.now()}`,
      started_at: form.started_at,
      ended_at: form.ended_at ?? null,
      description: form.description,
      created_at: new Date().toISOString(),
    };
    demoIncidents = [created, ...demoIncidents];
    return created;
  }
  return requireTauri('incidents_create');
}
