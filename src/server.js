import { createApp } from './app.js';
import { readConfig } from './config/env.js';
import { createDatabasePool } from './config/database.js';
import { createFileLogger } from './utils/logger.js';

let pool;
let logger;

try {
  const config = readConfig();
  logger = createFileLogger({ logDir: config.logDir });
  pool = createDatabasePool(config.database);
  const app = createApp({
    pool,
    auth: config.auth,
    onlineBookingEnabled: config.onlineBookingEnabled,
    logger,
  });
  const server = app.listen(config.port, config.host, () => {
    console.log(`Otel API http://${config.host}:${config.port} adresinde dinleniyor.`);
    logger.info('SERVER', 'Otel API dinleniyor', {
      host: config.host,
      port: config.port,
      logDir: config.logDir,
    });
  });

  server.on('error', async () => {
    const message = 'HTTP sunucusu başlatılamadı. HOST ve PORT ayarlarını kontrol edin.';
    console.error(message);
    logger.error('SERVER', message);
    try {
      await pool.end();
    } catch {
      console.error('Veritabanı bağlantıları kapatılamadı.');
      logger.error('SERVER', 'Veritabanı bağlantıları kapatılamadı.');
    } finally {
      await logger.flush();
      process.exitCode = 1;
    }
  });

  let shuttingDown = false;

  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;

    const message = 'Sunucu kapatılıyor. Devam eden istekler bekleniyor.';
    console.log(message);
    logger.info('SERVER', message);
    const timeout = setTimeout(async () => {
      console.error('Sunucu zaman sınırı içinde kapatılamadı.');
      logger.error('SERVER', 'Sunucu zaman sınırı içinde kapatılamadı.');
      await logger.flush();
      process.exit(1);
    }, 10000);
    timeout.unref();

    // Yeni istek alımı durur. Havuz, devam eden HTTP isteklerinden sonra kapanır.
    server.close(async (error) => {
      try {
        await pool.end();
        if (error) {
          logger.error('SERVER', 'Sunucu kapanırken hata oluştu.');
          process.exitCode = 1;
        }
      } catch {
        console.error('Veritabanı bağlantıları kapatılamadı.');
        logger.error('SERVER', 'Veritabanı bağlantıları kapatılamadı.');
        process.exitCode = 1;
      } finally {
        clearTimeout(timeout);
        await logger.flush();
      }
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (error) {
  console.error(error.message);
  logger?.error('SERVER', 'Sunucu başlatılırken hata oluştu.', { errorName: error?.name || 'Error' });
  if (pool) {
    try {
      await pool.end();
    } catch {
      console.error('Veritabanı bağlantıları kapatılamadı.');
      logger?.error('SERVER', 'Veritabanı bağlantıları kapatılamadı.');
    }
  }
  await logger?.flush();
  process.exitCode = 1;
}
