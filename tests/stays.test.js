import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createStayRepository } from '../src/repositories/stayRepository.js';
import { createStayService } from '../src/services/stayService.js';
import { createStayController } from '../src/controllers/stayController.js';
import { createPaymentRoutes, createStayRoutes } from '../src/routes/stayRoutes.js';
import { errorHandler, notFound } from '../src/middlewares/errorHandler.js';

test('direct online reservation payment rejects pending and approved requests without inserting money', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, onlineReservationIds: [51] });
  for (const status of ['Beklemede', 'Onaylandi']) {
    pool.reservations.get(51).status = status;
    await expectError(await requestApi(baseUrl, '/api/v1/payments', {
      method: 'POST', token: TOKENS.reception,
      body: { reservationId: 51, amount: 100, paymentMethod: 'Nakit' },
    }), 409, 'CONFLICT');
  }
  assert.equal(pool.payments.length, 2);
  assert.equal(pool.calls.some((call) => /^INSERT INTO Odeme/.test(call.sql.trim())), false);
  assert.ok(pool.calls.some((call) => /FROM Rezervasyon WHERE rezervasyon_id = \? FOR UPDATE/.test(call.sql)));
  assert.equal(pool.transactions.every((tx) => tx.rolledBack && tx.released && !tx.committed), true);
});

test('online protection preserves manual reservation payments and stay-linked payments', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, onlineReservationIds: [50] });
  for (const body of [
    { reservationId: 51, amount: 125, paymentMethod: 'Nakit' },
    { reservationId: 50, stayId: 1, amount: 75, paymentMethod: 'KrediKarti' },
  ]) {
    const response = await requestApi(baseUrl, '/api/v1/payments', {
      method: 'POST', token: TOKENS.reception, body,
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).payment.amount, body.amount);
  }
  assert.equal(pool.transactions.length, 2);
  assert.equal(pool.transactions.every((tx) => tx.committed), true);
});

test('disabled online feature keeps legacy reservation payment compatible', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineReservationIds: [51] });
  const response = await requestApi(baseUrl, '/api/v1/payments', {
    method: 'POST', token: TOKENS.reception,
    body: { reservationId: 51, amount: 50, paymentMethod: 'Nakit' },
  });
  assert.equal(response.status, 201);
  assert.equal(pool.calls.some((call) => /RezervasyonTutma/.test(call.sql)), false);
  assert.equal(pool.transactions.length, 0);
});

test('walk-in cannot bypass online holds and uses READ COMMITTED before its room lock', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, inventoryConflicted: true });
  await expectError(await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST', token: TOKENS.reception, body: { guestId: 10, roomId: 103 },
  }), 409, 'ROOM_UNAVAILABLE');
  assert.match(pool.calls[0].sql, /SET TRANSACTION ISOLATION LEVEL READ COMMITTED/);
  assert.ok(pool.calls.some((call) => /FOR UPDATE OF o/.test(call.sql)));
  assert.equal(pool.calls.some((call) => /^INSERT INTO Konaklama\b/.test(call.sql.trim())), false);
  assert.equal(pool.transactions[0].rolledBack, true);
  assert.equal(pool.transactions[0].released, true);
});

test('online reservation check-in copies service snapshot once within its transaction', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    onlineBookingEnabled: true,
    snapshotServices: [{ serviceId: 1, quantity: 2, unitPrice: 199 }],
  });
  const response = await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST', token: TOKENS.reception, body: { reservationId: 51 },
  });
  assert.equal(response.status, 201);
  const { stay } = await response.json();
  const snapshot = pool.stayServices.find((item) => item.stayId === stay.id);
  assert.equal(snapshot.unitPrice, 199);
  assert.equal(snapshot.quantity, 2);
  const snapshotCalls = pool.calls.filter((call) => /FROM RezervasyonTutmaHizmeti/.test(call.sql));
  assert.equal(snapshotCalls.length, 1);
  assert.equal(snapshotCalls[0].viaConnection, true);
  assert.deepEqual(snapshotCalls[0].parameters, [stay.id, 51]);
  assert.equal(pool.transactions[0].committed, true);

  await expectError(await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST', token: TOKENS.reception, body: { reservationId: 51 },
  }), 409, 'CONFLICT');
  assert.equal(pool.calls.filter((call) => /FROM RezervasyonTutmaHizmeti/.test(call.sql)).length, 1);
});

test('snapshot copy failure rolls back check-in and does not advance reservation lifecycle', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true, snapshotCopyFailure: true });
  await expectError(await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST', token: TOKENS.reception, body: { reservationId: 51 },
  }), 500, 'INTERNAL_ERROR');
  assert.equal(pool.transactions[0].rolledBack, true);
  assert.equal(pool.transactions[0].committed, false);
  assert.equal(pool.reservations.get(51).status, 'Onaylandi');
});

test('walk-in rejects a nonempty room before inserting a stay', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true });
  await expectError(await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST', token: TOKENS.reception, body: { guestId: 10, roomId: 101 },
  }), 409, 'CONFLICT');
  assert.equal(pool.calls.some((call) => /^INSERT INTO Konaklama\b/.test(call.sql.trim())), false);
});

const TOKENS = {
  manager: 'token-manager',
  reception: 'token-reception',
  guest: 'token-guest',
};

