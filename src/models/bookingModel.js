import { randomBytes } from 'node:crypto';
import { createAppError } from '../utils/errors.js';
import { moneyToCents } from '../services/bookingService.js';
import { lockRoom, assertRoomBookable, withInventoryTransaction } from './roomInventory.js';

const holdColumns = `tutma_id AS id, oda_id AS roomId,
  DATE_FORMAT(giris_tarihi, '%Y-%m-%d') AS checkIn,
  DATE_FORMAT(cikis_tarihi, '%Y-%m-%d') AS checkOut,
  yetiskin_sayisi AS adults, cocuk_sayisi AS children,
  oda_tutari AS roomPrice, toplam_tutar AS totalPrice,
  DATE_FORMAT(bitis_zamani, '%Y-%m-%dT%H:%i:%s.%fZ') AS expiresAt,
  bitis_zamani <= UTC_TIMESTAMP(6) AS expired,
  birakilma_zamani AS releasedAt, rezervasyon_id AS reservationId`;

const reservationColumns = `rezervasyon_id AS id, rezervasyon_kodu AS code, oda_id AS roomId,
  DATE_FORMAT(giris_tarihi, '%Y-%m-%d') AS checkIn,
  DATE_FORMAT(cikis_tarihi, '%Y-%m-%d') AS checkOut, toplam_tutar AS totalPrice, durum AS status`;

function unavailable() {
  return createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon tutma kaydı bulunamadı.', 404);
}

function mapReservation(row) {
  return { ...row, id: Number(row.id), roomId: Number(row.roomId), totalPrice: Number(row.totalPrice) };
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
  return rows.map((row) => ({ ...row, serviceId: Number(row.serviceId), quantity: Number(row.quantity), unitPrice: Number(row.unitPrice) }));
}

async function presentHold(connection, hold) {
  return {
    id: hold.id, roomId: Number(hold.roomId), checkIn: hold.checkIn, checkOut: hold.checkOut,
    adults: Number(hold.adults), children: Number(hold.children), expiresAt: hold.expiresAt,
    roomPrice: Number(hold.roomPrice), totalPrice: Number(hold.totalPrice),
    services: await holdServices(connection, hold.id),
  };
}

/**
 * Amaç: Müşterinin süresi dolmamış, bırakılmamış ve henüz rezervasyona dönüşmemiş aktif tutma kaydını bulur.
 * Tablolar: RezervasyonTutma (okuma).
 * SQL Kuralları: `birakilma_zamani IS NULL`, `rezervasyon_id IS NULL` ve `bitis_zamani > UTC_TIMESTAMP(6)` koşullarını uygular.
 */
async function currentActiveHold(connection, customer) {
  const [rows] = await connection.execute(
    `SELECT ${holdColumns} FROM RezervasyonTutma
     WHERE misafir_id = ? AND birakilma_zamani IS NULL AND rezervasyon_id IS NULL
       AND bitis_zamani > UTC_TIMESTAMP(6) ORDER BY bitis_zamani DESC LIMIT 1`, [customer.guestId],
  );
  return rows[0] ?? null;
}

