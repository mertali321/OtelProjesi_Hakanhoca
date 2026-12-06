import { createApp } from './app.js';
import { readConfig } from './config/env.js';
import { createDatabasePool } from './config/database.js';

let pool;

try {
  const config = readConfig();
  pool = createDatabasePool(config.database);
  const app = createApp({ pool, auth: config.auth, onlineBookingEnabled: config.onlineBookingEnabled });
  const server = app.listen(config.port, config.host, () => {
    console.log(`Otel API http://${config.host}:${config.port} adresinde dinleniyor.`);
  });

  server.on('error', async () => {
    console.error('HTTP sunucusu başlatılamadı. HOST ve PORT ayarlarını kontrol edin.');
    try {
      await pool.end();
    } catch {
      console.error('Veritabanı bağlantıları kapatılamadı.');
    } finally {
      process.exitCode = 1;
    }
  });

  let shuttingDown = false;

  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log('Sunucu kapatılıyor. Devam eden istekler bekleniyor.');
    const timeout = setTimeout(() => {
      console.error('Sunucu zaman sınırı içinde kapatılamadı.');
      process.exit(1);
    }, 10000);
    timeout.unref();

    // Yeni istek alımı durur. Havuz, devam eden HTTP isteklerinden sonra kapanır.
    server.close(async (error) => {
      try {
        await pool.end();
        if (error) process.exitCode = 1;
      } catch {
        console.error('Veritabanı bağlantıları kapatılamadı.');
        process.exitCode = 1;
      } finally {
        clearTimeout(timeout);
      }
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (error) {
  console.error(error.message);
  if (pool) {
    try {
      await pool.end();
    } catch {
      console.error('Veritabanı bağlantıları kapatılamadı.');
    }
  }
  process.exitCode = 1;
}
