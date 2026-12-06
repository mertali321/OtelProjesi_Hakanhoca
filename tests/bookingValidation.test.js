import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBookingInput, validateHoldId, moneyToCents, createBookingService } from '../src/services/bookingService.js';
import { createBookingModel } from '../src/models/bookingModel.js';

const checkIn = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const checkOut = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

test('booking availability supports optional type and parses query counts', () => {
  assert.deepEqual(validateBookingInput({ checkIn, checkOut, adults: '2', children: '1' }), {
    checkIn, checkOut, adults: 2, children: 1, roomTypeId: null,
  });
});

test('availability rejects empty, array, boolean and null query scalars', () => {
  for (const adults of ['', [], ['1'], true, null, ' 1 ', '1e1']) {
    assert.throws(() => validateBookingInput({ checkIn, checkOut, adults }), { code: 'VALIDATION_ERROR' });
  }
});

test('booking rejects invalid calendars, past dates, reversed intervals and long stays', () => {
  for (const dates of [
    { checkIn: '2099-02-30', checkOut: '2099-03-04' },
    { checkIn: '2000-01-01', checkOut: '2000-01-02' },
    { checkIn, checkOut: checkIn },
    { checkIn: '2099-01-01', checkOut: '2101-01-01' },
  ]) assert.throws(() => validateBookingInput(dates), { code: 'VALIDATION_ERROR' });
});

test('hold rejects client prices, repeated services, strings and fractional quantities', () => {
  const base = { checkIn, checkOut, roomId: 1 };
  const overrides = [
    { totalPrice: 0 }, { adults: '2' }, { roomId: '1' },
    { services: [{ serviceId: 1, quantity: 1 }, { serviceId: 1, quantity: 2 }] },
    { services: [{ serviceId: 1, quantity: 1.5 }] },
    { services: [{ serviceId: 1, quantity: 1, unitPrice: 0 }] },
  ];
  for (const fields of overrides) assert.throws(() => validateBookingInput({ ...base, ...fields }, { hold: true }), { code: 'VALIDATION_ERROR' });
});

test('hold selection is canonical across service order and defaults', () => {
  const result = validateBookingInput({ checkIn, checkOut, roomId: 1, services: [{ serviceId: 2, quantity: 1 }, { serviceId: 1, quantity: 3 }] }, { hold: true });
  assert.deepEqual(result.services, [{ serviceId: 1, quantity: 3 }, { serviceId: 2, quantity: 1 }]);
  assert.equal(result.adults, 1);
  assert.equal(result.children, 0);
});

test('money parses MySQL DECIMAL as exact bounded integer cents', () => {
  assert.equal(moneyToCents('12345678.91'), 1234567891);
  assert.equal(moneyToCents('0.01'), 1);
  assert.equal(moneyToCents('5'), 500);
  for (const value of ['-1', '0.001', 'NaN', '100000000.00']) assert.throws(() => moneyToCents(value), { code: 'INVALID_PRICE' });
});

test('hold ownership identifiers are validated before accessing persistence', () => {
  assert.equal(validateHoldId('a'.repeat(32)), 'a'.repeat(32));
  for (const id of ['1', '../other', 'A'.repeat(32)]) assert.throws(() => validateHoldId(id), { code: 'VALIDATION_ERROR' });
});

test('service passes authenticated customer and normalized input to model', async () => {
  const customer = { id: 2, guestId: 1 };
  const model = { async createHold(actualCustomer, payload) {
    assert.equal(actualCustomer, customer);
    assert.deepEqual(payload.services, []);
    return { hold: { id: 'a'.repeat(32) } };
  } };
  const response = await createBookingService(model).createHold(customer, { checkIn, checkOut, roomId: 1 });
  assert.equal(response.hold.id, 'a'.repeat(32));
});

test('request submission preserves the current reservation status and validates the hold identifier', async () => {
  const customer = { id: 2, guestId: 1 };
  const holdId = 'b'.repeat(32);
  let calls = 0;
  let status = 'Beklemede';
  const model = {
    async submitRequest(actualCustomer, actualHoldId) {
      calls += 1;
      assert.equal(actualCustomer, customer);
      assert.equal(actualHoldId, holdId);
      return { reservation: { id: 12, status } };
    },
  };
  const service = createBookingService(model);

  assert.equal((await service.submitRequest(customer, holdId)).reservation.status, 'Beklemede');
  status = 'Onaylandi';
  assert.equal((await service.submitRequest(customer, holdId)).reservation.status, 'Onaylandi');
  assert.throws(() => service.submitRequest(customer, 'invalid'), { code: 'VALIDATION_ERROR' });
  assert.equal(calls, 2);
});

test('model submits an unpaid pending request and returns the current status on repeated submission', async () => {
  const customer = { id: 2, guestId: 1 };
  const holdId = 'c'.repeat(32);
  const hold = {
    id: holdId, roomId: 3, checkIn, checkOut, adults: 1, children: 0,
    totalPrice: '1250.00', expired: 0, releasedAt: null, reservationId: null,
  };
  const statements = [];
  let reservationStatus = 'Beklemede';
  let commits = 0;
  const connection = {
    async query() {},
    async beginTransaction() {},
    async commit() { commits += 1; },
    async rollback() {},
    release() {},
    async execute(sql, parameters) {
      statements.push(sql);
      if (sql.startsWith('SELECT misafir_id FROM Misafir')) return [[{ misafir_id: 1 }]];
      if (sql.includes('FROM RezervasyonTutma WHERE')) return [[{ ...hold }]];
      if (sql.includes('FOR UPDATE OF o')) return [[{ roomId: 3, capacity: 2, status: 'Bos' }]];
      if (sql.includes('AS conflicted')) return [[{ conflicted: 0 }]];
      if (sql.includes('INSERT INTO Rezervasyon (')) {
        assert.match(sql, /'Beklemede', \?, 0, \?/);
        assert.equal(parameters[7], '1250.00');
        assert.equal(parameters[8], customer.id);
        return [{ insertId: 12 }];
      }
      if (sql.includes('UPDATE RezervasyonTutma SET rezervasyon_id')) {
        hold.reservationId = 12;
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('FROM Rezervasyon WHERE rezervasyon_id')) {
        return [[{
          id: 12, roomId: 3, code: 'WEB-TEST', checkIn, checkOut,
          totalPrice: '1250.00', status: reservationStatus,
        }]];
      }
      throw new Error(`Unexpected SQL in booking model test: ${sql}`);
    },
  };
  const model = createBookingModel({ async getConnection() { return connection; } });

  const first = await model.submitRequest(customer, holdId);
  assert.equal(first.reservation.status, 'Beklemede');
  reservationStatus = 'Onaylandi';
  const repeated = await model.submitRequest(customer, holdId);
  assert.equal(repeated.reservation.status, 'Onaylandi');
  assert.equal(commits, 2);
  assert.equal(statements.filter((sql) => sql.includes('INSERT INTO Rezervasyon (')).length, 1);
  assert.ok(statements.every((sql) => !sql.includes('INSERT INTO Odeme')));
  await assert.rejects(model.releaseHold(customer, holdId), {
    code: 'CONFLICT', message: 'Gönderilmiş rezervasyon talebi bırakılamaz.',
  });
});
