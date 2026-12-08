import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ACTIVE_JURISDICTION,
  getNationalIdAdapter,
  nationalId,
} from '../src/jurisdiction/nationalId.ts';

test('nationalId: active jurisdiction defaults to CL with expected metadata', () => {
  assert.equal(ACTIVE_JURISDICTION, 'CL');
  assert.equal(nationalId.jurisdiction, 'CL');
  assert.equal(getNationalIdAdapter('CL'), nationalId);
  assert.equal(getNationalIdAdapter(), nationalId);
  assert.equal(nationalId.label, 'RUN / RUT');
  assert.equal(nationalId.placeholder, '12.345.678-5');
});

test('nationalId: parse returns canonical format and rawDigits for valid inputs', () => {
  assert.deepEqual(nationalId.parse('12.345.678-5'), {
    canonical: '12.345.678-5',
    rawDigits: '12345678',
  });
  assert.deepEqual(nationalId.parse('12345678-5'), {
    canonical: '12.345.678-5',
    rawDigits: '12345678',
  });
  assert.deepEqual(nationalId.parse('6000000k'), {
    canonical: '6.000.000-K',
    rawDigits: '6000000',
  });
  assert.deepEqual(nationalId.parse('761234560'), {
    canonical: '76.123.456-0',
    rawDigits: '76123456',
  });
});

test('nationalId: validate, format, formatLive and searchDigits satisfy NationalIdAdapter', () => {
  assert.equal(nationalId.validate('12.345.678-5'), true);
  assert.equal(nationalId.validate('12.345.678-4'), false);
  assert.equal(nationalId.validate(''), false);

  assert.equal(nationalId.format('123456785'), '12.345.678-5');
  assert.equal(nationalId.format('invalid'), 'INVALID');

  assert.equal(nationalId.formatLive('12'), '1-2');
  assert.equal(nationalId.formatLive('123456785'), '12.345.678-5');
  assert.equal(nationalId.formatLive('6000000k'), '6.000.000-K');

  assert.equal(nationalId.searchDigits('12.345.678-5'), '123456785');
  assert.equal(nationalId.searchDigits('7.654.321-K'), '7654321k');
  assert.equal(nationalId.searchDigits(' 12.345 '), '12345');
});

test('nationalId: neutral consumer works with any custom NationalIdAdapter', () => {
  const customAdapter = {
    jurisdiction: 'CL',
    label: 'DNI',
    placeholder: '48.291.073',
    parse(input) {
      const digits = input.replace(/\D/g, '');
      if (digits.length !== 8) throw new Error('DNI inválido');
      return {
        canonical: `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}`,
        rawDigits: digits,
      };
    },
    validate(input) {
      try {
        this.parse(input);
        return true;
      } catch {
        return false;
      }
    },
    format(input) {
      return this.parse(input).canonical;
    },
    formatLive(input) {
      return input.replace(/\D/g, '');
    },
    searchDigits(input) {
      return input.replace(/\D/g, '');
    },
  };

  const normalizeForSearch = (adapter, value) => ({
    canonical: adapter.parse(value).canonical,
    rawDigits: adapter.parse(value).rawDigits,
    needle: adapter.searchDigits(value),
  });

  assert.deepEqual(normalizeForSearch(customAdapter, '48291073'), {
    canonical: '48.291.073',
    rawDigits: '48291073',
    needle: '48291073',
  });
  assert.deepEqual(normalizeForSearch(nationalId, '12345678-5'), {
    canonical: '12.345.678-5',
    rawDigits: '12345678',
    needle: '123456785',
  });
});
