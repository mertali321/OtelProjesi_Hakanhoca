import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createCustomerAuthRouter } from '../src/routes/customerAuthRoutes.js';
import { createCustomerAuthRepository } from '../src/repositories/customerAuthRepository.js';
import { CUSTOMER_TOKEN_AUDIENCE } from '../src/services/customerAuthService.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { verifyPassword } from '../src/utils/password.js';
import { createAccessToken, verifyAccessToken } from '../src/utils/token.js';

const jwtSecret = 'customer-auth-test-secret-with-at-least-32-bytes';
const registration = {
  username: 'customer.demo', password: 'CustomerDemo123!', firstName: 'Demo',
  lastName: 'Misafir', phone: '+905550001111', email: 'customer@example.test',
};

function createFakePool({ failUserInsert = false, failCommit = false, failRollback = false } = {}) {
  const events = [];
  const queries = [];
  const users = new Map();
  const guests = new Map();
  let nextId = 1;
  return {
    events, queries, users, guests,
    async execute(sql, parameters) {
      queries.push({ sql, parameters });
      const user = sql.includes('WHERE k.kullanici_adi = ?')
        ? Array.from(users.values()).find((item) => item.username === parameters[0])
        : users.get(parameters[0]);
      return [user ? [{ ...user }] : [], []];
    },
    async getConnection() {
      let createdId;
      return {
        async beginTransaction() { events.push('begin'); },
        async execute(sql, parameters) {
          queries.push({ sql, parameters });
          if (sql.startsWith('INSERT INTO Misafir')) {
            events.push('insertGuest');
            createdId = nextId++;
            guests.set(createdId, { id: createdId, parameters });
            return [{ insertId: createdId }, []];
          }
          assert.match(sql, /INSERT INTO Kullanici/);
          assert.match(sql, /'Misafir'/);
          assert.doesNotMatch(sql, /personel_id/);
          assert.doesNotMatch(sql, /aktif_mi/);
          events.push('insertUser');
          if (failUserInsert) {
            throw Object.assign(new Error('private SQL duplicate detail'), { code: 'ER_DUP_ENTRY', errno: 1062 });
          }
          const [guestId, username, passwordHash] = parameters;
          users.set(createdId, { id: createdId, guestId, username, passwordHash, role: 'Misafir', accountActive: 1 });
          return [{ insertId: createdId }, []];
        },
        async commit() {
          events.push('commit');
          if (failCommit) throw new Error('private commit failure');
        },
        async rollback() {
          events.push('rollback');
          if (failRollback) throw new Error('private rollback failure');
          users.delete(createdId);
          guests.delete(createdId);
        },
        release() { events.push('release'); },
        destroy() { events.push('destroy'); },
      };
    },
  };
}

