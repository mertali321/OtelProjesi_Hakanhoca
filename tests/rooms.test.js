import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createRoomRepository } from '../src/repositories/roomRepository.js';
import { createRoomService } from '../src/services/roomService.js';
import { createRoomController } from '../src/controllers/roomController.js';
import { createRoomRoutes } from '../src/routes/roomRoutes.js';
import { errorHandler, notFound } from '../src/middlewares/errorHandler.js';

const TOKENS = {
  manager: 'token-manager',
  reception: 'token-reception',
};

const USERS = {
  [TOKENS.manager]: { id: 1, username: 'yonetici', role: 'Yonetici' },
  [TOKENS.reception]: { id: 2, username: 'resepsiyon', role: 'Resepsiyon' },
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
  rooms = [
    {
      id: 1,
      roomTypeId: 10,
      roomTypeName: 'Standart',
      roomNumber: '101',
      floor: 1,
      status: 'Bos',
      view: 'Deniz',
      smokingAllowed: 0,
    },
    {
      id: 2,
      roomTypeId: 20,
      roomTypeName: 'Suit',
      roomNumber: '205',
      floor: 2,
      status: 'Temizlikte',
      view: null,
      smokingAllowed: 1,
    },
  ],
  roomTypes = new Map([
    [10, 'Standart'],
    [20, 'Suit'],
  ]),
  referencedRoomIds = new Set(),
  activeStayRoomIds = new Set(),
} = {}) {
  const store = rooms.map((room) => ({ ...room }));
  const calls = [];
  let nextId = store.reduce((max, room) => Math.max(max, room.id), 0) + 1;

  function dbError(code, errno) {
    const error = new Error(`Simulated DB error ${code}`);
    error.code = code;
    error.errno = errno;
    return error;
  }

  return {
    calls,
    store,
    async execute(sql, parameters = []) {
      calls.push({ sql, parameters });
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (/^SELECT COUNT\(\*\) AS activeCount FROM Konaklama/i.test(normalized)) {
        const id = parameters[0];
        return [[{ activeCount: activeStayRoomIds.has(id) ? 1 : 0 }], []];
      }

      if (/^SELECT /i.test(normalized) && /WHERE o\.oda_id = \?/i.test(normalized)) {
        const id = parameters[0];
        const found = store.find((room) => room.id === id);
        return [found ? [{ ...found }] : [], []];
      }

      if (/^SELECT /i.test(normalized)) {
        let filtered = [...store];
        let paramIndex = 0;

        if (/o\.oda_tipi_id = \?/i.test(normalized)) {
          const roomTypeId = parameters[paramIndex++];
          filtered = filtered.filter((room) => room.roomTypeId === roomTypeId);
        }
        if (/o\.durum = \?/i.test(normalized)) {
          const status = parameters[paramIndex++];
          filtered = filtered.filter((room) => room.status === status);
        }
        if (/o\.kat = \?/i.test(normalized)) {
          const floor = parameters[paramIndex++];
          filtered = filtered.filter((room) => room.floor === floor);
        }

        filtered.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber) || a.id - b.id);
        return [filtered.map((room) => ({ ...room })), []];
      }

      if (/^INSERT INTO Oda/i.test(normalized)) {
        const [roomTypeId, roomNumber, floor, status, view, smokingAllowed] = parameters;
        if (store.some((room) => room.roomNumber === roomNumber)) {
          throw dbError('ER_DUP_ENTRY', 1062);
        }
        if (!roomTypes.has(roomTypeId)) {
          throw dbError('ER_NO_REFERENCED_ROW_2', 1452);
        }
        const id = nextId++;
        store.push({
          id,
          roomTypeId,
          roomTypeName: roomTypes.get(roomTypeId),
          roomNumber,
          floor,
          status,
          view,
          smokingAllowed,
        });
        return [{ insertId: id, affectedRows: 1 }, []];
      }

      if (/^UPDATE Oda SET /i.test(normalized)) {
        const id = parameters[parameters.length - 1];
        const target = store.find((room) => room.id === id);
        if (!target) {
          return [{ affectedRows: 0 }, []];
        }

        const setClause = normalized.match(/^UPDATE Oda SET (.+) WHERE oda_id = \?$/i)[1];
        const assignments = setClause.split(',').map((part) => part.trim().split(' = ')[0]);
        const updates = {};

        assignments.forEach((column, index) => {
          const value = parameters[index];
          if (column === 'oda_tipi_id') updates.roomTypeId = value;
          if (column === 'oda_numarasi') updates.roomNumber = value;
          if (column === 'kat') updates.floor = value;
          if (column === 'durum') updates.status = value;
          if (column === 'manzara') updates.view = value;
          if (column === 'sigara_icilebilir_mi') updates.smokingAllowed = value;
        });

        if (
          updates.roomNumber !== undefined
          && store.some((room) => room.id !== id && room.roomNumber === updates.roomNumber)
        ) {
          throw dbError('ER_DUP_ENTRY', 1062);
        }
        if (updates.roomTypeId !== undefined && !roomTypes.has(updates.roomTypeId)) {
          throw dbError('ER_NO_REFERENCED_ROW_2', 1452);
        }

        Object.assign(target, updates);
        if (updates.roomTypeId !== undefined) {
          target.roomTypeName = roomTypes.get(updates.roomTypeId);
        }

        return [{ affectedRows: 1 }, []];
      }

      if (/^DELETE FROM Oda WHERE oda_id = \?/i.test(normalized)) {
        const id = parameters[0];
        if (referencedRoomIds.has(id)) {
          throw dbError('ER_ROW_IS_REFERENCED_2', 1451);
        }
        const index = store.findIndex((room) => room.id === id);
        if (index === -1) {
          return [{ affectedRows: 0 }, []];
        }
        store.splice(index, 1);
        return [{ affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected SQL in test pool: ${normalized}`);
    },
  };
}

async function startServer(t, poolOptions) {
  const pool = createFakePool(poolOptions);
  const authService = createFakeAuthService();
  const roomModel = createRoomRepository(pool);
  const roomService = createRoomService(roomModel);
  const roomController = createRoomController(roomService);

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use('/api/v1/rooms', createRoomRoutes(roomController, authService));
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

test('GET /api/v1/rooms lists rooms with boolean smokingAllowed and supports filters for staff', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/rooms', { token: TOKENS.reception });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, {
    items: [
      {
        id: 1,
        roomTypeId: 10,
        roomTypeName: 'Standart',
        roomNumber: '101',
        floor: 1,
        status: 'Bos',
        view: 'Deniz',
        smokingAllowed: false,
      },
      {
        id: 2,
        roomTypeId: 20,
        roomTypeName: 'Suit',
        roomNumber: '205',
        floor: 2,
        status: 'Temizlikte',
        view: null,
        smokingAllowed: true,
      },
    ],
  });

  const filtered = await requestApi(
    baseUrl,
    '/api/v1/rooms?roomTypeId=20&status=Temizlikte&floor=2',
    { token: TOKENS.manager },
  );
  assert.equal(filtered.status, 200);
  const filteredBody = await filtered.json();
  assert.equal(filteredBody.items.length, 1);
  assert.equal(filteredBody.items[0].roomNumber, '205');
  assert.deepEqual(pool.calls[1].parameters, [20, 'Temizlikte', 2]);
  assert.match(pool.calls[1].sql, /ORDER BY o\.oda_numarasi ASC, o\.oda_id ASC/);
});

test('GET /api/v1/rooms rejects invalid query filters with 400', async (t) => {
  const { baseUrl } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms?roomTypeId=0', { token: TOKENS.manager }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms?status=Gecersiz', { token: TOKENS.manager }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms?floor=abc', { token: TOKENS.manager }),
    400,
    'VALIDATION_ERROR',
  );
});

test('GET /api/v1/rooms/:id returns room or 404 when not found', async (t) => {
  const { baseUrl } = await startServer(t);

  const ok = await requestApi(baseUrl, '/api/v1/rooms/1', { token: TOKENS.reception });
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.equal(okBody.room.id, 1);
  assert.equal(okBody.room.roomTypeName, 'Standart');
  assert.equal(okBody.room.smokingAllowed, false);

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/999', { token: TOKENS.reception }),
    404,
    'RESOURCE_NOT_FOUND',
  );
  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/abc', { token: TOKENS.reception }),
    400,
    'VALIDATION_ERROR',
  );
});

test('POST /api/v1/rooms creates a room for Yonetici with defaults and explicit values', async (t) => {
  const { baseUrl, pool } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/rooms', {
    method: 'POST',
    token: TOKENS.manager,
    body: {
      roomTypeId: 10,
      roomNumber: ' 301 ',
      floor: 3,
    },
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.deepEqual(body, {
    room: {
      id: 3,
      roomTypeId: 10,
      roomTypeName: 'Standart',
      roomNumber: '301',
      floor: 3,
      status: 'Bos',
      view: null,
      smokingAllowed: false,
    },
  });

  const insertCall = pool.calls.find((c) => /^INSERT INTO Oda/i.test(c.sql.trim()));
  assert.ok(insertCall);
  assert.ok(insertCall.sql.includes('?'));
  assert.deepEqual(insertCall.parameters, [10, '301', 3, 'Bos', null, 0]);
});

test('POST /api/v1/rooms enforces auth (401), role (403 Resepsiyon), validation (400), duplicate (409), and missing roomType (404)', async (t) => {
  const { baseUrl } = await startServer(t);

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms', {
      method: 'POST',
      body: { roomTypeId: 10, roomNumber: '302', floor: 3 },
    }),
    401,
    'UNAUTHORIZED',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms', {
      method: 'POST',
      token: TOKENS.reception,
      body: { roomTypeId: 10, roomNumber: '302', floor: 3 },
    }),
    403,
    'FORBIDDEN',
  );

  const invalidPayloads = [
    { roomTypeId: 0, roomNumber: '302', floor: 3 },
    { roomTypeId: 10, roomNumber: '   ', floor: 3 },
    { roomTypeId: 10, roomNumber: '12345678901', floor: 3 },
    { roomTypeId: 10, roomNumber: '302', floor: -6 },
    { roomTypeId: 10, roomNumber: '302', floor: 201 },
    { roomTypeId: 10, roomNumber: '302', floor: 3, status: 'Bilinmiyor' },
    { roomTypeId: 10, roomNumber: '302', floor: 3, view: 'x'.repeat(51) },
    { roomTypeId: 10, roomNumber: '302', floor: 3, smokingAllowed: 'yes' },
  ];

  for (const payload of invalidPayloads) {
    await expectError(
      await requestApi(baseUrl, '/api/v1/rooms', {
        method: 'POST',
        token: TOKENS.manager,
        body: payload,
      }),
      400,
      'VALIDATION_ERROR',
    );
  }

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms', {
      method: 'POST',
      token: TOKENS.manager,
      body: { roomTypeId: 10, roomNumber: '101', floor: 1 },
    }),
    409,
    'CONFLICT',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms', {
      method: 'POST',
      token: TOKENS.manager,
      body: { roomTypeId: 999, roomNumber: '404', floor: 4 },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );
});

test('PATCH /api/v1/rooms/:id updates room for Yonetici and forbids Resepsiyon', async (t) => {
  const { baseUrl } = await startServer(t);

  const res = await requestApi(baseUrl, '/api/v1/rooms/1', {
    method: 'PATCH',
    token: TOKENS.manager,
    body: {
      roomTypeId: 20,
      view: 'Şehir',
      smokingAllowed: true,
    },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.room, {
    id: 1,
    roomTypeId: 20,
    roomTypeName: 'Suit',
    roomNumber: '101',
    floor: 1,
    status: 'Bos',
    view: 'Şehir',
    smokingAllowed: true,
  });

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/1', {
      method: 'PATCH',
      token: TOKENS.reception,
      body: { floor: 5 },
    }),
    403,
    'FORBIDDEN',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/1', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: {},
    }),
    400,
    'VALIDATION_ERROR',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/1', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: { roomNumber: '205' },
    }),
    409,
    'CONFLICT',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/1', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: { roomTypeId: 999 },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );
});

test('PATCH /api/v1/rooms/:id/status allows Resepsiyon and Yonetici, rejects invalid enum', async (t) => {
  const { baseUrl } = await startServer(t);

  const byReception = await requestApi(baseUrl, '/api/v1/rooms/1/status', {
    method: 'PATCH',
    token: TOKENS.reception,
    body: { status: 'Temizlikte' },
  });
  assert.equal(byReception.status, 200);
  assert.equal((await byReception.json()).room.status, 'Temizlikte');

  const byManager = await requestApi(baseUrl, '/api/v1/rooms/1/status', {
    method: 'PATCH',
    token: TOKENS.manager,
    body: { status: 'Tadilatta' },
  });
  assert.equal(byManager.status, 200);
  assert.equal((await byManager.json()).room.status, 'Tadilatta');

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/1/status', {
      method: 'PATCH',
      token: TOKENS.reception,
      body: { status: 'Kapali' },
    }),
    400,
    'VALIDATION_ERROR',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/999/status', {
      method: 'PATCH',
      token: TOKENS.reception,
      body: { status: 'Bos' },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );
});

test('PATCH /api/v1/rooms/:id/status and PATCH /api/v1/rooms/:id reject setting Bos when room has active stay (409)', async (t) => {
  const { baseUrl, pool } = await startServer(t, {
    activeStayRoomIds: new Set([2]),
  });

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/2/status', {
      method: 'PATCH',
      token: TOKENS.reception,
      body: { status: 'Bos' },
    }),
    409,
    'CONFLICT',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/2', {
      method: 'PATCH',
      token: TOKENS.manager,
      body: { status: 'Bos' },
    }),
    409,
    'CONFLICT',
  );

  assert.equal(pool.store.find((room) => room.id === 2).status, 'Temizlikte');
});

test('DELETE /api/v1/rooms/:id returns 204, 404 when missing, 403 for Resepsiyon, and 409 on FK constraint', async (t) => {
  const { baseUrl } = await startServer(t, {
    referencedRoomIds: new Set([2]),
  });

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/1', {
      method: 'DELETE',
      token: TOKENS.reception,
    }),
    403,
    'FORBIDDEN',
  );

  const deleted = await requestApi(baseUrl, '/api/v1/rooms/1', {
    method: 'DELETE',
    token: TOKENS.manager,
  });
  assert.equal(deleted.status, 204);
  assert.equal(await deleted.text(), '');

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/1', {
      method: 'DELETE',
      token: TOKENS.manager,
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  await expectError(
    await requestApi(baseUrl, '/api/v1/rooms/2', {
      method: 'DELETE',
      token: TOKENS.manager,
    }),
    409,
    'CONFLICT',
  );
});
