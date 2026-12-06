import assert from 'node:assert/strict';
import { createHmac, pbkdf2Sync } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';

const jwtSecret = 'authentication-tests-only-secret-at-least-32-characters';
const password = 'ExamplePassword!2026';
const salt = 'test-fixture-salt';
const iterations = 600000;
const legacyHash = `pbkdf2:sha256:${iterations}$${salt}$${pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex')}`;

function account(overrides = {}) {
  return {
    id: 7,
    username: 'yonetici',
    role: 'Yonetici',
    passwordHash: legacyHash,
    accountActive: 1,
    staffActive: 1,
    ...overrides,
  };
}

function createPool(user = account()) {
  const calls = [];
  return {
    calls,
    async execute(sql, parameters) {
      calls.push({ sql, parameters });
      if (!user || ![user.username, user.id, String(user.id)].includes(parameters?.[0])) {
        return [[], []];
      }
      return [[{ ...user }], []];
    },
  };
}

async function startServer(t, pool = createPool()) {
  const server = createApp({ pool, auth: { jwtSecret } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeIdleConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function login(baseUrl, body = { username: 'yonetici', password }) {
  return fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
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

function signedToken(claims = {}, header = { alg: 'HS256', typ: 'JWT' }) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: '7',
    iss: 'otel-yonetim-sistemi',
    aud: 'otel-management-api',
    iat: now,
    exp: now + 900,
    ...claims,
  };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const input = `${encodedHeader}.${encodedPayload}`;
  return `${input}.${createHmac('sha256', jwtSecret).update(input).digest('base64url')}`;
}

function authorized(baseUrl, token, path = '/api/v1/auth/me') {
  return fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
}

for (const role of ['Yonetici', 'Resepsiyon']) {
  test(`login supports ${role} and its stored PBKDF2 password`, async (t) => {
    const pool = createPool(account({ role }));
    const baseUrl = await startServer(t, pool);
    const response = await login(baseUrl);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(Object.keys(body).sort(), ['expiresIn', 'token', 'tokenType', 'user']);
    assert.equal(body.tokenType, 'Bearer');
    assert.equal(body.expiresIn, 900);
    assert.deepEqual(body.user, { id: 7, username: 'yonetici', role });
    const claims = JSON.parse(Buffer.from(body.token.split('.')[1], 'base64url').toString());
    assert.equal(claims.exp - claims.iat, 900);
    assert.doesNotMatch(JSON.stringify(body), /passwordHash|sifre_hash|pbkdf2|accountActive|staffActive/);
    const me = await authorized(baseUrl, body.token);
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), { user: body.user });
    const admin = await authorized(baseUrl, body.token, '/api/v1/auth/admin');
    if (role === 'Yonetici') {
      assert.equal(admin.status, 200);
      assert.deepEqual(await admin.json(), { user: body.user });
    } else {
      await expectError(admin, 403, 'FORBIDDEN');
    }
    assert.ok(pool.calls.every(({ sql }) => !/\b(?:UPDATE|INSERT|DELETE)\b/i.test(sql)));
  });
}

for (const invalid of [[], {}, { username: 'yonetici' }, { username: '', password },
  { username: 123, password }, { username: 'yonetici', password: 123 },
  { username: 'x'.repeat(51), password }, { username: 'yonetici', password: '' }]) {
  test(`login validates request ${JSON.stringify(invalid)}`, async (t) => {
    const pool = createPool();
    const baseUrl = await startServer(t, pool);
    await expectError(await login(baseUrl, invalid), 400, 'INVALID_INPUT');
    assert.equal(pool.calls.length, 0);
  });
}

test('unknown username and wrong password return the same public error', async (t) => {
  const baseUrl = await startServer(t);
  const unknown = await expectError(await login(baseUrl, { username: 'unknown', password }), 401, 'INVALID_CREDENTIALS');
  const wrong = await expectError(await login(baseUrl, { username: 'yonetici', password: 'incorrect' }), 401, 'INVALID_CREDENTIALS');
  assert.deepEqual(unknown, wrong);
});

