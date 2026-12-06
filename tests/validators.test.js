import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertAllowedKeys,
  assertPlainObject,
  isPlainObject,
  parseDateRange,
  parseEnum,
  parseIntInRange,
  parseIsoDate,
  parseNumberInRange,
  parseOptionalBoolean,
  parsePagination,
  parsePositiveInt,
  parseTrimmedString,
} from '../src/utils/validators.js';

function expectValidationError(fn) {
  assert.throws(fn, (error) => {
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.equal(error.status, 400);
    assert.equal(typeof error.message, 'string');
    assert.ok(error.message.length > 0);
    return true;
  });
}

test('isPlainObject and assertPlainObject accept plain objects and reject arrays/null/primitives', () => {
  assert.equal(isPlainObject({}), true);
  assert.equal(isPlainObject({ a: 1 }), true);
  assert.equal(isPlainObject(null), false);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject('text'), false);
  assert.equal(isPlainObject(42), false);

  assert.doesNotThrow(() => assertPlainObject({ name: 'Standart' }));
  for (const invalid of [null, [], 'str', 123, undefined]) {
    expectValidationError(() => assertPlainObject(invalid));
  }
});

test('assertAllowedKeys rejects unexpected keys', () => {
  const allowed = new Set(['name', 'capacity']);
  assert.doesNotThrow(() => assertAllowedKeys({ name: 'A' }, allowed));
  expectValidationError(() => assertAllowedKeys({ name: 'A', extra: true }, allowed));
});

test('parsePositiveInt validates string and optional numeric positive integers', () => {
  assert.equal(parsePositiveInt('1'), 1);
  assert.equal(parsePositiveInt('42', 'Oda kimliği'), 42);
  assert.equal(parsePositiveInt(7, 'Misafir kimliği', { allowNumber: true }), 7);

  for (const invalid of ['0', '-5', '1.5', 'abc', '1abc', '', 0, -1, 1.5, null]) {
    expectValidationError(() => parsePositiveInt(invalid, 'Kimlik', { allowNumber: true }));
  }
  expectValidationError(() => parsePositiveInt(5, 'Kimlik'));
});

test('parseIntInRange validates numeric and optional string integer bounds', () => {
  assert.equal(parseIntInRange(3, 'Kapasite', { min: 1, max: 20 }), 3);
  assert.equal(parseIntInRange('-2', 'Kat', { min: -5, max: 200, allowString: true }), -2);
  assert.equal(parseIntInRange(null, 'Metrekare', { min: 1, max: 1000, nullable: true }), null);

  expectValidationError(() => parseIntInRange(0, 'Kapasite', { min: 1, max: 20 }));
  expectValidationError(() => parseIntInRange(21, 'Kapasite', { min: 1, max: 20 }));
  expectValidationError(() => parseIntInRange(2.5, 'Kapasite', { min: 1, max: 20 }));
  expectValidationError(() => parseIntInRange('abc', 'Kat', { allowString: true }));
});

test('parseNumberInRange validates finite numbers and optional cent rounding', () => {
  assert.equal(parseNumberInRange(150.5, 'Fiyat', { min: 0, minExclusive: true, max: 1000 }), 150.5);
  assert.equal(parseNumberInRange(12.345, 'Tutar', { min: 0, minExclusive: true, roundToCents: true }), 12.35);

  expectValidationError(() => parseNumberInRange(0, 'Fiyat', { min: 0, minExclusive: true }));
  expectValidationError(() => parseNumberInRange('100', 'Fiyat', { min: 0 }));
  expectValidationError(() => parseNumberInRange(NaN, 'Fiyat', { min: 0 }));
});

test('parseIsoDate and parseDateRange validate calendar dates and intervals', () => {
  assert.equal(parseIsoDate('2026-07-10', 'checkIn'), '2026-07-10');
  assert.equal(parseIsoDate(' 2026-07-10 ', 'birthDate', { trim: true }), '2026-07-10');
  assert.equal(parseIsoDate(null, 'birthDate', { nullable: true }), null);

  expectValidationError(() => parseIsoDate('2024-02-30', 'checkIn'));
  expectValidationError(() => parseIsoDate('2025-13-01', 'checkIn'));
  expectValidationError(() => parseIsoDate('10-07-2026', 'checkIn'));

  assert.deepEqual(parseDateRange('2026-07-10', '2026-07-12'), {
    startDate: '2026-07-10',
    endDate: '2026-07-12',
  });
  assert.deepEqual(parseDateRange('2026-07-10', '2026-07-10', { strict: false }), {
    startDate: '2026-07-10',
    endDate: '2026-07-10',
  });

  expectValidationError(() => parseDateRange('2026-07-10', '2026-07-10'));
  expectValidationError(() => parseDateRange('2026-07-12', '2026-07-10', { strict: false }));
});

test('parseEnum validates against allowed arrays and sets', () => {
  assert.equal(parseEnum('Bos', ['Bos', 'Dolu'], 'status'), 'Bos');
  assert.equal(parseEnum(null, new Set(['Erkek', 'Kadin']), 'gender', { nullable: true }), null);

  expectValidationError(() => parseEnum('Gecersiz', ['Bos', 'Dolu'], 'status'));
  expectValidationError(() => parseEnum(123, ['Bos', 'Dolu'], 'status'));
});

test('parseTrimmedString trims, enforces length, and handles nullable/emptyToNull', () => {
  assert.equal(parseTrimmedString('  Standart  ', 'Ad', { min: 1, max: 50 }), 'Standart');
  assert.equal(parseTrimmedString(null, 'Açıklama', { nullable: true, max: 100 }), null);
  assert.equal(parseTrimmedString('   ', 'Not', { nullable: true, emptyToNull: true, max: 100 }), null);

  expectValidationError(() => parseTrimmedString('   ', 'Ad', { min: 1, max: 50 }));
  expectValidationError(() => parseTrimmedString('x'.repeat(51), 'Ad', { min: 1, max: 50 }));
  expectValidationError(() => parseTrimmedString(42, 'Ad', { min: 1, max: 50 }));
});

test('parsePagination parses limit and offset with defaults and bounds', () => {
  assert.deepEqual(parsePagination({}), { limit: 50, offset: 0 });
  assert.deepEqual(parsePagination({ limit: '10', offset: '20' }), { limit: 10, offset: 20 });
  assert.deepEqual(parsePagination({ limit: '', offset: '' }, { allowEmptyString: true }), { limit: 50, offset: 0 });

  expectValidationError(() => parsePagination({ limit: '0' }));
  expectValidationError(() => parsePagination({ limit: '101' }));
  expectValidationError(() => parsePagination({ offset: '-1' }));
  expectValidationError(() => parsePagination({ limit: 'abc' }));
});

test('parseOptionalBoolean handles booleans and optional query strings', () => {
  assert.equal(parseOptionalBoolean(undefined, 'smokingAllowed'), undefined);
  assert.equal(parseOptionalBoolean(true, 'smokingAllowed'), true);
  assert.equal(parseOptionalBoolean('true', 'blacklisted', { allowString: true }), true);
  assert.equal(parseOptionalBoolean('false', 'blacklisted', { allowString: true }), false);
  assert.equal(parseOptionalBoolean('', 'blacklisted', { allowString: true, allowEmptyString: true }), undefined);

  expectValidationError(() => parseOptionalBoolean('true', 'smokingAllowed'));
  expectValidationError(() => parseOptionalBoolean('invalid', 'blacklisted', { allowString: true }));
});
