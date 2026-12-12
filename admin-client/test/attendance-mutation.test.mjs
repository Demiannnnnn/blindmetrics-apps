// QA-01 (TypeScript): tests derived from the attendance requirements (R38 arts. 8, 27.1, 28 g and
// 39–41; api-contract §9 v3.1; RF-ADMIN-15-5, RF-ADMIN-17, RF-ADMIN-18-3/4, RF-ADMIN-21-1) for the
// R38 formatters, labels, correction and absence forms, effective time and the wall-clock to UTC
// conversion. They close mutants that survived the Stryker baseline.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ABSENCE_KIND_LABELS,
  ABSENCE_NOTE_MAX_CHARS,
  ALERT_TONE_CLASSES,
  ATTENDANCE_ALERTS,
  ATTENDANCE_STATE_LABELS,
  CORRECTION_KIND_LABELS,
  CORRECTION_STATUS_LABELS,
  MARK_SOURCE_LABELS,
  MARK_TYPE_LABELS,
  MARK_TYPE_SHORT,
  describeCorrectionError,
  describeDayStatus,
  deviceTimeDiffers,
  formatHashBlocks,
  formatR38Date,
  formatR38DateFull,
  formatR38DateTime,
  formatR38DayDate,
  formatR38Time,
  formatTimezoneLabel,
  getDateStringInTimezone,
  sortAlertsBySeverity,
  validateAbsenceForm,
  validateCorrectionForm,
  zonedLocalToUtcIso,
} from '../src/lib/attendance.ts';

const TS = '2026-01-15T12:34:56Z'; // 09:34:56 in Santiago (UTC-3 in January)

// ---------- R38 formatters ----------

test('attendance-mut: formatters return the input text for an unreadable date and "—" for a bad Date', () => {
  for (const fmt of [formatR38Date, formatR38DateFull, formatR38Time]) {
    assert.equal(fmt('no es fecha'), 'no es fecha', fmt.name);
    assert.equal(fmt(new Date(Number.NaN)), '—', fmt.name);
    // An unknown time zone makes Intl throw: same fallbacks
    assert.equal(fmt(TS, 'Zona/Inexistente'), TS, fmt.name);
    assert.equal(fmt(new Date(TS), 'Zona/Inexistente'), '—', fmt.name);
  }
});

test('attendance-mut: formatters accept a Date as well as a string', () => {
  assert.equal(formatR38Date(new Date(TS)), '15/01/26');
  assert.equal(formatR38DateFull(new Date(TS)), '15/01/2026');
  assert.equal(formatR38Time(new Date(TS)), '09:34:56');
  assert.equal(formatR38DateTime(TS), '15/01/26 09:34:56');
  assert.equal(formatR38DateTime(TS, 'UTC'), '15/01/26 12:34:56');
});

test('attendance-mut: a server day is shown as is, without time zone conversion', () => {
  assert.equal(formatR38DayDate('2026-03-05'), '05/03/26');
  assert.equal(formatR38DayDate(' 2026-03-05 '), '05/03/26');
  // Anything else is an instant and goes through the time zone (02:00Z = 23:00 of the 4th in Chile)
  assert.equal(formatR38DayDate('2026-03-05T02:00:00Z'), '04/03/26');
  assert.equal(formatR38DayDate('x2026-03-05'), 'x2026-03-05');
});

test('attendance-mut: hash blocks trim the input', () => {
  assert.equal(formatHashBlocks(''), '');
  assert.equal(formatHashBlocks(' 57c4cad20d '), '57c4 cad2 0d');
});

test('attendance-mut: local date is empty for a bad date or time zone', () => {
  assert.equal(getDateStringInTimezone('no es fecha'), '');
  assert.equal(getDateStringInTimezone(TS, 'Zona/Inexistente'), '');
  assert.equal(getDateStringInTimezone(new Date('2026-03-05T02:00:00Z')), '2026-03-04');
  assert.equal(getDateStringInTimezone('2026-03-05T02:00:00Z', 'UTC'), '2026-03-05');
});

// ---------- labels ----------

