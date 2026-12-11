import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_LOCALE,
  DEFAULT_TIMEZONE,
  LABOUR_RULES,
  weeklyMaxHoursOn,
} from '../src/jurisdiction/labourRules.ts';
import { CL_RULES } from '../src/jurisdiction/cl/rules.ts';
import { CL_RULES as ADMIN_CL_RULES } from '../../admin-client/src/jurisdiction/cl/rules.ts';
import { correctionStatusLabel, customRangeError } from '../src/lib/attendance.ts';

test('labour rules: the active jurisdiction is Chile', () => {
  assert.equal(LABOUR_RULES, CL_RULES);
  assert.equal(DEFAULT_TIMEZONE, 'America/Santiago');
  assert.equal(DEFAULT_LOCALE, 'es-CL');
});

test('labour rules: same Chilean values as the admin app', () => {
  assert.deepEqual(CL_RULES, ADMIN_CL_RULES);
});

test('labour rules: weekly maximum follows Ley 21.561 validity dates', () => {
  assert.equal(weeklyMaxHoursOn('2026-04-25'), 44);
  assert.equal(weeklyMaxHoursOn('2026-04-26'), 42);
  assert.equal(weeklyMaxHoursOn('2028-04-25'), 42);
  assert.equal(weeklyMaxHoursOn('2028-04-26'), 40);
});

test('labour rules: Chilean deadlines and their consistency', () => {
  assert.equal(CL_RULES.correctionOppositionHours, 48);
  assert.equal(CL_RULES.historyRetentionYears, 5);
  assert.equal(CL_RULES.missingMarkGraceMin, 30);
  assert.equal(CL_RULES.disconnectionNoticeMin, 30);
  assert.equal(CL_RULES.reportMaxMonths, CL_RULES.historyRetentionYears * 12);
});

test('labour rules: worker messages are built from the rules', () => {
  assert.equal(correctionStatusLabel('CONSOLIDATED').label, 'Consolidada (sin respuesta en 48 horas)');
  assert.equal(
    customRangeError({ from: '2020-01-01', to: '2026-12-01' }, '2026-12-10'),
    'Puedes consultar hasta 5 años hacia atrás.',
  );
  assert.equal(customRangeError({ from: '2022-01-01', to: '2026-12-01' }, '2026-12-10'), null);
});
