import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createGuestRepository } from '../src/repositories/guestRepository.js';
import { createGuestService } from '../src/services/guestService.js';
import { createGuestController } from '../src/controllers/guestController.js';
import { createGuestRoutes } from '../src/routes/guestRoutes.js';
import { errorHandler, notFound } from '../src/middlewares/errorHandler.js';

function createMockAuthService() {
  return {
    async authenticate(token) {
      if (token === 'yonetici-token') {
        return { id: 1, username: 'yonetici', role: 'Yonetici' };
      }
      if (token === 'resepsiyon-token') {
        return { id: 2, username: 'resepsiyon', role: 'Resepsiyon' };
      }
      const error = new Error('Geçerli bir oturum gereklidir.');
      error.code = 'UNAUTHORIZED';
      throw error;
    },
  };
}

function makeGuestRow(overrides = {}) {
  return {
    id: 1,
    nationalId: '12345678901',
    passportNumber: null,
    firstName: 'Ayşe',
    lastName: 'Yılmaz',
    phone: '+905551112233',
    email: 'ayse@example.com',
    birthDate: '1992-05-14',
    nationality: 'T.C.',
    gender: 'Kadin',
    blacklisted: 0,
    blacklistReason: null,
    createdAt: '2026-01-10T12:00:00.000Z',
    ...overrides,
  };
}

function createFakePool(initialGuests = [], { referencedIds = new Set() } = {}) {
  const calls = [];
  let nextId = initialGuests.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  const store = new Map(initialGuests.map((item) => [item.id, { ...item }]));

  const columnToProp = {
    tc_kimlik_no: 'nationalId',
    pasaport_no: 'passportNumber',
    ad: 'firstName',
    soyad: 'lastName',
    telefon: 'phone',
    email: 'email',
    dogum_tarihi: 'birthDate',
    uyruk: 'nationality',
    cinsiyet: 'gender',
    kara_liste_mi: 'blacklisted',
    kara_liste_nedeni: 'blacklistReason',
  };

  return {
    calls,
    store,
    async execute(sql, parameters = []) {
      calls.push({ sql, parameters });
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.startsWith('SELECT') && normalized.includes('WHERE misafir_id = ?')) {
        const guest = store.get(Number(parameters[0]));
        return [guest ? [{ ...guest }] : [], []];
      }

      if (normalized.startsWith('SELECT') && normalized.includes('FROM Misafir')) {
        let rows = Array.from(store.values());
        let paramIndex = 0;

        if (normalized.includes('ad LIKE ?')) {
          const rawPattern = String(parameters[paramIndex]);
          const needle = rawPattern.replace(/^%|%$/g, '').toLowerCase();
          paramIndex += 6;
          rows = rows.filter((row) => [
            row.firstName,
            row.lastName,
            row.phone,
            row.email,
            row.nationalId,
            row.passportNumber,
          ].some((value) => typeof value === 'string' && value.toLowerCase().includes(needle)));
        }

        if (normalized.includes('kara_liste_mi = ?')) {
          const target = Number(parameters[paramIndex]);
          paramIndex += 1;
          rows = rows.filter((row) => (row.blacklisted ? 1 : 0) === target);
        }

        const limit = Number(parameters[paramIndex]);
        const offset = Number(parameters[paramIndex + 1]);

        rows.sort((a, b) => b.id - a.id);
        return [rows.slice(offset, offset + limit).map((row) => ({ ...row })), []];
      }

      if (normalized.startsWith('INSERT INTO Misafir')) {
        const id = nextId;
        nextId += 1;
        const row = {
          id,
          nationalId: parameters[0],
          passportNumber: parameters[1],
          firstName: parameters[2],
          lastName: parameters[3],
          phone: parameters[4],
          email: parameters[5],
          birthDate: parameters[6],
          nationality: parameters[7],
          gender: parameters[8],
          blacklisted: parameters[9],
          blacklistReason: parameters[10],
          createdAt: '2026-01-15T09:30:00.000Z',
        };
        store.set(id, row);
        return [{ insertId: id, affectedRows: 1 }, []];
      }

      if (normalized.startsWith('UPDATE Misafir SET')) {
        const id = Number(parameters[parameters.length - 1]);
        const existing = store.get(id);
        if (!existing) {
          return [{ affectedRows: 0 }, []];
        }

        const setClause = normalized.slice('UPDATE Misafir SET '.length, normalized.indexOf(' WHERE misafir_id = ?'));
        const assignments = setClause.split(',').map((part) => part.trim());
        assignments.forEach((assignment, index) => {
          const column = assignment.split('=')[0].trim();
          const prop = columnToProp[column];
          existing[prop] = parameters[index];
        });
        store.set(id, existing);
        return [{ affectedRows: 1 }, []];
      }

      if (normalized.startsWith('DELETE FROM Misafir WHERE misafir_id = ?')) {
        const id = Number(parameters[0]);
        if (referencedIds.has(id)) {
          const fkError = new Error('Cannot delete or update a parent row: a foreign key constraint fails');
          fkError.code = 'ER_ROW_IS_REFERENCED_2';
          fkError.errno = 1451;
          throw fkError;
        }
        const existed = store.delete(id);
        return [{ affectedRows: existed ? 1 : 0 }, []];
      }

      throw new Error(`Unexpected SQL in test fake pool: ${normalized}`);
    },
  };
}

