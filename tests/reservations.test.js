import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createReservationRepository } from '../src/repositories/reservationRepository.js';
import { createReservationService } from '../src/services/reservationService.js';
import { createReservationController } from '../src/controllers/reservationController.js';
import { createReservationRoutes } from '../src/routes/reservationRoutes.js';
import { errorHandler, notFound } from '../src/middlewares/errorHandler.js';

test('staff approve confirms a manual pending request without creating payment and is idempotent', async (t) => {
  const { baseUrl, pool } = await startServer(t);
  pool.store[1].roomId = 102;
  for (const token of [TOKENS.reception, TOKENS.manager]) {
    const response = await requestApi(baseUrl, '/api/v1/reservations/2/approve', { method: 'POST', token });
    assert.equal(response.status, 200);
    const { reservation } = await response.json();
    assert.equal(reservation.status, 'Onaylandi');
    assert.equal(reservation.checkIn, '2026-08-01');
    assert.equal(reservation.totalPrice, 3000);
  }
  assert.equal(pool.payments.length, 0);
  assert.equal(pool.calls.filter((call) => /^UPDATE Rezervasyon/.test(call.sql.trim())).length, 1);
});

test('online pending approval records one snapshot-priced demo payment atomically', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, confirmedOnlineIds: new Set([1]) });
  pool.store[0].status = 'Beklemede';
  pool.store[0].prepaymentAmount = '0.00';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await requestApi(baseUrl, '/api/v1/reservations/1/approve', {
      method: 'POST', token: TOKENS.reception,
    });
    assert.equal(response.status, 200);
    const { reservation } = await response.json();
    assert.equal(reservation.status, 'Onaylandi');
    assert.equal(reservation.prepaymentAmount, 4500);
  }
  assert.deepEqual(pool.payments, [{ reservationId: 1, amount: '4500.00',
    receiptCode: 'DEMO-hold-fixture', collectedByUserId: 2 }]);
  assert.equal(pool.store[0].checkIn, '2026-07-10');
  assert.equal(pool.store[0].checkOut, '2026-07-13');
  const recheck = pool.calls.find((call) => /AS conflicted/.test(call.sql));
  assert.equal(recheck.parameters[1], 1);
});

test('failed online approval rolls back both payment and reservation state', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    onlineBookingEnabled: true, confirmedOnlineIds: new Set([1]), failApprovalUpdate: true,
  });
  pool.store[0].status = 'Beklemede';
  pool.store[0].prepaymentAmount = '0.00';
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/1/approve', {
    method: 'POST', token: TOKENS.manager,
  }), 500, 'INTERNAL_ERROR');
  assert.equal(pool.payments.length, 0);
  assert.equal(pool.store[0].status, 'Beklemede');
  assert.equal(pool.store[0].prepaymentAmount, '0.00');
  assert.ok(pool.calls.some((call) => call.sql === 'ROLLBACK'));
});

test('online pending request can be cancelled while generic PATCH cannot approve it', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, confirmedOnlineIds: new Set([1]) });
  pool.store[0].status = 'Beklemede';
  pool.store[0].prepaymentAmount = '0.00';
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/1', {
    method: 'PATCH', token: TOKENS.manager, body: { status: 'Onaylandi' },
  }), 409, 'CONFLICT');
  const response = await requestApi(baseUrl, '/api/v1/reservations/1/cancel', {
    method: 'POST', token: TOKENS.reception,
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).reservation.status, 'Iptal');
  assert.equal(pool.payments.length, 0);
});

test('approval rechecks inventory and rejects closed lifecycle states', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, inventoryConflicted: true });
  pool.store[0].status = 'Beklemede';
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/1/approve', {
    method: 'POST', token: TOKENS.reception,
  }), 409, 'ROOM_UNAVAILABLE');
  for (const status of ['Iptal', 'GirisYapildi', 'Tamamlandi']) {
    pool.store[0].status = status;
    await expectError(await requestApi(baseUrl, '/api/v1/reservations/1/approve', {
      method: 'POST', token: TOKENS.reception,
    }), 409, 'CONFLICT');
  }
});

test('approval validates identifiers, body, staff access and missing reservations', async (t) => {
  const { baseUrl } = await startServer(t);
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/1/approve', { method: 'POST' }), 401, 'UNAUTHORIZED');
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/1/approve', {
    method: 'POST', token: TOKENS.housekeeping,
  }), 403, 'FORBIDDEN');
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/abc/approve', {
    method: 'POST', token: TOKENS.manager,
  }), 400, 'VALIDATION_ERROR');
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/1/approve', {
    method: 'POST', token: TOKENS.manager, body: { prepaymentAmount: 1 },
  }), 400, 'VALIDATION_ERROR');
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/999/approve', {
    method: 'POST', token: TOKENS.manager,
  }), 404, 'RESOURCE_NOT_FOUND');
});

test('staff availability hides active online holds when integration is enabled', async (t) => {
  const { baseUrl } = await startServer(t, { onlineBookingEnabled: true, heldRoomIds: [102] });
  const response = await requestApi(baseUrl,
    '/api/v1/reservations/availability?checkIn=2026-07-11&checkOut=2026-07-14&roomTypeId=10',
    { token: TOKENS.reception });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [] });
});

