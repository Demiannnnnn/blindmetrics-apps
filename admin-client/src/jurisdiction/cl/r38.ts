/**
 * Catalogs of Resolución Exenta N°38/2024 (R38) of the Dirección del Trabajo (PORT-04): the 14
 * official abbreviations of art. 28 g, the six reports of art. 27 and the journey types of
 * art. 25.1 e. The abbreviation codes mirror `telemetry-crypto-core/src/jurisdiction/cl/r38.rs`
 * (single source in Rust, kept in parity by `test/absences-effective-time.test.mjs`).
 */

import type { AbsenceType, JourneyType, ReportKind } from '../../api/types';

/** Official abbreviations of R38 art. 28 g, in the order of the resolution, with their meaning. */
export const R38_ABBREVIATIONS: ReadonlyArray<{ code: string; meaning: string }> = [
  { code: 'A.I.', meaning: 'Ausencia injustificada' },
  { code: 'A.J', meaning: 'Ausencia justificada' },
  { code: 'AT', meaning: 'Atraso' },
  { code: 'C.T.', meaning: 'Cambio de turno' },
  { code: 'D.E.J.', meaning: 'Distribución excepcional de jornada' },
  { code: 'H.E.', meaning: 'Horas extraordinarias' },
  { code: 'J.O.', meaning: 'Jornada ordinaria' },
  { code: 'L.M.', meaning: 'Licencia médica' },
  { code: 'P.G.R', meaning: 'Permiso con goce de remuneraciones' },
  { code: 'PREN.', meaning: 'Prenatal' },
  { code: 'P.S.G.R.', meaning: 'Permiso sin goce de remuneraciones' },
  { code: 'POSTN', meaning: 'Postnatal' },
  { code: 'S.A', meaning: 'Salida anticipada' },
  { code: 'VAC', meaning: 'Vacaciones' },
];

/**
 * Abbreviation reserved for the other qualification: `A.I.` never qualifies a justified absence
 * and `A.J` never an unjustified one (same rule as `CL_ABSENCE_CODES` in Rust).
 */
export const CONTRADICTING_ABBREVIATION: Record<AbsenceType, string> = {
  JUSTIFIED: 'A.I.',
  UNJUSTIFIED: 'A.J',
};

/** Menu entry id: the five server reports plus the emailed daily report. */
export type ReportMenuId = ReportKind | 'daily';

export interface ReportMenuEntry {
  id: ReportMenuId;
  /** Exact R38 art. 27 name. */
  name: string;
}

/** The six reports in the R38 art. 27 order and with its exact names (RF-ADMIN-16-2). */
export const REPORT_MENU: readonly ReportMenuEntry[] = [
  { id: 'attendance', name: 'Reporte de asistencia' },
  { id: 'daily-hours', name: 'Reporte de jornada diaria' },
  { id: 'sundays-holidays', name: 'Reporte de domingos y/o días festivos' },
  { id: 'shift-changes', name: 'Reporte de modificaciones y/o alteraciones de turnos' },
  { id: 'daily', name: 'Reporte diario' },
  { id: 'incidents', name: 'Reporte de incidentes técnicos' },
];

/** Journey types of R38 art. 25.1 e, with their labels. */
export const JOURNEY_TYPE_LABELS: Record<JourneyType, string> = {
  FIXED: 'Jornada ordinaria fija',
  SHIFTS: 'Jornada por turnos',
  CYCLES: 'Jornada en ciclos',
  BIWEEKLY: 'Jornada bisemanal',
  EXCEPTIONAL: 'Jornada excepcional (resolución DT)',
  PART_TIME: 'Jornada parcial',
};