async function startTestServer(t, pool) {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  const guestModel = createGuestRepository(pool);
  const guestService = createGuestService(guestModel);
  const guestController = createGuestController(guestService);
  const authService = createMockAuthService();

  app.use('/api/v1/guests', createGuestRoutes(guestController, authService));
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

function requestJson(baseUrl, path, { method = 'GET', token, body } = {}) {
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
  assert.ok(body.error.message.length > 0);
  return body;
}

test('GET /api/v1/guests lists guests ordered by id DESC with normalized fields for Yonetici and Resepsiyon', async (t) => {
  const pool = createFakePool([
    makeGuestRow({ id: 1, firstName: 'Ali', blacklisted: 0, birthDate: new Date(1990, 0, 5) }),
    makeGuestRow({ id: 2, firstName: 'Zeynep', blacklisted: 1, blacklistReason: 'Hasar', birthDate: null }),
  ]);
  const baseUrl = await startTestServer(t, pool);

  for (const token of ['yonetici-token', 'resepsiyon-token']) {
    const response = await requestJson(baseUrl, '/api/v1/guests', { token });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.items.length, 2);
    assert.equal(body.items[0].id, 2);
    assert.equal(body.items[0].blacklisted, true);
    assert.equal(body.items[0].birthDate, null);
    assert.equal(body.items[1].id, 1);
    assert.equal(body.items[1].blacklisted, false);
    assert.equal(body.items[1].birthDate, '1990-01-05');
  }
});

test('GET /api/v1/guests supports search, blacklisted, limit and offset filters with parameterized SQL', async (t) => {
  const pool = createFakePool([
    makeGuestRow({ id: 1, firstName: 'Ali', lastName: 'Kaya', blacklisted: 0, phone: '05551110001' }),
    makeGuestRow({ id: 2, firstName: 'Alina', lastName: 'Demir', blacklisted: 1, blacklistReason: 'Gürültü', phone: '05552220002' }),
    makeGuestRow({ id: 3, firstName: 'Mehmet', lastName: 'Can', blacklisted: 1, blacklistReason: 'Ödeme', phone: '05553330003' }),
  ]);
  const baseUrl = await startTestServer(t, pool);

  const response = await requestJson(
    baseUrl,
    '/api/v1/guests?search=ali&blacklisted=true&limit=10&offset=0',
    { token: 'resepsiyon-token' },
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].id, 2);

  assert.equal(pool.calls.length, 1);
  assert.ok(pool.calls[0].sql.includes('ad LIKE ?'));
  assert.ok(pool.calls[0].sql.includes('kara_liste_mi = ?'));
  assert.ok(pool.calls[0].sql.includes('LIMIT ? OFFSET ?'));
  assert.deepEqual(pool.calls[0].parameters, ['%ali%', '%ali%', '%ali%', '%ali%', '%ali%', '%ali%', 1, 10, 0]);
});