test('attendance-mut: Spanish labels of states, mark types, sources and corrections', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(ATTENDANCE_STATE_LABELS).map(([k, v]) => [k, v.label])),
    {
      WORKING: 'En jornada',
      ON_BREAK: 'En colación',
      OFF: 'Fuera de jornada',
      UNMARKED: 'Sin marcar hoy',
      UNKNOWN: 'Desconocido',
    },
  );
  assert.deepEqual(MARK_TYPE_LABELS, {
    WORKDAY_START: 'Inicio de jornada',
    WORKDAY_END: 'Término de jornada',
    BREAK_START: 'Inicio de colación',
    BREAK_END: 'Término de colación',
  });
  assert.deepEqual(MARK_TYPE_SHORT, {
    WORKDAY_START: 'Entrada',
    WORKDAY_END: 'Salida',
    BREAK_START: 'Colación inicio',
    BREAK_END: 'Colación fin',
  });
  assert.deepEqual(MARK_SOURCE_LABELS, {
    AGENT: 'App de escritorio (agente)',
    PORTAL: 'Portal web',
    CORRECTION: 'Corrección del empleador',
  });
  assert.deepEqual(CORRECTION_KIND_LABELS, {
    MODIFY: 'Modificar marca',
    ADD: 'Agregar marca olvidada',
    FIX: 'Ajuste masivo',
  });
  assert.deepEqual(
    Object.fromEntries(Object.entries(CORRECTION_STATUS_LABELS).map(([k, v]) => [k, v.label])),
    {
      PENDING: 'Pendiente',
      ACCEPTED: 'Aceptada',
      OPPOSED: 'Opuesta',
      CONSOLIDATED: 'Consolidada',
      WITHDRAWN: 'Retirada',
    },
  );
  assert.deepEqual(ABSENCE_KIND_LABELS, {
    JUSTIFIED: 'Ausencia justificada',
    UNJUSTIFIED: 'Ausencia injustificada',
  });
});

test('attendance-mut: every badge has style classes and every alert explains itself', () => {
  for (const table of [ATTENDANCE_STATE_LABELS, CORRECTION_STATUS_LABELS])
    for (const [k, v] of Object.entries(table)) assert.match(v.className, /^\S+( \S+)+$/, k);
  for (const tone of ['danger', 'warning', 'info']) assert.match(ALERT_TONE_CLASSES[tone], new RegExp(`text-${tone}`));
  for (const [code, info] of Object.entries(ATTENDANCE_ALERTS)) {
    assert.ok(info.label.length > 5, code);
    assert.ok(info.hint.length > 20, code);
    assert.ok(['danger', 'warning', 'info'].includes(info.tone), code);
  }
  // R38 art. 8: the receipt needs a personal email
  assert.match(ATTENDANCE_ALERTS.NO_RECEIPT_EMAIL.hint, /R38 art\. 8/);
});

test('attendance-mut: alerts of the same tone keep their order', () => {
  assert.deepEqual(
    sortAlertsBySeverity(['OFFLINE_MARK', 'CORRECTED_MARK', 'OUT_OF_ORDER', 'PENDING_CORRECTIONS', 'MISSING_END', 'MARK_ON_REST_DAY']),
    ['MISSING_END', 'OUT_OF_ORDER', 'OFFLINE_MARK', 'CORRECTED_MARK', 'PENDING_CORRECTIONS', 'MARK_ON_REST_DAY'],
  );
});

// ---------- correction form (R38 arts. 39–41, RF-ADMIN-15-5) ----------

const NOW = new Date('2026-03-10T15:00:00Z');
const base = (over = {}) => ({
  kind: 'ADD',
  originalMarkId: null,
  originalMarkTs: null,
  markType: 'WORKDAY_START',
  proposedTs: '2026-03-05T12:00:00Z',
  reason: 'Olvidó marcar',
  confirmNoHarm: true,
  ...over,
});
const check = (over, now = NOW) => validateCorrectionForm(base(over), now);

test('attendance-mut: reason must be 5 to 500 characters after trimming', () => {
  const msg = 'El motivo de la corrección debe tener entre 5 y 500 caracteres.';
  assert.equal(check({ reason: '    abcd    ' }).errors.reason, msg);
  assert.equal(check({ reason: 'abcd' }).errors.reason, msg);
  assert.equal(check({ reason: 'abcde' }).valid, true);
  assert.equal(check({ reason: 'a'.repeat(500) }).valid, true);
  assert.equal(check({ reason: 'a'.repeat(501) }).errors.reason, msg);
  assert.equal(check({ confirmNoHarm: false }).errors.confirmNoHarm, 'Debes confirmar que la corrección no perjudica al trabajador.');
});