for (const overrides of [{ accountActive: 0 }, { staffActive: 0 }, { role: 'Misafir' },
  { role: 'Admin' }, { passwordHash: 'malformed-password-hash' }]) {
  test(`login refuses an ineligible account ${JSON.stringify(overrides)}`, async (t) => {
    const baseUrl = await startServer(t, createPool(account(overrides)));
    await expectError(await login(baseUrl), 401, 'INVALID_CREDENTIALS');
  });
}

test('login passes SQL injection text as a bound value', async (t) => {
  const pool = createPool();
  const baseUrl = await startServer(t, pool);
  const username = "' OR 1=1 --";
  await expectError(await login(baseUrl, { username, password }), 401, 'INVALID_CREDENTIALS');
  assert.equal(pool.calls.length, 1);
  assert.ok(pool.calls[0].sql.includes('?'));
  assert.ok(!pool.calls[0].sql.includes(username));
  assert.deepEqual(pool.calls[0].parameters, [username]);
});

test('login rate limit rejects the eleventh attempt for the same IP', async (t) => {
  const baseUrl = await startServer(t, createPool(null));
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await expectError(await login(baseUrl), 401, 'INVALID_CREDENTIALS');
  }
  const response = await login(baseUrl);
  await expectError(response, 429, 'TOO_MANY_REQUESTS');
  assert.ok(response.headers.has('retry-after'));
});

for (const path of ['/api/v1/auth/me', '/api/v1/auth/admin']) {
  test(`${path} requires a bearer token`, async (t) => {
    const pool = createPool();
    const baseUrl = await startServer(t, pool);
    await expectError(await fetch(`${baseUrl}${path}`), 401, 'UNAUTHORIZED');
    assert.equal(pool.calls.length, 0);
  });
}

const invalidTokens = [
  ['malformed', 'abc.def.ghi'],
  ['expired', signedToken({ exp: Math.floor(Date.now() / 1000) - 60 })],
  ['future validity', signedToken({ nbf: Math.floor(Date.now() / 1000) + 300 })],
  ['wrong issuer', signedToken({ iss: 'other-service' })],
  ['wrong audience', signedToken({ aud: 'other-api' })],
  ['wrong algorithm', signedToken({}, { alg: 'HS384', typ: 'JWT' })],
  ['invalid subject', signedToken({ sub: 'not-an-id' })],
  ['tampered signature', `${signedToken().split('.').slice(0, 2).join('.')}.invalid`],
];

for (const [scenario, token] of invalidTokens) {
  test(`me rejects a JWT with ${scenario}`, async (t) => {
    const baseUrl = await startServer(t);
    await expectError(await authorized(baseUrl, token), 401, 'UNAUTHORIZED');
  });
}

for (const user of [null, account({ accountActive: 0 }), account({ staffActive: 0 })]) {
  test(`me rechecks account eligibility ${user ? JSON.stringify(user.accountActive === 0 ? 'account disabled' : 'staff disabled') : 'deleted'}`, async (t) => {
    const baseUrl = await startServer(t, createPool(user));
    await expectError(await authorized(baseUrl, signedToken()), 401, 'UNAUTHORIZED');
  });
}

test('admin uses the current database role after a role change', async (t) => {
  const baseUrl = await startServer(t, createPool(account({ role: 'Resepsiyon' })));
  await expectError(await authorized(baseUrl, signedToken({ role: 'Yonetici' }), '/api/v1/auth/admin'), 403, 'FORBIDDEN');
});

for (const operation of ['login', 'me']) {
  test(`${operation} sanitizes an unexpected database failure`, async (t) => {
    const baseUrl = await startServer(t, {
      async execute() {
        throw new Error('fixture-password-secret host=fixture-db SELECT sifre_hash');
      },
    });
    const response = operation === 'login'
      ? await login(baseUrl)
      : await authorized(baseUrl, signedToken());
    const body = await expectError(response, 500, 'INTERNAL_ERROR');
    assert.doesNotMatch(JSON.stringify(body), /fixture-password-secret|fixture-db|SELECT|sifre_hash|stack/);
  });
}
