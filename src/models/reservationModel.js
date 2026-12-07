import { assertRoomBookable, lockRoom, withInventoryTransaction } from './roomInventory.js';
import { createAppError } from '../utils/errors.js';

const reservationSelectColumns = `
  r.rezervasyon_id AS id,
  r.rezervasyon_kodu AS reservationCode,
  r.misafir_id AS guestId,
  m.ad AS guestFirstName,
  m.soyad AS guestLastName,
  r.oda_id AS roomId,
  o.oda_numarasi AS roomNumber,
  o.oda_tipi_id AS roomTypeId,
  ot.tip_adi AS roomTypeName,
  DATE_FORMAT(r.giris_tarihi, '%Y-%m-%d') AS checkIn,
  DATE_FORMAT(r.cikis_tarihi, '%Y-%m-%d') AS checkOut,
  r.yetiskin_sayisi AS adults,
  r.cocuk_sayisi AS children,
  r.durum AS status,
  r.toplam_tutar AS totalPrice,
  r.on_odeme_tutari AS prepaymentAmount,
  r.olusturan_kullanici_id AS createdByUserId,
  r.created_at AS createdAt
`;

const reservationBaseQuery = `
  SELECT ${reservationSelectColumns}
  FROM Rezervasyon AS r
  INNER JOIN Misafir AS m ON m.misafir_id = r.misafir_id
  LEFT JOIN Oda AS o ON o.oda_id = r.oda_id
  LEFT JOIN OdaTipi AS ot ON ot.oda_tipi_id = o.oda_tipi_id
`;

const patchColumnMap = {
  roomId: 'oda_id',
  checkIn: 'giris_tarihi',
  checkOut: 'cikis_tarihi',
  adults: 'yetiskin_sayisi',
  children: 'cocuk_sayisi',
  prepaymentAmount: 'on_odeme_tutari',
  status: 'durum',
  totalPrice: 'toplam_tutar',
};

function mapAvailableRoom(row) {
  return {
    id: Number(row.oda_id),
    roomNumber: row.oda_numarasi,
    roomTypeId: Number(row.oda_tipi_id),
    roomTypeName: row.tip_adi,
    capacity: Number(row.kapasite),
    floor: Number(row.kat),
    status: row.durum,
    totalPrice: Number(row.toplam_tutar),
  };
}

function mapReservation(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    reservationCode: row.reservationCode,
    guestId: Number(row.guestId),
    guestFirstName: row.guestFirstName,
    guestLastName: row.guestLastName,
    roomId: row.roomId === null || row.roomId === undefined ? null : Number(row.roomId),
    roomNumber: row.roomNumber ?? null,
    roomTypeId:
      row.roomTypeId === null || row.roomTypeId === undefined ? null : Number(row.roomTypeId),
    roomTypeName: row.roomTypeName ?? null,
    checkIn: row.checkIn,
    checkOut: row.checkOut,
    adults: Number(row.adults),
    children: Number(row.children),
    status: row.status,
    totalPrice: Number(row.totalPrice),
    prepaymentAmount: Number(row.prepaymentAmount),
    createdByUserId:
      row.createdByUserId === null || row.createdByUserId === undefined
        ? null
        : Number(row.createdByUserId),
    createdAt: row.createdAt ?? null,
  };
}

function assertEditable(reservation) {
  if (['GirisYapildi', 'Tamamlandi', 'Iptal'].includes(reservation.status)) {
    throw createAppError('CONFLICT', 'Bu rezervasyon yaşam döngüsü nedeniyle değiştirilemez.', 409);
  }
}

/**
 * Amaç: Rezervasyon satırını işlem sonuna kadar satır kilidiyle okur ve eş zamanlı oda değişikliğini denetler.
 * Tablolar: Rezervasyon (okuma/kilitleme).
 * SQL Kuralları: `FOR UPDATE` satır kilidi uygular; kayıt yoksa 404, oda eş zamanlı değiştiyse 409 CONFLICT fırlatır.
 */
