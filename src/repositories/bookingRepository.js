import { randomBytes } from 'node:crypto';
import { createAppError } from '../utils/errors.js';
import { moneyToCents } from '../services/bookingService.js';
import { lockRoom, assertRoomBookable, getRoomHoldQuota, withInventoryTransaction } from './roomInventory.js';

const ACTIVE_HOLD_FILTER = `h.rezervasyon_id IS NULL AND h.birakilma_zamani IS NULL
  AND (h.bitis_zamani > UTC_TIMESTAMP(6) OR h.son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)`;

const HOLD_SLOT_OPEN_SQL = `COALESCE((
  SELECT COUNT(*) < IF(
    COUNT(*) = 0,
    1,
    1 + FLOOR(GREATEST(0, TIMESTAMPDIFF(SECOND, MIN(h.baslangic_zamani), UTC_TIMESTAMP(6))) / 300)
  )
  FROM RezervasyonTutma h
  WHERE h.oda_id = o.oda_id
    AND ${ACTIVE_HOLD_FILTER}
    AND h.giris_tarihi < ? AND h.cikis_tarihi > ?
), 1) = 1`;

const holdColumns = `tutma_id AS id, oda_id AS roomId,
  DATE_FORMAT(giris_tarihi, '%Y-%m-%d') AS checkIn,
  DATE_FORMAT(cikis_tarihi, '%Y-%m-%d') AS checkOut,
  yetiskin_sayisi AS adults, cocuk_sayisi AS children,
  oda_tutari AS roomPrice, toplam_tutar AS totalPrice,
  DATE_FORMAT(bitis_zamani, '%Y-%m-%dT%H:%i:%s.%fZ') AS expiresAt,
  (bitis_zamani <= UTC_TIMESTAMP(6) AND son_gorulme_zamani <= UTC_TIMESTAMP(6) - INTERVAL 45 SECOND) AS expired,
  GREATEST(0, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(6), bitis_zamani)) AS exclusiveRemainingSeconds,
  birakilma_zamani AS releasedAt, rezervasyon_id AS reservationId`;

const reservationColumns = `r.rezervasyon_id AS id, r.rezervasyon_kodu AS code, r.oda_id AS roomId,
  o.oda_tipi_id AS roomTypeId, t.tip_adi AS roomTypeName,
  DATE_FORMAT(r.giris_tarihi, '%Y-%m-%d') AS checkIn,
  DATE_FORMAT(r.cikis_tarihi, '%Y-%m-%d') AS checkOut, r.toplam_tutar AS totalPrice, r.durum AS status`;

const cancelReservationColumns = `rezervasyon_id AS id, rezervasyon_kodu AS code, oda_id AS roomId,
  DATE_FORMAT(giris_tarihi, '%Y-%m-%d') AS checkIn,
  DATE_FORMAT(cikis_tarihi, '%Y-%m-%d') AS checkOut, toplam_tutar AS totalPrice, durum AS status`;

function unavailable() {
  return createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon tutma kaydı bulunamadı.', 404);
}

function mapReservation(row) {
  const mapped = { ...row, id: Number(row.id), roomId: Number(row.roomId), totalPrice: Number(row.totalPrice) };
  if (row.roomTypeId !== undefined) mapped.roomTypeId = Number(row.roomTypeId);
  return mapped;
}

function mapRoomTypeItem(row, includedByType, { priced = false } = {}) {
  const id = Number(row.id);
  const defaultPrice = Number(row.defaultPrice);
  return {
    id,
    name: row.name,
    description: row.description ?? null,
    capacity: Number(row.capacity),
    bedCount: Number(row.bedCount),
    squareMeters: row.squareMeters !== null ? Number(row.squareMeters) : null,
    defaultPrice,
    campaignBadge: row.campaignBadge ?? null,
    includedServices: includedByType.get(id) ?? [],
    roomPrice: priced ? Number(row.roomPrice) : defaultPrice,
    available: priced ? Boolean(row.available) : null,
  };
}

/**
 * Amaç: İşlem boyunca müşteri kaydını kilitleyerek aynı müşterinin eş zamanlı tutma (hold) oluşturmasını önler.
 * Tablolar: Misafir (okuma/kilitleme).
 * SQL Kuralları: `FOR UPDATE` satır kilidi kullanır; kayıt bulunamazsa 401 UNAUTHORIZED fırlatır.
 */
async function lockCustomer(connection, customer) {
  const [rows] = await connection.execute('SELECT misafir_id FROM Misafir WHERE misafir_id = ? FOR UPDATE', [customer.guestId]);
  if (!rows[0]) throw createAppError('UNAUTHORIZED', 'Müşteri hesabı bulunamadı.', 401);
}

/**
 * Amaç: Müşteriye ait belirli bir tutma (hold) kaydını isteğe bağlı satır kilidiyle okur.
 * Tablolar: RezervasyonTutma (okuma).
 * SQL Kuralları: `lock: true` verildiğinde `FOR UPDATE` satır kilidi uygular; sürenin dolup dolmadığını `UTC_TIMESTAMP(6)` ile hesaplar.
 */