test('attendance-mut: MODIFY needs the original mark, ADD does not', () => {
  const msg = 'Debes seleccionar la marca original que deseas modificar.';
  for (const originalMarkId of [null, undefined, '', '   ']) {
    const r = check({ kind: 'MODIFY', originalMarkId });
    assert.equal(r.errors.originalMarkId, msg, String(originalMarkId));
    assert.equal(r.reasonCode, 'ORIGINAL_MARK_REQUIRED');
    assert.equal(r.valid, false);
  }
  assert.deepEqual(check({ kind: 'MODIFY', originalMarkId: 'm1' }), { valid: true, errors: {}, reasonCode: undefined });
  assert.equal(check({ kind: 'ADD', originalMarkId: null }).valid, true);
});

test('attendance-mut: proposed time must be present and readable', () => {
  for (const proposedTs of ['', '   ', null]) {
    assert.equal(check({ proposedTs }).errors.proposedTs, 'Debes indicar la fecha y hora propuesta.', String(proposedTs));
  }
  const bad = check({ proposedTs: 'mañana' });
  assert.equal(bad.errors.proposedTs, 'La fecha y hora propuesta no es válida.');
  assert.equal(bad.reasonCode, undefined);
});

test('attendance-mut: the day is judged in the worker time zone given on the form', () => {
  // 02:00Z on the 10th is still the 9th at 23:00 in Santiago
  const now = new Date('2026-03-10T02:00:00Z');
  const proposedTs = '2026-03-09T12:00:00Z';
  const santiago = check({ proposedTs }, now);
  assert.equal(santiago.reasonCode, 'CORRECTION_TOO_EARLY');
  assert.equal(
    santiago.errors.proposedTs,
    'Solo puedes proponer correcciones desde el día hábil siguiente a la jornada corregida.',
  );
  assert.equal(check({ proposedTs, timezone: 'UTC' }, now).valid, true);
  assert.equal(validateCorrectionForm(base({ proposedTs }), now, 'UTC').valid, true);
  // The form's time zone wins over the argument
  assert.equal(validateCorrectionForm(base({ proposedTs, timezone: 'America/Santiago' }), now, 'UTC').valid, false);
});

test('attendance-mut: a correction may only favour the worker, equal times are allowed', () => {
  const start =
    'La corrección de inicio de jornada solo puede adelantar la entrada; retrasarla perjudica al trabajador.';
  const end =
    'La corrección de término de jornada solo puede postergar la salida; adelantarla perjudica al trabajador.';
  const orig = '2026-03-05T12:00:00Z';
  const modify = over => check({ kind: 'MODIFY', originalMarkId: 'm1', originalMarkTs: orig, ...over });
  assert.equal(modify({ markType: 'WORKDAY_START', proposedTs: '2026-03-05T12:00:01Z' }).errors.proposedTs, start);
  assert.equal(modify({ markType: 'WORKDAY_START', proposedTs: orig }).valid, true);
  assert.equal(modify({ markType: 'WORKDAY_END', proposedTs: '2026-03-05T11:59:59Z' }).errors.proposedTs, end);
  assert.equal(modify({ markType: 'WORKDAY_END', proposedTs: orig }).valid, true);
  assert.equal(modify({ markType: 'WORKDAY_END', proposedTs: '2026-03-05T11:59:59Z' }).reasonCode, 'CORRECTION_HARMS_WORKER');
  // The original time is trimmed; an unreadable one skips the check
  assert.equal(
    modify({ markType: 'WORKDAY_START', originalMarkTs: ` ${orig} `, proposedTs: '2026-03-05T12:00:01Z' }).errors.proposedTs,
    start,
  );
  assert.equal(modify({ markType: 'WORKDAY_START', originalMarkTs: 'x', proposedTs: '2026-03-05T13:00:00Z' }).valid, true);
  // Breaks have no direction rule; ADD has no original to compare with
  assert.equal(modify({ markType: 'BREAK_START', proposedTs: '2026-03-05T13:00:00Z' }).valid, true);
  assert.equal(
    check({ kind: 'ADD', originalMarkTs: orig, markType: 'WORKDAY_START', proposedTs: '2026-03-05T13:00:00Z' }).valid,
    true,
  );
});