const USERS = {
  [TOKENS.manager]: { id: 1, username: 'yonetici', role: 'Yonetici' },
  [TOKENS.reception]: { id: 2, username: 'resepsiyon', role: 'Resepsiyon' },
  [TOKENS.guest]: { id: 3, username: 'misafir', role: 'Misafir' },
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

function createFakePool(overrides = {}) {
  const extraServices = (overrides.extraServices ?? [
    {
      id: 1,
      name: 'Kahvaltı',
      category: 'Yeme içme',
      unitPrice: '250.00',
      vatRate: 10,
      description: 'Açık büfe kahvaltı',
    },
    {
      id: 2,
      name: 'Spa',
      category: 'Sağlık',
      unitPrice: '650.00',
      vatRate: 20,
      description: 'Masaj ve sauna',
    },
  ]).map((item) => ({ ...item }));

  const guests = new Map(
    overrides.guests ?? [
      [10, { id: 10, firstName: 'Ada', lastName: 'Akarsu' }],
      [11, { id: 11, firstName: 'Bora', lastName: 'Kaya' }],
    ],
  );

  const rooms = new Map(
    (overrides.rooms ?? [
      [101, { id: 101, roomNumber: '101', roomTypeId: 1, roomTypeName: 'Standart', status: 'Dolu', nightlyRate: 1200 }],
      [102, { id: 102, roomNumber: '102', roomTypeId: 2, roomTypeName: 'Deluxe', status: 'Bos', nightlyRate: 1750 }],
      [103, { id: 103, roomNumber: '103', roomTypeId: 1, roomTypeName: 'Standart', status: 'Bos', nightlyRate: 1200 }],
    ]).map(([id, room]) => [id, { ...room }]),
  );

  const reservations = new Map(
    (overrides.reservations ?? [
      [50, { id: 50, code: 'REZ-0050', guestId: 10, roomId: 101, status: 'GirisYapildi' }],
      [51, { id: 51, code: 'REZ-0051', guestId: 11, roomId: 102, status: 'Onaylandi' }],
      [52, { id: 52, code: 'REZ-0052', guestId: 11, roomId: 103, status: 'Iptal' }],
    ]).map(([id, reservation]) => [id, { ...reservation }]),
  );

  const stays = (overrides.stays ?? [
    {
      id: 1,
      reservationId: 50,
      guestId: 10,
      roomId: 101,
      checkInTime: '2026-06-10 14:00:00',
      checkOutTime: null,
      keyCardUid: 'CARD-101',
      status: 'DevamEdiyor',
      notes: 'Deniz manzarası istendi',
    },
    {
      id: 2,
      reservationId: null,
      guestId: 11,
      roomId: 103,
      checkInTime: '2026-06-01 14:00:00',
      checkOutTime: '2026-06-03 11:00:00',
      keyCardUid: null,
      status: 'Ayrildi',
      notes: null,
    },
  ]).map((stay) => ({ ...stay }));

  const stayServices = (overrides.stayServices ?? [
    {
      id: 1,
      stayId: 1,
      serviceId: 1,
      quantity: 2,
      unitPrice: 250,
      addedAt: '2026-06-11 08:30:00',
    },
  ]).map((item) => ({ ...item }));

  const payments = (overrides.payments ?? [
    {
      id: 1,
      reservationId: 50,
      stayId: null,
      paymentTime: '2026-06-05 10:00:00',
      amount: 1000,
      paymentMethod: 'KrediKarti',
      status: 'Tamamlandi',
      receiptCode: 'POS-PRE-1',
      collectedByUserId: 2,
    },
    {
      id: 2,
      reservationId: null,
      stayId: 2,
      paymentTime: '2026-06-03 11:00:00',
      amount: 2400,
      paymentMethod: 'Nakit',
      status: 'Tamamlandi',
      receiptCode: 'NAK-2',
      collectedByUserId: 1,
    },
  ]).map((payment) => ({ ...payment }));

  let nextStayId = stays.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  let nextStayServiceId = stayServices.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  let nextPaymentId = payments.reduce((max, item) => Math.max(max, item.id), 0) + 1;

  const calls = [];
  const transactions = [];

  function dbError({ code, errno, sqlState, message }) {
    const error = new Error(message || `Simulated DB error ${code}`);
    if (code) error.code = code;
    if (errno) error.errno = errno;
    if (sqlState) {
      error.sqlState = sqlState;
      error.sqlMessage = message;
    }
    return error;
  }

  function hydrateStay(stay) {
    const guest = guests.get(stay.guestId);
    const room = rooms.get(stay.roomId);
    const reservation = stay.reservationId ? reservations.get(stay.reservationId) : null;
    return {
      id: stay.id,
      reservationId: stay.reservationId,
      reservationCode: reservation ? reservation.code : null,
      guestId: stay.guestId,
      guestFirstName: guest.firstName,
      guestLastName: guest.lastName,
      roomId: stay.roomId,
      roomNumber: room.roomNumber,
      roomTypeId: room.roomTypeId,
      roomTypeName: room.roomTypeName,
      checkInTime: stay.checkInTime,
      checkOutTime: stay.checkOutTime,
      keyCardUid: stay.keyCardUid,
      status: stay.status,
      notes: stay.notes,
    };
  }

  function hydrateStayService(item) {
    const service = extraServices.find((entry) => entry.id === item.serviceId);
    return {
      id: item.id,
      stayId: item.stayId,
      serviceId: item.serviceId,
      serviceName: service.name,
      category: service.category,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice).toFixed(2),
      totalAmount: (item.quantity * Number(item.unitPrice)).toFixed(2),
      addedAt: item.addedAt,
    };
  }

  async function executeSql(sql, parameters = [], { viaConnection = false } = {}) {
    calls.push({ sql, parameters, viaConnection });
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (/^SELECT tutma_id FROM RezervasyonTutma/i.test(normalized)) {
      return [(overrides.onlineReservationIds ?? []).includes(parameters[0]) ? [{ tutma_id: 'fixture-hold' }] : [], []];
    }

    if (/^SELECT o\.oda_id AS roomId/i.test(normalized)) {
      const room = rooms.get(parameters[0]);
      return [room ? [{ roomId: room.id, roomTypeId: room.roomTypeId, capacity: 4, status: room.status }] : [], []];
    }
    if (/^SELECT oda_id AS roomId FROM Rezervasyon/i.test(normalized)) {
      const reservation = reservations.get(parameters[0]);
      return [reservation ? [{ roomId: reservation.roomId }] : [], []];
    }
    if (/^SELECT DATE_FORMAT\(CURRENT_DATE/i.test(normalized)) {
      return [[{ checkIn: '2026-06-12', checkOut: '2026-06-13' }], []];
    }
    if (/^SELECT \( EXISTS/i.test(normalized)) {
      return [[{ conflicted: overrides.inventoryConflicted ? 1 : 0 }], []];
    }
    if (/^INSERT INTO KonaklamaHizmeti/i.test(normalized) && /FROM RezervasyonTutmaHizmeti/i.test(normalized)) {
      if (overrides.snapshotCopyFailure) throw new Error('Simulated snapshot storage failure');
      for (const service of overrides.snapshotServices ?? []) {
        stayServices.push({ id: nextStayServiceId++, stayId: parameters[0], ...service });
      }
      return [{ affectedRows: overrides.snapshotServices?.length ?? 0 }, []];
    }

    if (/^SELECT .* FROM EkHizmet WHERE hizmet_id = \?/i.test(normalized)) {
      const found = extraServices.find((item) => item.id === parameters[0]);
      return [found ? [{ ...found }] : [], []];
    }

    if (/^SELECT .* FROM EkHizmet\b/i.test(normalized)) {
      return [extraServices.map((item) => ({ ...item })), []];
    }

    if (/^SELECT .* FROM Rezervasyon WHERE rezervasyon_id = \?/i.test(normalized)) {
      const reservation = reservations.get(parameters[0]);
      return [
        reservation
          ? [{
              id: reservation.id,
              guestId: reservation.guestId,
              roomId: reservation.roomId,
              status: reservation.status,
              checkIn: reservation.checkIn ?? '2026-06-12',
              checkOut: reservation.checkOut ?? '2026-06-14',
              adults: reservation.adults ?? 1,
              children: reservation.children ?? 0,
            }]
          : [],
        [],
      ];
    }

    if (/^SELECT .* FROM Konaklama AS k\b.*WHERE k\.konaklama_id = \?/i.test(normalized)) {
      const stay = stays.find((item) => item.id === parameters[0]);
      return [stay ? [hydrateStay(stay)] : [], []];
    }

    if (/^SELECT .* FROM Konaklama AS k\b/i.test(normalized)) {
      let filtered = [...stays];
      let index = 0;

      if (/k\.durum = \?/i.test(normalized)) {
        const status = parameters[index++];
        filtered = filtered.filter((item) => item.status === status);
      }
      if (/k\.oda_id = \?/i.test(normalized)) {
        const roomId = parameters[index++];
        filtered = filtered.filter((item) => item.roomId === roomId);
      }
      if (/k\.misafir_id = \?/i.test(normalized)) {
        const guestId = parameters[index++];
        filtered = filtered.filter((item) => item.guestId === guestId);
      }

      const limit = parameters[index++];
      const offset = parameters[index++];

      filtered.sort((a, b) => b.id - a.id);
      const sliced = filtered.slice(offset, offset + limit);
      return [sliced.map(hydrateStay), []];
    }

    if (/^CALL sp_konaklama_tutari\(\?\)$/i.test(normalized)) {
      const stayId = parameters[0];
      const stay = stays.find((item) => item.id === stayId);
      if (!stay) {
        throw dbError({ sqlState: '45000', errno: 1644, message: 'Konaklama bulunamadı.' });
      }
      const room = rooms.get(stay.roomId);
      const nights = 2;
      const roomTotal = room.nightlyRate * nights;
      const serviceTotal = stayServices
        .filter((item) => item.stayId === stayId)
        .reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);

      return [[[{
        konaklama_id: stayId,
        gece_sayisi: nights,
        oda_tutari: roomTotal.toFixed(2),
        hizmet_tutari: serviceTotal.toFixed(2),
        toplam_tutar: (roomTotal + serviceTotal).toFixed(2),
      }], { affectedRows: 0 }], []];
    }

    if (/^SELECT .* FROM KonaklamaHizmeti AS kh .* WHERE kh\.konaklama_id = \?/i.test(normalized)) {
      const stayId = parameters[0];
      const rows = stayServices
        .filter((item) => item.stayId === stayId)
        .sort((a, b) => a.id - b.id)
        .map(hydrateStayService);
      return [rows, []];
    }

    if (/^SELECT .* FROM KonaklamaHizmeti AS kh .* WHERE kh\.islem_id = \?/i.test(normalized)) {
      const found = stayServices.find((item) => item.id === parameters[0]);
      return [found ? [hydrateStayService(found)] : [], []];
    }

    if (/^INSERT INTO KonaklamaHizmeti\b/i.test(normalized)) {
      const [stayId, serviceId, quantity, unitPrice, userId = null] = parameters;
      const id = nextStayServiceId++;
      stayServices.push({
        id,
        stayId,
        serviceId,
        quantity,
        unitPrice: Number(unitPrice),
        addedByUserId: userId,
        addedAt: '2026-06-11 12:00:00',
      });
      return [{ insertId: id, affectedRows: 1 }, []];
    }

    if (/^INSERT INTO Konaklama\b/i.test(normalized)) {
      const [reservationId, guestId, roomId, userId = null, keyCardUid, notes] = parameters;

      if (overrides.forceCheckInTriggerError) {
        throw dbError({
          sqlState: '45000',
          errno: 1644,
          message: overrides.forceCheckInTriggerError,
        });
      }

      if (!guests.has(guestId) || !rooms.has(roomId)) {
        throw dbError({ code: 'ER_NO_REFERENCED_ROW_2', errno: 1452 });
      }

      const activeRoomConflict = stays.some(
        (item) => item.roomId === roomId && item.status === 'DevamEdiyor',
      );
      if (activeRoomConflict) {
        throw dbError({ code: 'ER_DUP_ENTRY', errno: 1062, message: 'Duplicate entry for uq_konaklama_aktif_oda' });
      }

      const id = nextStayId++;
      stays.push({
        id,
        reservationId,
        guestId,
        roomId,
        checkInTime: '2026-06-12 14:00:00',
        checkOutTime: null,
        keyCardUid,
        status: 'DevamEdiyor',
        notes,
      });
      return [{ insertId: id, affectedRows: 1 }, []];
    }

    if (/^UPDATE Oda SET durum = 'Dolu' WHERE oda_id = \?$/i.test(normalized)) {
      const room = rooms.get(parameters[0]);
      if (room) {
        room.status = 'Dolu';
        return [{ affectedRows: 1 }, []];
      }
      return [{ affectedRows: 0 }, []];
    }

    if (/^UPDATE Rezervasyon SET durum = 'GirisYapildi' WHERE rezervasyon_id = \?$/i.test(normalized)) {
      const reservation = reservations.get(parameters[0]);
      if (reservation) {
        reservation.status = 'GirisYapildi';
        return [{ affectedRows: 1 }, []];
      }
      return [{ affectedRows: 0 }, []];
    }

    if (/^CALL sp_check_out\(\?, \?, \?, \?, \?\)$/i.test(normalized)) {
      const [stayId, paymentMethod, userId, checkOutTime, receiptCode] = parameters;
      const stay = stays.find((item) => item.id === stayId && item.status === 'DevamEdiyor');
      if (!stay) {
        throw dbError({
          sqlState: '45000',
          errno: 1644,
          message: 'Aktif konaklama bulunamadı.',
        });
      }

      const room = rooms.get(stay.roomId);
      const roomTotal = room.nightlyRate * 2;
      const serviceTotal = stayServices
        .filter((item) => item.stayId === stayId)
        .reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);
      const totalAmount = roomTotal + serviceTotal;

      const stayPaid = payments
        .filter((p) => p.stayId === stayId && p.status === 'Tamamlandi')
        .reduce((sum, p) => sum + Number(p.amount), 0);
      const prePaid = stay.reservationId
        ? payments
            .filter((p) => p.reservationId === stay.reservationId && p.stayId === null && p.status === 'Tamamlandi')
            .reduce((sum, p) => sum + Number(p.amount), 0)
        : 0;
      const previousPaid = stayPaid + prePaid;
      const balance = Math.max(totalAmount - previousPaid, 0);

      stay.status = 'Ayrildi';
      stay.checkOutTime = checkOutTime ?? '2026-06-12 11:00:00';
      // The real Konaklama UPDATE trigger runs before the procedure commits.
      room.status = 'Temizlikte';
      if (stay.reservationId) {
        const reservation = reservations.get(stay.reservationId);
        if (reservation) {
          reservation.status = 'Tamamlandi';
        }
      }

      let paymentId = null;
      if (balance > 0) {
        paymentId = nextPaymentId++;
        payments.push({
          id: paymentId,
          reservationId: stay.reservationId,
          stayId,
          paymentTime: stay.checkOutTime,
          amount: balance,
          paymentMethod,
          status: 'Tamamlandi',
          receiptCode,
          collectedByUserId: userId,
        });
      }

      return [[[{
        konaklama_id: stayId,
        odeme_id: paymentId,
        toplam_tutar: totalAmount.toFixed(2),
        onceki_odeme: previousPaid.toFixed(2),
        bakiye: balance.toFixed(2),
      }], { affectedRows: 1 }], []];
    }

    if (/^UPDATE Oda AS o INNER JOIN Konaklama AS k ON k\.oda_id = o\.oda_id SET o\.durum = 'Temizlikte' WHERE k\.konaklama_id = \?$/i.test(normalized)) {
      const stay = stays.find((item) => item.id === parameters[0]);
      if (stay) {
        const room = rooms.get(stay.roomId);
        if (room) {
          room.status = 'Temizlikte';
          return [{ affectedRows: 1 }, []];
        }
      }
      return [{ affectedRows: 0 }, []];
    }

    if (/^SELECT .* FROM Odeme AS p WHERE p\.odeme_id = \?/i.test(normalized)) {
      const payment = payments.find((item) => item.id === parameters[0]);
      return [payment ? [{ ...payment }] : [], []];
    }

    if (/^SELECT .* FROM Odeme AS p WHERE p\.konaklama_id = \? OR p\.rezervasyon_id = \?/i.test(normalized)) {
      const [stayId, reservationId] = parameters;
      const rows = payments
        .filter((item) => item.stayId === stayId || item.reservationId === reservationId)
        .sort((a, b) => a.id - b.id)
        .map((item) => ({ ...item }));
      return [rows, []];
    }

    if (/^SELECT .* FROM Odeme AS p WHERE p\.konaklama_id = \? ORDER BY p\.odeme_id ASC$/i.test(normalized)) {
      const [stayId] = parameters;
      const rows = payments
        .filter((item) => item.stayId === stayId)
        .sort((a, b) => a.id - b.id)
        .map((item) => ({ ...item }));
      return [rows, []];
    }

    if (/^SELECT .* FROM Odeme AS p\b/i.test(normalized)) {
      let filtered = [...payments];
      let index = 0;

      if (/p\.rezervasyon_id = \?/i.test(normalized)) {
        const reservationId = parameters[index++];
        filtered = filtered.filter((item) => item.reservationId === reservationId);
      }
      if (/p\.konaklama_id = \?/i.test(normalized)) {
        const stayId = parameters[index++];
        filtered = filtered.filter((item) => item.stayId === stayId);
      }
      if (/p\.odeme_durumu = \?/i.test(normalized)) {
        const status = parameters[index++];
        filtered = filtered.filter((item) => item.status === status);
      }

      const limit = parameters[index++];
      const offset = parameters[index++];
      filtered.sort((a, b) => b.id - a.id);
      return [filtered.slice(offset, offset + limit).map((item) => ({ ...item })), []];
    }

    if (/^INSERT INTO Odeme\b/i.test(normalized)) {
      const [reservationId, stayId, amount, paymentMethod, receiptCode, collectedByUserId] = parameters;
      if (reservationId !== null && !reservations.has(reservationId)) {
        throw dbError({ code: 'ER_NO_REFERENCED_ROW_2', errno: 1452 });
      }
      if (stayId !== null && !stays.some((item) => item.id === stayId)) {
        throw dbError({ code: 'ER_NO_REFERENCED_ROW_2', errno: 1452 });
      }
      const id = nextPaymentId++;
      payments.push({
        id,
        reservationId,
        stayId,
        paymentTime: '2026-06-12 15:00:00',
        amount: Number(amount),
        paymentMethod,
        status: 'Tamamlandi',
        receiptCode,
        collectedByUserId,
      });
      return [{ insertId: id, affectedRows: 1 }, []];
    }

    throw new Error(`Unexpected SQL in test pool: ${normalized}`);
  }

  return {
    calls,
    transactions,
    rooms,
    reservations,
    stays,
    stayServices,
    payments,
    async execute(sql, parameters = []) {
      return executeSql(sql, parameters, { viaConnection: false });
    },
    async getConnection() {
      const tx = { began: false, committed: false, rolledBack: false, released: false };
      transactions.push(tx);
      return {
        async query(sql) {
          calls.push({ sql, parameters: [], viaConnection: true });
        },
        async beginTransaction() {
          tx.began = true;
        },
        async execute(sql, parameters = []) {
          return executeSql(sql, parameters, { viaConnection: true });
        },
        async commit() {
          tx.committed = true;
        },
        async rollback() {
          tx.rolledBack = true;
        },
        release() {
          tx.released = true;
        },
      };
    },
  };
}

