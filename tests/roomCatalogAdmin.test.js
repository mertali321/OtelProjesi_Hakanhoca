import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createExtraServiceRepository } from '../src/repositories/extraServiceRepository.js';
import { createExtraServiceService } from '../src/services/extraServiceService.js';
import { createExtraServiceController } from '../src/controllers/extraServiceController.js';
import { createExtraServiceRoutes } from '../src/routes/extraServiceRoutes.js';
import { createRoomTypeRepository } from '../src/repositories/roomTypeRepository.js';
import { createIncludedServiceRepository } from '../src/repositories/includedServiceRepository.js';
import { createRoomTypeService } from '../src/services/roomTypeService.js';
import { createRoomTypeController } from '../src/controllers/roomTypeController.js';
import { createRoomTypeRoutes } from '../src/routes/roomTypeRoutes.js';
import { createSeasonPriceRepository } from '../src/repositories/seasonPriceRepository.js';
import { createSeasonPriceService } from '../src/services/seasonPriceService.js';
import { createSeasonPriceController } from '../src/controllers/seasonPriceController.js';
import { createSeasonPriceRoutes } from '../src/routes/seasonPriceRoutes.js';
import { errorHandler, notFound } from '../src/middlewares/errorHandler.js';

const TOKENS = {
  Yonetici: 'yonetici-token',
  Resepsiyon: 'resepsiyon-token',
};

function createMockAuthService() {
  return {
    async authenticate(token) {
      if (token === TOKENS.Yonetici) {
        return { id: 1, username: 'yonetici', role: 'Yonetici' };
      }
      if (token === TOKENS.Resepsiyon) {
        return { id: 2, username: 'resepsiyon', role: 'Resepsiyon' };
      }
      const error = new Error('Geçerli bir oturum gereklidir.');
      error.code = 'UNAUTHORIZED';
      throw error;
    },
  };
}

