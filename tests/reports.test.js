import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createReportModel } from '../src/models/reportModel.js';
import { createReportService } from '../src/services/reportService.js';
import { createReportController } from '../src/controllers/reportController.js';
import { createReportRoutes } from '../src/routes/reportRoutes.js';
import { errorHandler, notFound } from '../src/middlewares/errorHandler.js';

test('today-arrivals returns real names, reservation codes, date-only plans and actual check-in times', async (t) => {
  const { baseUrl, pool } = await startServer(t);
  const response = await requestApi(baseUrl, '/api/v1/reports/today-arrivals', { token: TOKENS.reception });
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.equal(items.length, 3);
  assert.deepEqual(items[0], {
    reservationId: 101, reservationCode: 'WEB-ARRIVAL-1', guestId: 10,
    guestFullName: 'Ada Akarsu', roomId: 1, roomNumber: '101',
    plannedArrivalDate: '2026-04-15', actualArrivalTime: null, status: 'Onaylandi', stayId: null,
  });
  assert.equal(items[1].actualArrivalTime, '2026-04-15 14:35:00');
  assert.equal(items[1].stayId, 201);
  assert.equal(items[1].status, 'GirisYapildi');
  assert.equal(items[2].reservationCode, null);
  assert.equal(items[2].plannedArrivalDate, null);
  assert.equal(items[2].guestFullName, 'Ceren Çınar');
  assert.match(pool.calls[0].sql, /CONCAT_WS\(' ', m\.ad, m\.soyad\)/);
  assert.match(pool.calls[0].sql, /r\.giris_tarihi = CURRENT_DATE/);
  assert.match(pool.calls[0].sql, /k\.fiili_giris_zamani >= CURRENT_DATE/);
  assert.match(pool.calls[0].sql, /WHERE k\.rezervasyon_id IS NULL/);
  assert.match(pool.calls[0].sql, /SELECT MAX\(latest\.konaklama_id\)/);
});

test('today-arrivals enforces staff authorization and returns empty results safely', async (t) => {
  const { baseUrl, pool } = await startServer(t, { todayArrivals: [] });
  await expectError(await requestApi(baseUrl, '/api/v1/reports/today-arrivals'), 401, 'UNAUTHORIZED');
  await expectError(await requestApi(baseUrl, '/api/v1/reports/today-arrivals', {
    token: TOKENS.guest,
  }), 403, 'FORBIDDEN');
  assert.equal(pool.calls.length, 0);
  const response = await requestApi(baseUrl, '/api/v1/reports/today-arrivals', { token: TOKENS.manager });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [] });
});

test('disabled online feature returns empty active holds without touching online tables or views', async (t) => {
  const { baseUrl, pool } = await startServer(t);
  const response = await requestApi(baseUrl, '/api/v1/reports/active-holds', { token: TOKENS.reception });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items: [] });
  assert.equal(pool.calls.length, 0);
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