async function startServer(t, poolOptions) {
  const pool = createFakePool(poolOptions);
  const authService = createFakeAuthService();
  const stayModel = createStayRepository(pool, { onlineBookingEnabled: poolOptions?.onlineBookingEnabled ?? false });
  const stayService = createStayService(stayModel);
  const stayController = createStayController(stayService);

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use('/api/v1/stays', createStayRoutes(stayController, authService));
  app.use('/api/v1/payments', createPaymentRoutes(stayController, authService));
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

test('GET /api/v1/stays/extra-services lists extra services and enforces auth/roles', async (t) => {
  const { baseUrl } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/extra-services'),
    401,
    'UNAUTHORIZED',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/extra-services', { token: TOKENS.guest }),
    403,
    'FORBIDDEN',
  );

  const res = await requestApi(baseUrl, '/api/v1/stays/extra-services', { token: TOKENS.reception });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, {
    items: [
      {
        id: 1,
        name: 'Kahvaltı',
        category: 'Yeme içme',
        unitPrice: 250,
        vatRate: 10,
        description: 'Açık büfe kahvaltı',
      },
      {
        id: 2,
        name: 'Spa',
        category: 'Sağlık',
        unitPrice: 650,
        vatRate: 20,
        description: 'Masaj ve sauna',
      },
    ],
  });
});