async function readHold(connection, customer, id, { lock = false } = {}) {
  const [rows] = await connection.execute(
    `SELECT ${holdColumns} FROM RezervasyonTutma WHERE tutma_id = ? AND misafir_id = ?${lock ? ' FOR UPDATE' : ''}`,
    [id, customer.guestId],
  );
  return rows[0] ?? null;
}

/**
 * Amaç: Tutma (hold) kaydına eklenmiş ek hizmetlerin anlık fiyat özetini listeler.
 * Tablolar: RezervasyonTutmaHizmeti (okuma), EkHizmet (okuma).
 * SQL Kuralları: EkHizmet ile JOIN yaparak hizmet adını ve dondurulmuş birim fiyatı getirir.
 */
async function holdServices(connection, id) {
  const [rows] = await connection.execute(
    `SELECT h.hizmet_id AS serviceId, e.hizmet_adi AS name, h.adet AS quantity, h.birim_fiyat AS unitPrice
     FROM RezervasyonTutmaHizmeti h JOIN EkHizmet e ON e.hizmet_id = h.hizmet_id
     WHERE h.tutma_id = ? ORDER BY h.hizmet_id`, [id],
  );
  return rows.map((row) => {
    const unitPrice = Number(row.unitPrice);
    return {
      serviceId: Number(row.serviceId),
      name: row.name,
      quantity: Number(row.quantity),
      unitPrice,
      complimentary: unitPrice === 0,
    };
  });
}

async function touchActiveHold(connection, id) {
  const [result] = await connection.execute(
    `UPDATE RezervasyonTutma SET son_gorulme_zamani = UTC_TIMESTAMP(6)
     WHERE tutma_id = ?
       AND (bitis_zamani > UTC_TIMESTAMP(6) OR son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)
       AND birakilma_zamani IS NULL AND rezervasyon_id IS NULL`, [id],
  );
  if (result.affectedRows !== 1) {
    throw createAppError('HOLD_EXPIRED', 'Seçtiğiniz oda başka bir misafir tarafından rezerve edildi veya oturum sona erdi.', 410);
  }
}

async function presentHold(connection, hold) {
  const [[meta]] = await connection.execute(
    `SELECT o.oda_tipi_id AS roomTypeId, t.tip_adi AS roomTypeName, t.kampanya_etiketi AS campaignBadge
     FROM Oda o JOIN OdaTipi t ON t.oda_tipi_id = o.oda_tipi_id
     WHERE o.oda_id = ?`,
    [hold.roomId],
  );
  const quota = await getRoomHoldQuota(connection, {
    roomId: Number(hold.roomId),
    checkIn: hold.checkIn,
    checkOut: hold.checkOut,
  });
  return {
    id: hold.id,
    roomId: Number(hold.roomId),
    roomTypeId: Number(meta?.roomTypeId ?? 0),
    roomTypeName: meta?.roomTypeName ?? null,
    campaignBadge: meta?.campaignBadge ?? null,
    checkIn: hold.checkIn,
    checkOut: hold.checkOut,
    adults: Number(hold.adults),
    children: Number(hold.children),
    expiresAt: hold.expiresAt,
    exclusiveRemainingSeconds: Number(hold.exclusiveRemainingSeconds ?? 0),
    activeViewers: quota.activeViewers,
    allowedViewers: quota.allowedViewers,
    roomPrice: Number(hold.roomPrice),
    totalPrice: Number(hold.totalPrice),
    services: await holdServices(connection, hold.id),
  };
}

/**
 * Amaç: Müşterinin süresi dolmamış veya canlı heartbeat ile aktif kalan tutma kaydını bulur.
 * Tablolar: RezervasyonTutma (okuma).
 * SQL Kuralları: `birakilma_zamani IS NULL`, `rezervasyon_id IS NULL` ve `(bitis_zamani > UTC_TIMESTAMP(6) OR son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)` koşullarını uygular.
 */
async function currentActiveHold(connection, customer) {
  const [rows] = await connection.execute(
    `SELECT ${holdColumns} FROM RezervasyonTutma
     WHERE misafir_id = ? AND birakilma_zamani IS NULL AND rezervasyon_id IS NULL
       AND (bitis_zamani > UTC_TIMESTAMP(6) OR son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)
     ORDER BY bitis_zamani DESC LIMIT 1`, [customer.guestId],
  );
  return rows[0] ?? null;
}

/**
 * Amaç: Belirtilen oda tipi için kampanya/ücretsiz dahil edilen ek hizmet kimliklerini listeler.
 * Tablolar: OdaTipiUcretsizHizmet (okuma).
 * SQL Kuralları: `oda_tipi_id` filtresiyle ücretsiz hizmet kimliklerini okur.
 */