function createCatalogMockPool({ referencedServiceIds = new Set() } = {}) {
  const roomTypes = [
    { id: 1, name: 'Standart', capacity: 2, bedCount: 1, description: null, squareMeters: 24, defaultPrice: '1800.00' },
    { id: 2, name: 'Deluxe', capacity: 3, bedCount: 2, description: 'Deniz manzaralı', squareMeters: 38, defaultPrice: '3250.00' },
  ];

  const extraServices = [
    { id: 1, name: 'Havalimanı Transfer', category: 'Ulaşım', unitPrice: '750.00', vatRate: 20, description: 'Tek yön VIP transfer' },
    { id: 2, name: 'Spa Paketi', category: 'Sağlık', unitPrice: '1200.00', vatRate: 10, description: null },
  ];
  let nextExtraServiceId = 3;

  const includedLinks = [
    { roomTypeId: 2, serviceId: 2 },
  ];

  const seasonPrices = [
    {
      id: 1,
      roomTypeId: 1,
      seasonName: 'Yaz Sezonu',
      startDate: '2026-06-01',
      endDate: '2026-08-31',
      nightlyPrice: '2400.00',
      currency: 'TRY',
    },
  ];
  let nextSeasonPriceId = 2;

  const txStats = {
    begins: 0,
    commits: 0,
    rollbacks: 0,
    releases: 0,
  };

  function runSql(sql, parameters = []) {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    // --- EkHizmet ---
    if (/^SELECT .+ FROM EkHizmet ORDER BY hizmet_id ASC$/i.test(normalized)) {
      const sorted = [...extraServices].sort((a, b) => a.id - b.id).map((r) => ({ ...r }));
      return [sorted, []];
    }

    if (/^SELECT .+ FROM EkHizmet WHERE hizmet_id = \? LIMIT 1$/i.test(normalized)) {
      const match = extraServices.find((r) => r.id === Number(parameters[0]));
      return [match ? [{ ...match }] : [], []];
    }

    if (/^SELECT hizmet_id FROM EkHizmet WHERE hizmet_id IN/i.test(normalized)) {
      const idSet = new Set(parameters.map(Number));
      const matched = extraServices.filter((r) => idSet.has(r.id)).map((r) => ({ hizmet_id: r.id }));
      return [matched, []];
    }

    if (/^INSERT INTO EkHizmet/i.test(normalized)) {
      const [name, category, unitPrice, vatRate, description] = parameters;
      const created = {
        id: nextExtraServiceId++,
        name,
        category,
        unitPrice: Number(unitPrice).toFixed(2),
        vatRate,
        description,
      };
      extraServices.push(created);
      return [{ insertId: created.id, affectedRows: 1 }, []];
    }

    if (/^UPDATE EkHizmet SET /i.test(normalized)) {
      const id = Number(parameters[parameters.length - 1]);
      const target = extraServices.find((r) => r.id === id);
      if (!target) {
        return [{ affectedRows: 0 }, []];
      }
      const setPart = normalized.match(/^UPDATE EkHizmet SET (.+) WHERE hizmet_id = \?$/i)[1];
      const colMap = {
        hizmet_adi: 'name',
        kategori: 'category',
        birim_fiyat: 'unitPrice',
        kdv_orani: 'vatRate',
        aciklama: 'description',
      };
      const assignments = setPart.split(',').map((s) => s.trim());
      assignments.forEach((assignment, idx) => {
        const col = assignment.split('=')[0].trim();
        const prop = colMap[col];
        target[prop] = prop === 'unitPrice' ? Number(parameters[idx]).toFixed(2) : parameters[idx];
      });
      return [{ affectedRows: 1 }, []];
    }

    if (/^DELETE FROM EkHizmet WHERE hizmet_id = \?$/i.test(normalized)) {
      const id = Number(parameters[0]);
      const idx = extraServices.findIndex((r) => r.id === id);
      if (idx === -1) {
        return [{ affectedRows: 0 }, []];
      }
      if (referencedServiceIds.has(id)) {
        const err = new Error('Cannot delete or update a parent row');
        err.code = 'ER_ROW_IS_REFERENCED_2';
        err.errno = 1451;
        throw err;
      }
      extraServices.splice(idx, 1);
      return [{ affectedRows: 1 }, []];
    }

    // --- OdaTipi existence / lock ---
    if (/^SELECT oda_tipi_id FROM OdaTipi WHERE oda_tipi_id = \?/i.test(normalized)) {
      const match = roomTypes.find((rt) => rt.id === Number(parameters[0]));
      return [match ? [{ oda_tipi_id: match.id }] : [], []];
    }

    // --- OdaTipiUcretsizHizmet ---
    if (/FROM OdaTipiUcretsizHizmet AS otuh JOIN EkHizmet AS eh/i.test(normalized)) {
      const roomTypeId = Number(parameters[0]);
      const items = includedLinks
        .filter((link) => link.roomTypeId === roomTypeId)
        .map((link) => extraServices.find((s) => s.id === link.serviceId))
        .filter(Boolean)
        .sort((a, b) => a.id - b.id)
        .map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          unitPrice: s.unitPrice,
          description: s.description,
        }));
      return [items, []];
    }

    if (/^DELETE FROM OdaTipiUcretsizHizmet WHERE oda_tipi_id = \?$/i.test(normalized)) {
      const roomTypeId = Number(parameters[0]);
      for (let i = includedLinks.length - 1; i >= 0; i -= 1) {
        if (includedLinks[i].roomTypeId === roomTypeId) {
          includedLinks.splice(i, 1);
        }
      }
      return [{ affectedRows: 1 }, []];
    }

    if (/^INSERT INTO OdaTipiUcretsizHizmet/i.test(normalized)) {
      const [roomTypeId, serviceId] = parameters.map(Number);
      includedLinks.push({ roomTypeId, serviceId });
      return [{ affectedRows: 1 }, []];
    }

    // --- SezonFiyati ---
    if (/FROM SezonFiyati AS s JOIN OdaTipi AS ot/i.test(normalized)) {
      const today = new Date().toISOString().slice(0, 10);
      let result = seasonPrices.map((sp) => {
        const rt = roomTypes.find((r) => r.id === sp.roomTypeId);
        return {
          ...sp,
          roomTypeName: rt ? rt.name : 'Bilinmeyen',
          isActiveToday: today >= sp.startDate && today <= sp.endDate ? 1 : 0,
        };
      });

      if (/WHERE s\.sezon_fiyati_id = \? LIMIT 1$/i.test(normalized)) {
        const match = result.find((sp) => sp.id === Number(parameters[0]));
        return [match ? [match] : [], []];
      }

      if (/WHERE s\.oda_tipi_id = \?/i.test(normalized)) {
        result = result.filter((sp) => sp.roomTypeId === Number(parameters[0]));
      }

      result.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id);
      return [result, []];
    }

    if (/FROM SezonFiyati WHERE sezon_fiyati_id = \? FOR UPDATE$/i.test(normalized)) {
      const match = seasonPrices.find((sp) => sp.id === Number(parameters[0]));
      return [match ? [{ ...match }] : [], []];
    }

    if (/SELECT sezon_fiyati_id FROM SezonFiyati WHERE oda_tipi_id = \? AND para_birimi = \?/i.test(normalized)) {
      let idx = 0;
      const roomTypeId = Number(parameters[idx++]);
      const currency = parameters[idx++];
      const excludeId = /sezon_fiyati_id <> \?/i.test(normalized) ? Number(parameters[idx++]) : null;
      const endDate = parameters[idx++];
      const startDate = parameters[idx++];

      const conflict = seasonPrices.find(
        (sp) =>
          sp.roomTypeId === roomTypeId &&
          sp.currency === currency &&
          (excludeId === null || sp.id !== excludeId) &&
          sp.startDate <= endDate &&
          sp.endDate >= startDate,
      );
      return [conflict ? [{ sezon_fiyati_id: conflict.id }] : [], []];
    }

    if (/^INSERT INTO SezonFiyati/i.test(normalized)) {
      const [roomTypeId, seasonName, startDate, endDate, nightlyPrice, currency] = parameters;
      const created = {
        id: nextSeasonPriceId++,
        roomTypeId: Number(roomTypeId),
        seasonName,
        startDate,
        endDate,
        nightlyPrice: Number(nightlyPrice).toFixed(2),
        currency,
      };
      seasonPrices.push(created);
      return [{ insertId: created.id, affectedRows: 1 }, []];
    }

    if (/^UPDATE SezonFiyati SET /i.test(normalized)) {
      const id = Number(parameters[parameters.length - 1]);
      const target = seasonPrices.find((sp) => sp.id === id);
      if (!target) {
        return [{ affectedRows: 0 }, []];
      }
      const setPart = normalized.match(/^UPDATE SezonFiyati SET (.+) WHERE sezon_fiyati_id = \?$/i)[1];
      const colMap = {
        oda_tipi_id: 'roomTypeId',
        sezon_adi: 'seasonName',
        baslangic_tarihi: 'startDate',
        bitis_tarihi: 'endDate',
        gecelik_fiyat: 'nightlyPrice',
        para_birimi: 'currency',
      };
      const assignments = setPart.split(',').map((s) => s.trim());
      assignments.forEach((assignment, idx) => {
        const col = assignment.split('=')[0].trim();
        const prop = colMap[col];
        target[prop] =
          prop === 'nightlyPrice'
            ? Number(parameters[idx]).toFixed(2)
            : prop === 'roomTypeId'
              ? Number(parameters[idx])
              : parameters[idx];
      });
      return [{ affectedRows: 1 }, []];
    }

    if (/^DELETE FROM SezonFiyati WHERE sezon_fiyati_id = \?$/i.test(normalized)) {
      const id = Number(parameters[0]);
      const idx = seasonPrices.findIndex((sp) => sp.id === id);
      if (idx === -1) {
        return [{ affectedRows: 0 }, []];
      }
      seasonPrices.splice(idx, 1);
      return [{ affectedRows: 1 }, []];
    }

    throw new Error(`Unhandled SQL in mock pool: ${normalized}`);
  }

  return {
    txStats,
    includedLinks,
    async execute(sql, parameters = []) {
      return runSql(sql, parameters);
    },
    async getConnection() {
      return {
        async beginTransaction() {
          txStats.begins += 1;
        },
        async commit() {
          txStats.commits += 1;
        },
        async rollback() {
          txStats.rollbacks += 1;
        },
        release() {
          txStats.releases += 1;
        },
        async execute(sql, parameters = []) {
          return runSql(sql, parameters);
        },
      };
    },
  };
}