test('attendance-mut: server correction errors in Spanish, with a fallback', () => {
  assert.equal(
    describeCorrectionError('CORRECTION_TOO_EARLY'),
    'Solo puedes proponer correcciones desde el día hábil siguiente a la jornada corregida (R38 art. 41).',
  );
  assert.equal(
    describeCorrectionError('CORRECTION_HARMS_WORKER'),
    'La corrección propuesta perjudica al trabajador: la entrada solo puede adelantarse y la salida solo puede postergarse (R38 art. 41).',
  );
  assert.equal(describeCorrectionError('ORIGINAL_MARK_REQUIRED'), 'Debes seleccionar la marca original que deseas modificar.');
  assert.equal(
    describeCorrectionError('AUTOMATED_WORKDAY_MARK_FORBIDDEN'),
    'No se permite la marcación automatizada del inicio o fin de la jornada (R38 art. 41 d).',
  );
  assert.equal(describeCorrectionError('OTRO'), 'No se pudo registrar la corrección.');
  assert.equal(describeCorrectionError(undefined, 'propio'), 'propio');
});

// ---------- effective time and days ----------

test('attendance-mut: device time differs, also with unreadable times', () => {
  assert.equal(deviceTimeDiffers({ server_ts: TS, device_ts: '2026-01-15T09:34:56-03:00' }), false);
  assert.equal(deviceTimeDiffers({ server_ts: TS, device_ts: '2026-01-15T12:34:57Z' }), true);
  assert.equal(deviceTimeDiffers({ server_ts: 'x', device_ts: 'x' }), false);
  assert.equal(deviceTimeDiffers({ server_ts: 'x', device_ts: TS }), true);
  assert.equal(deviceTimeDiffers({ server_ts: TS, device_ts: 'y' }), true);
});

test('attendance-mut: a day with marks but no start reads "Sin inicio de jornada"', () => {
  assert.equal(describeDayStatus({ attended: false, absence: null, agreed: true, marks: [{}] }), 'Sin inicio de jornada');
  assert.equal(describeDayStatus({ attended: false, absence: null, agreed: false, marks: [{}] }), 'Sin inicio de jornada');
  assert.equal(describeDayStatus({ attended: false, absence: null, agreed: true, marks: [] }), 'Sin marcas');
  assert.equal(describeDayStatus({ attended: false, absence: null, agreed: false, marks: [] }), 'Día de descanso');
});

test('attendance-mut: absence form trims the abbreviation and the note', () => {
  assert.deepEqual(validateAbsenceForm({ kind: 'JUSTIFIED', abbreviation: ' L.M. ', note: '', confirmUnjustified: false }), {});
  assert.deepEqual(
    validateAbsenceForm({
      kind: 'JUSTIFIED',
      abbreviation: null,
      note: `  ${'n'.repeat(ABSENCE_NOTE_MAX_CHARS)}  `,
      confirmUnjustified: false,
    }),
    {},
  );
  const errs = validateAbsenceForm({ kind: 'JUSTIFIED', abbreviation: 'X.X', note: null, confirmUnjustified: false });
  assert.match(errs.abbreviation, /^La abreviatura no está en la lista oficial \(.+\)\.$/);
  assert.equal(
    validateAbsenceForm({ kind: 'JUSTIFIED', abbreviation: 'A.I.', note: null, confirmUnjustified: false }).abbreviation,
    'La abreviatura contradice la calificación elegida.',
  );
});

// ---------- wall clock to UTC (RF-ADMIN-18-3/4) ----------

test('attendance-mut: empty date or time are reported before the format', () => {
  for (const date of ['', '   ', null, undefined])
    assert.throws(() => zonedLocalToUtcIso(date, '09:00'), { message: 'Debes indicar la fecha.' }, String(date));
  for (const time of ['', '   ', null, undefined])
    assert.throws(() => zonedLocalToUtcIso('2026-01-15', time), { message: 'Debes indicar la hora.' }, String(time));
});