test('legacy-schema approval checks inventory after locks without online or campaign columns', async (t) => {
  const { baseUrl, pool } = await startServer(t, { inventoryConflicted: true });
  pool.store[1].roomId = 102;
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/2/approve', {
    method: 'POST', token: TOKENS.manager,
  }), 409, 'ROOM_UNAVAILABLE');
  const inventoryCall = pool.calls.find((call) => /AS conflicted/.test(call.sql));
  assert.ok(inventoryCall);
  assert.doesNotMatch(inventoryCall.sql, /RezervasyonTutma|kampanya_etiketi/);
  assert.ok(pool.calls.findIndex((call) => /FOR UPDATE OF o/.test(call.sql))
    < pool.calls.findIndex((call) => /FROM Rezervasyon WHERE rezervasyon_id = \? FOR UPDATE/.test(call.sql)));
  assert.ok(pool.calls.every((call) => !/kampanya_etiketi/.test(call.sql)));
  assert.equal(pool.payments.length, 0);
  assert.equal(pool.calls.filter((call) => /^UPDATE/.test(call.sql.trim())).length, 0);
});

test('staff reservation create locks inventory and rolls back a held-room conflict', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, inventoryConflicted: true });
  await expectError(await requestApi(baseUrl, '/api/v1/reservations', {
    method: 'POST', token: TOKENS.reception,
    body: { guestId: 1, roomId: 102, checkIn: '2026-09-01', checkOut: '2026-09-03' },
  }), 409, 'ROOM_UNAVAILABLE');
  assert.ok(pool.calls.some((call) => /FOR UPDATE OF o/.test(call.sql)));
  assert.ok(pool.calls.some((call) => call.sql === 'ROLLBACK'));
  assert.equal(pool.calls.filter((call) => /^INSERT/.test(call.sql.trim())).length, 0);
});

test('staff reservation create commits after room lock and transactional price calculation', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true });
  const response = await requestApi(baseUrl, '/api/v1/reservations', {
    method: 'POST', token: TOKENS.reception,
    body: { guestId: 1, roomId: 102, checkIn: '2026-09-01', checkOut: '2026-09-03' },
  });
  assert.equal(response.status, 201);
  assert.ok(pool.calls.findIndex((call) => /FOR UPDATE OF o/.test(call.sql))
    < pool.calls.findIndex((call) => /^INSERT/.test(call.sql.trim())));
  assert.ok(pool.calls.some((call) => call.sql === 'COMMIT'));
});

test('confirmed prepaid online reservations reject staff edits and cancellation', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, confirmedOnlineIds: new Set([1]) });
  for (const [path, method, body] of [
    ['/api/v1/reservations/1', 'PATCH', { adults: 1 }],
    ['/api/v1/reservations/1/cancel', 'POST', undefined],
  ]) {
    const result = await expectError(await requestApi(baseUrl, path,
      { method, token: TOKENS.manager, body }), 409, 'CONFLICT');
    assert.match(result.error.message, /İade/);
  }
  assert.equal(pool.calls.filter((call) => /^UPDATE/.test(call.sql.trim())).length, 0);
});

test('reservation PATCH cannot fabricate check-in or completion lifecycle states', async (t) => {
  const { baseUrl } = await startServer(t);
  for (const status of ['GirisYapildi', 'Tamamlandi']) {
    await expectError(await requestApi(baseUrl, '/api/v1/reservations/1', {
      method: 'PATCH', token: TOKENS.manager, body: { status },
    }), 409, 'CONFLICT');
  }
});

test('started and completed reservations cannot be changed or cancelled', async (t) => {
  const { baseUrl, pool } = await startServer(t);
  for (const status of ['GirisYapildi', 'Tamamlandi']) {
    pool.store[0].status = status;
    await expectError(await requestApi(baseUrl, '/api/v1/reservations/1', {
      method: 'PATCH', token: TOKENS.manager, body: { adults: 1 },
    }), 409, 'CONFLICT');
    await expectError(await requestApi(baseUrl, '/api/v1/reservations/1/cancel', {
      method: 'POST', token: TOKENS.manager,
    }), 409, 'CONFLICT');
  }
});

test('staff inventory-changing PATCH checks holds while excluding its own reservation', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, inventoryConflicted: true });
  await expectError(await requestApi(baseUrl, '/api/v1/reservations/1', {
    method: 'PATCH', token: TOKENS.manager, body: { checkOut: '2026-07-15' },
  }), 409, 'ROOM_UNAVAILABLE');
  const availability = pool.calls.find((call) => /AS conflicted/.test(call.sql));
  assert.equal(availability.parameters[1], 1);
  assert.ok(pool.calls.some((call) => call.sql === 'ROLLBACK'));
  assert.equal(pool.store[0].checkOut, '2026-07-13');
});

