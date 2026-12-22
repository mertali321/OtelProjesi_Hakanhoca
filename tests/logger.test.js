import assert from 'node:assert/strict';
import { once } from 'node:events';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { createFileLogger } from '../src/utils/logger.js';

async function createTempLogDir(t) {
  const dir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'otel-logger-test-'));
  t.after(async () => {
    await fsPromises.rm(dir, { recursive: true, force: true });
  });
  return dir;
}

async function startServer(t, pool, options = {}) {
  const server = createApp({ pool, ...options }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeIdleConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('createFileLogger writes info to app.log only and error to both app.log and error.log', async (t) => {
  const logDir = await createTempLogDir(t);
  const logger = createFileLogger({ logDir });

  logger.info('SERVER', 'Sunucu basladi', { port: 3003 });
  logger.warn('AUTH', 'Deneme uyarisi', { username: 'resepsiyon' });
  logger.error('API', 'Ornek hata', { code: 'TEST_ERR' });
  await logger.flush();

  const appLog = await fsPromises.readFile(path.join(logDir, 'app.log'), 'utf8');
  const errorLog = await fsPromises.readFile(path.join(logDir, 'error.log'), 'utf8');

  assert.match(appLog, /\[INFO\] \[SERVER\] Sunucu basladi \| \{"port":3003\}/);
  assert.match(appLog, /\[WARN\] \[AUTH\] Deneme uyarisi \| \{"username":"resepsiyon"\}/);
  assert.match(appLog, /\[ERROR\] \[API\] Ornek hata \| \{"code":"TEST_ERR"\}/);

  assert.doesNotMatch(errorLog, /Sunucu basladi/);
  assert.doesNotMatch(errorLog, /Deneme uyarisi/);
  assert.match(errorLog, /\[ERROR\] \[API\] Ornek hata \| \{"code":"TEST_ERR"\}/);
});

test('createFileLogger redacts sensitive keys and inline secrets', async (t) => {
  const logDir = await createTempLogDir(t);
  const logger = createFileLogger({ logDir });

  logger.info('AUTH', 'Bearer gizli-jwt-token password=cok-gizli sifre=1234', {
    username: 'yonetici',
    password: 'ham-parola-degeri',
    sifre_hash: 'hash-degeri',
    authorization: 'Bearer ust-gizli',
    token: 'jwt-gizli',
    'x-rfid-api-key': 'rfid-gizli',
    nested: { apiKey: 'ic-anahtar', ok: true },
  });
  await logger.flush();

  const appLog = await fsPromises.readFile(path.join(logDir, 'app.log'), 'utf8');

  assert.doesNotMatch(
    appLog,
    /gizli-jwt-token|cok-gizli|1234|ham-parola-degeri|hash-degeri|ust-gizli|jwt-gizli|rfid-gizli|ic-anahtar/,
  );
  assert.match(appLog, /Bearer \[REDACTED\]/);
  assert.match(appLog, /password=\[REDACTED\]/);
  assert.match(appLog, /sifre=\[REDACTED\]/);
  assert.match(appLog, /"password":"\[REDACTED\]"/);
  assert.match(appLog, /"sifre_hash":"\[REDACTED\]"/);
  assert.match(appLog, /"authorization":"\[REDACTED\]"/);
  assert.match(appLog, /"token":"\[REDACTED\]"/);
  assert.match(appLog, /"x-rfid-api-key":"\[REDACTED\]"/);
  assert.match(appLog, /"apiKey":"\[REDACTED\]"/);
  assert.match(appLog, /"username":"yonetici"/);
});

test('createFileLogger strips CRLF characters to prevent log injection', async (t) => {
  const logDir = await createTempLogDir(t);
  const logger = createFileLogger({ logDir });

  logger.info('HTTP', 'GET /test\r\n[INFO] [FAKE] enjekte', { note: 'satir1\nsatir2' });
  await logger.flush();

  const appLog = await fsPromises.readFile(path.join(logDir, 'app.log'), 'utf8');
  const lines = appLog.trim().split('\n');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /GET \/test \[INFO\] \[FAKE\] enjekte/);
  assert.match(lines[0], /"note":"satir1 satir2"/);
});

test('createApp logs HTTP requests and sanitized errors without leaking DB secrets', async (t) => {
  const logDir = await createTempLogDir(t);
  const logger = createFileLogger({ logDir });

  const pool = {
    async execute() {
      const error = new Error('password=gizli-parola; host=internal-db');
      error.code = 'PRIVATE_DRIVER_ERROR';
      throw error;
    },
  };

  const baseUrl = await startServer(t, pool, { logger });

  const liveRes = await fetch(`${baseUrl}/api/v1/health/live`);
  assert.equal(liveRes.status, 200);

  const notFoundRes = await fetch(`${baseUrl}/api/v1/unknown?secret=query-secret`);
  assert.equal(notFoundRes.status, 404);

  const staticRes = await fetch(`${baseUrl}/panel/styles.css`);
  assert.ok(staticRes.status === 200 || staticRes.status === 404);

  const readyRes = await fetch(`${baseUrl}/api/v1/health/ready`);
  assert.equal(readyRes.status, 503);

  await logger.flush();

  const appLog = await fsPromises.readFile(path.join(logDir, 'app.log'), 'utf8');
  const errorLog = await fsPromises.readFile(path.join(logDir, 'error.log'), 'utf8');

  assert.match(appLog, /\[INFO\] \[HTTP\] GET \/api\/v1\/health\/live 200 \d+ms/);
  assert.match(appLog, /\[WARN\] \[HTTP\] GET \/api\/v1\/unknown 404 \d+ms/);
  assert.doesNotMatch(appLog, /query-secret/);
  assert.doesNotMatch(appLog, /\/panel\/styles\.css/);

  assert.match(errorLog, /\[ERROR\] \[API\] GET \/api\/v1\/health\/ready 503/);
  assert.match(errorLog, /"code":"DB_UNAVAILABLE"/);
  assert.doesNotMatch(errorLog, /gizli-parola|internal-db|PRIVATE_DRIVER_ERROR/);
  assert.doesNotMatch(appLog, /gizli-parola|internal-db|PRIVATE_DRIVER_ERROR/);
});
