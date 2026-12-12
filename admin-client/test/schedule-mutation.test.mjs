// QA-01 (TypeScript): tests derived from the agreed-schedule requirements (ATT-11, CT art. 152
// quáter J, R38 art. 25.1 e / 45.2, RF-ADMIN-14) for the editor grid, the live validation that
// mirrors the Rust `validate_schedule`, and the server warning labels. They close mutants that
// survived the Stryker baseline.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DAILY_MAX_HOURS,
  MIN_DISCONNECTION_HOURS,
  WEEKDAY_NAMES,
  calculateDayMinutes,
  calculateIntervalMinutes,
  daysToGrid,
  emptyWeekGrid,
  getDefaultWeekDays,
  getScheduleWarnings,
  getWeeklyLegalMaxHours,
  gridToDays,
  isValidHHMM,
  isValidIsoDate,
  serverWarningLabel,
  timeToMinutes,
  validateDisconnection,
  validateScheduleInput,
} from '../src/lib/schedule.ts';

const day = (weekday, start, end, bs, be) => {
  const d = { weekday, start, end };
  if (bs !== undefined) d.break_start = bs;
  if (be !== undefined) d.break_end = be;
  return d;
};

const valid = (over = {}) => ({
  journey_type: 'ORDINARY',
  exceptional_resolution: null,
  days: [day(1, '09:00', '18:00', '13:00', '14:00')],
  disconnection: null,
  effective_from: '2026-01-05',
  requested_by: 'EMPLOYER',
  ...over,
});

test('schedule-mut: weekday names are Monday..Sunday in Spanish', () => {
  assert.deepEqual(WEEKDAY_NAMES, {
    1: 'Lunes',
    2: 'Martes',
    3: 'Miércoles',
    4: 'Jueves',
    5: 'Viernes',
    6: 'Sábado',
    7: 'Domingo',
  });
});

test('schedule-mut: isValidHHMM is strict 00:00..23:59 and trims', () => {
  for (const ok of ['00:00', '09:30', '19:59', '23:59', ' 08:00 ']) assert.ok(isValidHHMM(ok), ok);
  for (const bad of ['', null, undefined, '24:00', '9:00', '09:60', '09:00:00', 'x09:00', '09:00x', '29:00'])
    assert.equal(isValidHHMM(bad), false, String(bad));
});

test('schedule-mut: isValidIsoDate accepts only real calendar dates', () => {
  for (const ok of ['2026-01-31', '2024-02-29', ' 2026-12-12 ']) assert.ok(isValidIsoDate(ok), ok);
  for (const bad of [
    '',
    null,
    undefined,
    '2026-02-29',
    '2026-13-01',
    '2026-04-31',
    '2026-00-10',
    '2026-01-00',
    '26-01-01',
    '2026-1-01',
    '2026-01-1',
    'x2026-01-01',
    '2026-01-01x',
    '2026/01/01',
  ])
    assert.equal(isValidIsoDate(bad), false, String(bad));
});

test('schedule-mut: timeToMinutes accepts HH:MM and HH:MM:SS only', () => {
  assert.equal(timeToMinutes('07:05'), 425);
  assert.equal(timeToMinutes(' 7:05:30 '), 425);
  assert.equal(timeToMinutes('23:59'), 1439);
  for (const bad of ['', null, '7', '07:05:00:00', '07:5a', '1:2:x', '24:00', '23:60', '123:00'])
    assert.ok(Number.isNaN(timeToMinutes(bad)), String(bad));
});

test('schedule-mut: interval crosses midnight and invalid times count as zero', () => {
  assert.equal(calculateIntervalMinutes('22:00', '06:00'), 480);
  assert.equal(calculateIntervalMinutes('09:00', '09:00'), 0);
  assert.equal(calculateIntervalMinutes('09:00', '09:01'), 1);
  assert.equal(calculateIntervalMinutes('09:01', '09:00'), 1439);
  assert.equal(calculateIntervalMinutes('xx', '09:00'), 0);
  assert.equal(calculateIntervalMinutes('09:00', 'xx'), 0);
});

test('schedule-mut: day minutes ignore a half break and never go negative', () => {
  assert.equal(calculateDayMinutes(day(1, '09:00', '18:00', '13:00', undefined), false), 540);
  assert.equal(calculateDayMinutes(day(1, '09:00', '18:00', undefined, '14:00'), false), 540);
  assert.equal(calculateDayMinutes(day(1, '09:00', '18:00', '13:00', '14:00'), true), 540);
  assert.equal(calculateDayMinutes(day(1, '09:00', '18:00', '13:00', '14:00'), false), 480);
  // A break longer than the shift (crossing midnight) is clamped to 0
  assert.equal(calculateDayMinutes(day(1, '09:00', '10:00', '11:00', '10:00'), false), 0);
  assert.equal(calculateDayMinutes(day(1, '09:00', '09:00', '09:00', '09:30'), false), 0);
});