test('GET /api/v1/stays lists stays ordered DESC with filters and validates query parameters', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/stays', { token: TOKENS.manager });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 2);
  assert.equal(body.items[0].id, 2);
  assert.equal(body.items[1].id, 1);

  const filtered = await requestApi(
    baseUrl,
    '/api/v1/stays?status=DevamEdiyor&roomId=101&guestId=10&limit=10&offset=0',
    { token: TOKENS.reception },
  );
  assert.equal(filtered.status, 200);
  const filteredBody = await filtered.json();
  assert.equal(filteredBody.items.length, 1);
  assert.equal(filteredBody.items[0].reservationCode, 'REZ-0050');
  assert.deepEqual(pool.calls[1].parameters, ['DevamEdiyor', 101, 10, 10, 0]);

  for (const query of [
    'status=Bilinmiyor',
    'roomId=0',
    'guestId=abc',
    'limit=0',
    'limit=101',
    'offset=-1',
  ]) {
    await expectError(
      await requestApi(baseUrl, `/api/v1/stays?${query}`, { token: TOKENS.manager }),
      400,
      'VALIDATION_ERROR',
    );
  }
});

test('GET /api/v1/stays/:id returns stay, summary from sp_konaklama_tutari, services, and payments', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/stays/1', { token: TOKENS.reception });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.stay.id, 1);
  assert.equal(body.stay.roomNumber, '101');
  assert.deepEqual(body.summary, {
    nights: 2,
    roomTotal: 2400,
    serviceTotal: 500,
    grandTotal: 2900,
  });
  assert.equal(body.services.length, 1);
  assert.equal(body.services[0].serviceName, 'Kahvaltı');
  assert.equal(body.services[0].totalAmount, 500);
  assert.equal(body.payments.length, 1);
  assert.equal(body.payments[0].reservationId, 50);
  assert.ok(pool.calls.some((call) => /^CALL sp_konaklama_tutari\(\?\)$/i.test(call.sql.trim())));

  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/999', { token: TOKENS.reception }),
    404,
    'RESOURCE_NOT_FOUND',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/abc', { token: TOKENS.reception }),
    400,
    'VALIDATION_ERROR',
  );
});