test('staff PATCH commits an available change with fresh price and ascending room locks', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true });
  const response = await requestApi(baseUrl, '/api/v1/reservations/1', {
    method: 'PATCH', token: TOKENS.manager, body: { roomId: 201, checkOut: '2026-07-15' },
  });
  assert.equal(response.status, 200);
  const { reservation } = await response.json();
  assert.equal(reservation.totalPrice, 16000);
  assert.equal(reservation.roomId, 201);
  assert.deepEqual(pool.calls.filter((call) => /FOR UPDATE OF o/.test(call.sql))
    .map((call) => call.parameters[0]), [101, 201]);
  assert.ok(pool.calls.some((call) => call.sql === 'COMMIT'));
});

const TOKENS = {
  manager: 'token-manager',
  reception: 'token-reception',
  housekeeping: 'token-housekeeping',
};

const USERS = {
  [TOKENS.manager]: { id: 1, username: 'yonetici', role: 'Yonetici' },
  [TOKENS.reception]: { id: 2, username: 'resepsiyon', role: 'Resepsiyon' },
  [TOKENS.housekeeping]: { id: 3, username: 'temizlik', role: 'Temizlik' },
};

function createFakeAuthService() {
  return {
    async authenticate(token) {
      const user = USERS[token];
      if (!user) {
        const error = new Error('Geçerli bir oturum gereklidir.');
        error.code = 'UNAUTHORIZED';
        throw error;
      }
      return user;
    },
  };
}

function daysBetween(checkIn, checkOut) {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  return Math.round((end - start) / (24 * 60 * 60 * 1000));
}

