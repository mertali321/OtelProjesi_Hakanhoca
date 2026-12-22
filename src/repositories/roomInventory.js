import { createAppError } from '../utils/errors.js';

/**
 * Amaç: Envanter ve rezervasyon işlemlerini READ COMMITTED izolasyon düzeyinde tek bir transaction içinde çalıştırır.
 * Tablolar: İşlem callback'i içinde kullanılan tüm tablolar (Oda, Rezervasyon, RezervasyonTutma, Konaklama, Odeme vb.).
 * SQL Kuralları: READ COMMITTED izolasyonu ve transaction (BEGIN/COMMIT/ROLLBACK) açar; deadlock (ER_LOCK_DEADLOCK / 1213) durumunda işlemi 1 kez yeniden dener, kilit zaman aşımında 409 CONFLICT üretir.
 */
// The row lock is short-lived. The five-minute window lives in the hold record.
export async function withInventoryTransaction(pool, operation) {
  for (let attempt = 0; ; attempt += 1) {
    const connection = await pool.getConnection();
    let inTransaction = false;
    let destroyed = false;
    try {
      await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await connection.beginTransaction();
      inTransaction = true;
      const result = await operation(connection);
      await connection.commit();
      return result;
    } catch (error) {
      if (inTransaction) {
        try {
          await connection.rollback();
        } catch {
          connection.destroy();
          destroyed = true;
          throw error;
        }
      }
      // A deadlock rolls back the attempted write. Retry the entire operation.
      if (
        inTransaction
        && (error.code === 'ER_LOCK_DEADLOCK' || error.errno === 1213)
        && attempt === 0
      ) {
        continue;
      }
      if (error.code === 'ER_LOCK_DEADLOCK' || error.code === 'ER_LOCK_WAIT_TIMEOUT') {
        throw createAppError('CONFLICT', 'Oda şu anda güncelleniyor. Lütfen tekrar deneyin.', 409);
      }
      throw error;
    } finally {
      if (!destroyed) connection.release();
    }
  }
}

/**
 * Amaç: Belirtilen odayı ve oda tipi kapasitesini işlem sonuna kadar satır kilidiyle getirir.
 * Tablolar: Oda (okuma/kilitleme), OdaTipi (okuma).
 * SQL Kuralları: `FOR UPDATE OF o` satır kilidi kullanarak aynı odaya eş zamanlı rezervasyon, tutma veya check-in çakışmalarını engeller.
 */
export async function lockRoom(connection, roomId) {
  const [rows] = await connection.execute(
    `SELECT o.oda_id AS roomId, o.oda_tipi_id AS roomTypeId,
            t.kapasite AS capacity, o.durum AS status
     FROM Oda AS o
     JOIN OdaTipi AS t ON t.oda_tipi_id = o.oda_tipi_id
     WHERE o.oda_id = ?
     FOR UPDATE OF o`,
    [roomId],
  );
  return rows[0] ?? null;
}

/**
 * Amaç: Bir fiziksel oda ve yarı-açık tarih aralığı için aktif ödenmemiş tutma (hold) sayısı ile kademeli kota sınırını hesaplar.
 * Tablolar: RezervasyonTutma (okuma).
 * SQL Kuralları: 0–5 dakika arası 1 kişi; ödenmeden sitede beklenirse (45 sn heartbeat) en eski aktif tutmaya göre her 5 dakikada kota +1 artar (`1 -> 2 -> 3 -> 4 ...`).
 */