test('POST /api/v1/stays/check-in performs reservation-based and walk-in check-in inside transactions', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  // Reservation-based check-in
  const res1 = await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST',
    token: TOKENS.reception,
    body: {
      reservationId: 51,
      keyCardUid: ' CARD-102 ',
      notes: 'Erken giriş',
    },
  });
  assert.equal(res1.status, 201);
  const body1 = await res1.json();
  assert.equal(body1.stay.reservationId, 51);
  assert.equal(body1.stay.guestId, 11);
  assert.equal(body1.stay.roomId, 102);
  assert.equal(body1.stay.keyCardUid, 'CARD-102');
  assert.equal(body1.stay.status, 'DevamEdiyor');
  assert.equal(pool.rooms.get(102).status, 'Dolu');
  assert.equal(pool.reservations.get(51).status, 'GirisYapildi');
  assert.deepEqual(pool.transactions[0], {
    began: true,
    committed: true,
    rolledBack: false,
    released: true,
  });

  // Walk-in check-in
  const res2 = await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST',
    token: TOKENS.manager,
    body: {
      guestId: 10,
      roomId: 103,
      notes: 'Kapıdan giriş',
    },
  });
  assert.equal(res2.status, 201);
  const body2 = await res2.json();
  assert.equal(body2.stay.reservationId, null);
  assert.equal(body2.stay.guestId, 10);
  assert.equal(body2.stay.roomId, 103);
  assert.equal(pool.rooms.get(103).status, 'Dolu');
  assert.deepEqual(pool.transactions[1], {
    began: true,
    committed: true,
    rolledBack: false,
    released: true,
  });
});