function createFakePool({
  guests = new Map([
    [1, { firstName: 'Ayşe', lastName: 'Yılmaz' }],
    [2, { firstName: 'Mehmet', lastName: 'Demir' }],
  ]),
  roomTypes = new Map([
    [10, { name: 'Standart', capacity: 2, defaultPrice: 1500 }],
    [20, { name: 'Suit', capacity: 4, defaultPrice: 3200 }],
  ]),
  rooms = new Map([
    [101, { id: 101, roomNumber: '101', roomTypeId: 10, floor: 1, status: 'Bos' }],
    [102, { id: 102, roomNumber: '102', roomTypeId: 10, floor: 1, status: 'Bos' }],
    [201, { id: 201, roomNumber: '201', roomTypeId: 20, floor: 2, status: 'Bos' }],
  ]),
  reservations = [
    {
      id: 1,
      reservationCode: 'REZ-1111AAAA',
      guestId: 1,
      roomId: 101,
      checkIn: '2026-07-10',
      checkOut: '2026-07-13',
      adults: 2,
      children: 0,
      status: 'Onaylandi',
      totalPrice: '4500.00',
      prepaymentAmount: '1000.00',
      createdByUserId: 2,
      createdAt: '2026-06-01T10:00:00.000Z',
    },
    {
      id: 2,
      reservationCode: 'REZ-2222BBBB',
      guestId: 2,
      roomId: null,
      checkIn: '2026-08-01',
      checkOut: '2026-08-03',
      adults: 1,
      children: 1,
      status: 'Beklemede',
      totalPrice: '3000.00',
      prepaymentAmount: '0.00',
      createdByUserId: 1,
      createdAt: '2026-06-02T11:30:00.000Z',
    },
  ],
  activeStayReservationIds = new Set(),
  forceAvailabilityDateError = false,
  heldRoomIds = [],
  confirmedOnlineIds = new Set(),
  inventoryConflicted = false,
  failApprovalUpdate = false,
} = {}) {
  const store = reservations.map((item) => ({ ...item }));
  const calls = [];
  const payments = [];
  let nextId = store.reduce((max, item) => Math.max(max, item.id), 0) + 1;

  function sqlStateError(message) {
    const error = new Error(message);
    error.sqlState = '45000';
    error.errno = 1644;
    error.sqlMessage = message;
    return error;
  }

  function dbError(code, errno, message) {
    const error = new Error(message || `Simulated DB error ${code}`);
    error.code = code;
    error.errno = errno;
    return error;
  }

  function hydrateReservation(item) {
    const guest = guests.get(item.guestId);
    const room = item.roomId !== null ? rooms.get(item.roomId) : null;
    const roomType = room ? roomTypes.get(room.roomTypeId) : null;

    return {
      id: item.id,
      reservationCode: item.reservationCode,
      guestId: item.guestId,
      guestFirstName: guest?.firstName ?? null,
      guestLastName: guest?.lastName ?? null,
      roomId: item.roomId,
      roomNumber: room?.roomNumber ?? null,
      roomTypeId: room?.roomTypeId ?? null,
      roomTypeName: roomType?.name ?? null,
      checkIn: item.checkIn,
      checkOut: item.checkOut,
      adults: item.adults,
      children: item.children,
      status: item.status,
      totalPrice: item.totalPrice,
      prepaymentAmount: item.prepaymentAmount,
      createdByUserId: item.createdByUserId,
      createdAt: item.createdAt,
    };
  }

  function hasOverlap({ roomId, checkIn, checkOut, excludeId = null }) {
    return store.some((existing) => (
      existing.id !== excludeId
      && existing.roomId === roomId
      && existing.status !== 'Iptal'
      && existing.status !== 'Tamamlandi'
      && existing.checkIn < checkOut
      && existing.checkOut > checkIn
    ));
  }

  return {
    calls,
    store,
    payments,
    async getConnection() {
      const execute = this.execute.bind(this);
      let beforeReservations;
      let beforePayments;
      return {
        execute,
        async query(sql) { calls.push({ sql, parameters: [] }); },
        async beginTransaction() {
          calls.push({ sql: 'BEGIN' });
          beforeReservations = store.map((row) => ({ ...row }));
          beforePayments = payments.map((row) => ({ ...row }));
        },
        async commit() { calls.push({ sql: 'COMMIT' }); },
        async rollback() {
          calls.push({ sql: 'ROLLBACK' });
          store.splice(0, store.length, ...beforeReservations);
          payments.splice(0, payments.length, ...beforePayments);
        },
        release() { calls.push({ sql: 'RELEASE' }); },
      };
    },
    async execute(sql, parameters = []) {
      calls.push({ sql, parameters });
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (/^SELECT o\.oda_id AS roomId/i.test(normalized)) {
        const room = rooms.get(parameters[0]);
        return [room ? [{ roomId: room.id, roomTypeId: room.roomTypeId,
          capacity: roomTypes.get(room.roomTypeId).capacity, status: room.status }] : [], []];
      }
      if (/^SELECT \( EXISTS/i.test(normalized)) {
        return [[{ conflicted: inventoryConflicted ? 1 : 0 }], []];
      }
      if (/^SELECT DISTINCT oda_id AS roomId FROM RezervasyonTutma/i.test(normalized)) {
        return [heldRoomIds.map((roomId) => ({ roomId })), []];
      }
      if (/^SELECT tutma_id FROM RezervasyonTutma/i.test(normalized)) {
        return [confirmedOnlineIds.has(parameters[0]) ? [{ tutma_id: 1 }] : [], []];
      }
      if (/^SELECT tutma_id AS id, toplam_tutar AS totalPrice FROM RezervasyonTutma/i.test(normalized)) {
        const reservation = store.find((item) => item.id === parameters[0]);
        return [confirmedOnlineIds.has(parameters[0])
          ? [{ id: 'hold-fixture', totalPrice: reservation.totalPrice }] : [], []];
      }
      if (/^INSERT INTO Odeme/i.test(normalized)) {
        const [reservationId, amount, receiptCode, collectedByUserId] = parameters;
        payments.push({ reservationId, amount, receiptCode, collectedByUserId });
        return [{ insertId: payments.length, affectedRows: 1 }, []];
      }
      if (/^SELECT rezervasyon_id AS id/i.test(normalized)) {
        const found = store.find((item) => item.id === parameters[0]);
        return [found ? [{ ...found }] : [], []];
      }

      if (/^CALL sp_musait_odalar\(\?, \?, \?\)$/i.test(normalized)) {
        const [checkIn, checkOut, roomTypeId] = parameters;

        if (forceAvailabilityDateError || checkIn >= checkOut) {
          throw sqlStateError('Çıkış tarihi giriş tarihinden sonra olmalı.');
        }

        const roomType = roomTypes.get(roomTypeId);
        if (!roomType) {
          throw sqlStateError('Oda tipi bulunamadı.');
        }

        const totalPrice = (daysBetween(checkIn, checkOut) * roomType.defaultPrice).toFixed(2);
        const availableRows = [...rooms.values()]
          .filter((room) => (
            room.roomTypeId === roomTypeId
            && room.status !== 'Tadilatta'
            && room.status !== 'Arizali'
            && !hasOverlap({ roomId: room.id, checkIn, checkOut })
          ))
          .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber))
          .map((room) => ({
            oda_id: room.id,
            oda_numarasi: room.roomNumber,
            oda_tipi_id: room.roomTypeId,
            tip_adi: roomType.name,
            kapasite: roomType.capacity,
            kat: room.floor,
            durum: room.status,
            toplam_tutar: totalPrice,
          }));

        // Simulate real mysql2 CALL return shape: [ [rows, okPacket], fields ]
        return [[availableRows, { affectedRows: 0, insertId: 0 }], []];
      }

      if (/^SELECT oda_tipi_id AS roomTypeId FROM Oda WHERE oda_id = \? LIMIT 1$/i.test(normalized)) {
        const [roomId] = parameters;
        const room = rooms.get(roomId);
        return [room ? [{ roomTypeId: room.roomTypeId }] : [], []];
      }

      if (/^SELECT fn_oda_tutari\(\?, \?, \?\) AS totalPrice$/i.test(normalized)) {
        const [roomTypeId, checkIn, checkOut] = parameters;
        if (checkIn >= checkOut) {
          throw sqlStateError('Çıkış tarihi giriş tarihinden sonra olmalı.');
        }
        const roomType = roomTypes.get(roomTypeId);
        if (!roomType) {
          throw sqlStateError('Oda tipi bulunamadı.');
        }
        const total = (daysBetween(checkIn, checkOut) * roomType.defaultPrice).toFixed(2);
        return [[{ totalPrice: total }], []];
      }

      if (/^SELECT /i.test(normalized) && /WHERE r\.rezervasyon_id = \?/i.test(normalized)) {
        const [id] = parameters;
        const found = store.find((item) => item.id === id);
        return [found ? [hydrateReservation(found)] : [], []];
      }

      if (/^SELECT /i.test(normalized) && /FROM Rezervasyon AS r/i.test(normalized)) {
        let filtered = [...store];
        let paramIndex = 0;

        if (/r\.durum = \?/i.test(normalized)) {
          const status = parameters[paramIndex++];
          filtered = filtered.filter((item) => item.status === status);
        }
        if (/r\.misafir_id = \?/i.test(normalized)) {
          const guestId = parameters[paramIndex++];
          filtered = filtered.filter((item) => item.guestId === guestId);
        }
        if (/r\.oda_id = \?/i.test(normalized)) {
          const roomId = parameters[paramIndex++];
          filtered = filtered.filter((item) => item.roomId === roomId);
        }
        if (/r\.cikis_tarihi >= \?/i.test(normalized)) {
          const from = parameters[paramIndex++];
          filtered = filtered.filter((item) => item.checkOut >= from);
        }
        if (/r\.giris_tarihi <= \?/i.test(normalized)) {
          const to = parameters[paramIndex++];
          filtered = filtered.filter((item) => item.checkIn <= to);
        }

        const limit = parameters[paramIndex++];
        const offset = parameters[paramIndex++];

        filtered.sort((a, b) => b.id - a.id);
        const sliced = filtered.slice(offset, offset + limit);
        return [sliced.map(hydrateReservation), []];
      }

      if (/^INSERT INTO Rezervasyon/i.test(normalized)) {
        const [
          guestId,
          roomId,
          reservationCode,
          checkIn,
          checkOut,
          adults,
          children,
          status,
          totalPrice,
          prepaymentAmount,
          createdByUserId,
        ] = parameters;

        if (!guests.has(guestId) || !rooms.has(roomId)) {
          throw dbError('ER_NO_REFERENCED_ROW_2', 1452);
        }
        if (store.some((item) => item.reservationCode === reservationCode)) {
          throw dbError('ER_DUP_ENTRY', 1062);
        }
        if (checkIn >= checkOut) {
          throw sqlStateError('Çıkış tarihi giriş tarihinden sonra olmalı.');
        }
        if (status !== 'Iptal' && status !== 'Tamamlandi' && hasOverlap({ roomId, checkIn, checkOut })) {
          throw sqlStateError('Oda bu tarihlerde rezerve edilmiş.');
        }

        const id = nextId++;
        store.push({
          id,
          reservationCode,
          guestId,
          roomId,
          checkIn,
          checkOut,
          adults,
          children,
          status,
          totalPrice: Number(totalPrice).toFixed(2),
          prepaymentAmount: Number(prepaymentAmount).toFixed(2),
          createdByUserId,
          createdAt: '2026-06-15T12:00:00.000Z',
        });

        return [{ insertId: id, affectedRows: 1 }, []];
      }

      if (/^UPDATE Rezervasyon SET /i.test(normalized)) {
        if (failApprovalUpdate && parameters[0] === 'Onaylandi') {
          throw new Error('Simulated approval write failure');
        }
        const id = parameters[parameters.length - 1];
        const target = store.find((item) => item.id === id);
        if (!target) {
          return [{ affectedRows: 0 }, []];
        }

        const setClause = normalized.match(/^UPDATE Rezervasyon SET (.+) WHERE rezervasyon_id = \?$/i)[1];
        const columns = setClause.split(',').map((part) => part.trim().split(' = ')[0]);
        const nextState = { ...target };

        columns.forEach((column, index) => {
          const value = parameters[index];
          if (column === 'oda_id') nextState.roomId = value;
          if (column === 'giris_tarihi') nextState.checkIn = value;
          if (column === 'cikis_tarihi') nextState.checkOut = value;
          if (column === 'yetiskin_sayisi') nextState.adults = value;
          if (column === 'cocuk_sayisi') nextState.children = value;
          if (column === 'on_odeme_tutari') nextState.prepaymentAmount = Number(value).toFixed(2);
          if (column === 'durum') nextState.status = value;
          if (column === 'toplam_tutar') nextState.totalPrice = Number(value).toFixed(2);
        });

        if (nextState.roomId !== null && !rooms.has(nextState.roomId)) {
          throw dbError('ER_NO_REFERENCED_ROW_2', 1452);
        }
        if (nextState.checkIn >= nextState.checkOut) {
          throw sqlStateError('Çıkış tarihi giriş tarihinden sonra olmalı.');
        }
        if (
          activeStayReservationIds.has(id)
          && (
            nextState.roomId !== target.roomId
            || (nextState.status === 'Iptal' && target.status !== 'Iptal')
          )
        ) {
          throw sqlStateError('Değişiklik mevcut konaklama ile çelişiyor.');
        }
        if (
          nextState.roomId !== null
          && nextState.status !== 'Iptal'
          && nextState.status !== 'Tamamlandi'
          && hasOverlap({
            roomId: nextState.roomId,
            checkIn: nextState.checkIn,
            checkOut: nextState.checkOut,
            excludeId: id,
          })
        ) {
          throw sqlStateError('Oda bu tarihlerde rezerve edilmiş.');
        }

        Object.assign(target, nextState);
        return [{ affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected SQL in test pool: ${normalized}`);
    },
  };
}

async function startServer(t, poolOptions) {
  const pool = createFakePool(poolOptions);
  const authService = createFakeAuthService();
  const reservationModel = createReservationRepository(pool, {
    onlineBookingEnabled: poolOptions?.onlineBookingEnabled ?? false,
  });
  const reservationService = createReservationService(reservationModel);
  const reservationController = createReservationController(reservationService);

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use('/api/v1/reservations', createReservationRoutes(reservationController, authService));
  app.use(notFound);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeIdleConnections();
  }));

  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    pool,
  };
}

function requestApi(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function expectError(response, status, code) {
  const body = await response.json();
  assert.equal(response.status, status);
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, 'string');
  assert.deepEqual(Object.keys(body), ['error']);
  return body;
}

test('GET /api/v1/reservations/availability calls sp_musait_odalar and extracts first result set', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(
    baseUrl,
    '/api/v1/reservations/availability?checkIn=2026-07-11&checkOut=2026-07-14&roomTypeId=10',
    { token: TOKENS.reception },
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  // Room 101 overlaps with reservation #1 (2026-07-10..2026-07-13), so only room 102 is available.
  assert.deepEqual(body, {
    items: [
      {
        id: 102,
        roomNumber: '102',
        roomTypeId: 10,
        roomTypeName: 'Standart',
        capacity: 2,
        floor: 1,
        status: 'Bos',
        totalPrice: 4500,
      },
    ],
  });

  assert.equal(pool.calls.length, 1);
  assert.match(pool.calls[0].sql, /CALL sp_musait_odalar\(\?, \?, \?\)/);
  assert.deepEqual(pool.calls[0].parameters, ['2026-07-11', '2026-07-14', 10]);
});

test('GET /api/v1/reservations/availability enforces auth, RBAC, validation, and SQLSTATE 45000 mappings', async (t) => {
  const { baseUrl } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/availability?checkIn=2026-07-11&checkOut=2026-07-14&roomTypeId=10'),
    401,
    'UNAUTHORIZED',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/availability?checkIn=2026-07-11&checkOut=2026-07-14&roomTypeId=10', {
      token: TOKENS.housekeeping,
    }),
    403,
    'FORBIDDEN',
  );

  // Invalid date / reversed dates / invalid calendar date / invalid roomTypeId
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/availability?checkIn=2026-07-15&checkOut=2026-07-15&roomTypeId=10', {
      token: TOKENS.manager,
    }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/availability?checkIn=2026-02-30&checkOut=2026-03-02&roomTypeId=10', {
      token: TOKENS.manager,
    }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/availability?checkIn=2026-07-11&checkOut=2026-07-14&roomTypeId=0', {
      token: TOKENS.manager,
    }),
    400,
    'VALIDATION_ERROR',
  );

  // Unknown roomTypeId -> SQLSTATE 45000 'Oda tipi bulunamadı.' -> 404
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/availability?checkIn=2026-07-11&checkOut=2026-07-14&roomTypeId=999', {
      token: TOKENS.manager,
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Simulated SQLSTATE 45000 date error from SP -> 400
  const { baseUrl: errUrl } = await startServer(t, { forceAvailabilityDateError: true });
  await expectError(
    await requestApi(errUrl, '/api/v1/reservations/availability?checkIn=2026-07-11&checkOut=2026-07-14&roomTypeId=10', {
      token: TOKENS.manager,
    }),
    400,
    'VALIDATION_ERROR',
  );
});

test('GET /api/v1/reservations lists reservations ordered DESC, handles legacy NULL roomId, and supports filters', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/reservations', { token: TOKENS.reception });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 2);
  assert.equal(body.items[0].id, 2);
  assert.equal(body.items[0].roomId, null);
  assert.equal(body.items[0].roomNumber, null);
  assert.equal(body.items[0].roomTypeId, null);
  assert.equal(body.items[0].roomTypeName, null);
  assert.equal(body.items[1].id, 1);
  assert.equal(body.items[1].guestFirstName, 'Ayşe');
  assert.equal(body.items[1].roomNumber, '101');
  assert.equal(body.items[1].totalPrice, 4500);
  assert.equal(body.items[1].prepaymentAmount, 1000);

  assert.match(pool.calls[0].sql, /LEFT JOIN Oda/i);
  assert.match(pool.calls[0].sql, /LEFT JOIN OdaTipi/i);
  assert.match(pool.calls[0].sql, /ORDER BY r\.rezervasyon_id DESC/i);
  assert.deepEqual(pool.calls[0].parameters, [50, 0]);

  const filtered = await requestApi(
    baseUrl,
    '/api/v1/reservations?status=Onaylandi&guestId=1&roomId=101&from=2026-07-01&to=2026-07-31&limit=10&offset=0',
    { token: TOKENS.manager },
  );
  assert.equal(filtered.status, 200);
  const filteredBody = await filtered.json();
  assert.equal(filteredBody.items.length, 1);
  assert.equal(filteredBody.items[0].id, 1);
  assert.deepEqual(pool.calls[1].parameters, ['Onaylandi', 1, 101, '2026-07-01', '2026-07-31', 10, 0]);

  // Invalid query parameters
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations?status=Gecersiz', { token: TOKENS.manager }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations?limit=101', { token: TOKENS.manager }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations?from=2026-08-10&to=2026-08-01', { token: TOKENS.manager }),
    400,
    'VALIDATION_ERROR',
  );
});

test('GET /api/v1/reservations/:id returns reservation or 404/400', async (t) => {
  const { baseUrl } = await startServer(t);

  const ok = await requestApi(baseUrl, '/api/v1/reservations/1', { token: TOKENS.reception });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.reservation.id, 1);
  assert.equal(body.reservation.reservationCode, 'REZ-1111AAAA');
  assert.equal(body.reservation.roomTypeName, 'Standart');

  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/999', { token: TOKENS.reception }),
    404,
    'RESOURCE_NOT_FOUND',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/abc', { token: TOKENS.reception }),
    400,
    'VALIDATION_ERROR',
  );
});

test('POST /api/v1/reservations creates reservation with fn_oda_tutari, generated code, and request.user.id', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/reservations', {
    method: 'POST',
    token: TOKENS.reception,
    body: {
      guestId: 2,
      roomId: 201,
      checkIn: '2026-09-01',
      checkOut: '2026-09-04',
      adults: 2,
      children: 1,
      prepaymentAmount: 2000,
      status: 'Beklemede',
    },
  });

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.reservation.id, 3);
  assert.match(body.reservation.reservationCode, /^REZ-[0-9A-F]{8}$/);
  assert.equal(body.reservation.guestId, 2);
  assert.equal(body.reservation.roomId, 201);
  assert.equal(body.reservation.roomTypeId, 20);
  assert.equal(body.reservation.totalPrice, 9600); // 3 nights * 3200
  assert.equal(body.reservation.prepaymentAmount, 2000);
  assert.equal(body.reservation.status, 'Beklemede');
  assert.equal(body.reservation.createdByUserId, 2);

  const priceCall = pool.calls.find((c) => /fn_oda_tutari/i.test(c.sql));
  assert.ok(priceCall);
  assert.deepEqual(priceCall.parameters, [20, '2026-09-01', '2026-09-04']);
});

test('POST /api/v1/reservations handles defaults, validation (400), missing room/guest (404), and overlap trigger (409)', async (t) => {
  const { baseUrl } = await startServer(t);

  // Defaults check
  const defaultRes = await requestApi(baseUrl, '/api/v1/reservations', {
    method: 'POST',
    token: TOKENS.manager,
    body: {
      guestId: 1,
      roomId: 102,
      checkIn: '2026-10-01',
      checkOut: '2026-10-03',
    },
  });
  assert.equal(defaultRes.status, 201);
  const defaultBody = await defaultRes.json();
  assert.equal(defaultBody.reservation.adults, 1);
  assert.equal(defaultBody.reservation.children, 0);
  assert.equal(defaultBody.reservation.prepaymentAmount, 0);
  assert.equal(defaultBody.reservation.status, 'Onaylandi');
  assert.equal(defaultBody.reservation.createdByUserId, 1);

  // Validation errors
  const invalidBodies = [
    { guestId: 1, roomId: 102, checkIn: '2026-10-10', checkOut: '2026-10-10' },
    { guestId: 1, roomId: 102, checkIn: '2026-10-10', checkOut: '2026-10-12', adults: 0 },
    { guestId: 1, roomId: 102, checkIn: '2026-10-10', checkOut: '2026-10-12', children: -1 },
    { guestId: 1, roomId: 102, checkIn: '2026-10-10', checkOut: '2026-10-12', prepaymentAmount: -5 },
    { guestId: 1, roomId: 102, checkIn: '2026-10-10', checkOut: '2026-10-12', status: 'GirisYapildi' },
    { guestId: 1, roomId: 102, checkIn: '2026-10-10', checkOut: '2026-10-12', unknownField: true },
  ];
  for (const payload of invalidBodies) {
    await expectError(
      await requestApi(baseUrl, '/api/v1/reservations', {
        method: 'POST',
        token: TOKENS.manager,
        body: payload,
      }),
      400,
      'VALIDATION_ERROR',
    );
  }

  // Room not found -> 404
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations', {
      method: 'POST',
      token: TOKENS.manager,
      body: { guestId: 1, roomId: 999, checkIn: '2026-11-01', checkOut: '2026-11-03' },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Guest not found (ER_NO_REFERENCED_ROW_2 / 1452) -> 404
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations', {
      method: 'POST',
      token: TOKENS.manager,
      body: { guestId: 999, roomId: 102, checkIn: '2026-11-01', checkOut: '2026-11-03' },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Overlapping reservation on room 101 (2026-07-10..2026-07-13) -> SQLSTATE 45000 -> 409 CONFLICT
  const conflictBody = await expectError(
    await requestApi(baseUrl, '/api/v1/reservations', {
      method: 'POST',
      token: TOKENS.reception,
      body: { guestId: 2, roomId: 101, checkIn: '2026-07-12', checkOut: '2026-07-15' },
    }),
    409,
    'CONFLICT',
  );
  assert.match(conflictBody.error.message, /rezerve edilmiş/);
});

test('PATCH /api/v1/reservations/:id recalculates totalPrice when room/dates change and maps trigger 45000 to 409', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  // Update adults only -> should NOT call fn_oda_tutari
  const minorRes = await requestApi(baseUrl, '/api/v1/reservations/1', {
    method: 'PATCH',
    token: TOKENS.reception,
    body: { adults: 3, prepaymentAmount: 1500 },
  });
  assert.equal(minorRes.status, 200);
  const minorBody = await minorRes.json();
  assert.equal(minorBody.reservation.adults, 3);
  assert.equal(minorBody.reservation.prepaymentAmount, 1500);
  assert.equal(minorBody.reservation.totalPrice, 4500);
  assert.equal(pool.calls.filter((c) => /fn_oda_tutari/i.test(c.sql)).length, 0);

  // Change roomId to Suit (201) and extend checkOut -> recalculates totalPrice
  const majorRes = await requestApi(baseUrl, '/api/v1/reservations/1', {
    method: 'PATCH',
    token: TOKENS.manager,
    body: { roomId: 201, checkOut: '2026-07-15' },
  });
  assert.equal(majorRes.status, 200);
  const majorBody = await majorRes.json();
  assert.equal(majorBody.reservation.roomId, 201);
  assert.equal(majorBody.reservation.checkOut, '2026-07-15');
  assert.equal(majorBody.reservation.totalPrice, 16000); // 5 nights * 3200
  assert.equal(pool.calls.filter((c) => /fn_oda_tutari/i.test(c.sql)).length, 1);

  // Date inconsistency with existing checkIn -> 400
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/1', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: { checkOut: '2026-07-09' },
    }),
    400,
    'VALIDATION_ERROR',
  );

  // Empty body -> 400
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/1', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: {},
    }),
    400,
    'VALIDATION_ERROR',
  );

  // Missing reservation -> 404
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/999', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: { adults: 2 },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Overlap on PATCH -> 409 CONFLICT
  await requestApi(baseUrl, '/api/v1/reservations', {
    method: 'POST',
    token: TOKENS.manager,
    body: { guestId: 2, roomId: 101, checkIn: '2026-07-10', checkOut: '2026-07-12' },
  });
  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/1', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: { roomId: 101 },
    }),
    409,
    'CONFLICT',
  );
});

test('POST /api/v1/reservations/:id/cancel sets status to Iptal, returns 404 when missing, and 409 on active stay trigger', async (t) => {
  const { baseUrl } = await startServer(t, {
    activeStayReservationIds: new Set([2]),
  });

  const cancelled = await requestApi(baseUrl, '/api/v1/reservations/1/cancel', {
    method: 'POST',
    token: TOKENS.reception,
  });
  assert.equal(cancelled.status, 200);
  const cancelledBody = await cancelled.json();
  assert.equal(cancelledBody.reservation.id, 1);
  assert.equal(cancelledBody.reservation.status, 'Iptal');

  await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/999/cancel', {
      method: 'POST',
      token: TOKENS.manager,
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  const conflictBody = await expectError(
    await requestApi(baseUrl, '/api/v1/reservations/2/cancel', {
      method: 'POST',
      token: TOKENS.manager,
    }),
    409,
    'CONFLICT',
  );
  assert.match(conflictBody.error.message, /mevcut konaklama ile çelişiyor/);
});

test('online mode skips redundant pre-transaction room type and price queries on create and update', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true });

  const createRes = await requestApi(baseUrl, '/api/v1/reservations', {
    method: 'POST',
    token: TOKENS.reception,
    body: { guestId: 1, roomId: 102, checkIn: '2026-09-01', checkOut: '2026-09-03' },
  });
  assert.equal(createRes.status, 201);
  assert.equal(pool.calls.filter((c) => /SELECT oda_tipi_id AS roomTypeId FROM Oda/i.test(c.sql)).length, 0);
  assert.equal(pool.calls.filter((c) => /fn_oda_tutari/i.test(c.sql)).length, 1);

  pool.calls.length = 0;

  const updateRes = await requestApi(baseUrl, '/api/v1/reservations/1', {
    method: 'PATCH',
    token: TOKENS.manager,
    body: { roomId: 201, checkOut: '2026-07-15' },
  });
  assert.equal(updateRes.status, 200);
  assert.equal(pool.calls.filter((c) => /SELECT oda_tipi_id AS roomTypeId FROM Oda/i.test(c.sql)).length, 0);
  assert.equal(pool.calls.filter((c) => /fn_oda_tutari/i.test(c.sql)).length, 1);
});