export async function getRoomHoldQuota(connection, {
  roomId, checkIn, checkOut, excludeHoldId = null,
}) {
  const [[row]] = await connection.execute(
    `SELECT COUNT(*) AS activeViewers,
            IF(
              COUNT(*) = 0,
              1,
              1 + FLOOR(GREATEST(0, TIMESTAMPDIFF(SECOND, MIN(h.baslangic_zamani), UTC_TIMESTAMP(6))) / 300)
            ) AS allowedViewers
     FROM RezervasyonTutma AS h
     WHERE h.oda_id = ?
       AND NOT (h.tutma_id <=> ?)
       AND h.rezervasyon_id IS NULL
       AND h.birakilma_zamani IS NULL
       AND (h.bitis_zamani > UTC_TIMESTAMP(6) OR h.son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)
       AND h.giris_tarihi < ? AND h.cikis_tarihi > ?`,
    [roomId, excludeHoldId, checkOut, checkIn],
  );
  return {
    activeViewers: Number(row?.activeViewers ?? 0),
    allowedViewers: Number(row?.allowedViewers ?? 1),
  };
}

/**
 * Amaç: Kilitlenmiş bir odanın verilen tarih aralığı ve kişi sayısı için rezerve edilebilir durumda olduğunu doğrular.
 * Tablolar: Rezervasyon (okuma), RezervasyonTutma (okuma), Konaklama (okuma).
 * SQL Kuralları: Oda durumu/kapasitesi kontrolünden sonra yarı-açık tarih aralığı (`giris < cikis`) ile aktif rezervasyon, `includeHolds && !allowCompetingHolds` iken aktif tutma ve aktif konaklama çakışmalarını denetler.
 */
export async function assertRoomBookable(connection, {
  roomId, checkIn, checkOut, adults, children, excludeHoldId = null, excludeReservationId = null, includeHolds = true, allowCompetingHolds = false,
}, lockedRoom) {
  if (!lockedRoom) {
    throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
  }
  if (['Tadilatta', 'Arizali'].includes(lockedRoom.status)) {
    throw createAppError('ROOM_UNAVAILABLE', 'Oda şu anda rezerve edilemiyor.', 409);
  }
  if (adults + children > lockedRoom.capacity) {
    throw createAppError('ROOM_CAPACITY_EXCEEDED', 'Kişi sayısı oda kapasitesini aşıyor.', 409);
  }

  // Hotel date ranges are half-open. A departure and the next arrival may share a day.
  const checkHolds = includeHolds && !allowCompetingHolds;
  const holdClause = !checkHolds
    ? ''
    : ` OR EXISTS (
         SELECT 1 FROM RezervasyonTutma AS h
         WHERE h.oda_id = ? AND NOT (h.tutma_id <=> ?)
           AND h.rezervasyon_id IS NULL AND h.birakilma_zamani IS NULL
           AND (h.bitis_zamani > UTC_TIMESTAMP(6) OR h.son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)
           AND h.giris_tarihi < ? AND h.cikis_tarihi > ?
       )`;
  const params = !checkHolds
    ? [roomId, excludeReservationId, checkOut, checkIn, roomId, checkOut, checkIn]
    : [roomId, excludeReservationId, checkOut, checkIn, roomId, excludeHoldId, checkOut, checkIn, roomId, checkOut, checkIn];

  const [[{ conflicted }]] = await connection.execute(
    `SELECT (
       EXISTS (
         SELECT 1 FROM Rezervasyon AS r
         WHERE r.oda_id = ? AND NOT (r.rezervasyon_id <=> ?)
           AND COALESCE(r.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
           AND r.giris_tarihi < ? AND r.cikis_tarihi > ?
       )${holdClause} OR EXISTS (
         SELECT 1 FROM Konaklama AS k
         LEFT JOIN Rezervasyon AS r ON r.rezervasyon_id = k.rezervasyon_id
         WHERE k.oda_id = ? AND k.fiili_cikis_zamani IS NULL
           AND NOT (k.durum <=> 'Ayrildi')
           AND k.fiili_giris_zamani < ?
           AND ? < GREATEST(CURRENT_DATE + INTERVAL 1 DAY, COALESCE(r.cikis_tarihi, CURRENT_DATE))
       )
     ) AS conflicted`,
    params,
  );
  if (conflicted) {
    throw createAppError('ROOM_UNAVAILABLE', 'Oda bu tarihlerde artık müsait değil.', 409);
  }
}