test('POST /api/v1/stays/check-in handles validation, 409 conflicts, 404 missing entities, and rolls back', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  // Validation errors
  for (const payload of [
    {},
    { reservationId: 51, guestId: 11 },
    { reservationId: 51, roomId: 102 },
    { guestId: 11 },
    { roomId: 102 },
    { reservationId: 0 },
    { guestId: 10, roomId: 103, extra: true },
  ]) {
    await expectError(
      await requestApi(baseUrl, '/api/v1/stays/check-in', {
        method: 'POST',
        token: TOKENS.reception,
        body: payload,
      }),
      400,
      'VALIDATION_ERROR',
    );
  }

  // Active room duplicate (1062 / uq_konaklama_aktif_oda)
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/check-in', {
      method: 'POST',
      token: TOKENS.reception,
      body: { guestId: 11, roomId: 101 },
    }),
    409,
    'CONFLICT',
  );
  assert.equal(pool.transactions[0].rolledBack, true);
  assert.equal(pool.transactions[0].released, true);

  // Missing guest/room FK (1452)
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/check-in', {
      method: 'POST',
      token: TOKENS.reception,
      body: { guestId: 999, roomId: 103 },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );
  assert.equal(pool.transactions[1].rolledBack, true);
  assert.equal(pool.transactions[1].released, true);

  // Missing reservation
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/check-in', {
      method: 'POST',
      token: TOKENS.reception,
      body: { reservationId: 999 },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Cancelled reservation -> 409
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/check-in', {
      method: 'POST',
      token: TOKENS.reception,
      body: { reservationId: 52 },
    }),
    409,
    'CONFLICT',
  );
});

test('POST /api/v1/stays/check-in maps SQLSTATE 45000 trigger errors to 409 CONFLICT', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    forceCheckInTriggerError: 'Oda ve misafir rezervasyonla eşleşmeli.',
  });

  const errorBody = await expectError(
    await requestApi(baseUrl, '/api/v1/stays/check-in', {
      method: 'POST',
      token: TOKENS.reception,
      body: { guestId: 10, roomId: 103 },
    }),
    409,
    'CONFLICT',
  );
  assert.equal(errorBody.error.message, 'Oda ve misafir rezervasyonla eşleşmeli.');
  assert.equal(pool.transactions[0].rolledBack, true);
  assert.equal(pool.transactions[0].released, true);
});

test('POST /api/v1/stays/:id/services adds extra service and validates stay/service state', async (t) => {
  const { baseUrl } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/stays/1/services', {
    method: 'POST',
    token: TOKENS.reception,
    body: { serviceId: 2, quantity: 3 },
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.item.stayId, 1);
  assert.equal(body.item.serviceId, 2);
  assert.equal(body.item.serviceName, 'Spa');
  assert.equal(body.item.quantity, 3);
  assert.equal(body.item.unitPrice, 650);
  assert.equal(body.item.totalAmount, 1950);

  // Default quantity = 1
  const resDefault = await requestApi(baseUrl, '/api/v1/stays/1/services', {
    method: 'POST',
    token: TOKENS.manager,
    body: { serviceId: 1 },
  });
  assert.equal(resDefault.status, 201);
  const defaultBody = await resDefault.json();
  assert.equal(defaultBody.item.quantity, 1);
  assert.equal(defaultBody.item.totalAmount, 250);

  // Missing stay -> 404
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/999/services', {
      method: 'POST',
      token: TOKENS.reception,
      body: { serviceId: 1 },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Closed stay -> 409
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/2/services', {
      method: 'POST',
      token: TOKENS.reception,
      body: { serviceId: 1 },
    }),
    409,
    'CONFLICT',
  );

  // Missing extra service -> 404
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/1/services', {
      method: 'POST',
      token: TOKENS.reception,
      body: { serviceId: 999 },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Invalid quantity -> 400
  for (const quantity of [0, 101, 1.5, '2']) {
    await expectError(
      await requestApi(baseUrl, '/api/v1/stays/1/services', {
        method: 'POST',
        token: TOKENS.reception,
        body: { serviceId: 1, quantity },
      }),
      400,
      'VALIDATION_ERROR',
    );
  }
});

