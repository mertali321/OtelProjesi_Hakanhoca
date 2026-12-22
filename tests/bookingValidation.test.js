import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateBookingInput, validateRoomTypesQuery, validateHoldId, validateReservationId, moneyToCents, createBookingService,
} from '../src/services/bookingService.js';
import { createBookingRepository } from '../src/repositories/bookingRepository.js';
import { assertRoomBookable, getRoomHoldQuota, lockRoom } from '../src/repositories/roomInventory.js';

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
  let bindingAllowed = true;
  let rollbacks = 0;
  const connection = {
    async query() {},
    async beginTransaction() {},
    async commit() { commits += 1; },
    async rollback() { rollbacks += 1; },
    release() {},
    async execute(sql, parameters) {
      statements.push(sql);
      if (sql.startsWith('SELECT misafir_id FROM Misafir')) return [[{ misafir_id: 1 }]];
      if (sql.includes('FROM RezervasyonTutma WHERE')) return [[{ ...hold }]];
      if (sql.includes('FOR UPDATE OF o')) return [[{ roomId: 3, roomTypeId: 1, roomTypeName: 'Standart', capacity: 2, status: 'Bos' }]];
      if (sql.includes('AS conflicted')) return [[{ conflicted: 0 }]];
      if (sql.includes('INSERT INTO Rezervasyon (')) {
        assert.match(sql, /'Beklemede', \?, 0, \?/);
        assert.equal(parameters[7], '1250.00');
        assert.equal(parameters[8], customer.id);
        return [{ insertId: 12 }];
      }
      if (sql.includes('UPDATE RezervasyonTutma SET rezervasyon_id')) {
        assert.match(sql, /bitis_zamani > UTC_TIMESTAMP\(6\)/);
        assert.match(sql, /son_gorulme_zamani > UTC_TIMESTAMP\(6\) - INTERVAL 45 SECOND/);
        if (!bindingAllowed) return [{ affectedRows: 0 }];
        hold.reservationId = 12;
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith('SELECT tip_adi AS roomTypeName')) return [[{ roomTypeName: 'Standart' }]];
      if (sql.includes('UPDATE RezervasyonTutma SET birakilma_zamani = UTC_TIMESTAMP(6)')) {
        return [{ affectedRows: 0 }];
      }
      if (sql.includes('WHERE r.rezervasyon_id = ? AND r.misafir_id = ?')) {
        return [[{
          id: 12, roomId: 3, roomTypeId: 1, roomTypeName: 'Standart', code: 'WEB-TEST', checkIn, checkOut,
          totalPrice: '1250.00', status: reservationStatus,
        }]];
      }
      throw new Error(`Unexpected SQL in booking model test: ${sql}`);
    },
  };
  const model = createBookingRepository({ async getConnection() { return connection; } });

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
  hold.reservationId = null;
  bindingAllowed = false;
  await assert.rejects(model.submitRequest(customer, holdId), { code: 'HOLD_EXPIRED', status: 410 });
  assert.equal(commits, 2);
  assert.equal(rollbacks, 2);
});

test('cancelReservation validates reservation id before accessing persistence', async () => {
  const customer = { id: 2, guestId: 1 };
  let calls = 0;
  const service = createBookingService({
    async cancelReservation(actualCustomer, actualId) {
      calls += 1;
      assert.equal(actualCustomer, customer);
      assert.equal(actualId, 42);
      return { reservation: { id: 42, status: 'Iptal' } };
    },
  });

  assert.equal(validateReservationId('42'), 42);
  assert.equal(validateReservationId(42), 42);
  assert.equal((await service.cancelReservation(customer, '42')).reservation.status, 'Iptal');
  for (const invalidId of [undefined, null, '', '0', 0, -5, '1.5', 1.5, 'abc', '2147483648']) {
    assert.throws(() => validateReservationId(invalidId), { code: 'VALIDATION_ERROR' });
    assert.throws(() => service.cancelReservation(customer, invalidId), { code: 'VALIDATION_ERROR' });
  }
  assert.equal(calls, 1);
});