test('schedule-mut: weekly legal max reads string, Date and today', () => {
  assert.equal(getWeeklyLegalMaxHours('2026-04-25T10:00:00Z'), getWeeklyLegalMaxHours('2026-04-25'));
  assert.equal(
    getWeeklyLegalMaxHours(new Date('2026-04-25T12:00:00Z')),
    getWeeklyLegalMaxHours('2026-04-25'),
  );
  const today = new Date().toISOString().slice(0, 10);
  assert.equal(getWeeklyLegalMaxHours(), getWeeklyLegalMaxHours(today));
  assert.equal(getWeeklyLegalMaxHours(''), getWeeklyLegalMaxHours(today));
  // The law lowered the maximum over time, so an old date allows more hours
  assert.ok(getWeeklyLegalMaxHours('2020-01-01') > getWeeklyLegalMaxHours('2030-01-01'));
});

test('schedule-mut: disconnection window messages', () => {
  const missing = 'La franja de desconexión es obligatoria para teletrabajo o jornada mixta.';
  assert.deepEqual(validateDisconnection(null), { valid: false, hours: 0, error: missing });
  assert.deepEqual(validateDisconnection({ start: 'x', end: '08:00' }), {
    valid: false,
    hours: 0,
    error: missing,
  });
  assert.deepEqual(validateDisconnection({ start: '20:00', end: 'x' }), {
    valid: false,
    hours: 0,
    error: missing,
  });
  const short = validateDisconnection({ start: '22:00', end: '06:30' });
  assert.equal(short.valid, false);
  assert.equal(short.hours, 8.5);
  assert.equal(
    short.error,
    `La desconexión debe ser de al menos ${MIN_DISCONNECTION_HOURS} horas continuas (actual: 8 h 30 min).`,
  );
  const exact = validateDisconnection({ start: '20:00', end: '08:00' });
  assert.deepEqual(exact, { valid: true, hours: 12 });
});

test('schedule-mut: warnings name the day, or "Día n" for an unknown weekday', () => {
  const long = day(3, '07:00', '19:00');
  const w = getScheduleWarnings([long], true, '2026-01-05');
  assert.equal(
    w[0],
    `Supera el máximo diario ordinario de ${DAILY_MAX_HOURS} horas en Miércoles (12.0 h).`,
  );
  const odd = getScheduleWarnings([day(9, '07:00', '19:00')], true, '2026-01-05');
  assert.match(odd[0], /en Día 9 \(12\.0 h\)/);
  // Exactly the daily maximum is not a warning
  const exactDay = day(1, '09:00', `${String(9 + DAILY_MAX_HOURS).padStart(2, '0')}:00`);
  assert.deepEqual(getScheduleWarnings([exactDay], true, '2026-01-05'), []);
});

test('schedule-mut: exactly the weekly maximum is not a warning', () => {
  const max = getWeeklyLegalMaxHours('2026-05-01');
  // Spread `max` hours over days of at most 9 h with no break
  const days = [];
  let left = max * 60;
  for (let wd = 1; left > 0; wd++) {
    const m = Math.min(left, 9 * 60);
    const end = 8 * 60 + m;
    days.push(day(wd, '08:00', `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`));
    left -= m;
  }
  assert.deepEqual(getScheduleWarnings(days, true, '2026-05-01'), []);
  const over = [...days.slice(0, -1), { ...days.at(-1), end: '23:00' }];
  const w = getScheduleWarnings(over, true, '2026-05-01');
  assert.equal(w.at(-1)?.startsWith(`Supera el máximo legal de ${max} horas semanales`), true);
});

test('schedule-mut: server warning labels', () => {
  assert.equal(
    serverWarningLabel('DAILY_MAX_EXCEEDED'),
    `La jornada supera el máximo diario ordinario de ${DAILY_MAX_HOURS} horas.`,
  );
  assert.equal(
    serverWarningLabel('WEEKLY_MAX_EXCEEDED'),
    'La jornada supera el máximo semanal legal vigente.',
  );
  assert.equal(serverWarningLabel('NEW_CODE'), 'Advertencia del servidor: NEW_CODE');
});

test('schedule-mut: the default template is Monday to Friday 09-18 with lunch 13-14', () => {
  assert.deepEqual(
    getDefaultWeekDays(),
    [1, 2, 3, 4, 5].map(weekday => day(weekday, '09:00', '18:00', '13:00', '14:00')),
  );
});