async function lockReservation(connection, id, initialRoomId) {
  const [rows] = await connection.execute(
    `SELECT rezervasyon_id AS id, oda_id AS roomId, durum AS status,
       DATE_FORMAT(giris_tarihi, '%Y-%m-%d') AS checkIn,
       DATE_FORMAT(cikis_tarihi, '%Y-%m-%d') AS checkOut,
       yetiskin_sayisi AS adults, cocuk_sayisi AS children,
       toplam_tutar AS totalPrice
     FROM Rezervasyon WHERE rezervasyon_id = ? FOR UPDATE`, [id],
  );
  const reservation = rows[0];
  if (!reservation) {
    throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
  }
  if (reservation.roomId !== initialRoomId) {
    throw createAppError('CONFLICT', 'Rezervasyon eş zamanlı değiştirildi. Kaydı yeniden yükleyin.', 409);
  }
  return reservation;
}

/**
 * Amaç: Rezervasyonun düzenlenebilir yaşam döngüsü aşamasında olduğunu ve çevrimiçi ön ödeme kuralını ihlal etmediğini doğrular.
 * Tablolar: Rezervasyon (kilitleme), RezervasyonTutma (kilitleme).
 * SQL Kuralları: `Rezervasyon` ve bağlı `RezervasyonTutma` satırlarını `FOR UPDATE` ile kilitler; `tutma_onayli_guncelleme` kuralları gereği çevrimiçi taleplerde yalnızca onay/iptale izin verir.
 */
async function lockEditableReservation(connection, id, initialRoomId, fields) {
  const reservation = await lockReservation(connection, id, initialRoomId);
  assertEditable(reservation);
  const [online] = await connection.execute(
    'SELECT tutma_id FROM RezervasyonTutma WHERE rezervasyon_id = ? LIMIT 1 FOR UPDATE', [id],
  );
  const isPendingCancellation = reservation.status === 'Beklemede'
    && fields.status === 'Iptal' && Object.keys(fields).length === 1;
  if (online.length && !isPendingCancellation) {
    const message = reservation.status === 'Beklemede'
      ? 'Çevrimiçi talep yalnızca onay veya iptal işlemiyle değiştirilebilir.'
      : 'Ön ödemeli çevrimiçi rezervasyon değiştirilemez. İade işlemi ayrıca ele alınmalıdır.';
    throw createAppError('CONFLICT', message, 409);
  }
  return reservation;
}