async function createTestServer(poolOptions = {}) {
  const pool = createCatalogMockPool(poolOptions);
  const authService = createMockAuthService();

  const app = express();
  app.use(express.json());

  const roomTypeModel = createRoomTypeRepository(pool);
  const includedServiceModel = createIncludedServiceRepository(pool);
  const roomTypeService = createRoomTypeService(roomTypeModel, includedServiceModel);
  app.use('/api/v1/room-types', createRoomTypeRoutes(createRoomTypeController(roomTypeService), authService));

  const extraServiceModel = createExtraServiceRepository(pool);
  const extraServiceService = createExtraServiceService(extraServiceModel);
  app.use('/api/v1/extra-services', createExtraServiceRoutes(createExtraServiceController(extraServiceService), authService));

  const seasonPriceModel = createSeasonPriceRepository(pool);
  const seasonPriceService = createSeasonPriceService(seasonPriceModel);
  app.use('/api/v1/season-prices', createSeasonPriceRoutes(createSeasonPriceController(seasonPriceService), authService));

  app.use(notFound);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();

  return {
    pool,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      server.close();
      await once(server, 'close');
    },
  };
}

async function requestJson(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
  };
}

test('EkHizmet CRUD enforces auth, roles, validation, 404, and 409 FK conflict', async () => {
  const srv = await createTestServer({ referencedServiceIds: new Set([1]) });
  try {
    // 401 without token
    const unauth = await requestJson(srv.baseUrl, '/api/v1/extra-services');
    assert.equal(unauth.status, 401);

    // 200 list for Resepsiyon
    const listRes = await requestJson(srv.baseUrl, '/api/v1/extra-services', { token: TOKENS.Resepsiyon });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.items.length, 2);
    assert.deepEqual(listRes.body.items[0], {
      id: 1,
      name: 'Havalimanı Transfer',
      category: 'Ulaşım',
      unitPrice: 750,
      vatRate: 20,
      description: 'Tek yön VIP transfer',
    });

    // 403 create for Resepsiyon
    const forbiddenCreate = await requestJson(srv.baseUrl, '/api/v1/extra-services', {
      method: 'POST',
      token: TOKENS.Resepsiyon,
      body: { name: 'Kahvaltı', unitPrice: 250 },
    });
    assert.equal(forbiddenCreate.status, 403);

    // 400 validation errors
    const badPrice = await requestJson(srv.baseUrl, '/api/v1/extra-services', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: { name: 'Kahvaltı', unitPrice: -10 },
    });
    assert.equal(badPrice.status, 400);

    const badVat = await requestJson(srv.baseUrl, '/api/v1/extra-services', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: { name: 'Kahvaltı', unitPrice: 250, vatRate: 120 },
    });
    assert.equal(badVat.status, 400);

    // 201 create with defaults
    const created = await requestJson(srv.baseUrl, '/api/v1/extra-services', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: { name: '  Geç Çıkış  ', unitPrice: 400.5 },
    });
    assert.equal(created.status, 201);
    assert.deepEqual(created.body.service, {
      id: 3,
      name: 'Geç Çıkış',
      category: null,
      unitPrice: 400.5,
      vatRate: 20,
      description: null,
    });

    // 200 update partial & 404 missing
    const updated = await requestJson(srv.baseUrl, '/api/v1/extra-services/3', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { unitPrice: 450, vatRate: 10 },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.service.unitPrice, 450);
    assert.equal(updated.body.service.vatRate, 10);

    const missingPatch = await requestJson(srv.baseUrl, '/api/v1/extra-services/999', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { name: 'Yok' },
    });
    assert.equal(missingPatch.status, 404);

    // 409 FK conflict on delete
    const conflictDelete = await requestJson(srv.baseUrl, '/api/v1/extra-services/1', {
      method: 'DELETE',
      token: TOKENS.Yonetici,
    });
    assert.equal(conflictDelete.status, 409);
    assert.equal(conflictDelete.body.error.code, 'CONFLICT');
    assert.equal(
      conflictDelete.body.error.message,
      'Bu ek hizmet geçmiş konaklama veya rezervasyon kayıtlarında kullanıldığı için silinemez.',
    );

    // 204 delete unreferenced & 404 missing
    const deleted = await requestJson(srv.baseUrl, '/api/v1/extra-services/3', {
      method: 'DELETE',
      token: TOKENS.Yonetici,
    });
    assert.equal(deleted.status, 204);

    const missingDelete = await requestJson(srv.baseUrl, '/api/v1/extra-services/3', {
      method: 'DELETE',
      token: TOKENS.Yonetici,
    });
    assert.equal(missingDelete.status, 404);
  } finally {
    await srv.close();
  }
});