function createFakePool({
  todayArrivals = [
    { reservationId: 101, reservationCode: 'WEB-ARRIVAL-1', guestId: 10,
      guestFullName: 'Ada Akarsu', roomId: 1, roomNumber: '101',
      plannedArrivalDate: '2026-04-15', actualArrivalTime: null, status: 'Onaylandi', stayId: null },
    { reservationId: 102, reservationCode: 'WEB-ARRIVAL-2', guestId: 11,
      guestFullName: 'Bora Aydın', roomId: 2, roomNumber: '102',
      plannedArrivalDate: '2026-04-15', actualArrivalTime: '2026-04-15 14:35:00',
      status: 'GirisYapildi', stayId: 201 },
    { reservationId: null, reservationCode: null, guestId: 12,
      guestFullName: 'Ceren Çınar', roomId: 3, roomNumber: '103',
      plannedArrivalDate: null, actualArrivalTime: '2026-04-15 15:10:00',
      status: 'DevamEdiyor', stayId: 202 },
  ],
  dailyMovements = [
    {
      hareket: 'Giris',
      rezervasyon_id: 101,
      konaklama_id: null,
      misafir_id: 10,
      ad: 'Ada',
      soyad: 'Akarsu',
      oda_id: 1,
      oda_numarasi: '101',
      planlanan_tarih: new Date(2026, 3, 15),
    },
    {
      hareket: 'Cikis',
      rezervasyon_id: 102,
      konaklama_id: 201,
      misafir_id: 11,
      ad: 'Bora',
      soyad: 'Aydın',
      oda_id: 2,
      oda_numarasi: '102',
      planlanan_tarih: '2026-04-15',
    },
  ],
  overdueOrWalkIn = [
    {
      stayId: 202,
      reservationId: null,
      guestId: 12,
      firstName: 'Ceren',
      lastName: 'Çınar',
      roomId: 3,
      roomNumber: '103',
      actualCheckIn: new Date('2026-04-14T11:30:00.000Z'),
      plannedCheckOut: null,
      status: 'DevamEdiyor',
      category: 'WalkIn',
    },
    {
      stayId: 203,
      reservationId: 99,
      guestId: 13,
      firstName: 'Deniz',
      lastName: 'Demir',
      roomId: 4,
      roomNumber: '104',
      actualCheckIn: new Date('2026-04-10T12:00:00.000Z'),
      plannedCheckOut: '2026-04-13',
      status: 'DevamEdiyor',
      category: 'GecikmisCikis',
    },
  ],
  roomStatus = [
    {
      id: 1,
      roomNumber: '101',
      floor: 1,
      roomTypeId: 1,
      roomTypeName: 'Standart',
      status: 'Bos',
      lastCleanedAt: new Date('2026-04-14T09:00:00.000Z'),
    },
    {
      id: 2,
      roomNumber: '102',
      floor: 1,
      roomTypeId: 1,
      roomTypeName: 'Standart',
      status: 'Dolu',
      lastCleanedAt: new Date('2026-04-13T09:00:00.000Z'),
    },
    {
      id: 3,
      roomNumber: '103',
      floor: 1,
      roomTypeId: 2,
      roomTypeName: 'Deluxe',
      status: 'Temizlikte',
      lastCleanedAt: null,
    },
    {
      id: 4,
      roomNumber: '201',
      floor: 2,
      roomTypeId: 3,
      roomTypeName: 'Suit',
      status: 'Tadilatta',
      lastCleanedAt: null,
    },
    {
      id: 5,
      roomNumber: '202',
      floor: 2,
      roomTypeId: 3,
      roomTypeName: 'Suit',
      status: 'Arizali',
      lastCleanedAt: null,
    },
  ],
  auditLogs = [
    {
      id: 50,
      userId: 2,
      username: 'resepsiyon',
      action: 'INSERT',
      tableName: 'Odeme',
      recordId: 77,
      createdAt: new Date('2026-04-15T10:15:00.000Z'),
      ipAddress: null,
      details: JSON.stringify({ sonra: { odeme_id: 77, tutar: 3600 } }),
    },
    {
      id: 49,
      userId: null,
      username: null,
      action: 'UPDATE',
      tableName: 'Rezervasyon',
      recordId: 101,
      createdAt: new Date('2026-04-15T09:00:00.000Z'),
      ipAddress: null,
      details: JSON.stringify({ once: { durum: 'Onaylandi' }, sonra: { durum: 'Iptal' } }),
    },
  ],
  activeHolds = [
    {
      tutma_id: 'hold-uuid-1',
      oda_id: 1,
      oda_numarasi: '101',
      oda_tipi_id: 1,
      tip_adi: 'Standart',
      misafir_id: 10,
      ad: 'Ada',
      soyad: 'Akarsu',
      giris_tarihi: new Date(2026, 3, 20),
      cikis_tarihi: '2026-04-23',
      toplam_tutar: '7200.50',
      baslangic_zamani: new Date('2026-04-15T10:00:00.000Z'),
      bitis_zamani: new Date('2026-04-15T10:05:00.000Z'),
      son_gorulme_zamani: null,
      kalan_tekil_saniye: 210,
      odadaki_aktif_bakan_sayisi: 1,
      izin_verilen_bakan_kotasi: 1,
      kilit_durumu: 'Secildi_OdemeBekliyor',
    },
    {
      tutma_id: 'hold-uuid-2',
      oda_id: 4,
      oda_numarasi: '201',
      oda_tipi_id: 3,
      tip_adi: 'Suit',
      misafir_id: 14,
      ad: 'Ege',
      soyad: 'Yılmaz',
      giris_tarihi: '2026-04-21',
      cikis_tarihi: '2026-04-24',
      toplam_tutar: '15000.00',
      baslangic_zamani: new Date('2026-04-15T10:02:00.000Z'),
      bitis_zamani: new Date('2026-04-15T10:02:00.000Z'),
      son_gorulme_zamani: null,
      kalan_tekil_saniye: 0,
      odadaki_aktif_bakan_sayisi: 2,
      izin_verilen_bakan_kotasi: 1,
      kilit_durumu: 'Secildi_OdemeBekliyor',
    },
  ],
  monthlyHandler = null,
} = {}) {
  const calls = [];

  return {
    calls,
    async execute(sql, parameters = []) {
      calls.push({ sql, parameters });
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (/AS plannedArrivalDate/i.test(normalized)) {
        return [todayArrivals.map((row) => ({ ...row })), []];
      }
      if (/FROM vw_gunluk_giris_cikis/i.test(normalized)) {
        return [dailyMovements.map((row) => ({ ...row })), []];
      }

      if (/FROM Konaklama AS k/i.test(normalized)) {
        return [overdueOrWalkIn.map((row) => ({ ...row })), []];
      }

      if (/FROM vw_oda_durumu/i.test(normalized)) {
        return [roomStatus.map((row) => ({ ...row })), []];
      }

      if (/FROM RezervasyonTutma AS h/i.test(normalized)) {
        return [activeHolds.map((row) => ({ ...row })), []];
      }

      if (/^CALL sp_aylik_rapor\(\?, \?\)$/i.test(normalized)) {
        const [year, month] = parameters;
        if (monthlyHandler) {
          return monthlyHandler(year, month);
        }
        const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
        return [[[{
          ay_baslangici: monthStart,
          oda_sayisi: 20,
          kapasite_gece: 600,
          dolu_gece: 210,
          doluluk_yuzdesi: '35.00',
          gelir: '345600.50',
        }], { affectedRows: 0 }], []];
      }

      if (/FROM IslemLog AS l/i.test(normalized)) {
        let filtered = [...auditLogs];
        let paramIndex = 0;

        if (/l\.etkilenen_tablo = \?/i.test(normalized)) {
          const table = parameters[paramIndex++];
          filtered = filtered.filter((item) => item.tableName === table);
        }
        if (/l\.islem_turu = \?/i.test(normalized)) {
          const action = parameters[paramIndex++];
          filtered = filtered.filter((item) => item.action === action);
        }

        const limit = parameters[paramIndex++];
        const offset = parameters[paramIndex++];
        const sliced = filtered.slice(offset, offset + limit);
        return [sliced.map((row) => ({ ...row })), []];
      }

      throw new Error(`Unexpected SQL in test pool: ${normalized}`);
    },
  };
}