test('model cancelReservation cancels Beklemede, is idempotent on Iptal, and rejects Onaylandi with 409', async () => {
  const customer = { id: 2, guestId: 1 };
  let currentStatus = 'Beklemede';
  let missing = false;
  let updates = 0;
  let commits = 0;
  let rollbacks = 0;
  const connection = {
    async query() {},
    async beginTransaction() {},
    async commit() { commits += 1; },
    async rollback() { rollbacks += 1; },
    release() {},
    async execute(sql, parameters) {
      if (sql.startsWith('SELECT misafir_id FROM Misafir')) return [[{ misafir_id: 1 }]];
      if (sql.includes('FROM Rezervasyon WHERE rezervasyon_id = ? AND misafir_id = ? FOR UPDATE')) {
        assert.deepEqual(parameters, [15, customer.guestId]);
        if (missing) return [[]];
        return [[{
          id: 15, code: 'WEB-CANCEL', roomId: 3, checkIn, checkOut,
          totalPrice: '1250.00', status: currentStatus,
        }]];
      }
      if (sql === "UPDATE Rezervasyon SET durum = 'Iptal' WHERE rezervasyon_id = ?") {
        assert.deepEqual(parameters, [15]);
        updates += 1;
        currentStatus = 'Iptal';
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected SQL in cancelReservation test: ${sql}`);
    },
  };
  const model = createBookingRepository({ async getConnection() { return connection; } });

  const cancelled = await model.cancelReservation(customer, 15);
  assert.equal(cancelled.reservation.status, 'Iptal');
  assert.equal(updates, 1);

  const idempotent = await model.cancelReservation(customer, 15);
  assert.equal(idempotent.reservation.status, 'Iptal');
  assert.equal(updates, 1);

  currentStatus = 'Onaylandi';
  await assert.rejects(model.cancelReservation(customer, 15), {
    code: 'CONFLICT',
    status: 409,
    message: 'Yalnızca onay bekleyen rezervasyon talepleri müşteri tarafından iptal edilebilir.',
  });

  missing = true;
  await assert.rejects(model.cancelReservation(customer, 15), {
    code: 'RESOURCE_NOT_FOUND',
    status: 404,
  });

  assert.equal(commits, 2);
  assert.equal(rollbacks, 2);
});


test('hold accepts roomTypeId or roomId and rejects missing or non-numeric targets', () => {
  const withRoomType = validateBookingInput({ checkIn, checkOut, roomTypeId: 3, adults: 2 }, { hold: true });
  assert.equal(withRoomType.roomTypeId, 3);
  assert.equal(withRoomType.roomId, null);

  const withRoomId = validateBookingInput({ checkIn, checkOut, roomId: 5 }, { hold: true });
  assert.equal(withRoomId.roomId, 5);
  assert.equal(withRoomId.roomTypeId, null);

  const withBoth = validateBookingInput({ checkIn, checkOut, roomId: 5, roomTypeId: 3 }, { hold: true });
  assert.equal(withBoth.roomId, 5);
  assert.equal(withBoth.roomTypeId, 3);

  for (const invalidTarget of [
    { checkIn, checkOut },
    { checkIn, checkOut, roomTypeId: '3' },
    { checkIn, checkOut, roomTypeId: 0 },
  ]) {
    assert.throws(() => validateBookingInput(invalidTarget, { hold: true }), { code: 'VALIDATION_ERROR' });
  }
});

test('roomTypes query supports showcase mode without dates and validates dated queries', () => {
  assert.deepEqual(validateRoomTypesQuery({}), {
    roomTypeId: null, checkIn: null, checkOut: null, adults: 1, children: 0,
  });
  assert.deepEqual(validateRoomTypesQuery({ checkIn, checkOut, adults: '2', children: '0' }), {
    roomTypeId: null, checkIn, checkOut, adults: 2, children: 0,
  });
  assert.throws(() => validateRoomTypesQuery({ checkIn }), { code: 'VALIDATION_ERROR' });
  assert.throws(() => validateRoomTypesQuery({ checkOut }), { code: 'VALIDATION_ERROR' });
});

test('model heartbeat refreshes son_gorulme_zamani and rejects released holds with 410', async () => {
  const customer = { id: 2, guestId: 1 };
  const holdId = 'd'.repeat(32);
  let releasedAt = null;
  let updates = 0;
  let expired = 0;
  let heartbeatAllowed = true;
  const connection = {
    async query() {},
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql) {
      if (sql.startsWith('SELECT misafir_id FROM Misafir')) return [[{ misafir_id: 1 }]];
      if (sql.includes('FROM RezervasyonTutma WHERE tutma_id = ? AND misafir_id = ?')) {
        return [[{
          id: holdId, roomId: 3, checkIn, checkOut, adults: 1, children: 0,
          roomPrice: '1000.00', totalPrice: '1000.00',
          expiresAt: '2099-01-01T00:05:00.000Z', expired, exclusiveRemainingSeconds: 240,
          releasedAt, reservationId: null,
        }]];
      }
      if (sql.includes('FOR UPDATE OF o')) return [[{ roomId: 3, roomTypeId: 2, roomTypeName: 'Deluxe', campaignBadge: 'Kahvaltı Ücretsiz', capacity: 2, status: 'Bos' }]];
      if (sql.startsWith('UPDATE RezervasyonTutma SET son_gorulme_zamani')) {
        assert.match(sql, /bitis_zamani > UTC_TIMESTAMP\(6\) OR son_gorulme_zamani > UTC_TIMESTAMP\(6\) - INTERVAL 45 SECOND/);
        assert.doesNotMatch(sql, /SET bitis_zamani/);
        updates += 1;
        return [{ affectedRows: heartbeatAllowed ? 1 : 0 }];
      }
      if (sql.includes('FROM Oda o JOIN OdaTipi t')) {
        return [[{ roomTypeId: 2, roomTypeName: 'Deluxe', campaignBadge: 'Kahvaltı Ücretsiz' }]];
      }
      if (sql.includes('AS activeViewers')) return [[{ activeViewers: 1, allowedViewers: 1 }]];
      if (sql.includes('FROM RezervasyonTutmaHizmeti')) {
        return [[{ serviceId: 1, name: 'Kahvaltı', quantity: 1, unitPrice: '0.00' }]];
      }
      throw new Error(`Unexpected SQL in heartbeat test: ${sql}`);
    },
  };
  const model = createBookingRepository({ async getConnection() { return connection; } });
  const result = await model.heartbeat(customer, holdId);
  assert.equal(updates, 1);
  assert.equal(result.hold.activeViewers, 1);
  assert.equal(result.hold.allowedViewers, 1);
  assert.equal(result.hold.services[0].complimentary, true);

  releasedAt = '2099-01-01T00:01:00.000Z';
  await assert.rejects(model.heartbeat(customer, holdId), { code: 'HOLD_EXPIRED', status: 410 });
  releasedAt = null;
  expired = 1;
  await assert.rejects(model.heartbeat(customer, holdId), { code: 'HOLD_EXPIRED', status: 410 });
  assert.equal(updates, 1);
  expired = 0;
  heartbeatAllowed = false;
  await assert.rejects(model.heartbeat(customer, holdId), { code: 'HOLD_EXPIRED', status: 410 });
});

test('generic room lock works with the original schema without campaign columns', async () => {
  const connection = { async execute(sql) {
    assert.doesNotMatch(sql, /kampanya_etiketi|son_gorulme_zamani|OdaTipiUcretsizHizmet/);
    return [[{ roomId: 1, roomTypeId: 2, capacity: 3, status: 'Bos' }]];
  } };
  assert.equal((await lockRoom(connection, 1)).roomId, 1);
});

test('inventory holds calculate progressive 5-minute quota with 45s heartbeat and half-open overlap', async () => {
  const connection = { async execute(sql, parameters) {
    assert.match(sql, /h\.bitis_zamani > UTC_TIMESTAMP\(6\) OR h\.son_gorulme_zamani > UTC_TIMESTAMP\(6\) - INTERVAL 45 SECOND/);
    assert.match(sql, /1 \+ FLOOR\(GREATEST\(0, TIMESTAMPDIFF\(SECOND, MIN\(h\.baslangic_zamani\), UTC_TIMESTAMP\(6\)\)\) \/ 300\)/);
    assert.match(sql, /h\.giris_tarihi < \? AND h\.cikis_tarihi > \?/);
    assert.deepEqual(parameters, [3, null, checkOut, checkIn]);
    return [[{ activeViewers: 2, allowedViewers: 3 }]];
  } };
  assert.deepEqual(await getRoomHoldQuota(connection, { roomId: 3, checkIn, checkOut }), { activeViewers: 2, allowedViewers: 3 });
});

test('room bookability blocks active holds by default and allows competing holds only when explicitly requested', async () => {
  const defaultConn = { async execute(sql) {
    assert.match(sql, /FROM RezervasyonTutma/);
    assert.match(sql, /OR h\.son_gorulme_zamani > UTC_TIMESTAMP\(6\) - INTERVAL 45 SECOND/);
    return [[{ conflicted: 1 }]];
  } };
  await assert.rejects(assertRoomBookable(defaultConn, {
    roomId: 3, checkIn, checkOut, adults: 1, children: 0,
  }, { status: 'Bos', capacity: 2 }), { code: 'ROOM_UNAVAILABLE' });

  const competingConn = { async execute(sql) {
    assert.doesNotMatch(sql, /FROM RezervasyonTutma/);
    return [[{ conflicted: 0 }]];
  } };
  await assertRoomBookable(competingConn, {
    roomId: 3, checkIn, checkOut, adults: 1, children: 0, allowCompetingHolds: true,
  }, { status: 'Bos', capacity: 2 });
});

test('model roomTypes showcase omits physical room identifiers and includes complimentary services', async () => {
  const pool = {
    async execute(sql) {
      if (sql.includes('FROM OdaTipiUcretsizHizmet')) {
        return [[{ roomTypeId: 2, id: 1, name: 'Kahvaltı', category: 'Yeme içme', normalUnitPrice: '250.00' }]];
      }
      if (sql.includes('FROM OdaTipi t')) {
        return [[{
          id: 2, name: 'Deluxe', description: 'Deniz manzaralı', capacity: 2, bedCount: 1,
          squareMeters: 30, defaultPrice: '1800.00', campaignBadge: 'Kahvaltı Ücretsiz',
        }]];
      }
      throw new Error(`Unexpected SQL in roomTypes test: ${sql}`);
    },
  };
  const model = createBookingRepository(pool);
  const { items } = await model.roomTypes({ checkIn: null, checkOut: null, roomTypeId: null, adults: 1, children: 0 });
  assert.equal(items.length, 1);
  assert.equal(items[0].roomPrice, 1800);
  assert.equal(items[0].available, null);
  assert.equal('roomId' in items[0], false);
  assert.equal('roomNumber' in items[0], false);
  assert.deepEqual(items[0].includedServices, [{ id: 1, name: 'Kahvaltı', category: 'Yeme içme', normalUnitPrice: 250 }]);
});