test('schedule-mut: the empty grid has seven idle rows', () => {
  assert.deepEqual(
    emptyWeekGrid(),
    [1, 2, 3, 4, 5, 6, 7].map(weekday => ({
      weekday,
      works: false,
      start: '',
      end: '',
      break_start: '',
      break_end: '',
    })),
  );
});

test('schedule-mut: days load into the grid trimmed to HH:MM', () => {
  const grid = daysToGrid([day(2, '09:00:00', '18:30:00', '13:00:00', '14:00:00'), day(6, '10:00', '14:00')]);
  assert.equal(grid.length, 7);
  assert.deepEqual(grid[0], { weekday: 1, works: false, start: '', end: '', break_start: '', break_end: '' });
  assert.deepEqual(grid[1], {
    weekday: 2,
    works: true,
    start: '09:00',
    end: '18:30',
    break_start: '13:00',
    break_end: '14:00',
  });
  assert.deepEqual(grid[5], {
    weekday: 6,
    works: true,
    start: '10:00',
    end: '14:00',
    break_start: '',
    break_end: '',
  });
});

test('schedule-mut: grid rows become API days, without break keys when empty', () => {
  const grid = emptyWeekGrid();
  grid[0] = { ...grid[0], works: true, start: ' 09:00 ', end: '18:00 ', break_start: ' 13:00', break_end: '14:00 ' };
  grid[2] = { ...grid[2], works: true, start: '08:00', end: '12:00', break_start: '  ', break_end: '' };
  grid[4] = { ...grid[4], works: true, start: '08:00', end: '12:00', break_start: '', break_end: '11:00' };
  grid[6] = { ...grid[6], works: false, start: '08:00', end: '12:00' };
  const days = gridToDays(grid);
  assert.deepEqual(days, [
    { weekday: 1, start: '09:00', end: '18:00', break_start: '13:00', break_end: '14:00' },
    { weekday: 3, start: '08:00', end: '12:00' },
    { weekday: 5, start: '08:00', end: '12:00', break_start: '', break_end: '11:00' },
  ]);
  assert.equal('break_start' in days[1], false);
});

test('schedule-mut: a valid ordinary schedule has no errors', () => {
  assert.deepEqual(validateScheduleInput(valid(), 'ON_SITE'), []);
  assert.deepEqual(validateScheduleInput(valid({ requested_by: 'WORKER' }), 'ON_SITE'), []);
  assert.deepEqual(validateScheduleInput(valid({ days: [day(7, '09:00', '13:00')] }), 'ON_SITE'), []);
});

test('schedule-mut: exceptional journey needs the DT resolution number and date', () => {
  const num = 'La jornada excepcional requiere el número de resolución de la DT.';
  const date = 'La jornada excepcional requiere la fecha de la resolución (AAAA-MM-DD).';
  assert.deepEqual(validateScheduleInput(valid({ journey_type: 'EXCEPTIONAL' }), 'ON_SITE'), [num, date]);
  assert.deepEqual(
    validateScheduleInput(
      valid({ journey_type: 'EXCEPTIONAL', exceptional_resolution: { number: '  ', date: '2026-01-01' } }),
      'ON_SITE',
    ),
    [num],
  );
  assert.deepEqual(
    validateScheduleInput(
      valid({ journey_type: 'EXCEPTIONAL', exceptional_resolution: { number: '123', date: '2026-02-30' } }),
      'ON_SITE',
    ),
    [date],
  );
  assert.deepEqual(
    validateScheduleInput(
      valid({ journey_type: 'EXCEPTIONAL', exceptional_resolution: { number: '123', date: '2026-02-28' } }),
      'ON_SITE',
    ),
    [],
  );
  // Ordinary journeys ignore the resolution
  assert.deepEqual(
    validateScheduleInput(valid({ exceptional_resolution: { number: '', date: 'x' } }), 'ON_SITE'),
    [],
  );
});

test('schedule-mut: at least one working day', () => {
  assert.deepEqual(validateScheduleInput(valid({ days: [] }), 'ON_SITE'), ['Marca al menos un día de trabajo.']);
});

test('schedule-mut: invalid or repeated weekdays are reported once and skipped', () => {
  const errs = validateScheduleInput(
    valid({
      days: [day(0, 'x', 'y'), day(8, 'x', 'y'), day(1, '09:00', '18:00'), day(1, '10:00', '11:00'), day(7, '09:00', '10:00')],
    }),
    'ON_SITE',
  );
  assert.deepEqual(errs, [
    'Día de la semana inválido o repetido: 0.',
    'Día de la semana inválido o repetido: 8.',
    'Día de la semana inválido o repetido: 1.',
  ]);
});

