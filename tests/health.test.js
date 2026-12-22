import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';

async function startServer(t, pool, options = {}) {
  const server = createApp({ pool, ...options }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeIdleConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function createPool() {
  const queries = [];
  return {
    queries,
    async execute(sql) {
      queries.push(sql);
      return [[{ result: 1 }], []];
    },
  };
}

test('GET / returns the Turkish gateway and health addresses', async (t) => {
  const pool = createPool();
  const baseUrl = await startServer(t, pool);
  const response = await fetch(baseUrl);

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(await response.json(), {
    name: 'Otel Yönetim Sistemi',
    status: 'ok',
    endpoints: {
      liveness: '/api/v1/health/live',
      readiness: '/api/v1/health/ready',
    },
  });
  assert.deepEqual(pool.queries, []);
});

test('GET /api/v1/health/live succeeds without querying MySQL', async (t) => {
  const pool = createPool();
  const baseUrl = await startServer(t, pool);
  const response = await fetch(`${baseUrl}/api/v1/health/live`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
  assert.deepEqual(pool.queries, []);
});

test('GET /api/v1/health/ready checks connectivity and the expected schema', async (t) => {
  const pool = createPool();
  const baseUrl = await startServer(t, pool);
  const response = await fetch(`${baseUrl}/api/v1/health/ready`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ready' });
  assert.deepEqual(pool.queries, ['SELECT 1', 'SELECT 1 FROM OdaTipi LIMIT 1']);
});

test('readiness accepts an initialized schema with no room types', async (t) => {
  const baseUrl = await startServer(t, {
    async execute() {
      return [[], []];
    },
  });
  const response = await fetch(`${baseUrl}/api/v1/health/ready`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ready' });
});

test('online readiness returns 503 when the campaign schema has not been installed', async (t) => {
  const pool = {
    async execute(sql) {
      if (sql.includes('kampanya_etiketi')) throw new Error('Unknown column');
      return [[], []];
    },
  };
  const baseUrl = await startServer(t, pool, { onlineBookingEnabled: true });
  const response = await fetch(`${baseUrl}/api/v1/health/ready`);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'DB_UNAVAILABLE');
});

for (const failurePoint of ['connection', 'schema']) {
  test(`readiness returns a sanitized 503 for a ${failurePoint} failure`, async (t) => {
    const queries = [];
    const baseUrl = await startServer(t, {
      async execute(sql) {
        queries.push(sql);
        if (failurePoint === 'connection' || queries.length === 2) {
          const error = new Error('password=private-test-password; host=private-db-host; SELECT private_column');
          error.code = 'PRIVATE_DRIVER_ERROR';
          throw error;
        }
        return [[{ result: 1 }], []];
      },
    });
    const response = await fetch(`${baseUrl}/api/v1/health/ready`);
    const body = await response.text();

    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(body), {
      error: {
        code: 'DB_UNAVAILABLE',
        message: 'Veritabanı bağlantısı veya şema doğrulaması başarısız.',
      },
    });
    assert.doesNotMatch(body, /private-test-password|private-db-host|private_column|PRIVATE_DRIVER_ERROR|stack/);
    assert.equal(queries.length, failurePoint === 'connection' ? 1 : 2);
  });
}

test('an unknown route returns the shared JSON 404 format', async (t) => {
  const pool = createPool();
  const baseUrl = await startServer(t, pool);
  const response = await fetch(`${baseUrl}/api/v1/unknown`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { code: 'NOT_FOUND', message: 'İstenen adres bulunamadı.' },
  });
  assert.deepEqual(pool.queries, []);
});

test('invalid JSON receives a sanitized JSON 400 response', async (t) => {
  const baseUrl = await startServer(t, createPool());
  const response = await fetch(`${baseUrl}/api/v1/health/ready`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"private-test-field":',
  });
  const body = await response.text();

  assert.equal(response.status, 400);
  assert.equal(JSON.parse(body).error.code, 'INVALID_JSON');
  assert.equal(typeof JSON.parse(body).error.message, 'string');
  assert.doesNotMatch(body, /private-test-field|SyntaxError|stack/);
});

test('a JSON body over the configured limit receives a 413 response', async (t) => {
  const pool = createPool();
  const baseUrl = await startServer(t, pool);
  const response = await fetch(`${baseUrl}/api/v1/health/ready`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: 'x'.repeat(17 * 1024) }),
  });

  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), {
    error: {
      code: 'PAYLOAD_TOO_LARGE',
      message: 'İstek gövdesi izin verilen boyutu aşıyor.',
    },
  });
  assert.deepEqual(pool.queries, []);
});

test('readConfig enforces verified TLS with verifyIdentity for remote MySQL hosts', () => {
  const baseEnv = {
    DB_USER: 'otel_app',
    DB_PASSWORD: 'test-password',
    JWT_SECRET: 's'.repeat(32),
  };

  assert.throws(
    () => readConfig({ ...baseEnv, DB_HOST: 'db.example.com', DB_SSL: '0' }),
    /DB_SSL=1/,
  );

  const remote = readConfig({ ...baseEnv, DB_HOST: 'db.example.com', DB_SSL: '1' });
  assert.deepEqual(remote.database.ssl, { rejectUnauthorized: true, verifyIdentity: true });
});