async function startServer(t, poolOptions) {
  const pool = createFakePool(poolOptions);
  const authService = createFakeAuthService();
  const reportModel = createReportModel(pool, { onlineBookingEnabled: poolOptions?.onlineBookingEnabled ?? false });
  const reportService = createReportService(reportModel);
  const reportController = createReportController(reportService);

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use('/api/v1/reports', createReportRoutes(reportController, authService));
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

function requestApi(baseUrl, path, { method = 'GET', token } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(`${baseUrl}${path}`, { method, headers });
}

async function expectError(response, status, code) {
  const body = await response.json();
  assert.equal(response.status, status);
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, 'string');
  assert.deepEqual(Object.keys(body), ['error']);
  return body;
}

test('GET /api/v1/reports/daily-movements returns checkIns, checkOuts, and overdueOrWalkIn for staff', async (t) => {
  const { baseUrl } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/daily-movements'),
    401,
    'UNAUTHORIZED',
  );

  const res = await requestApi(baseUrl, '/api/v1/reports/daily-movements', {
    token: TOKENS.reception,
  });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.checkIns.length, 1);
  assert.deepEqual(body.checkIns[0], {
    movement: 'Giris',
    reservationId: 101,
    stayId: null,
    guestId: 10,
    firstName: 'Ada',
    lastName: 'Akarsu',
    roomId: 1,
    roomNumber: '101',
    plannedDate: '2026-04-15',
  });

  assert.equal(body.checkOuts.length, 1);
  assert.equal(body.checkOuts[0].stayId, 201);
  assert.equal(body.checkOuts[0].roomNumber, '102');

  assert.equal(body.overdueOrWalkIn.length, 2);
  assert.equal(body.overdueOrWalkIn[0].category, 'WalkIn');
  assert.equal(body.overdueOrWalkIn[0].reservationId, null);
  assert.equal(body.overdueOrWalkIn[1].category, 'GecikmisCikis');
  assert.equal(body.overdueOrWalkIn[1].plannedCheckOut, '2026-04-13');
});