test('GET /api/v1/guests rejects invalid query filters and unauthenticated requests', async (t) => {
  const pool = createFakePool();
  const baseUrl = await startTestServer(t, pool);

  await expectError(await requestJson(baseUrl, '/api/v1/guests'), 401, 'UNAUTHORIZED');
  await expectError(
    await requestJson(baseUrl, '/api/v1/guests?limit=0', { token: 'yonetici-token' }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestJson(baseUrl, '/api/v1/guests?limit=101', { token: 'yonetici-token' }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestJson(baseUrl, '/api/v1/guests?offset=-1', { token: 'yonetici-token' }),
    400,
    'VALIDATION_ERROR',
  );
  await expectError(
    await requestJson(baseUrl, '/api/v1/guests?blacklisted=invalid', { token: 'yonetici-token' }),
    400,
    'VALIDATION_ERROR',
  );
  assert.equal(pool.calls.length, 0);
});

test('GET /api/v1/guests/:id returns guest, 404 when missing, and 400 on invalid id', async (t) => {
  const pool = createFakePool([makeGuestRow({ id: 5, firstName: 'Deniz' })]);
  const baseUrl = await startTestServer(t, pool);

  const ok = await requestJson(baseUrl, '/api/v1/guests/5', { token: 'resepsiyon-token' });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.guest.id, 5);
  assert.equal(body.guest.firstName, 'Deniz');
  assert.equal(body.guest.blacklisted, false);

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/999', { token: 'resepsiyon-token' }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/abc', { token: 'resepsiyon-token' }),
    400,
    'VALIDATION_ERROR',
  );
});

test('POST /api/v1/guests creates guests for both Yonetici and Resepsiyon', async (t) => {
  const pool = createFakePool();
  const baseUrl = await startTestServer(t, pool);

  const resManager = await requestJson(baseUrl, '/api/v1/guests', {
    method: 'POST',
    token: 'yonetici-token',
    body: {
      firstName: 'Ahmet',
      lastName: 'Yıldız',
      phone: '+905321234567',
    },
  });
  assert.equal(resManager.status, 201);
  const bodyManager = await resManager.json();
  assert.equal(bodyManager.guest.id, 1);
  assert.equal(bodyManager.guest.nationality, 'T.C.');
  assert.equal(bodyManager.guest.blacklisted, false);
  assert.equal(bodyManager.guest.blacklistReason, null);

  const resReception = await requestJson(baseUrl, '/api/v1/guests', {
    method: 'POST',
    token: 'resepsiyon-token',
    body: {
      nationalId: '10987654321',
      passportNumber: 'U12345678',
      firstName: 'Elif',
      lastName: 'Arslan',
      phone: '+905339876543',
      email: 'elif@example.com',
      birthDate: '1995-08-22',
      nationality: 'Almanya',
      gender: 'Kadin',
      blacklisted: true,
      blacklistReason: 'Önceki konaklamada hasar',
    },
  });
  assert.equal(resReception.status, 201);
  const bodyReception = await resReception.json();
  assert.equal(bodyReception.guest.id, 2);
  assert.equal(bodyReception.guest.nationalId, '10987654321');
  assert.equal(bodyReception.guest.birthDate, '1995-08-22');
  assert.equal(bodyReception.guest.blacklisted, true);
  assert.equal(bodyReception.guest.blacklistReason, 'Önceki konaklamada hasar');
});