async function roomTypeFreeServiceIds(connection, roomTypeId) {
  const [rows] = await connection.execute(
    'SELECT hizmet_id AS serviceId FROM OdaTipiUcretsizHizmet WHERE oda_tipi_id = ? ORDER BY hizmet_id',
    [roomTypeId],
  );
  return rows.map((row) => Number(row.serviceId));
}

/**
 * Amaç: Oda tipi veya fiziksel oda tercihine göre kilit altında uygun fiziksel odayı seçer ve kademeli 5 dakikalık kotayı doğrular.
 * Tablolar: Oda, OdaTipi, Rezervasyon, Konaklama, RezervasyonTutma (okuma/kilitleme).
 * SQL Kuralları: Önce boş (`activeViewers ASC, oda_id ASC`) odaları aday alır, ardından `lockRoom` (`FOR UPDATE OF o`) ile kilitleyip `assertRoomBookable` ve `getRoomHoldQuota` kotasını tekrar denetler.
 */
async function selectRoomForHold(connection, data) {
  if (data.roomId !== null) {
    const room = await lockRoom(connection, data.roomId);
    if (!room) throw unavailable();
    if (data.roomTypeId !== null && Number(room.roomTypeId) !== data.roomTypeId) {
      throw createAppError('ROOM_UNAVAILABLE', 'Bu tarihlerde rezervasyon için uygun oda kalmamıştır.', 409);
    }
    try {
      await assertRoomBookable(connection, { ...data, roomId: data.roomId, allowCompetingHolds: true }, room);
    } catch (error) {
      if (error.status === 409) {
        throw createAppError('ROOM_UNAVAILABLE', 'Bu tarihlerde rezervasyon için uygun oda kalmamıştır.', 409);
      }
      throw error;
    }
    const quota = await getRoomHoldQuota(connection, {
      roomId: data.roomId, checkIn: data.checkIn, checkOut: data.checkOut,
    });
    if (quota.activeViewers >= quota.allowedViewers) {
      throw createAppError('ROOM_UNAVAILABLE', 'Bu tarihlerde rezervasyon için uygun oda kalmamıştır.', 409);
    }
    return room;
  }

  const [candidates] = await connection.execute(
    `SELECT o.oda_id AS roomId,
       COALESCE((
         SELECT COUNT(*)
         FROM RezervasyonTutma h
         WHERE h.oda_id = o.oda_id AND ${ACTIVE_HOLD_FILTER}
           AND h.giris_tarihi < ? AND h.cikis_tarihi > ?
       ), 0) AS activeViewers,
       COALESCE((
         SELECT IF(
           COUNT(*) = 0,
           1,
           1 + FLOOR(GREATEST(0, TIMESTAMPDIFF(SECOND, MIN(h.baslangic_zamani), UTC_TIMESTAMP(6))) / 300)
         )
         FROM RezervasyonTutma h
         WHERE h.oda_id = o.oda_id AND ${ACTIVE_HOLD_FILTER}
           AND h.giris_tarihi < ? AND h.cikis_tarihi > ?
       ), 1) AS allowedViewers
     FROM Oda o
     JOIN OdaTipi t ON t.oda_tipi_id = o.oda_tipi_id
     WHERE o.oda_tipi_id = ?
       AND t.kapasite >= ?
       AND COALESCE(o.durum, 'Bos') NOT IN ('Tadilatta', 'Arizali')
       AND NOT EXISTS (
         SELECT 1 FROM Rezervasyon r
         WHERE r.oda_id = o.oda_id
           AND COALESCE(r.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
           AND r.giris_tarihi < ? AND r.cikis_tarihi > ?
       )
       AND NOT EXISTS (
         SELECT 1 FROM Konaklama k
         LEFT JOIN Rezervasyon r ON r.rezervasyon_id = k.rezervasyon_id
         WHERE k.oda_id = o.oda_id AND k.fiili_cikis_zamani IS NULL
           AND NOT (k.durum <=> 'Ayrildi')
           AND k.fiili_giris_zamani < ?
           AND ? < GREATEST(CURRENT_DATE + INTERVAL 1 DAY, COALESCE(r.cikis_tarihi, CURRENT_DATE))
       )
     HAVING activeViewers < allowedViewers
     ORDER BY activeViewers ASC, o.oda_id ASC`,
    [
      data.checkOut, data.checkIn,
      data.checkOut, data.checkIn,
      data.roomTypeId,
      data.adults + data.children,
      data.checkOut, data.checkIn,
      data.checkOut, data.checkIn,
    ],
  );

  for (const candidate of candidates) {
    const roomId = Number(candidate.roomId);
    const room = await lockRoom(connection, roomId);
    if (!room) continue;
    if (Number(room.roomTypeId) !== data.roomTypeId) continue;
    try {
      await assertRoomBookable(connection, { ...data, roomId, allowCompetingHolds: true }, room);
    } catch (error) {
      if (error.status === 409) continue;
      throw error;
    }
    const quota = await getRoomHoldQuota(connection, {
      roomId, checkIn: data.checkIn, checkOut: data.checkOut,
    });
    if (quota.activeViewers < quota.allowedViewers) return room;
  }

  throw createAppError('ROOM_UNAVAILABLE', 'Bu tarihlerde rezervasyon için uygun oda kalmamıştır.', 409);
}