test('GET /api/v1/reports/room-status returns summary counts and sorted room items for staff', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/room-status'),
    401,
    'UNAUTHORIZED',
  );

  const res = await requestApi(baseUrl, '/api/v1/reports/room-status', {
    token: TOKENS.reception,
  });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.deepEqual(body.summary, {
    total: 5,
    Bos: 1,
    Dolu: 1,
    Temizlikte: 1,
    Tadilatta: 1,
    Arizali: 1,
  });
  assert.equal(body.items.length, 5);
  assert.equal(body.items[0].roomNumber, '101');
  assert.equal(body.items[0].lastCleanedAt, '2026-04-14T09:00:00.000Z');
  assert.match(pool.calls[0].sql, /FROM vw_oda_durumu\s+ORDER BY oda_numarasi ASC/i);
});

test('GET /api/v1/reports/active-holds enforces staff roles and returns mapped active holds', async (t) => {
  const { baseUrl, pool } = await startServer(t, { onlineBookingEnabled: true });

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/active-holds'),
    401,
    'UNAUTHORIZED',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/active-holds', { token: TOKENS.guest }),
    403,
    'FORBIDDEN',
  );

  const receptionRes = await requestApi(baseUrl, '/api/v1/reports/active-holds', {
    token: TOKENS.reception,
  });
  assert.equal(receptionRes.status, 200);
  const receptionBody = await receptionRes.json();

  assert.equal(receptionBody.items.length, 2);
  assert.deepEqual(receptionBody.items[0], {
    holdId: 'hold-uuid-1',
    roomId: 1,
    roomNumber: '101',
    roomTypeId: 1,
    roomTypeName: 'Standart',
    guestId: 10,
    firstName: 'Ada',
    lastName: 'Akarsu',
    checkIn: '2026-04-20',
    checkOut: '2026-04-23',
    totalPrice: 7200.5,
    startedAt: '2026-04-15T10:00:00.000Z',
    expiresAt: '2026-04-15T10:05:00.000Z',
    lastSeenAt: null,
    remainingExclusiveSeconds: 210,
    activeViewers: 1,
    allowedViewers: 1,
    lockStatus: 'Secildi_OdemeBekliyor',
  });
  assert.equal(receptionBody.items[1].lockStatus, 'Secildi_OdemeBekliyor');
  assert.equal(receptionBody.items[1].activeViewers, 2);
  assert.equal(receptionBody.items[1].allowedViewers, 1);
  assert.match(
    pool.calls[0].sql,
    /h\.bitis_zamani > UTC_TIMESTAMP\(6\)/i,
  );
  assert.match(pool.calls[0].sql, /other\.giris_tarihi < h\.cikis_tarihi/);
  assert.match(pool.calls[0].sql, /other\.cikis_tarihi > h\.giris_tarihi/);
  assert.doesNotMatch(pool.calls[0].sql, /vw_secili_odeme_bekleyen_odalar|h\.son_gorulme_zamani/);

  const managerRes = await requestApi(baseUrl, '/api/v1/reports/active-holds', {
    token: TOKENS.manager,
  });
  assert.equal(managerRes.status, 200);
  const managerBody = await managerRes.json();
  assert.equal(managerBody.items.length, 2);
});

test('GET /api/v1/reports/monthly enforces Yonetici role, validates params, and calls sp_aylik_rapor', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/monthly'),
    401,
    'UNAUTHORIZED',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/monthly', { token: TOKENS.reception }),
    403,
    'FORBIDDEN',
  );

  const explicit = await requestApi(baseUrl, '/api/v1/reports/monthly?year=2026&month=4', {
    token: TOKENS.manager,
  });
  assert.equal(explicit.status, 200);
  const explicitBody = await explicit.json();
  assert.deepEqual(explicitBody, {
    report: {
      monthStart: '2026-04-01',
      roomCount: 20,
      capacityNights: 600,
      occupiedNights: 210,
      occupancyRate: 35,
      revenue: 345600.5,
    },
  });
  assert.deepEqual(pool.calls[0].parameters, [2026, 4]);

  const defaulted = await requestApi(baseUrl, '/api/v1/reports/monthly', {
    token: TOKENS.manager,
  });
  assert.equal(defaulted.status, 200);
  const now = new Date();
  assert.deepEqual(pool.calls[1].parameters, [now.getFullYear(), now.getMonth() + 1]);

  for (const query of ['year=1999&month=5', 'year=2101&month=5', 'year=abc', 'month=0', 'month=13', 'month=1.5']) {
    await expectError(
      await requestApi(baseUrl, `/api/v1/reports/monthly?${query}`, { token: TOKENS.manager }),
      400,
      'VALIDATION_ERROR',
    );
  }
});