test('POST /api/v1/stays/:id/check-out lets the procedure trigger update room atomically and maps 45000 to 409', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/stays/1/check-out', {
    method: 'POST',
    token: TOKENS.reception,
    body: {
      paymentMethod: 'KrediKarti',
      receiptCode: 'POS-999',
      checkOutTime: '2026-06-12 11:30:00',
    },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, {
    checkout: {
      stayId: 1,
      paymentId: 3,
      totalAmount: 2900,
      previousPaid: 1000,
      balancePaid: 1900,
    },
  });

  // Must NOT open an outer transaction on pool.getConnection()
  assert.equal(pool.transactions.length, 0);
  const spCall = pool.calls.find((call) => /^CALL sp_check_out/i.test(call.sql.trim()));
  assert.ok(spCall);
  assert.equal(spCall.viaConnection, false);
  assert.deepEqual(spCall.parameters, [1, 'KrediKarti', 2, '2026-06-12 11:30:00', 'POS-999']);
  assert.equal(pool.rooms.get(101).status, 'Temizlikte');
  assert.equal(pool.calls.filter((call) => /^UPDATE Oda/i.test(call.sql.trim())).length, 0);

  // Calling check-out again on already closed stay -> 409 CONFLICT
  const conflictBody = await expectError(
    await requestApi(baseUrl, '/api/v1/stays/1/check-out', {
      method: 'POST',
      token: TOKENS.reception,
      body: { paymentMethod: 'Nakit' },
    }),
    409,
    'CONFLICT',
  );
  assert.equal(conflictBody.error.message, 'Aktif konaklama bulunamadı.');

  // Invalid paymentMethod / checkOutTime -> 400
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/1/check-out', {
      method: 'POST',
      token: TOKENS.reception,
      body: { paymentMethod: 'Bitcoin' },
    }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/stays/1/check-out', {
      method: 'POST',
      token: TOKENS.reception,
      body: { paymentMethod: 'Nakit', checkOutTime: 'gecersiz-tarih' },
    }),
    400,
    'VALIDATION_ERROR',
  );
});