export function createReservationModel(pool, { onlineBookingEnabled = false } = {}) {
  return {
    onlineBookingEnabled: Boolean(onlineBookingEnabled),
    /**
     * Amaç: Seçilen tarih aralığı ve oda tipi için müsait odaları ve hesaplanan tutarları listeler.
     * Tablolar: Oda, OdaTipi, Rezervasyon, RezervasyonTutma (okuma).
     * SQL Kuralları: `sp_musait_odalar` saklı yordamını çağırır; çevrimiçi rezervasyon açıksa aktif `RezervasyonTutma` kayıtlarındaki odaları da müsaitlikten düşer.
     */
    async findAvailableRooms({ checkIn, checkOut, roomTypeId }) {
      const [resultSets] = await pool.execute('CALL sp_musait_odalar(?, ?, ?)', [
        checkIn,
        checkOut,
        roomTypeId,
      ]);

      const rows = Array.isArray(resultSets) && Array.isArray(resultSets[0])
        ? resultSets[0]
        : (Array.isArray(resultSets) ? resultSets : []);

      if (!onlineBookingEnabled || rows.length === 0) {
        return rows.map(mapAvailableRoom);
      }
      const [holds] = await pool.execute(
        `SELECT DISTINCT oda_id AS roomId FROM RezervasyonTutma
         WHERE rezervasyon_id IS NULL AND birakilma_zamani IS NULL
           AND bitis_zamani > UTC_TIMESTAMP(6)
           AND giris_tarihi < ? AND cikis_tarihi > ?`, [checkOut, checkIn],
      );
      const heldRooms = new Set(holds.map((hold) => Number(hold.roomId)));
      return rows.filter((row) => !heldRooms.has(Number(row.oda_id))).map(mapAvailableRoom);
    },

    /**
     * Amaç: Rezervasyonları durum, misafir, oda ve tarih aralığı filtreleriyle sayfalı olarak listeler.
     * Tablolar: Rezervasyon, Misafir, Oda, OdaTipi (okuma).
     * SQL Kuralları: Dinamik `WHERE` koşulları ve `LIMIT ? OFFSET ?` ile parametreli sorgu çalıştırır (`Oda` için `LEFT JOIN`).
     */
    async findAll({ status, guestId, roomId, from, to, limit = 50, offset = 0 } = {}) {
      const conditions = [];
      const parameters = [];

      if (status !== undefined) {
        conditions.push('r.durum = ?');
        parameters.push(status);
      }

      if (guestId !== undefined) {
        conditions.push('r.misafir_id = ?');
        parameters.push(guestId);
      }

      if (roomId !== undefined) {
        conditions.push('r.oda_id = ?');
        parameters.push(roomId);
      }

      if (from !== undefined) {
        conditions.push('r.cikis_tarihi >= ?');
        parameters.push(from);
      }

      if (to !== undefined) {
        conditions.push('r.giris_tarihi <= ?');
        parameters.push(to);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      parameters.push(limit, offset);

      const [rows] = await pool.execute(
        `${reservationBaseQuery}
         ${whereClause}
         ORDER BY r.rezervasyon_id DESC
         LIMIT ? OFFSET ?`,
        parameters,
      );

      return rows.map(mapReservation);
    },

    /**
     * Amaç: Tek bir rezervasyonu misafir ve oda bilgileriyle birlikte getirir.
     * Tablolar: Rezervasyon, Misafir, Oda, OdaTipi (okuma).
     * SQL Kuralları: `rezervasyon_id = ?` ile `LIMIT 1` parametreli sorgu çalıştırır.
     */
    async findById(id) {
      const [rows] = await pool.execute(
        `${reservationBaseQuery}
         WHERE r.rezervasyon_id = ?
         LIMIT 1`,
        [id],
      );

      return mapReservation(rows[0] ?? null);
    },

    /**
     * Amaç: Verilen oda kimliğine karşılık gelen oda tipi kimliğini döndürür.
     * Tablolar: Oda (okuma).
     * SQL Kuralları: `oda_id = ?` ile `LIMIT 1` sorgusu çalıştırır.
     */
    async findRoomTypeIdByRoomId(roomId) {
      const [rows] = await pool.execute(
        `SELECT oda_tipi_id AS roomTypeId
         FROM Oda
         WHERE oda_id = ?
         LIMIT 1`,
        [roomId],
      );

      return rows[0] ? Number(rows[0].roomTypeId) : null;
    },

    /**
     * Amaç: Oda tipi ve tarih aralığına göre toplam konaklama oda tutarını veritabanında hesaplar.
     * Tablolar: OdaTipi (fonksiyon içinde okuma).
     * SQL Kuralları: `fn_oda_tutari` MySQL fonksiyonunu çağırır; geçersiz tarih veya oda tipinde SQLSTATE 45000 üretebilir.
     */
    async calculateRoomPrice({ roomTypeId, checkIn, checkOut }) {
      const [rows] = await pool.execute(
        'SELECT fn_oda_tutari(?, ?, ?) AS totalPrice',
        [roomTypeId, checkIn, checkOut],
      );

      return Number(rows[0].totalPrice);
    },

    /**
     * Amaç: Yeni bir rezervasyon kaydı oluşturur; çevrimiçi modda oda kilidi ve müsaitlik doğrulaması altında fiyat hesaplar.
     * Tablolar: Rezervasyon (yazma), Oda/OdaTipi/RezervasyonTutma/Konaklama (kilitleme ve okuma).
     * SQL Kuralları: `withInventoryTransaction` + `lockRoom` (`FOR UPDATE OF o`) + `fn_oda_tutari` kullanır; `INSERT` sırasında `rezervasyon_cakisma_insert` ve `trg_rezervasyon_log_ai` trigger'ları çalışır.
     */
    async create({
      guestId,
      roomId,
      reservationCode,
      checkIn,
      checkOut,
      adults,
      children,
      status,
      totalPrice,
      prepaymentAmount,
      createdByUserId,
    }) {
      const insert = async (executor, price) => {
        const [result] = await executor.execute(
          `INSERT INTO Rezervasyon (
             misafir_id,
             oda_id,
             rezervasyon_kodu,
             giris_tarihi,
             cikis_tarihi,
             yetiskin_sayisi,
             cocuk_sayisi,
             durum,
             toplam_tutar,
             on_odeme_tutari,
             olusturan_kullanici_id
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            guestId,
            roomId,
            reservationCode,
            checkIn,
            checkOut,
            adults,
            children,
            status,
            price,
            prepaymentAmount,
            createdByUserId,
          ],
        );

        return result.insertId;
      };
      if (!onlineBookingEnabled) {
        return insert(pool, totalPrice);
      }
      return withInventoryTransaction(pool, async (connection) => {
        const room = await lockRoom(connection, roomId);
        await assertRoomBookable(connection, { roomId, checkIn, checkOut, adults, children }, room);
        const [prices] = await connection.execute(
          'SELECT fn_oda_tutari(?, ?, ?) AS totalPrice', [room.roomTypeId, checkIn, checkOut],
        );
        return insert(connection, prices[0].totalPrice);
      });
    },

    /**
     * Amaç: Mevcut bir rezervasyonun oda, tarih, kişi sayısı, ön ödeme veya durum alanlarını günceller.
     * Tablolar: Rezervasyon (yazma/kilitleme), Oda (kilitleme), RezervasyonTutma (kilitleme).
     * SQL Kuralları: Çevrimiçi modda odaları artan `oda_id` sırasıyla `FOR UPDATE OF o` ile kilitler, `fn_oda_tutari` ile fiyatı günceller ve aktif konaklama/çakışma trigger kurallarına uyar.
     */
    async update(id, fields) {
      const executeUpdate = async (executor, values) => {
        const assignments = [];
        const parameters = [];

        for (const [key, column] of Object.entries(patchColumnMap)) {
          if (values[key] !== undefined) {
            assignments.push(`${column} = ?`);
            parameters.push(values[key]);
          }
        }

        if (assignments.length === 0) {
          return false;
        }

        parameters.push(id);
        const [result] = await executor.execute(
          `UPDATE Rezervasyon
           SET ${assignments.join(', ')}
           WHERE rezervasyon_id = ?`,
          parameters,
        );

        return result.affectedRows > 0;
      };
      if (!onlineBookingEnabled) {
        return executeUpdate(pool, fields);
      }
      const initial = await this.findById(id);
      if (!initial) {
        return false;
      }
      return withInventoryTransaction(pool, async (connection) => {
        const roomIds = [...new Set([initial.roomId, fields.roomId ?? initial.roomId])]
          .filter((roomId) => roomId !== null).sort((left, right) => left - right);
        const rooms = new Map();
        for (const roomId of roomIds) {
          rooms.set(roomId, await lockRoom(connection, roomId));
        }
        const current = await lockEditableReservation(connection, id, initial.roomId, fields);
        const next = { ...current, ...fields };
        const updateFields = { ...fields };
        if (fields.status !== 'Iptal') {
          const room = rooms.get(next.roomId);
          await assertRoomBookable(connection, {
            roomId: next.roomId, checkIn: next.checkIn, checkOut: next.checkOut,
            adults: next.adults, children: next.children, excludeReservationId: id,
          }, room);
          if (fields.roomId !== undefined || fields.checkIn !== undefined || fields.checkOut !== undefined) {
            const [prices] = await connection.execute(
              'SELECT fn_oda_tutari(?, ?, ?) AS totalPrice',
              [room.roomTypeId, next.checkIn, next.checkOut],
            );
            updateFields.totalPrice = prices[0].totalPrice;
          }
        }
        return executeUpdate(connection, updateFields);
      });
    },

    /**
     * Amaç: Beklemedeki (`Beklemede`) rezervasyon talebini onaylar; çevrimiçi tutmadan geldiyse anlık demo ön ödemeyi aynı transaction'da kaydeder.
     * Tablolar: Oda (kilitleme), Rezervasyon (kilitleme/yazma), RezervasyonTutma (kilitleme), Odeme (yazma).
     * SQL Kuralları: `withInventoryTransaction` içinde `lockRoom` + `FOR UPDATE` rezervasyon/tutma kilidi alır; zaten `Onaylandi` ise idempotent döner, ödeme yazımında `trg_odeme_log_ai` trigger'ı çalışır.
     */
    async approve(id, approvedByUserId) {
      const initial = await this.findById(id);
      if (!initial) {
        return false;
      }
      return withInventoryTransaction(pool, async (connection) => {
        const room = await lockRoom(connection, initial.roomId);
        const current = await lockReservation(connection, id, initial.roomId);
        if (current.status === 'Onaylandi') {
          return true;
        }
        if (current.status !== 'Beklemede') {
          throw createAppError('CONFLICT', 'Yalnızca bekleyen rezervasyon talepleri onaylanabilir.', 409);
        }
        if (!room) {
          throw createAppError('CONFLICT', 'Onay için rezervasyona geçerli bir oda atanmalıdır.', 409);
        }
        // Re-read values under reservation lock before checking inventory.
        // Legacy schemas omit the online-hold table but still check stays and reservations.
        await assertRoomBookable(connection, {
          roomId: current.roomId, checkIn: current.checkIn, checkOut: current.checkOut,
          adults: Number(current.adults), children: Number(current.children),
          excludeReservationId: id, includeHolds: onlineBookingEnabled,
        }, room);
        if (onlineBookingEnabled) {
          const [holds] = await connection.execute(
            `SELECT tutma_id AS id, toplam_tutar AS totalPrice
             FROM RezervasyonTutma WHERE rezervasyon_id = ? LIMIT 1 FOR UPDATE`, [id],
          );
          const hold = holds[0];
          if (hold) {
            if (Number(current.totalPrice) !== Number(hold.totalPrice)) {
              throw createAppError('CONFLICT', 'Rezervasyon tutarı kayıtlı teklif ile eşleşmiyor.', 409);
            }
            // Reservation lock makes approval idempotent. Payment and state
            // commit together, so a retry cannot create a second demo payment.
            await connection.execute(
              `INSERT INTO Odeme (rezervasyon_id, konaklama_id, tutar, odeme_yontemi,
                 odeme_durumu, dekont_veya_pos_kodu, tahsil_eden_kullanici_id)
               VALUES (?, NULL, ?, 'KrediKarti', 'Tamamlandi', ?, ?)`,
              [id, hold.totalPrice, `DEMO-${hold.id}`, approvedByUserId],
            );
            await connection.execute(
              `UPDATE Rezervasyon SET durum = ?, on_odeme_tutari = ? WHERE rezervasyon_id = ?`,
              ['Onaylandi', hold.totalPrice, id],
            );
            return true;
          }
        }
        if (['Tadilatta', 'Arizali'].includes(room.status)
            || Number(current.adults) + Number(current.children) > Number(room.capacity)) {
          throw createAppError('CONFLICT', 'Oda durumu veya kapasitesi rezervasyon için uygun değil.', 409);
        }
        await connection.execute(
          'UPDATE Rezervasyon SET durum = ? WHERE rezervasyon_id = ?', ['Onaylandi', id],
        );
        return true;
      });
    },

    /**
     * Amaç: Rezervasyon durumunu `Iptal` olarak günceller.
     * Tablolar: Rezervasyon (yazma).
     * SQL Kuralları: Çevrimiçi modda `update(id, { status: 'Iptal' })` üzerinden kilitli yaşam döngüsü/tutma denetimiyle iptal eder.
     */
    async cancel(id) {
      if (onlineBookingEnabled) {
        return this.update(id, { status: 'Iptal' });
      }
      const [result] = await pool.execute(
        `UPDATE Rezervasyon
         SET durum = ?
         WHERE rezervasyon_id = ?`,
        ['Iptal', id],
      );

      return result.affectedRows > 0;
    },
  };
}
