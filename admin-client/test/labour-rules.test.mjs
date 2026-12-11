import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  DEFAULT_LOCALE,
  DEFAULT_TIMEZONE,
  LABOUR_RULES,
  WEEKLY_MAX_HOURS_SCHEDULE,
  weeklyMaxHoursOn,
} from '../src/jurisdiction/labourRules.ts';
import { CL_RULES } from '../src/jurisdiction/cl/rules.ts';
import { getWeeklyLegalMaxHours, DAILY_MAX_HOURS, MIN_DISCONNECTION_HOURS } from '../src/lib/schedule.ts';
import { MAX_RANGE_MONTHS, MAX_RANGE_MONTHS_SUNDAYS, rangeLimitLabel } from '../src/lib/reports.ts';
import { PORTAL_ACCESS_DAYS } from '../src/lib/portalAccess.ts';
import { ABSENCE_NOTE_MAX_CHARS, formatTimezoneLabel } from '../src/lib/attendance.ts';

test('labour rules: the active jurisdiction is Chile', () => {
  assert.equal(LABOUR_RULES, CL_RULES);
  assert.equal(DEFAULT_TIMEZONE, 'America/Santiago');
  assert.equal(DEFAULT_LOCALE, 'es-CL');
  assert.equal(WEEKLY_MAX_HOURS_SCHEDULE, CL_RULES.weeklyMaxHoursSchedule);
});

test('labour rules: weekly maximum follows Ley 21.561 validity dates', () => {
  assert.equal(weeklyMaxHoursOn('2024-01-01'), 44);
  assert.equal(weeklyMaxHoursOn('2026-04-25'), 44);
  assert.equal(weeklyMaxHoursOn('2026-04-26'), 42);
  assert.equal(weeklyMaxHoursOn('2028-04-25'), 42);
  assert.equal(weeklyMaxHoursOn('2028-04-26'), 40);
  assert.equal(weeklyMaxHoursOn('2035-01-01T10:00:00Z'), 40);
  assert.equal(getWeeklyLegalMaxHours('2026-04-25'), 44);
  assert.equal(getWeeklyLegalMaxHours('2026-04-26'), 42);
  assert.equal(getWeeklyLegalMaxHours('2028-04-26'), 40);
});

test('labour rules: Chilean limits and deadlines', () => {
  assert.equal(CL_RULES.dailyMaxHours, 10);
  assert.equal(CL_RULES.minDisconnectionHours, 12);
  assert.equal(CL_RULES.missingMarkGraceMin, 30);
  assert.equal(CL_RULES.disconnectionNoticeMin, 30);
  assert.equal(CL_RULES.correctionOppositionHours, 48);
  assert.equal(CL_RULES.historyRetentionYears, 5);
  assert.equal(CL_RULES.reportMaxMonths, 60);
  assert.equal(CL_RULES.specialDaysReportMaxMonths, 24);
  assert.equal(CL_RULES.exWorkerPortalDays, 90);
  assert.equal(CL_RULES.absenceNoteMaxChars, 300);
});

test('labour rules: deadlines are consistent with each other', () => {
  const rows = CL_RULES.weeklyMaxHoursSchedule;
  assert.equal(rows[0].from, null);
  for (let i = 1; i < rows.length; i++) {
    assert.match(rows[i].from, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(rows[i].from > (rows[i - 1].from ?? ''), 'ascending validity dates');
    assert.ok(rows[i].maxHours <= rows[i - 1].maxHours, 'the weekly maximum never rises');
  }
  for (const row of rows) assert.ok(row.maxHours > CL_RULES.dailyMaxHours);
  assert.equal(CL_RULES.reportMaxMonths, CL_RULES.historyRetentionYears * 12);
  assert.ok(CL_RULES.specialDaysReportMaxMonths <= CL_RULES.reportMaxMonths);
  assert.ok(CL_RULES.minDisconnectionHours + CL_RULES.dailyMaxHours <= 24);
});

test('labour rules: helpers read the jurisdiction values', () => {
  assert.equal(DAILY_MAX_HOURS, CL_RULES.dailyMaxHours);
  assert.equal(MIN_DISCONNECTION_HOURS, CL_RULES.minDisconnectionHours);
  assert.equal(MAX_RANGE_MONTHS, CL_RULES.reportMaxMonths);
  assert.equal(MAX_RANGE_MONTHS_SUNDAYS, CL_RULES.specialDaysReportMaxMonths);
  assert.equal(PORTAL_ACCESS_DAYS, CL_RULES.exWorkerPortalDays);
  assert.equal(ABSENCE_NOTE_MAX_CHARS, CL_RULES.absenceNoteMaxChars);
  assert.equal(rangeLimitLabel('sundays-holidays'), '24 meses');
  assert.equal(rangeLimitLabel('attendance'), '5 años');
  assert.equal(formatTimezoneLabel(), 'Hora de Chile continental (America/Santiago)');
  assert.equal(formatTimezoneLabel('Pacific/Easter'), 'Hora de Rapa Nui (Pacific/Easter)');
  assert.equal(formatTimezoneLabel('UTC'), 'Tiempo Universal Coordinado (UTC)');
  assert.equal(formatTimezoneLabel('Europe/Madrid'), 'Europe/Madrid');
});

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

test('PORT-03: no hard-coded time zone or locale outside jurisdiction/cl', () => {
  const src = new URL('../src', import.meta.url).pathname;
  const offenders = sourceFiles(src)
    .filter(f => !relative(src, f).startsWith(join('jurisdiction', 'cl')))
    .filter(f => /['"`](America\/Santiago|es-CL)['"`]/.test(readFileSync(f, 'utf8')))
    .map(f => relative(src, f));
  assert.deepEqual(offenders, []);
});

test('PORT-03: formatR38Date is defined only once in src/lib', () => {
  const lib = new URL('../src/lib', import.meta.url).pathname;
  const defs = sourceFiles(lib).filter(f =>
    /export function formatR38Date\(/.test(readFileSync(f, 'utf8')),
  );
  assert.deepEqual(defs.map(f => relative(lib, f)), ['attendance.ts']);
});