async function startServer(t, pool) {
  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use('/api/v1/customer-auth', createCustomerAuthRouter({ pool, jwtSecret }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeIdleConnections();
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/customer-auth`;
  return (path, { method = 'GET', body, token } = {}) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  };
}

test('customer register stores a salted PBKDF2 hash atomically and returns only session fields', async (t) => {
  const pool = createFakePool();
  const request = await startServer(t, pool);
  const response = await request('/register', { method: 'POST', body: registration });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(body.user, { id: 1, guestId: 1, username: registration.username, role: 'Misafir' });
  assert.equal(body.tokenType, 'Bearer');
  assert.equal(body.expiresIn, 900);
  assert.deepEqual(Object.keys(body).sort(), ['expiresIn', 'token', 'tokenType', 'user']);
  assert.deepEqual(pool.events, ['begin', 'insertGuest', 'insertUser', 'commit', 'release']);
  const storedHash = pool.users.get(1).passwordHash;
  assert.match(storedHash, /^pbkdf2:sha256:600000\$[a-f0-9]{48}\$[a-f0-9]{64}$/);
  assert.equal(await verifyPassword(registration.password, storedHash), true);
  assert.equal(JSON.stringify(body).includes(storedHash), false);
  assert.equal(JSON.stringify(body).includes(registration.password), false);
  assert.equal(jwt.decode(body.token).aud, CUSTOMER_TOKEN_AUDIENCE);
  assert.throws(() => verifyAccessToken(body.token, jwtSecret));
  assert.ok(pool.queries.every(({ sql }) => !sql.includes(registration.email)));
});

test('customer login and me recheck the stored customer and omit profile secrets', async (t) => {
  const pool = createFakePool();
  const request = await startServer(t, pool);
  await request('/register', { method: 'POST', body: registration });
  const response = await request('/login', {
    method: 'POST', body: { username: registration.username, password: registration.password },
  });
  assert.equal(response.status, 200);
  const session = await response.json();
  const me = await request('/me', { token: session.token });
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), { user: session.user });
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.ok(pool.queries.some(({ sql }) => sql.includes('WHERE k.kullanici_id = ?')));

  pool.users.get(1).accountActive = 0;
  const disabled = await request('/me', { token: session.token });
  assert.equal(disabled.status, 401);
  assert.equal(disabled.headers.get('www-authenticate'), 'Bearer');
  assert.equal((await disabled.json()).error.code, 'UNAUTHORIZED');
});

test('staff audience, expired tokens, and missing credentials fail customer authorization', async (t) => {
  const pool = createFakePool();
  const request = await startServer(t, pool);
  const expired = jwt.sign({ iat: Math.floor(Date.now() / 1000) - 1200 }, jwtSecret, {
    algorithm: 'HS256', subject: '1', issuer: 'otel-yonetim-sistemi',
    audience: CUSTOMER_TOKEN_AUDIENCE, expiresIn: 900,
  });
  for (const token of [undefined, createAccessToken(1, jwtSecret), expired, 'malformed']) {
    const response = await request('/me', { token });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('www-authenticate'), 'Bearer');
    assert.equal((await response.json()).error.code, 'UNAUTHORIZED');
  }
  assert.equal(pool.queries.length, 0);
});

test('a valid customer token stops working after account deletion or role change', async (t) => {
  const pool = createFakePool();
  const request = await startServer(t, pool);
  const response = await request('/register', { method: 'POST', body: registration });
  const { token } = await response.json();
  pool.users.get(1).role = 'Yonetici';
  assert.equal((await request('/me', { token })).status, 401);
  pool.users.delete(1);
  assert.equal((await request('/me', { token })).status, 401);
});

test('bad passwords and unknown, inactive, or staff accounts receive the same login failure', async (t) => {
  const pool = createFakePool();
  const request = await startServer(t, pool);
  await request('/register', { method: 'POST', body: registration });
  const attempts = [
    { username: registration.username, password: 'wrong-password' },
    { username: 'unknown.demo', password: registration.password },
  ];
  for (const body of attempts) {
    const response = await request('/login', { method: 'POST', body });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: { code: 'INVALID_CREDENTIALS', message: 'Kullanıcı adı veya parola hatalı.' } });
  }
  for (const overrides of [{ accountActive: 0 }, { accountActive: 1, role: 'Yonetici' }]) {
    Object.assign(pool.users.get(1), overrides);
    const response = await request('/login', {
      method: 'POST', body: { username: registration.username, password: registration.password },
    });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'INVALID_CREDENTIALS');
  }
});

test('invalid registration fields including role assignment are rejected before database access', async (t) => {
  const pool = createFakePool();
  const request = await startServer(t, pool);
  const invalidBodies = [
    null, [], {}, { ...registration, role: 'Yonetici' }, { ...registration, username: 'ab' },
    { ...registration, password: 'short' }, { ...registration, firstName: '' },
    { ...registration, phone: '1234' }, { ...registration, email: 'invalid' },
  ];
  for (const body of invalidBodies) {
    const response = await request('/register', { method: 'POST', body });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, body === null ? 'INVALID_JSON' : 'VALIDATION_ERROR');
  }
  assert.equal(pool.queries.length, 0);
  assert.equal(pool.events.length, 0);
});

test('register and login share the per-IP rate limit and return standard headers', async (t) => {
  const request = await startServer(t, createFakePool());
  for (let attempt = 0; attempt < 10; attempt++) {
    const response = await request(attempt % 2 === 0 ? '/register' : '/login', { method: 'POST', body: {} });
    assert.equal(response.status, 400);
  }
  const response = await request('/login', { method: 'POST', body: {} });
  assert.equal(response.status, 429);
  assert.ok(response.headers.get('ratelimit'));
  assert.ok(response.headers.get('retry-after'));
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).error.code, 'TOO_MANY_REQUESTS');
});

test('duplicate username rolls back the inserted guest and returns a sanitized 409', async (t) => {
  const pool = createFakePool({ failUserInsert: true });
  const request = await startServer(t, pool);
  const response = await request('/register', { method: 'POST', body: registration });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: { code: 'CONFLICT', message: 'Bu kullanıcı adı kullanılıyor.' } });
  assert.deepEqual(pool.events, ['begin', 'insertGuest', 'insertUser', 'rollback', 'release']);
  assert.equal(pool.guests.size, 0);
});

test('commit failure rolls back both records before release', async () => {
  const pool = createFakePool({ failCommit: true });
  await assert.rejects(createCustomerAuthRepository(pool).register({ ...registration, passwordHash: 'test-hash' }));
  assert.deepEqual(pool.events, ['begin', 'insertGuest', 'insertUser', 'commit', 'rollback', 'release']);
  assert.equal(pool.users.size, 0);
  assert.equal(pool.guests.size, 0);
});

test('rollback failure destroys the connection instead of returning it to the pool', async () => {
  const pool = createFakePool({ failUserInsert: true, failRollback: true });
  await assert.rejects(createCustomerAuthRepository(pool).register({ ...registration, passwordHash: 'test-hash' }), { code: 'ER_DUP_ENTRY' });
  assert.deepEqual(pool.events, ['begin', 'insertGuest', 'insertUser', 'rollback', 'destroy']);
});