test('attendance-mut: date and time formats are anchored and trimmed', () => {
  const fecha = { message: 'Formato de fecha inválido. Se espera YYYY-MM-DD.' };
  const hora = { message: 'Formato de hora inválido. Se espera HH:mm:ss.' };
  assert.throws(() => zonedLocalToUtcIso('x2026-01-15', '09:00'), fecha);
  assert.throws(() => zonedLocalToUtcIso('2026-01-15x', '09:00'), fecha);
  assert.throws(() => zonedLocalToUtcIso('2026-01-15', 'x09:00'), hora);
  assert.throws(() => zonedLocalToUtcIso('2026-01-15', '09:00x'), hora);
  assert.throws(() => zonedLocalToUtcIso('2026-01-15', '09:00:'), hora);
  assert.equal(zonedLocalToUtcIso(' 2026-01-15 ', ' 09:00 '), '2026-01-15T12:00:00Z');
  assert.equal(zonedLocalToUtcIso('2026-1-5', '9:05:07'), '2026-01-05T12:05:07Z');
});

test('attendance-mut: each out of range part is rejected', () => {
  const range = { message: 'Hora o fecha fuera de rango.' };
  for (const [date, time] of [
    ['2026-00-10', '09:00'],
    ['2026-13-10', '09:00'],
    ['2026-01-00', '09:00'],
    ['2026-01-32', '09:00'],
    ['2026-01-10', '24:00'],
    ['2026-01-10', '09:60'],
    ['2026-01-10', '09:00:60'],
  ])
    assert.throws(() => zonedLocalToUtcIso(date, time), range, `${date} ${time}`);
  assert.equal(zonedLocalToUtcIso('2026-12-31', '23:59:59', 'UTC'), '2026-12-31T23:59:59Z');
  assert.equal(zonedLocalToUtcIso('2026-01-01', '00:00:00', 'UTC'), '2026-01-01T00:00:00Z');
});

test('attendance-mut: impossible calendar dates are rejected', () => {
  const cal = { message: 'Fecha del calendario no válida.' };
  assert.throws(() => zonedLocalToUtcIso('2026-02-30', '09:00'), cal);
  assert.throws(() => zonedLocalToUtcIso('2026-04-31', '09:00'), cal);
  // Years 0-99 are not shifted to 19xx
  assert.throws(() => zonedLocalToUtcIso('0050-01-01', '09:00', 'UTC'), cal);
  assert.equal(zonedLocalToUtcIso('2024-02-29', '09:00', 'UTC'), '2024-02-29T09:00:00Z');
});

test('attendance-mut: daylight saving changes in Chile', () => {
  // 2026-09-06 00:30 does not exist (clocks jump from 24:00 to 01:00)
  assert.throws(() => zonedLocalToUtcIso('2026-09-06', '00:30'), {
    message: 'La hora indicada no existe en la zona horaria debido al cambio de horario de verano.',
  });
  // 2026-04-04 23:30 happens twice: the first one (UTC-3) is used
  assert.equal(zonedLocalToUtcIso('2026-04-04', '23:30'), '2026-04-05T02:30:00Z');
  assert.equal(zonedLocalToUtcIso('2026-04-05', '00:30'), '2026-04-05T04:30:00Z');
  assert.equal(zonedLocalToUtcIso('2026-09-05', '23:30'), '2026-09-06T03:30:00Z');
});

test('attendance-mut: time zone names are trimmed and fall back to the default', () => {
  assert.equal(zonedLocalToUtcIso('2026-01-15', '09:00', ' UTC '), '2026-01-15T09:00:00Z');
  assert.equal(zonedLocalToUtcIso('2026-01-15', '09:00', null), '2026-01-15T12:00:00Z');
  assert.equal(zonedLocalToUtcIso('2026-01-15', '09:00', '  '), '2026-01-15T12:00:00Z');
  assert.equal(formatTimezoneLabel(' UTC '), 'Tiempo Universal Coordinado (UTC)');
  assert.equal(formatTimezoneLabel(null), 'Hora de Chile continental (America/Santiago)');
  assert.equal(formatTimezoneLabel(' Pacific/Easter '), 'Hora de Rapa Nui (Pacific/Easter)');
  assert.equal(formatTimezoneLabel('Europe/Madrid'), 'Europe/Madrid');
});