test('POST /api/v1/stays/:id/check-out preserves null paymentId when stay is already fully paid', async (t) => {
  const { baseUrl } = await startServer(t, {
    payments: [
      {
        id: 1,
        reservationId: 50,
        stayId: null,
        paymentTime: '2026-06-05 10:00:00',
        amount: 3500,
        paymentMethod: 'HavaleEFT',
        status: 'Tamamlandi',
        receiptCode: 'EFT-FULL',
        collectedByUserId: 1,
      },
    ],
  });

  const res = await requestApi(baseUrl, '/api/v1/stays/1/check-out', {
    method: 'POST',
    token: TOKENS.manager,
    body: { paymentMethod: 'HavaleEFT' },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, {
    checkout: {
      stayId: 1,
      paymentId: null,
      totalAmount: 2900,
      previousPaid: 3500,
      balancePaid: 0,
    },
  });
});

test('GET /api/v1/payments and POST /api/v1/payments handle listing, filtering, creation, and validation', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  // Auth/RBAC
  await expectError(await requestApi(baseUrl, '/api/v1/payments'), 401, 'UNAUTHORIZED');
  await expectError(
    await requestApi(baseUrl, '/api/v1/payments', { token: TOKENS.guest }),
    403,
    'FORBIDDEN',
  );

  // List all
  const listRes = await requestApi(baseUrl, '/api/v1/payments', { token: TOKENS.manager });
  assert.equal(listRes.status, 200);
  const listBody = await listRes.json();
  assert.equal(listBody.items.length, 2);
  assert.equal(listBody.items[0].id, 2);

  // Filter by reservationId and status
  const filteredRes = await requestApi(
    baseUrl,
    '/api/v1/payments?reservationId=50&status=Tamamlandi&limit=20&offset=0',
    { token: TOKENS.reception },
  );
  assert.equal(filteredRes.status, 200);
  const filteredBody = await filteredRes.json();
  assert.equal(filteredBody.items.length, 1);
  assert.equal(filteredBody.items[0].receiptCode, 'POS-PRE-1');

  // Create payment linked to stayId
  const createRes = await requestApi(baseUrl, '/api/v1/payments', {
    method: 'POST',
    token: TOKENS.reception,
    body: {
      stayId: 1,
      amount: 750.5,
      paymentMethod: 'Doviz',
      receiptCode: ' DVZ-01 ',
    },
  });
  assert.equal(createRes.status, 201);
  const createdBody = await createRes.json();
  assert.equal(createdBody.payment.stayId, 1);
  assert.equal(createdBody.payment.reservationId, 50);
  assert.equal(createdBody.payment.amount, 750.5);
  assert.equal(createdBody.payment.paymentMethod, 'Doviz');
  assert.equal(createdBody.payment.status, 'Tamamlandi');
  assert.equal(createdBody.payment.receiptCode, 'DVZ-01');
  assert.equal(createdBody.payment.collectedByUserId, 2);

  // Verify parameterized SQL
  const insertCall = pool.calls.find((call) => /^INSERT INTO Odeme/i.test(call.sql.trim()));
  assert.ok(insertCall);
  assert.deepEqual(insertCall.parameters, [50, 1, 750.5, 'Doviz', 'DVZ-01', 2]);

  // Validation errors
  for (const payload of [
    { amount: 100, paymentMethod: 'Nakit' },
    { stayId: 1, amount: 0, paymentMethod: 'Nakit' },
    { stayId: 1, amount: -50, paymentMethod: 'Nakit' },
    { stayId: 1, amount: 100, paymentMethod: 'Cek' },
    { reservationId: 0, amount: 100, paymentMethod: 'Nakit' },
  ]) {
    await expectError(
      await requestApi(baseUrl, '/api/v1/payments', {
        method: 'POST',
        token: TOKENS.manager,
        body: payload,
      }),
      400,
      'VALIDATION_ERROR',
    );
  }

  // FK missing -> 404
  await expectError(
    await requestApi(baseUrl, '/api/v1/payments', {
      method: 'POST',
      token: TOKENS.manager,
      body: { reservationId: 999, amount: 100, paymentMethod: 'Nakit' },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Invalid query filters -> 400
  await expectError(
    await requestApi(baseUrl, '/api/v1/payments?status=Gecersiz', { token: TOKENS.manager }),
    400,
    'VALIDATION_ERROR',
  );
});

test('POST /api/v1/payments rejects mismatched stayId + reservationId with 409 and missing stayId with 404', async (t) => {
  const { baseUrl } = await startServer(t);

  // Stay 1 belongs to reservation 50, so sending reservationId 51 must fail with 409 CONFLICT
  await expectError(
    await requestApi(baseUrl, '/api/v1/payments', {
      method: 'POST',
      token: TOKENS.reception,
      body: { stayId: 1, reservationId: 51, amount: 100, paymentMethod: 'Nakit' },
    }),
    409,
    'CONFLICT',
  );

  // Walk-in stay 2 has reservationId null, so sending reservationId 50 must fail with 409 CONFLICT
  await expectError(
    await requestApi(baseUrl, '/api/v1/payments', {
      method: 'POST',
      token: TOKENS.reception,
      body: { stayId: 2, reservationId: 50, amount: 100, paymentMethod: 'Nakit' },
    }),
    409,
    'CONFLICT',
  );

  // Missing stayId -> 404 RESOURCE_NOT_FOUND
  await expectError(
    await requestApi(baseUrl, '/api/v1/payments', {
      method: 'POST',
      token: TOKENS.reception,
      body: { stayId: 999, amount: 100, paymentMethod: 'Nakit' },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  // Closed stay 2 (Ayrildi) must reject new payments under FOR UPDATE lock with 409 CONFLICT
  await expectError(
    await requestApi(baseUrl, '/api/v1/payments', {
      method: 'POST',
      token: TOKENS.reception,
      body: { stayId: 2, amount: 150, paymentMethod: 'Nakit' },
    }),
    409,
    'CONFLICT',
  );

  // An active walk-in stay accepts payment and keeps reservationId null
  const walkInStayRes = await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST',
    token: TOKENS.reception,
    body: { guestId: 11, roomId: 103 },
  });
  assert.equal(walkInStayRes.status, 201);
  const walkInStayId = (await walkInStayRes.json()).stay.id;

  const walkInPaymentRes = await requestApi(baseUrl, '/api/v1/payments', {
    method: 'POST',
    token: TOKENS.reception,
    body: { stayId: walkInStayId, amount: 150, paymentMethod: 'Nakit' },
  });
  assert.equal(walkInPaymentRes.status, 201);
  const walkInBody = await walkInPaymentRes.json();
  assert.equal(walkInBody.payment.stayId, walkInStayId);
  assert.equal(walkInBody.payment.reservationId, null);
});

test('check-in and addStayService pass request.user.id to personel_id / ekleyen_personel_id subqueries', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const checkInRes = await requestApi(baseUrl, '/api/v1/stays/check-in', {
    method: 'POST',
    token: TOKENS.reception,
    body: { reservationId: 51, keyCardUid: 'CARD-51' },
  });
  assert.equal(checkInRes.status, 201);
  const checkInInsert = pool.calls.find((call) => /^INSERT INTO Konaklama\b/i.test(call.sql.trim()));
  assert.match(checkInInsert.sql, /personel_id/);
  assert.match(checkInInsert.sql, /SELECT personel_id FROM Kullanici WHERE kullanici_id = \?/);
  assert.deepEqual(checkInInsert.parameters, [51, 11, 102, 2, 'CARD-51', null]);

  const serviceRes = await requestApi(baseUrl, '/api/v1/stays/1/services', {
    method: 'POST',
    token: TOKENS.manager,
    body: { serviceId: 2, quantity: 1 },
  });
  assert.equal(serviceRes.status, 201);
  const serviceInsert = pool.calls.find(
    (call) => /^INSERT INTO KonaklamaHizmeti\b/i.test(call.sql.trim())
      && !/RezervasyonTutmaHizmeti/.test(call.sql),
  );
  assert.match(serviceInsert.sql, /ekleyen_personel_id/);
  assert.match(serviceInsert.sql, /SELECT personel_id FROM Kullanici WHERE kullanici_id = \?/);
  assert.deepEqual(serviceInsert.parameters, [1, 2, 1, 650, 1]);
});
