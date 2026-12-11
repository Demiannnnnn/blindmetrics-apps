/**
 * Chilean labour-law parameters (PORT-03): Código del Trabajo, Ley 21.561 and Resolución Exenta
 * N°38/2024 (R38). Mirror of `telemetry-crypto-core/src/jurisdiction/cl/rules.rs`; changing a
 * Chilean limit means editing only these two files.
 */

import type { LabourRules, WeeklyMaxEntry } from '../labourRules.ts';

/** Ley 21.561 (ATT-11): 44 h until 2026-04-25, 42 h from 2026-04-26, 40 h from 2028-04-26. */
export const CL_WEEKLY_MAX_HOURS_SCHEDULE: readonly WeeklyMaxEntry[] = [
  { from: null, maxHours: 44 },
  { from: '2026-04-26', maxHours: 42 },
  { from: '2028-04-26', maxHours: 40 },
];

export const CL_RULES: LabourRules = {
  defaultTimezone: 'America/Santiago',
  defaultLocale: 'es-CL',
  weeklyMaxHoursSchedule: CL_WEEKLY_MAX_HOURS_SCHEDULE,
  // CT art. 28 (ATT-11).
  dailyMaxHours: 10,
  // CT art. 152 quáter J.
  minDisconnectionHours: 12,
  // R38 arts. 45.1 and 45.4.
  missingMarkGraceMin: 30,
  disconnectionNoticeMin: 30,
  // R38 art. 40 (ATT-05).
  correctionOppositionHours: 48,
  // R38 arts. 22.1 and 25.
  historyRetentionYears: 5,
  reportMaxMonths: 60,
  // R38 art. 27.3.
  specialDaysReportMaxMonths: 24,
  // R38 art. 22.1.
  exWorkerPortalDays: 90,
  // api-contract §9.4 v3.1.
  absenceNoteMaxChars: 300,
  timezoneLabels: {
    'America/Santiago': 'Hora de Chile continental (America/Santiago)',
    'America/Punta_Arenas': 'Hora de Magallanes (America/Punta_Arenas)',
    'Pacific/Easter': 'Hora de Rapa Nui (Pacific/Easter)',
  },
};