export function createBookingModel(pool) {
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
     * Amaç: Çevrimiçi rezervasyon için tarih, oda tipi ve kişi sayısına göre müsait odaları ve fiyatlarını listeler.
     * Tablolar: Oda, OdaTipi, Rezervasyon, RezervasyonTutma, Konaklama (okuma).
     * SQL Kuralları: `fn_oda_tutari` veritabanı fonksiyonunu çağırır; aktif rezervasyon, süresi dolmamış tutma (hold) ve aktif konaklama çakışmalarını `NOT EXISTS` ile eler.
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
           AND NOT EXISTS (SELECT 1 FROM RezervasyonTutma h WHERE h.oda_id = o.oda_id
             AND h.birakilma_zamani IS NULL AND h.rezervasyon_id IS NULL AND h.bitis_zamani > UTC_TIMESTAMP(6)
             AND h.giris_tarihi < ? AND h.cikis_tarihi > ?)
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
     * SQL Kuralları: Hizmetleri `hizmet_id` sırasıyla okur.
     */
    async services() {
      const [rows] = await pool.execute('SELECT hizmet_id AS id, hizmet_adi AS name, birim_fiyat AS unitPrice FROM EkHizmet ORDER BY hizmet_id');
      return { items: rows.map((row) => ({ ...row, id: Number(row.id), unitPrice: Number(row.unitPrice) })) };
    },

    /**
     * Amaç: Seçilen oda ve ek hizmetler için 5 dakikalık geçici tutma (hold) kaydı oluşturur veya aynı isteği idempotent döndürür.
     * Tablolar: Misafir (kilitleme), Oda (kilitleme), EkHizmet (paylaşımlı okuma), RezervasyonTutma (yazma), RezervasyonTutmaHizmeti (yazma).
     * SQL Kuralları: Transaction içinde müşteri ve oda kilidi alır, `fn_oda_tutari` ile oda fiyatını, `FOR SHARE` ile ek hizmet fiyatlarını dondurur ve 5 dakikalık `bitis_zamani` yazar.
     */
    async createHold(customer, data) {
      return withInventoryTransaction(pool, async (connection) => {
        await lockCustomer(connection, customer);
        const existing = await currentActiveHold(connection, customer);
        const room = await lockRoom(connection, existing ? Number(existing.roomId) : data.roomId);
        if (existing) {
          const current = await readHold(connection, customer, existing.id, { lock: true });
          const services = await holdServices(connection, current.id);
          const selected = services.map(({ serviceId, quantity }) => ({ serviceId, quantity }));
          const same = Number(current.roomId) === data.roomId && current.checkIn === data.checkIn && current.checkOut === data.checkOut
            && Number(current.adults) === data.adults && Number(current.children) === data.children
            && JSON.stringify(selected) === JSON.stringify(data.services);
          if (!same) throw createAppError('ACTIVE_HOLD_EXISTS', 'Devam eden rezervasyonunuzu tamamlayın veya bırakın.', 409);
          if (!Number(current.expired) && !current.releasedAt && !current.reservationId) return { hold: await presentHold(connection, current) };
          throw createAppError('HOLD_EXPIRED', 'Rezervasyon süresi doldu. Yeniden oda seçin.', 410);
        }
        await assertRoomBookable(connection, data, room);
        const [priceRows] = await connection.execute('SELECT fn_oda_tutari(?, ?, ?) AS price', [room.roomTypeId, data.checkIn, data.checkOut]);
        const roomCents = moneyToCents(priceRows[0].price);
        let totalCents = roomCents;
        const snapshots = [];
        for (const selected of data.services) {
          const [rows] = await connection.execute('SELECT hizmet_adi AS name, birim_fiyat AS unitPrice FROM EkHizmet WHERE hizmet_id = ? FOR SHARE', [selected.serviceId]);
          if (!rows[0]) throw createAppError('RESOURCE_NOT_FOUND', 'Ek hizmet bulunamadı.', 404);
          const cents = moneyToCents(rows[0].unitPrice);
          totalCents += cents * selected.quantity;
          snapshots.push({ ...selected, unitPrice: (cents / 100).toFixed(2) });
        }
        moneyToCents((totalCents / 100).toFixed(2));
        const id = randomBytes(16).toString('hex');
        await connection.execute(
          `INSERT INTO RezervasyonTutma (tutma_id, misafir_id, oda_id, giris_tarihi, cikis_tarihi,
           yetiskin_sayisi, cocuk_sayisi, oda_tutari, toplam_tutar, bitis_zamani)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE)`,
          [id, customer.guestId, data.roomId, data.checkIn, data.checkOut, data.adults, data.children, (roomCents / 100).toFixed(2), (totalCents / 100).toFixed(2)],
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
     * Amaç: Süresi dolmamış tutma (hold) kaydını onay bekleyen (`Beklemede`) bir rezervasyon talebine dönüştürür.
     * Tablolar: Rezervasyon (yazma), RezervasyonTutma (yazma), Oda/Konaklama (müsaitlik kontrolü).
     * SQL Kuralları: Transaction içinde odayı doğrular; `INSERT INTO Rezervasyon` sırasında `rezervasyon_cakisma_insert` ve `trg_rezervasyon_log_ai` trigger'ları çalışır, ardından tutma kaydı süre kontrolüyle bağlanır.
     */
    async submitRequest(customer, id) {
      return ownedHoldTransaction(customer, id, async (connection, hold, room) => {
        if (hold.reservationId) {
          const [rows] = await connection.execute(`SELECT ${reservationColumns} FROM Rezervasyon WHERE rezervasyon_id = ? AND misafir_id = ?`, [hold.reservationId, customer.guestId]);
          if (!rows[0]) throw unavailable();
          return { reservation: mapReservation(rows[0]) };
        }
        if (hold.releasedAt) throw unavailable();
        if (Number(hold.expired)) throw createAppError('HOLD_EXPIRED', 'Rezervasyon süresi doldu. Yeniden oda seçin.', 410);
        await assertRoomBookable(connection, {
          roomId: Number(hold.roomId), checkIn: hold.checkIn, checkOut: hold.checkOut,
          adults: Number(hold.adults), children: Number(hold.children), excludeHoldId: id,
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
        // Son yazı süreyi yeniden denetler. İşlem sırasında süre dolduysa talep geri alınır.
        const [bound] = await connection.execute(
          `UPDATE RezervasyonTutma SET rezervasyon_id = ?
           WHERE tutma_id = ? AND bitis_zamani > UTC_TIMESTAMP(6)`, [result.insertId, id],
        );
        if (bound.affectedRows !== 1) throw createAppError('HOLD_EXPIRED', 'Rezervasyon süresi doldu. Yeniden oda seçin.', 410);
        return {
          reservation: {
            id: Number(result.insertId),
            code,
            roomId: Number(hold.roomId),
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
     * Tablolar: Rezervasyon (okuma).
     * SQL Kuralları: `misafir_id` filtresi ve `rezervasyon_id DESC` sıralamasıyla parametreli sorgu çalıştırır.
     */
    async reservations(customer) {
      const [rows] = await pool.execute(`SELECT ${reservationColumns} FROM Rezervasyon WHERE misafir_id = ? ORDER BY rezervasyon_id DESC`, [customer.guestId]);
      return { items: rows.map(mapReservation) };
    },
  };
}