test('GET /api/v1/reports/monthly maps SQLSTATE 45000 errors to 400 VALIDATION_ERROR', async (t) => {
  const { baseUrl } = await startServer(t, {
    monthlyHandler() {
      const error = new Error('Geçerli yıl ve ay girilmeli.');
      error.sqlState = '45000';
      error.errno = 1644;
      throw error;
    },
  });

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/monthly?year=2026&month=4', {
      token: TOKENS.manager,
    }),
    400,
    'VALIDATION_ERROR',
  );
});

test('GET /api/v1/reports/audit-logs enforces Yonetici role, supports filters, and validates query params', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/audit-logs'),
    401,
    'UNAUTHORIZED',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/reports/audit-logs', { token: TOKENS.reception }),
    403,
    'FORBIDDEN',
  );

  const all = await requestApi(baseUrl, '/api/v1/reports/audit-logs', {
    token: TOKENS.manager,
  });
  assert.equal(all.status, 200);
  const allBody = await all.json();
  assert.equal(allBody.items.length, 2);
  assert.equal(allBody.items[0].username, 'resepsiyon');
  assert.deepEqual(allBody.items[0].details, { sonra: { odeme_id: 77, tutar: 3600 } });
  assert.deepEqual(pool.calls[0].parameters, [50, 0]);
  assert.match(pool.calls[0].sql, /ORDER BY l\.islem_zamani DESC, l\.log_id DESC/i);

  const filtered = await requestApi(
    baseUrl,
    '/api/v1/reports/audit-logs?table=Rezervasyon&action=UPDATE&limit=10&offset=0',
    { token: TOKENS.manager },
  );
  assert.equal(filtered.status, 200);
  const filteredBody = await filtered.json();
  assert.equal(filteredBody.items.length, 1);
  assert.equal(filteredBody.items[0].tableName, 'Rezervasyon');
  assert.equal(filteredBody.items[0].action, 'UPDATE');
  assert.deepEqual(pool.calls[1].parameters, ['Rezervasyon', 'UPDATE', 10, 0]);

  for (const query of [
    'action=DROP',
    'limit=0',
    'limit=101',
    'limit=abc',
    'offset=-1',
    'offset=xyz',
    `table=${'a'.repeat(51)}`,
  ]) {
    await expectError(
      await requestApi(baseUrl, `/api/v1/reports/audit-logs?${query}`, { token: TOKENS.manager }),
      400,
      'VALIDATION_ERROR',
    );
  }
});

test('public panel assets are vanilla, CSP-safe, and follow DESIGN.md tokens', async () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const [html, css, js] = await Promise.all([
    readFile(path.join(publicDir, 'index.html'), 'utf8'),
    readFile(path.join(publicDir, 'styles.css'), 'utf8'),
    readFile(path.join(publicDir, 'app.js'), 'utf8'),
  ]);

  assert.doesNotMatch(html, /\bonclick=/i);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i);
  assert.doesNotMatch(html, /https?:\/\//i);
  assert.match(html, /href="\/panel\/styles\.css"/);
  assert.match(html, /type="module" src="\/panel\/app\.js"/);

  for (const token of ['#F6F4EF', '#FFFFFF', '#232C28', '#506158', '#24574D', '#136E61', '#75877D']) {
    assert.ok(css.includes(token), `Missing DESIGN.md color token ${token}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums/);
  assert.match(js, /Intl\.NumberFormat\('tr-TR'/);
  assert.match(js, /\/reports\/daily-movements/);
  assert.match(js, /\/reports\/room-status/);
  assert.match(js, /\/reports\/monthly/);
  assert.match(js, /\/reports\/audit-logs/);
});
