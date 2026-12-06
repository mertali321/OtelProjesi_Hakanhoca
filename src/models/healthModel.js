export function createHealthModel(pool, { onlineBookingEnabled = false } = {}) {
  return {
    async checkDatabase() {
      await pool.execute('SELECT 1');
      // Tablo boş olsa bile sorgu başarılıdır. Eksik tablo ise hata üretir.
      await pool.execute('SELECT 1 FROM OdaTipi LIMIT 1');
      if (onlineBookingEnabled) {
        await pool.execute('SELECT 1 FROM RezervasyonTutma LIMIT 1');
        await pool.execute('SELECT 1 FROM RezervasyonTutmaHizmeti LIMIT 1');
      }
    },
  };
}
