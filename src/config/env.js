import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LOG_DIR = path.resolve(dirname, '../../logs');

function readPort(value, fallback, name) {
  const portText = value ?? String(fallback);
  const port = Number(portText);

  if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} 1 ile 65535 arasında bir tam sayı olmalıdır.`);
  }

  return port;
}

function readConnectionLimit(value, fallback = 10) {
  if (value === undefined || value === '') {
    return fallback;
  }

  const text = String(value).trim();
  const limit = Number(text);

  if (!/^\d+$/.test(text) || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('DB_CONNECTION_LIMIT 1 ile 100 arasında bir tam sayı olmalıdır.');
  }

  return limit;
}

function readSslConfig(env) {
  const rawSsl = env.DB_SSL === undefined ? '0' : String(env.DB_SSL).trim().toLowerCase();

  if (rawSsl === '' || rawSsl === '0' || rawSsl === 'false') {
    return undefined;
  }

  if (rawSsl !== '1' && rawSsl !== 'true') {
    throw new Error('DB_SSL 0 veya 1 olmalıdır.');
  }

  const ssl = { rejectUnauthorized: true, verifyIdentity: true };
  const rawCa = env.DB_SSL_CA?.trim();

  if (rawCa) {
    if (rawCa.includes('-----BEGIN CERTIFICATE-----')) {
      ssl.ca = rawCa.replace(/\\n/g, '\n');
    } else {
      const decoded = Buffer.from(rawCa, 'base64').toString('utf8');
      if (!decoded.includes('-----BEGIN CERTIFICATE-----')) {
        throw new Error('DB_SSL_CA geçerli bir PEM veya Base64 kodlu PEM sertifikası olmalıdır.');
      }
      ssl.ca = decoded;
    }
  }

  return ssl;
}

export function readConfig(env = process.env) {
  if (!env.DB_USER?.trim() || !env.DB_PASSWORD) {
    throw new Error('DB_USER ve DB_PASSWORD ortam değişkenleri gereklidir.');
  }
  if (!env.JWT_SECRET?.trim() || Buffer.byteLength(env.JWT_SECRET, 'utf8') < 32) {
    throw new Error('JWT_SECRET en az 32 bayt olmalıdır.');
  }

  const databaseHost = env.DB_HOST || '127.0.0.1';
  const isLocalDatabase = ['127.0.0.1', 'localhost', 'db'].includes(databaseHost);
  const ssl = readSslConfig(env);

  if (!isLocalDatabase && !ssl) {
    throw new Error('Uzak MySQL bağlantısında DB_SSL=1 ile doğrulanmış TLS zorunludur.');
  }

  const database = {
    host: databaseHost,
    port: readPort(env.DB_PORT, 3306, 'DB_PORT'),
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME || 'OtelYonetimDB',
    connectionLimit: readConnectionLimit(env.DB_CONNECTION_LIMIT, 10),
    // Yalnızca yerel geliştirmede, güvenilen loopback veya Compose ağında kullanılır.
    allowPublicKeyRetrieval: !ssl && isLocalDatabase && env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === '1',
  };

  if (ssl) {
    database.ssl = ssl;
  }

  return {
    host: env.HOST || '127.0.0.1',
    port: readPort(env.PORT, 3000, 'PORT'),
    auth: { jwtSecret: env.JWT_SECRET },
    onlineBookingEnabled: env.ONLINE_BOOKING_ENABLED === '1',
    logDir: env.LOG_DIR?.trim() || DEFAULT_LOG_DIR,
    database,
  };
}

export { readConfig as loadEnv };
