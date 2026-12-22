import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createRoomTypeRepository } from '../src/repositories/roomTypeRepository.js';
import { createRoomTypeService } from '../src/services/roomTypeService.js';
import { createRoomTypeController } from '../src/controllers/roomTypeController.js';
import { createRoomTypeRoutes } from '../src/routes/roomTypeRoutes.js';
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

function seedRows() {
  return [
    {
      id: 2,
      name: 'Deluxe',
      capacity: 3,
      bedCount: 2,
      description: 'Deniz manzaralı geniş oda',
      squareMeters: 38,
      defaultPrice: '3250.50',
    },
    {
      id: 1,
      name: 'Standart',
      capacity: 2,
      bedCount: 1,
      description: null,
      squareMeters: 24,
      defaultPrice: '1800.00',
    },
  ];
}

function createMockPool({ initialRows = seedRows(), referencedIds = new Set(), failWith = null } = {}) {
  const rows = initialRows.map((row) => ({ ...row }));
  let nextId = rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  const calls = [];

  const columnToProp = {
    tip_adi: 'name',
    kapasite: 'capacity',
    yatak_sayisi: 'bedCount',
    aciklama: 'description',
    metrekare: 'squareMeters',
    varsayilan_fiyat: 'defaultPrice',
  };

  return {
    calls,
    async execute(sql, parameters = []) {
      calls.push({ sql, parameters });
      if (failWith) {
        throw failWith;
      }

      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (/^SELECT .+ FROM OdaTipi ORDER BY oda_tipi_id ASC$/i.test(normalized)) {
        const sorted = [...rows].sort((a, b) => a.id - b.id).map((row) => ({ ...row }));
        return [sorted, []];
      }

      if (/^SELECT .+ FROM OdaTipi WHERE oda_tipi_id = \? LIMIT 1$/i.test(normalized)) {
        const match = rows.find((row) => row.id === parameters[0]);
        return [match ? [{ ...match }] : [], []];
      }

      if (/^INSERT INTO OdaTipi/i.test(normalized)) {
        const [name, capacity, bedCount, description, squareMeters, defaultPrice] = parameters;
        const created = {
          id: nextId,
          name,
          capacity,
          bedCount,
          description,
          squareMeters,
          defaultPrice: Number(defaultPrice).toFixed(2),
        };
        nextId += 1;
        rows.push(created);
        return [{ insertId: created.id, affectedRows: 1 }, []];
      }

      if (/^UPDATE OdaTipi SET (.+) WHERE oda_tipi_id = \?$/i.test(normalized)) {
        const setPart = normalized.match(/^UPDATE OdaTipi SET (.+) WHERE oda_tipi_id = \?$/i)[1];
        const id = parameters[parameters.length - 1];
        const target = rows.find((row) => row.id === id);
        if (!target) {
          return [{ affectedRows: 0 }, []];
        }

        const assignments = setPart.split(',').map((part) => part.trim());
        assignments.forEach((assignment, index) => {
          const column = assignment.split('=')[0].trim();
          const prop = columnToProp[column];
          if (!prop) {
            throw new Error(`Unexpected column in UPDATE: ${column}`);
          }
          const value = parameters[index];
          target[prop] = prop === 'defaultPrice' ? Number(value).toFixed(2) : value;
        });

        return [{ affectedRows: 1 }, []];
      }

      if (/^DELETE FROM OdaTipi WHERE oda_tipi_id = \?$/i.test(normalized)) {
        const id = parameters[0];
        if (referencedIds.has(id)) {
          const error = new Error('Cannot delete or update a parent row: a foreign key constraint fails');
          error.code = 'ER_ROW_IS_REFERENCED_2';
          error.errno = 1451;
          throw error;
        }
        const index = rows.findIndex((row) => row.id === id);
        if (index === -1) {
          return [{ affectedRows: 0 }, []];
        }
        rows.splice(index, 1);
        return [{ affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected SQL in mock pool: ${normalized}`);
    },
  };
}

async function startServer(t, pool = createMockPool()) {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  const model = createRoomTypeRepository(pool);
  const service = createRoomTypeService(model);
  const controller = createRoomTypeController(service);
  const authService = createMockAuthService();

  app.use('/api/v1/room-types', createRoomTypeRoutes(controller, authService));
  app.use(notFound);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeIdleConnections();
  }));

  return `http://127.0.0.1:${server.address().port}`;
}

function request(baseUrl, path, { method = 'GET', token, body } = {}) {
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
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function expectError(response, status, code) {
  const body = await response.json();
  assert.equal(response.status, status);
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, 'string');
  assert.ok(body.error.message.length > 0);
  assert.deepEqual(Object.keys(body), ['error']);
  return body;
}

for (const role of ['Yonetici', 'Resepsiyon']) {
  test(`GET /api/v1/room-types returns ordered items with numeric defaultPrice for ${role}`, async (t) => {
    const baseUrl = await startServer(t);
    const response = await request(baseUrl, '/api/v1/room-types', { token: TOKENS[role] });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      items: [
        {
          id: 1,
          name: 'Standart',
          capacity: 2,
          bedCount: 1,
          description: null,
          squareMeters: 24,
          defaultPrice: 1800,
        },
        {
          id: 2,
          name: 'Deluxe',
          capacity: 3,
          bedCount: 2,
          description: 'Deniz manzaralı geniş oda',
          squareMeters: 38,
          defaultPrice: 3250.5,
        },
      ],
    });
    assert.equal(typeof body.items[0].defaultPrice, 'number');
    assert.equal(typeof body.items[1].defaultPrice, 'number');
  });

  test(`GET /api/v1/room-types/:id returns roomType for ${role}`, async (t) => {
    const baseUrl = await startServer(t);
    const response = await request(baseUrl, '/api/v1/room-types/2', { token: TOKENS[role] });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      roomType: {
        id: 2,
        name: 'Deluxe',
        capacity: 3,
        bedCount: 2,
        description: 'Deniz manzaralı geniş oda',
        squareMeters: 38,
        defaultPrice: 3250.5,
      },
    });
  });
}

test('GET /api/v1/room-types/:id returns 404 when not found and 400 for invalid ids', async (t) => {
  const pool = createMockPool();
  const baseUrl = await startServer(t, pool);

  await expectError(
    await request(baseUrl, '/api/v1/room-types/999', { token: TOKENS.Yonetici }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  const callsBeforeInvalid = pool.calls.length;
  for (const invalidId of ['0', '-1', '1.5', 'abc', '1abc']) {
    await expectError(
      await request(baseUrl, `/api/v1/room-types/${invalidId}`, { token: TOKENS.Yonetici }),
      400,
      'VALIDATION_ERROR',
    );
  }
  assert.equal(pool.calls.length, callsBeforeInvalid);
});

test('POST /api/v1/room-types creates a room type for Yonetici and coerces defaultPrice', async (t) => {
  const pool = createMockPool();
  const baseUrl = await startServer(t, pool);

  const response = await request(baseUrl, '/api/v1/room-types', {
    method: 'POST',
    token: TOKENS.Yonetici,
    body: {
      name: '  Kral Dairesi  ',
      capacity: 4,
      bedCount: 2,
      description: 'Jakuzili suit',
      squareMeters: 85,
      defaultPrice: 12500.75,
    },
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.deepEqual(body, {
    roomType: {
      id: 3,
      name: 'Kral Dairesi',
      capacity: 4,
      bedCount: 2,
      description: 'Jakuzili suit',
      squareMeters: 85,
      defaultPrice: 12500.75,
    },
  });
  assert.equal(typeof body.roomType.defaultPrice, 'number');
  assert.ok(pool.calls[0].sql.includes('?'));
  assert.ok(!pool.calls[0].sql.includes('Kral Dairesi'));
});

test('POST /api/v1/room-types allows omitting optional description and squareMeters', async (t) => {
  const baseUrl = await startServer(t);
  const response = await request(baseUrl, '/api/v1/room-types', {
    method: 'POST',
    token: TOKENS.Yonetici,
    body: {
      name: 'Ekonomik',
      capacity: 1,
      bedCount: 1,
      defaultPrice: 950,
    },
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.deepEqual(body.roomType, {
    id: 3,
    name: 'Ekonomik',
    capacity: 1,
    bedCount: 1,
    description: null,
    squareMeters: null,
    defaultPrice: 950,
  });
});

const invalidCreatePayloads = [
  ['array body', []],
  ['unknown field', { name: 'A', capacity: 1, bedCount: 1, defaultPrice: 100, extra: true }],
  ['blank name', { name: '   ', capacity: 1, bedCount: 1, defaultPrice: 100 }],
  ['too long name', { name: 'x'.repeat(51), capacity: 1, bedCount: 1, defaultPrice: 100 }],
  ['capacity out of range', { name: 'A', capacity: 21, bedCount: 1, defaultPrice: 100 }],
  ['non-integer capacity', { name: 'A', capacity: 2.5, bedCount: 1, defaultPrice: 100 }],
  ['bedCount zero', { name: 'A', capacity: 2, bedCount: 0, defaultPrice: 100 }],
  ['description too long', { name: 'A', capacity: 2, bedCount: 1, description: 'a'.repeat(1001), defaultPrice: 100 }],
  ['squareMeters out of range', { name: 'A', capacity: 2, bedCount: 1, squareMeters: 1001, defaultPrice: 100 }],
  ['non-positive defaultPrice', { name: 'A', capacity: 2, bedCount: 1, defaultPrice: 0 }],
  ['too large defaultPrice', { name: 'A', capacity: 2, bedCount: 1, defaultPrice: 100000000 }],
  ['string defaultPrice', { name: 'A', capacity: 2, bedCount: 1, defaultPrice: '100' }],
];

for (const [label, payload] of invalidCreatePayloads) {
  test(`POST /api/v1/room-types rejects invalid payload (${label})`, async (t) => {
    const pool = createMockPool();
    const baseUrl = await startServer(t, pool);
    await expectError(
      await request(baseUrl, '/api/v1/room-types', {
        method: 'POST',
        token: TOKENS.Yonetici,
        body: payload,
      }),
      400,
      'VALIDATION_ERROR',
    );
    assert.equal(pool.calls.length, 0);
  });
}

test('POST /api/v1/room-types requires auth (401) and Yonetici role (403 for Resepsiyon)', async (t) => {
  const pool = createMockPool();
  const baseUrl = await startServer(t, pool);
  const validBody = { name: 'Suit', capacity: 2, bedCount: 1, defaultPrice: 2500 };

  await expectError(
    await request(baseUrl, '/api/v1/room-types', { method: 'POST', body: validBody }),
    401,
    'UNAUTHORIZED',
  );
  await expectError(
    await request(baseUrl, '/api/v1/room-types', {
      method: 'POST',
      token: TOKENS.Resepsiyon,
      body: validBody,
    }),
    403,
    'FORBIDDEN',
  );
  assert.equal(pool.calls.length, 0);
});

test('PATCH /api/v1/room-types/:id updates partial fields, validates input, and returns 404 when missing', async (t) => {
  const pool = createMockPool();
  const baseUrl = await startServer(t, pool);

  const response = await request(baseUrl, '/api/v1/room-types/2', {
    method: 'PATCH',
    token: TOKENS.Yonetici,
    body: {
      defaultPrice: 3500.25,
      description: null,
    },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, {
    roomType: {
      id: 2,
      name: 'Deluxe',
      capacity: 3,
      bedCount: 2,
      description: null,
      squareMeters: 38,
      defaultPrice: 3500.25,
    },
  });

  await expectError(
    await request(baseUrl, '/api/v1/room-types/2', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: {},
    }),
    400,
    'VALIDATION_ERROR',
  );

  await expectError(
    await request(baseUrl, '/api/v1/room-types/2', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { unknownField: 123 },
    }),
    400,
    'VALIDATION_ERROR',
  );

  await expectError(
    await request(baseUrl, '/api/v1/room-types/999', {
      method: 'PATCH',
      token: TOKENS.Yonetici,
      body: { name: 'Yeni Ad' },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  await expectError(
    await request(baseUrl, '/api/v1/room-types/2', {
      method: 'PATCH',
      token: TOKENS.Resepsiyon,
      body: { name: 'Yetkisiz' },
    }),
    403,
    'FORBIDDEN',
  );
});

test('DELETE /api/v1/room-types/:id returns 204, 404 when missing, 409 on FK conflict, and 403 for Resepsiyon', async (t) => {
  const pool = createMockPool({ referencedIds: new Set([1]) });
  const baseUrl = await startServer(t, pool);

  const deleted = await request(baseUrl, '/api/v1/room-types/2', {
    method: 'DELETE',
    token: TOKENS.Yonetici,
  });
  assert.equal(deleted.status, 204);
  assert.equal(await deleted.text(), '');

  await expectError(
    await request(baseUrl, '/api/v1/room-types/2', {
      method: 'DELETE',
      token: TOKENS.Yonetici,
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  await expectError(
    await request(baseUrl, '/api/v1/room-types/1', {
      method: 'DELETE',
      token: TOKENS.Yonetici,
    }),
    409,
    'CONFLICT',
  );

  await expectError(
    await request(baseUrl, '/api/v1/room-types/1', {
      method: 'DELETE',
      token: TOKENS.Resepsiyon,
    }),
    403,
    'FORBIDDEN',
  );
});

test('unexpected database errors are sanitized as 500 INTERNAL_ERROR', async (t) => {
  const pool = createMockPool({
    failWith: new Error('ER_ACCESS_DENIED_ERROR host=internal-db SELECT * FROM OdaTipi'),
  });
  const baseUrl = await startServer(t, pool);
  const body = await expectError(
    await request(baseUrl, '/api/v1/room-types', { token: TOKENS.Yonetici }),
    500,
    'INTERNAL_ERROR',
  );
  assert.doesNotMatch(JSON.stringify(body), /ER_ACCESS_DENIED_ERROR|internal-db|OdaTipi/);
});