function expectedHoldServices(requestedServices, freeServiceIds) {
  const map = new Map(requestedServices.map((item) => [item.serviceId, item.quantity]));
  for (const freeId of freeServiceIds) {
    if (!map.has(freeId)) map.set(freeId, 1);
  }
  return [...map.entries()]
    .map(([serviceId, quantity]) => ({ serviceId, quantity }))
    .sort((a, b) => a.serviceId - b.serviceId);
}

export function createBookingRepository(pool) {
  /**
   * Amaç: Müşteriye ait tutma kaydı ve ilgili oda üzerinde kilit sırasını koruyarak transaction çalıştırır.
   * Tablolar: Misafir, RezervasyonTutma, Oda (okuma/kilitleme).
   * SQL Kuralları: Deadlock önlemek için önce müşteri (`FOR UPDATE`), sonra oda (`FOR UPDATE OF o`), ardından tutma (`FOR UPDATE`) sırasıyla kilit alır.
   */
  async function ownedHoldTransaction(customer, id, action) {
    return withInventoryTransaction(pool, async (connection) => {
      await lockCustomer(connection, customer);
      const candidate = await readHold(connection, customer, id);
      if (!candidate) throw unavailable();
      const room = await lockRoom(connection, Number(candidate.roomId));
      const hold = await readHold(connection, customer, id, { lock: true });
      if (!hold) throw unavailable();
      return action(connection, hold, room);
    });
  }

  return {
    /**
     * Amaç: Oda tiplerini vitrin modunda veya tarihli müsaitlik/fiyat bilgisiyle listeler; fiziksel oda numarası ve oda adedi döndürmez.
     * Tablolar: OdaTipi, OdaTipiUcretsizHizmet, EkHizmet, Oda, Rezervasyon, RezervasyonTutma, Konaklama (okuma).
     * SQL Kuralları: Tarihli aramada `fn_oda_tutari` ile fiyat hesaplar; `Rezervasyon`, `Konaklama` çakışması olmayan ve aktif tutması olmayan en az 1 oda varsa `available: true` döndürür.
     */
    async roomTypes({ checkIn, checkOut, roomTypeId = null, adults = 1, children = 0 }) {
      const [serviceRows] = await pool.execute(
        `SELECT otuh.oda_tipi_id AS roomTypeId, e.hizmet_id AS id, e.hizmet_adi AS name,
                e.kategori AS category, e.birim_fiyat AS normalUnitPrice
         FROM OdaTipiUcretsizHizmet otuh
         JOIN EkHizmet e ON e.hizmet_id = otuh.hizmet_id
         ORDER BY otuh.oda_tipi_id, e.hizmet_id`,
      );
      const includedByType = new Map();
      for (const row of serviceRows) {
        const typeId = Number(row.roomTypeId);
        if (!includedByType.has(typeId)) includedByType.set(typeId, []);
        includedByType.get(typeId).push({
          id: Number(row.id),
          name: row.name,
          category: row.category ?? null,
          normalUnitPrice: Number(row.normalUnitPrice),
        });
      }

      if (!checkIn || !checkOut) {
        const [rows] = await pool.execute(
          `SELECT t.oda_tipi_id AS id, t.tip_adi AS name, t.aciklama AS description,
                  t.kapasite AS capacity, t.yatak_sayisi AS bedCount, t.metrekare AS squareMeters,
                  t.varsayilan_fiyat AS defaultPrice, t.kampanya_etiketi AS campaignBadge
           FROM OdaTipi t
           WHERE (? IS NULL OR t.oda_tipi_id = ?)
           ORDER BY t.oda_tipi_id`,
          [roomTypeId, roomTypeId],
        );
        return {
          items: rows.map((row) => mapRoomTypeItem(row, includedByType)),
        };
      }

      const [rows] = await pool.execute(
        `SELECT t.oda_tipi_id AS id, t.tip_adi AS name, t.aciklama AS description,
                t.kapasite AS capacity, t.yatak_sayisi AS bedCount, t.metrekare AS squareMeters,
                t.varsayilan_fiyat AS defaultPrice, t.kampanya_etiketi AS campaignBadge,
                fn_oda_tutari(t.oda_tipi_id, ?, ?) AS roomPrice,
                (t.kapasite >= ? AND EXISTS (
                  SELECT 1 FROM Oda o
                  WHERE o.oda_tipi_id = t.oda_tipi_id
                    AND COALESCE(o.durum, 'Bos') NOT IN ('Tadilatta', 'Arizali')
                    AND NOT EXISTS (
                      SELECT 1 FROM Rezervasyon r
                      WHERE r.oda_id = o.oda_id
                        AND COALESCE(r.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
                        AND r.giris_tarihi < ? AND r.cikis_tarihi > ?
                    )
                    AND NOT EXISTS (
                      SELECT 1 FROM Konaklama k
                      LEFT JOIN Rezervasyon r ON r.rezervasyon_id = k.rezervasyon_id
                      WHERE k.oda_id = o.oda_id AND k.fiili_cikis_zamani IS NULL
                        AND NOT (k.durum <=> 'Ayrildi')
                        AND k.fiili_giris_zamani < ?
                        AND ? < GREATEST(CURRENT_DATE + INTERVAL 1 DAY, COALESCE(r.cikis_tarihi, CURRENT_DATE))
                    )
                    AND ${HOLD_SLOT_OPEN_SQL}
                )) AS available
         FROM OdaTipi t
         WHERE (? IS NULL OR t.oda_tipi_id = ?)
         ORDER BY t.oda_tipi_id`,
        [
          checkIn, checkOut,
          adults + children,
          checkOut, checkIn,
          checkOut, checkIn,
          checkOut, checkIn,
          roomTypeId, roomTypeId,
        ],
      );
      return {
        items: rows.map((row) => mapRoomTypeItem(row, includedByType, { priced: true })),
      };
    },

    /**
     * Amaç: Çevrimiçi rezervasyon için tarih, oda tipi ve kişi sayısına göre müsait odaları ve fiyatlarını listeler.
     * Tablolar: Oda, OdaTipi, Rezervasyon, RezervasyonTutma, Konaklama (okuma).
     * SQL Kuralları: `fn_oda_tutari` veritabanı fonksiyonunu çağırır; aktif rezervasyon, aktif konaklama ve aktif tutması olan odaları eler.
     */
    async availability({ checkIn, checkOut, roomTypeId, adults, children }) {
      const [rows] = await pool.execute(
        `SELECT o.oda_id AS roomId, o.oda_numarasi AS roomNumber, t.tip_adi AS roomTypeName,
           t.kapasite AS capacity, fn_oda_tutari(o.oda_tipi_id, ?, ?) AS roomPrice
         FROM Oda o JOIN OdaTipi t ON t.oda_tipi_id = o.oda_tipi_id
         WHERE (? IS NULL OR o.oda_tipi_id = ?) AND t.kapasite >= ?
           AND COALESCE(o.durum, 'Bos') NOT IN ('Tadilatta', 'Arizali')
           AND NOT EXISTS (SELECT 1 FROM Rezervasyon r WHERE r.oda_id = o.oda_id
             AND COALESCE(r.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
             AND r.giris_tarihi < ? AND r.cikis_tarihi > ?)
           AND ${HOLD_SLOT_OPEN_SQL}
           AND NOT EXISTS (SELECT 1 FROM Konaklama k LEFT JOIN Rezervasyon r ON r.rezervasyon_id = k.rezervasyon_id
             WHERE k.oda_id = o.oda_id AND k.fiili_cikis_zamani IS NULL AND NOT (k.durum <=> 'Ayrildi')
             AND k.fiili_giris_zamani < ? AND ? < GREATEST(CURRENT_DATE + INTERVAL 1 DAY, COALESCE(r.cikis_tarihi, CURRENT_DATE)))
         ORDER BY o.oda_numarasi`,
        [checkIn, checkOut, roomTypeId, roomTypeId, adults + children, checkOut, checkIn, checkOut, checkIn, checkOut, checkIn],
      );
      return { items: rows.map((row) => ({ ...row, roomId: Number(row.roomId), capacity: Number(row.capacity), roomPrice: Number(row.roomPrice) })) };
    },

    /**
     * Amaç: Çevrimiçi rezervasyon adımında seçilebilecek ek hizmet katalog listesini döndürür.
     * Tablolar: EkHizmet (okuma).
     * SQL Kuralları: Hizmetleri `hizmet_id` sırasıyla kategori ve açıklama alanlarıyla okur.
     */
    async services() {
      const [rows] = await pool.execute(
        'SELECT hizmet_id AS id, hizmet_adi AS name, kategori AS category, birim_fiyat AS unitPrice, aciklama AS description FROM EkHizmet ORDER BY hizmet_id',
      );
      return {
        items: rows.map((row) => ({
          id: Number(row.id),
          name: row.name,
          category: row.category ?? null,
          unitPrice: Number(row.unitPrice),
          description: row.description ?? null,
        })),
      };
    },

    /**
     * Amaç: Seçilen oda veya oda tipi ve ek hizmetler için kısa transaction kilidi altında geçici tutma (hold) kaydı oluşturur veya aynı isteği idempotent döndürür.
     * Tablolar: Misafir (kilitleme), Oda (kilitleme), OdaTipiUcretsizHizmet (okuma), EkHizmet (paylaşımlı okuma), RezervasyonTutma (yazma), RezervasyonTutmaHizmeti (yazma).
     * SQL Kuralları: Transaction içinde müşteri ve oda kilidi alır, oda tipine özel ücretsiz hizmetleri `0.00` birim fiyatla ekler, ücretli hizmetleri `FOR SHARE` ile dondurur ve `baslangic_zamani`, `bitis_zamani`, `son_gorulme_zamani` yazar.
     */
    async createHold(customer, data) {
      return withInventoryTransaction(pool, async (connection) => {
        await lockCustomer(connection, customer);
        const existing = await currentActiveHold(connection, customer);
        if (existing) {
          const room = await lockRoom(connection, Number(existing.roomId));
          const current = await readHold(connection, customer, existing.id, { lock: true });
          const freeServiceIds = await roomTypeFreeServiceIds(connection, Number(room.roomTypeId));
          const services = await holdServices(connection, current.id);
          const actual = services.map(({ serviceId, quantity }) => ({ serviceId, quantity }));
          const expected = expectedHoldServices(data.services, freeServiceIds);
          const targetMatches = data.roomId !== null
            ? Number(current.roomId) === data.roomId && (data.roomTypeId === null || Number(room.roomTypeId) === data.roomTypeId)
            : Number(room.roomTypeId) === data.roomTypeId;
          const same = targetMatches && current.checkIn === data.checkIn && current.checkOut === data.checkOut
            && Number(current.adults) === data.adults && Number(current.children) === data.children
            && JSON.stringify(actual) === JSON.stringify(expected);
          if (!same) throw createAppError('ACTIVE_HOLD_EXISTS', 'Devam eden rezervasyonunuzu tamamlayın veya bırakın.', 409);
          if (!Number(current.expired) && !current.releasedAt && !current.reservationId) {
            await touchActiveHold(connection, current.id);
            return { hold: await presentHold(connection, current) };
          }
          throw createAppError('HOLD_EXPIRED', 'Rezervasyon süresi doldu. Yeniden oda seçin.', 410);
        }

        const room = await selectRoomForHold(connection, data);
        const [priceRows] = await connection.execute('SELECT fn_oda_tutari(?, ?, ?) AS price', [room.roomTypeId, data.checkIn, data.checkOut]);
        const roomCents = moneyToCents(priceRows[0].price);
        let totalCents = roomCents;
        const freeServiceIds = await roomTypeFreeServiceIds(connection, Number(room.roomTypeId));
        const freeSet = new Set(freeServiceIds);
        const requestedMap = new Map(data.services.map((item) => [item.serviceId, item.quantity]));
        const snapshots = [];

        for (const freeId of freeServiceIds) {
          snapshots.push({
            serviceId: freeId,
            quantity: requestedMap.get(freeId) ?? 1,
            unitPrice: '0.00',
          });
        }
        for (const selected of data.services) {
          if (freeSet.has(selected.serviceId)) continue;
          const [rows] = await connection.execute('SELECT hizmet_adi AS name, birim_fiyat AS unitPrice FROM EkHizmet WHERE hizmet_id = ? FOR SHARE', [selected.serviceId]);
          if (!rows[0]) throw createAppError('RESOURCE_NOT_FOUND', 'Ek hizmet bulunamadı.', 404);
          const cents = moneyToCents(rows[0].unitPrice);
          totalCents += cents * selected.quantity;
          snapshots.push({ ...selected, unitPrice: (cents / 100).toFixed(2) });
        }
        snapshots.sort((a, b) => a.serviceId - b.serviceId);
        moneyToCents((totalCents / 100).toFixed(2));

        const id = randomBytes(16).toString('hex');
        await connection.execute(
          `INSERT INTO RezervasyonTutma (tutma_id, misafir_id, oda_id, giris_tarihi, cikis_tarihi,
           yetiskin_sayisi, cocuk_sayisi, oda_tutari, toplam_tutar,
           baslangic_zamani, bitis_zamani, son_gorulme_zamani)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE, UTC_TIMESTAMP(6))`,
          [id, customer.guestId, Number(room.roomId), data.checkIn, data.checkOut, data.adults, data.children, (roomCents / 100).toFixed(2), (totalCents / 100).toFixed(2)],
        );
        for (const snapshot of snapshots) {
          await connection.execute('INSERT INTO RezervasyonTutmaHizmeti (tutma_id, hizmet_id, adet, birim_fiyat) VALUES (?, ?, ?, ?)', [id, snapshot.serviceId, snapshot.quantity, snapshot.unitPrice]);
        }
        return { hold: await presentHold(connection, await readHold(connection, customer, id)) };
      });
    },

    /**
     * Amaç: Müşterinin varsa geçerli aktif tutma (hold) kaydını ve hizmetlerini getirir.
     * Tablolar: Misafir (kilitleme), RezervasyonTutma (okuma), RezervasyonTutmaHizmeti (okuma).
     * SQL Kuralları: Transaction içinde `lockCustomer` ile müşteri satırını kilitler ve `UTC_TIMESTAMP(6)` ile aktif tutmayı okur.
     */
    async currentHold(customer) {
      return withInventoryTransaction(pool, async (connection) => {
        await lockCustomer(connection, customer);
        const hold = await currentActiveHold(connection, customer);
        return { hold: hold ? await presentHold(connection, hold) : null };
      });
    },

    /**
     * Amaç: Müşterinin aktif ödenmemiş tutma kaydının `son_gorulme_zamani` bilgisini güncelleyerek oturumunu canlı tutar.
     * Tablolar: RezervasyonTutma (yazma/okuma).
     * SQL Kuralları: Bırakılmış veya süresi dolmuş tutmada 410 HOLD_EXPIRED fırlatır; aktif tutmada `son_gorulme_zamani = UTC_TIMESTAMP(6)` günceller ve güncel özeti döndürür.
     */
    async heartbeat(customer, id) {
      return ownedHoldTransaction(customer, id, async (connection, hold) => {
        if (hold.releasedAt || Number(hold.expired)) {
          throw createAppError('HOLD_EXPIRED', 'Seçtiğiniz oda başka bir misafir tarafından rezerve edildi veya oturum sona erdi.', 410);
        }
        if (hold.reservationId) {
          throw createAppError('CONFLICT', 'Rezervasyon talebi zaten gönderilmiş.', 409);
        }
        await touchActiveHold(connection, id);
        return { hold: await presentHold(connection, await readHold(connection, customer, id)) };
      });
    },

    /**
     * Amaç: Henüz talebe dönüştürülmemiş aktif tutma (hold) kaydını serbest bırakır.
     * Tablolar: RezervasyonTutma (yazma).
     * SQL Kuralları: Transaction içinde `birakilma_zamani` alanını `UTC_TIMESTAMP(6)` ile günceller; `tutma_onayli_guncelleme` trigger kurallarıyla uyumlu olarak rezervasyona bağlanmış kaydı reddeder.
     */
    async releaseHold(customer, id) {
      return ownedHoldTransaction(customer, id, async (connection, hold) => {
        if (hold.reservationId) throw createAppError('CONFLICT', 'Gönderilmiş rezervasyon talebi bırakılamaz.', 409);
        await connection.execute('UPDATE RezervasyonTutma SET birakilma_zamani = COALESCE(birakilma_zamani, UTC_TIMESTAMP(6)) WHERE tutma_id = ?', [id]);
      });
    },

    /**
     * Amaç: Mutlak beş dakikalık süresi dolmamış tutma (hold) kaydını onay bekleyen (`Beklemede`) bir rezervasyon talebine dönüştürür.
     * Tablolar: Rezervasyon (yazma), RezervasyonTutma (yazma), Oda/Konaklama (müsaitlik kontrolü), OdaTipi (okuma).
     * SQL Kuralları: Transaction içinde kendi tutmasını hariç tutarak çakışmaları denetler; `Beklemede` rezervasyonu oluşturup `RezervasyonTutma.rezervasyon_id` alanını `bitis_zamani > UTC_TIMESTAMP(6)` koşuluyla bağlar (süre dolduysa `HOLD_EXPIRED` ile geri alır).
     */
    async submitRequest(customer, id) {
      return ownedHoldTransaction(customer, id, async (connection, hold, room) => {
        if (hold.reservationId) {
          const [rows] = await connection.execute(
            `SELECT ${reservationColumns}
             FROM Rezervasyon r
             JOIN Oda o ON o.oda_id = r.oda_id
             JOIN OdaTipi t ON t.oda_tipi_id = o.oda_tipi_id
             WHERE r.rezervasyon_id = ? AND r.misafir_id = ?`,
            [hold.reservationId, customer.guestId],
          );
          if (!rows[0]) throw unavailable();
          return { reservation: mapReservation(rows[0]) };
        }
        if (hold.releasedAt) {
          const [conflicts] = await connection.execute(
            `SELECT 1 FROM Rezervasyon r
             WHERE r.oda_id = ?
               AND COALESCE(r.durum, 'Onaylandi') NOT IN ('Iptal', 'Tamamlandi')
               AND r.giris_tarihi < ? AND r.cikis_tarihi > ?
             LIMIT 1`,
            [hold.roomId, hold.checkOut, hold.checkIn],
          );
          if (conflicts[0]) {
            throw createAppError('ROOM_UNAVAILABLE', 'Seçtiğiniz oda başka bir misafir tarafından rezerve edildi.', 409);
          }
          throw unavailable();
        }
        if (Number(hold.expired)) throw createAppError('HOLD_EXPIRED', 'Rezervasyon süresi doldu. Yeniden oda seçin.', 410);
        await assertRoomBookable(connection, {
          roomId: Number(hold.roomId), checkIn: hold.checkIn, checkOut: hold.checkOut,
          adults: Number(hold.adults), children: Number(hold.children), excludeHoldId: id, allowCompetingHolds: true,
        }, room);
        const code = `WEB-${randomBytes(8).toString('hex').toUpperCase()}`;
        const total = (moneyToCents(hold.totalPrice) / 100).toFixed(2);
        const [result] = await connection.execute(
          `INSERT INTO Rezervasyon (misafir_id, oda_id, rezervasyon_kodu, giris_tarihi, cikis_tarihi,
            yetiskin_sayisi, cocuk_sayisi, durum, toplam_tutar, on_odeme_tutari, olusturan_kullanici_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'Beklemede', ?, 0, ?)`,
          [customer.guestId, hold.roomId, code, hold.checkIn, hold.checkOut, hold.adults, hold.children, total, customer.id],
        );
        // Müşteri talep gönderir. Onay ve demo ödeme, personelin ayrı transaction'ında tamamlanır.
        // Son yazı aktiflik/heartbeat durumunu yeniden denetler; rakip açık tutmaları düşürür.
        const [bound] = await connection.execute(
          `UPDATE RezervasyonTutma SET rezervasyon_id = ?
           WHERE tutma_id = ? AND birakilma_zamani IS NULL
             AND (bitis_zamani > UTC_TIMESTAMP(6) OR son_gorulme_zamani > UTC_TIMESTAMP(6) - INTERVAL 45 SECOND)`,
          [result.insertId, id],
        );
        if (bound.affectedRows !== 1) throw createAppError('HOLD_EXPIRED', 'Rezervasyon süresi doldu. Yeniden oda seçin.', 410);
        await connection.execute(
          `UPDATE RezervasyonTutma SET birakilma_zamani = UTC_TIMESTAMP(6)
           WHERE oda_id = ? AND tutma_id <> ? AND rezervasyon_id IS NULL AND birakilma_zamani IS NULL
             AND giris_tarihi < ? AND cikis_tarihi > ?`,
          [hold.roomId, id, hold.checkOut, hold.checkIn],
        );
        const [[roomMeta]] = await connection.execute(
          'SELECT tip_adi AS roomTypeName FROM OdaTipi WHERE oda_tipi_id = ?', [room.roomTypeId],
        );
        return {
          reservation: {
            id: Number(result.insertId),
            code,
            roomId: Number(hold.roomId),
            roomTypeId: room?.roomTypeId !== undefined ? Number(room.roomTypeId) : undefined,
            roomTypeName: roomMeta?.roomTypeName ?? undefined,
            checkIn: hold.checkIn,
            checkOut: hold.checkOut,
            totalPrice: Number(total),
            status: 'Beklemede',
          },
        };
      });
    },

    /**
     * Amaç: Giriş yapmış müşterinin kendi rezervasyonlarını en yeniden eskiye listeler.
     * Tablolar: Rezervasyon, Oda, OdaTipi (okuma).
     * SQL Kuralları: `misafir_id` filtresi ve `rezervasyon_id DESC` sıralamasıyla oda tipi adını JOIN ederek parametreli sorgu çalıştırır.
     */
    async reservations(customer) {
      const [rows] = await pool.execute(
        `SELECT ${reservationColumns}
         FROM Rezervasyon r
         JOIN Oda o ON o.oda_id = r.oda_id
         JOIN OdaTipi t ON t.oda_tipi_id = o.oda_tipi_id
         WHERE r.misafir_id = ?
         ORDER BY r.rezervasyon_id DESC`,
        [customer.guestId],
      );
      return { items: rows.map(mapReservation) };
    },

    /**
     * Amaç: Müşterinin henüz onaylanmamış (`Beklemede`) rezervasyon talebini kendi isteğiyle iptal eder.
     * Tablolar: Misafir (kilitleme), Rezervasyon (okuma/kilitleme ve güncelleme).
     * SQL Kuralları: Transaction içinde müşteri ve rezervasyon satırlarını `FOR UPDATE` ile kilitler; `Iptal` durumunda idempotent davranır, `Beklemede` dışındaki durumları 409 CONFLICT ile reddeder, `Beklemede` kaydı `durum = 'Iptal'` olarak günceller.
     */
    async cancelReservation(customer, reservationId) {
      return withInventoryTransaction(pool, async (connection) => {
        await lockCustomer(connection, customer);
        const [rows] = await connection.execute(
          `SELECT ${cancelReservationColumns} FROM Rezervasyon WHERE rezervasyon_id = ? AND misafir_id = ? FOR UPDATE`,
          [reservationId, customer.guestId],
        );
        const row = rows[0];
        if (!row) throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
        if (row.status === 'Iptal') return { reservation: mapReservation(row) };
        if (row.status !== 'Beklemede') {
          throw createAppError('CONFLICT', 'Yalnızca onay bekleyen rezervasyon talepleri müşteri tarafından iptal edilebilir.', 409);
        }
        await connection.execute("UPDATE Rezervasyon SET durum = 'Iptal' WHERE rezervasyon_id = ?", [reservationId]);
        return { reservation: { ...mapReservation(row), status: 'Iptal' } };
      });
    },
  };
}