test('OdaTipi included-services supports GET/PUT, deduplication, empty clear, and transaction rollback', async () => {
  const srv = await createTestServer();
  try {
    // GET for Resepsiyon
    const getRes = await requestJson(srv.baseUrl, '/api/v1/room-types/2/included-services', {
      token: TOKENS.Resepsiyon,
    });
    assert.equal(getRes.status, 200);
    assert.deepEqual(getRes.body.serviceIds, [2]);
    assert.equal(getRes.body.items.length, 1);

    // GET 404 for unknown room type
    const missingGet = await requestJson(srv.baseUrl, '/api/v1/room-types/999/included-services', {
      token: TOKENS.Resepsiyon,
    });
    assert.equal(missingGet.status, 404);

    // PUT 403 for Resepsiyon
    const forbiddenPut = await requestJson(srv.baseUrl, '/api/v1/room-types/2/included-services', {
      method: 'PUT',
      token: TOKENS.Resepsiyon,
      body: { serviceIds: [1] },
    });
    assert.equal(forbiddenPut.status, 403);

    // PUT 400 invalid serviceIds
    const badBody = await requestJson(srv.baseUrl, '/api/v1/room-types/2/included-services', {
      method: 'PUT',
      token: TOKENS.Yonetici,
      body: { serviceIds: ['1'] },
    });
    assert.equal(badBody.status, 400);

    // PUT 404 missing serviceId -> must rollback and preserve [2]
    const rollbacksBefore = srv.pool.txStats.rollbacks;
    const missingServicePut = await requestJson(srv.baseUrl, '/api/v1/room-types/2/included-services', {
      method: 'PUT',
      token: TOKENS.Yonetici,
      body: { serviceIds: [1, 999] },
    });
    assert.equal(missingServicePut.status, 404);
    assert.equal(srv.pool.txStats.rollbacks, rollbacksBefore + 1);
    assert.deepEqual(srv.pool.includedLinks, [{ roomTypeId: 2, serviceId: 2 }]);

    // PUT 404 missing roomType -> must rollback
    const missingRoomTypePut = await requestJson(srv.baseUrl, '/api/v1/room-types/999/included-services', {
      method: 'PUT',
      token: TOKENS.Yonetici,
      body: { serviceIds: [1] },
    });
    assert.equal(missingRoomTypePut.status, 404);
    assert.equal(srv.pool.txStats.rollbacks, rollbacksBefore + 2);

    // PUT deduplicates [2, 1, 2] -> [1, 2]
    const replaced = await requestJson(srv.baseUrl, '/api/v1/room-types/2/included-services', {
      method: 'PUT',
      token: TOKENS.Yonetici,
      body: { serviceIds: [2, 1, 2] },
    });
    assert.equal(replaced.status, 200);
    assert.equal(replaced.body.roomTypeId, 2);
    assert.deepEqual(replaced.body.serviceIds, [1, 2]);
    assert.equal(replaced.body.items.length, 2);

    // PUT [] clears all
    const cleared = await requestJson(srv.baseUrl, '/api/v1/room-types/2/included-services', {
      method: 'PUT',
      token: TOKENS.Yonetici,
      body: { serviceIds: [] },
    });
    assert.equal(cleared.status, 200);
    assert.deepEqual(cleared.body, { roomTypeId: 2, serviceIds: [], items: [] });
  } finally {
    await srv.close();
  }
});