test('schedule-mut: entry and exit must be HH:MM and entry before exit', () => {
  const fmt = 'Lunes: ingresa entrada y salida en formato HH:MM.';
  assert.deepEqual(validateScheduleInput(valid({ days: [day(1, '9:00', '18:00')] }), 'ON_SITE'), [fmt]);
  assert.deepEqual(validateScheduleInput(valid({ days: [day(1, '09:00', '')] }), 'ON_SITE'), [fmt]);
  const order = 'Martes: la entrada debe ser anterior a la salida.';
  assert.deepEqual(validateScheduleInput(valid({ days: [day(2, '18:00', '09:00')] }), 'ON_SITE'), [order]);
  assert.deepEqual(validateScheduleInput(valid({ days: [day(2, '09:00', '09:00')] }), 'ON_SITE'), [order]);
  assert.deepEqual(validateScheduleInput(valid({ days: [day(2, '09:00', '09:01')] }), 'ON_SITE'), []);
});

test('schedule-mut: the meal break needs both ends, HH:MM, inside the shift', () => {
  const both = 'Jueves: la colación requiere inicio y término.';
  const fmt = 'Jueves: la colación debe tener formato HH:MM.';
  const inside = 'Jueves: la colación debe quedar dentro de la jornada.';
  const check = (bs, be) => validateScheduleInput(valid({ days: [day(4, '09:00', '18:00', bs, be)] }), 'ON_SITE');
  assert.deepEqual(check('13:00', undefined), [both]);
  assert.deepEqual(check(undefined, '14:00'), [both]);
  assert.deepEqual(check('', ''), []);
  assert.deepEqual(check('1:00', '14:00'), [fmt]);
  assert.deepEqual(check('13:00', '14:0'), [fmt]);
  assert.deepEqual(check('08:59', '10:00'), [inside]);
  assert.deepEqual(check('17:00', '18:01'), [inside]);
  assert.deepEqual(check('14:00', '13:00'), [inside]);
  assert.deepEqual(check('13:00', '13:00'), [inside]);
  // Touching the edges of the shift is allowed
  assert.deepEqual(check('09:00', '10:00'), []);
  assert.deepEqual(check('17:00', '18:00'), []);
  assert.deepEqual(check('13:00', '13:01'), []);
});

test('schedule-mut: disconnection is required for remote and hybrid, optional but checked on site', () => {
  const missing = 'La franja de desconexión es obligatoria para teletrabajo o jornada mixta.';
  assert.deepEqual(validateScheduleInput(valid(), 'REMOTE'), [missing]);
  assert.deepEqual(validateScheduleInput(valid(), 'HYBRID'), [missing]);
  assert.deepEqual(validateScheduleInput(valid(), 'ON_SITE'), []);
  const ok = { start: '20:00', end: '08:00' };
  assert.deepEqual(validateScheduleInput(valid({ disconnection: ok }), 'REMOTE'), []);
  const short = { start: '22:00', end: '06:00' };
  const errs = validateScheduleInput(valid({ disconnection: short }), 'ON_SITE');
  assert.equal(errs.length, 1);
  assert.match(errs[0], /^La desconexión debe ser de al menos/);
});

test('schedule-mut: effective date and requester are required', () => {
  assert.deepEqual(validateScheduleInput(valid({ effective_from: '2026-02-30' }), 'ON_SITE'), [
    'Indica la fecha desde la que rige la jornada (AAAA-MM-DD).',
  ]);
  assert.deepEqual(validateScheduleInput(valid({ requested_by: 'ADMIN' }), 'ON_SITE'), [
    'Indica quién solicita la jornada.',
  ]);
  assert.deepEqual(validateScheduleInput(valid({ requested_by: undefined }), 'ON_SITE'), [
    'Indica quién solicita la jornada.',
  ]);
});

test('schedule-mut: errors keep their order across sections', () => {
  const errs = validateScheduleInput(
    {
      journey_type: 'EXCEPTIONAL',
      exceptional_resolution: null,
      days: [],
      disconnection: null,
      effective_from: '',
      requested_by: '',
    },
    'REMOTE',
  );
  assert.deepEqual(errs, [
    'La jornada excepcional requiere el número de resolución de la DT.',
    'La jornada excepcional requiere la fecha de la resolución (AAAA-MM-DD).',
    'Marca al menos un día de trabajo.',
    'La franja de desconexión es obligatoria para teletrabajo o jornada mixta.',
    'Indica la fecha desde la que rige la jornada (AAAA-MM-DD).',
    'Indica quién solicita la jornada.',
  ]);
});
