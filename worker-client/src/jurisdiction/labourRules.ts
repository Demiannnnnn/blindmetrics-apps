/**
 * Country-neutral labour-law parameters of the active jurisdiction (PORT-03).
 *
 * Mirror of `telemetry_crypto_core::jurisdiction::LabourRules` and of the admin app's
 * `admin-client/src/jurisdiction/labourRules.ts` (a test keeps both apps' values equal). Components and helpers read the
 * default time zone, the locale, legal limits and deadlines from here instead of writing them by
 * hand; each country's values live only in `jurisdiction/<country>/rules.ts`.
 */

import { CL_RULES } from './cl/rules.ts';

export type JurisdictionCode = 'CL';

/** Active jurisdiction for this build. */
export const ACTIVE_JURISDICTION: JurisdictionCode = 'CL';

/** One row of a weekly-maximum table with validity dates. */
export interface WeeklyMaxEntry {
  /** First day (`YYYY-MM-DD`, inclusive) this cap applies; `null` = since always. */
  readonly from: string | null;
  /** Ordinary weekly maximum in hours. */
  readonly maxHours: number;
}

export interface LabourRules {
  /** Default IANA time zone of workers and employers. */
  readonly defaultTimezone: string;
  /** Default BCP 47 locale for dates, numbers and collation. */
  readonly defaultLocale: string;
  /** Weekly maximum with validity dates, ascending by `from`; the first row has `from: null`. */
  readonly weeklyMaxHoursSchedule: readonly WeeklyMaxEntry[];
  readonly dailyMaxHours: number;
  readonly minDisconnectionHours: number;
  readonly missingMarkGraceMin: number;
  readonly disconnectionNoticeMin: number;
  readonly correctionOppositionHours: number;
  readonly historyRetentionYears: number;
  readonly reportMaxMonths: number;
  readonly specialDaysReportMaxMonths: number;
  readonly exWorkerPortalDays: number;
  readonly absenceNoteMaxChars: number;
  /** Display names of the country's IANA time zones. */
  readonly timezoneLabels: Readonly<Record<string, string>>;
}

const RULES: Record<JurisdictionCode, LabourRules> = {
  CL: CL_RULES,
};

/** Legal parameters of the active jurisdiction. */
export const LABOUR_RULES: LabourRules = RULES[ACTIVE_JURISDICTION];

/** Default IANA time zone of the active jurisdiction. */
export const DEFAULT_TIMEZONE = LABOUR_RULES.defaultTimezone;
/** Default locale of the active jurisdiction. */
export const DEFAULT_LOCALE = LABOUR_RULES.defaultLocale;
/** Weekly maximum table of the active jurisdiction. */
export const WEEKLY_MAX_HOURS_SCHEDULE = LABOUR_RULES.weeklyMaxHoursSchedule;

/** Weekly maximum in force on `date` (`YYYY-MM-DD`): the last row whose `from` is on or before it. */
export function weeklyMaxHoursOn(date: string, rules: LabourRules = LABOUR_RULES): number {
  const day = date.slice(0, 10);
  let max = 0;
  for (const entry of rules.weeklyMaxHoursSchedule) {
    if (entry.from === null || entry.from <= day) max = entry.maxHours;
  }
  return max;
}