test('POST /api/v1/guests enforces validation and authentication', async (t) => {
  const pool = createFakePool();
  const baseUrl = await startTestServer(t, pool);

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests', {
      method: 'POST',
      body: { firstName: 'Test', lastName: 'User', phone: '1234567890' },
    }),
    401,
    'UNAUTHORIZED',
  );

  const invalidPayloads = [
    {},
    { firstName: '', lastName: 'Yılmaz', phone: '05551234567' },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '1234' },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '05551234567', nationalId: '12345' },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '05551234567', email: 'not-an-email' },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '05551234567', birthDate: '2024-02-30' },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '05551234567', gender: 'Diger' },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '05551234567', blacklisted: 'true' },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '05551234567', blacklistReason: 'a'.repeat(1001) },
    { firstName: 'Ali', lastName: 'Yılmaz', phone: '05551234567', unknownField: 'x' },
  ];

  for (const payload of invalidPayloads) {
    await expectError(
      await requestJson(baseUrl, '/api/v1/guests', {
        method: 'POST',
        token: 'yonetici-token',
        body: payload,
      }),
      400,
      'VALIDATION_ERROR',
    );
  }
  assert.equal(pool.calls.length, 0);
});

test('PATCH /api/v1/guests/:id supports partial updates, validation errors, and 404', async (t) => {
  const pool = createFakePool([
    makeGuestRow({
      id: 10,
      firstName: 'Murat',
      blacklisted: 1,
      blacklistReason: 'Eski neden',
    }),
  ]);
  const baseUrl = await startTestServer(t, pool);

  const updatedRes = await requestJson(baseUrl, '/api/v1/guests/10', {
    method: 'PATCH',
    token: 'resepsiyon-token',
    body: {
      phone: '+905009998877',
      blacklisted: false,
    },
  });
  assert.equal(updatedRes.status, 200);
  const updatedBody = await updatedRes.json();
  assert.equal(updatedBody.guest.phone, '+905009998877');
  assert.equal(updatedBody.guest.blacklisted, false);
  assert.equal(updatedBody.guest.blacklistReason, null);

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/10', {
      method: 'PATCH',
      token: 'yonetici-token',
      body: {},
    }),
    400,
    'VALIDATION_ERROR',
  );

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/10', {
      method: 'PATCH',
      token: 'yonetici-token',
      body: { birthDate: '2025-13-01' },
    }),
    400,
    'VALIDATION_ERROR',
  );

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/999', {
      method: 'PATCH',
      token: 'yonetici-token',
      body: { firstName: 'Yeni' },
    }),
    404,
    'RESOURCE_NOT_FOUND',
  );
});

test('DELETE /api/v1/guests/:id allows Yonetici (204), forbids Resepsiyon (403), handles 404 and 409 FK conflict', async (t) => {
  const pool = createFakePool(
    [
      makeGuestRow({ id: 1, firstName: 'Silinebilir' }),
      makeGuestRow({ id: 2, firstName: 'BagliMisafir' }),
    ],
    { referencedIds: new Set([2]) },
  );
  const baseUrl = await startTestServer(t, pool);

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/1', { method: 'DELETE' }),
    401,
    'UNAUTHORIZED',
  );

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/1', { method: 'DELETE', token: 'resepsiyon-token' }),
    403,
    'FORBIDDEN',
  );

  const deleted = await requestJson(baseUrl, '/api/v1/guests/1', {
    method: 'DELETE',
    token: 'yonetici-token',
  });
  assert.equal(deleted.status, 204);
  assert.equal(await deleted.text(), '');

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/1', { method: 'DELETE', token: 'yonetici-token' }),
    404,
    'RESOURCE_NOT_FOUND',
  );

  await expectError(
    await requestJson(baseUrl, '/api/v1/guests/2', { method: 'DELETE', token: 'yonetici-token' }),
    409,
    'CONFLICT',
  );
});