test('SezonFiyati CRUD enforces auth, validation, date overlap 409, 404, and rollback', async () => {
  const srv = await createTestServer();
  try {
    // 401 without token
    const unauth = await requestJson(srv.baseUrl, '/api/v1/season-prices');
    assert.equal(unauth.status, 401);

    // 200 list & roomTypeId filter
    const listAll = await requestJson(srv.baseUrl, '/api/v1/season-prices', { token: TOKENS.Resepsiyon });
    assert.equal(listAll.status, 200);
    assert.equal(listAll.body.items.length, 1);
    assert.equal(typeof listAll.body.items[0].isActiveToday, 'boolean');

    const listFiltered = await requestJson(srv.baseUrl, '/api/v1/season-prices?roomTypeId=2', {
      token: TOKENS.Resepsiyon,
    });
    assert.equal(listFiltered.status, 200);
    assert.equal(listFiltered.body.items.length, 0);

    const badQuery = await requestJson(srv.baseUrl, '/api/v1/season-prices?roomTypeId=abc', {
      token: TOKENS.Resepsiyon,
    });
    assert.equal(badQuery.status, 400);

    // 403 create for Resepsiyon
    const forbiddenCreate = await requestJson(srv.baseUrl, '/api/v1/season-prices', {
      method: 'POST',
      token: TOKENS.Resepsiyon,
      body: {
        roomTypeId: 1,
        seasonName: 'Kış',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        nightlyPrice: 1900,
      },
    });
    assert.equal(forbiddenCreate.status, 403);

    // 400 reversed dates
    const badRange = await requestJson(srv.baseUrl, '/api/v1/season-prices', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: {
        roomTypeId: 1,
        seasonName: 'Ters',
        startDate: '2026-12-10',
        endDate: '2026-12-01',
        nightlyPrice: 1900,
      },
    });
    assert.equal(badRange.status, 400);

    // 400 non-TRY currency
    const badCurrency = await requestJson(srv.baseUrl, '/api/v1/season-prices', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: {
        roomTypeId: 1,
        seasonName: 'Döviz Sezon',
        startDate: '2026-11-01',
        endDate: '2026-11-10',
        nightlyPrice: 100,
        currency: 'EUR',
      },
    });
    assert.equal(badCurrency.status, 400);

    // 409 overlapping date range for roomTypeId=1, currency=TRY
    const rollbacksBefore = srv.pool.txStats.rollbacks;
    const overlapCreate = await requestJson(srv.baseUrl, '/api/v1/season-prices', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: {
        roomTypeId: 1,
        seasonName: 'Ağustos Özel',
        startDate: '2026-08-15',
        endDate: '2026-09-15',
        nightlyPrice: 2800,
      },
    });
    assert.equal(overlapCreate.status, 409);
    assert.equal(overlapCreate.body.error.code, 'CONFLICT');
    assert.equal(
      overlapCreate.body.error.message,
      'Bu oda tipi için seçilen tarih aralığı mevcut bir sezon fiyatıyla çakışıyor.',
    );
    assert.equal(srv.pool.txStats.rollbacks, rollbacksBefore + 1);

    // 404 missing roomTypeId
    const missingRoomType = await requestJson(srv.baseUrl, '/api/v1/season-prices', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: {
        roomTypeId: 999,
        seasonName: 'Yok',
        startDate: '2026-10-01',
        endDate: '2026-10-10',
        nightlyPrice: 2100,
      },
    });
    assert.equal(missingRoomType.status, 404);
    assert.equal(srv.pool.txStats.rollbacks, rollbacksBefore + 2);

    // 201 valid create (including single-day startDate === endDate)
    const created = await requestJson(srv.baseUrl, '/api/v1/season-prices', {
      method: 'POST',
      token: TOKENS.Yonetici,
      body: {
        roomTypeId: 1,
        seasonName: 'Yılbaşı Gecesi',
        startDate: '2026-12-31',
        endDate: '2026-12-31',
        nightlyPrice: 3500,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.seasonPrice.currency, 'TRY');
    assert.equal(created.body.seasonPrice.roomTypeName, 'Standart');

    // PATCH 400 if partial startDate > existing endDate
    const badPatchDate = await requestJson(srv.baseUrl, '/api/v1/season-prices/2', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { startDate: '2027-01-05' },
    });
    assert.equal(badPatchDate.status, 400);

    // PATCH 409 if overlapping with id=1
    const overlapPatch = await requestJson(srv.baseUrl, '/api/v1/season-prices/2', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { startDate: '2026-08-01', endDate: '2026-09-01' },
    });
    assert.equal(overlapPatch.status, 409);

    // PATCH 200 valid update
    const updated = await requestJson(srv.baseUrl, '/api/v1/season-prices/2', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { nightlyPrice: 3900 },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.seasonPrice.nightlyPrice, 3900);

    // PATCH 404 missing
    const missingPatch = await requestJson(srv.baseUrl, '/api/v1/season-prices/999', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { nightlyPrice: 2000 },
    });
    assert.equal(missingPatch.status, 404);

    // DELETE 204 & 404
    const deleted = await requestJson(srv.baseUrl, '/api/v1/season-prices/2', {
      method: 'DELETE',
      token: TOKENS.Yonetici,
    });
    assert.equal(deleted.status, 204);

    const missingDelete = await requestJson(srv.baseUrl, '/api/v1/season-prices/2', {
      method: 'DELETE',
      token: TOKENS.Yonetici,
    });
    assert.equal(missingDelete.status, 404);
  } finally {
    await srv.close();
  }
});
