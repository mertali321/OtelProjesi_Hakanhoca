import { assertRoomBookable, lockRoom, withInventoryTransaction } from './roomInventory.js';
import { createAppError } from '../utils/errors.js';

const extraServiceSelectColumns = `
  hizmet_id AS id,
  hizmet_adi AS name,
  kategori AS category,
  birim_fiyat AS unitPrice,
  kdv_orani AS vatRate,
  aciklama AS description
`;

const staySelectColumns = `
  k.konaklama_id AS id,
  k.rezervasyon_id AS reservationId,
  r.rezervasyon_kodu AS reservationCode,
  k.misafir_id AS guestId,
  m.ad AS guestFirstName,
  m.soyad AS guestLastName,
  k.oda_id AS roomId,
  o.oda_numarasi AS roomNumber,
  o.oda_tipi_id AS roomTypeId,
  ot.tip_adi AS roomTypeName,
  k.fiili_giris_zamani AS checkInTime,
  k.fiili_cikis_zamani AS checkOutTime,
  k.kapi_karti_uid AS keyCardUid,
  k.durum AS status,
  k.notlar AS notes
`;

const stayBaseQuery = `
  SELECT ${staySelectColumns}
  FROM Konaklama AS k
  INNER JOIN Misafir AS m ON m.misafir_id = k.misafir_id
  INNER JOIN Oda AS o ON o.oda_id = k.oda_id
  INNER JOIN OdaTipi AS ot ON ot.oda_tipi_id = o.oda_tipi_id
  LEFT JOIN Rezervasyon AS r ON r.rezervasyon_id = k.rezervasyon_id
`;

const stayServiceSelectColumns = `
  kh.islem_id AS id,
  kh.konaklama_id AS stayId,
  kh.hizmet_id AS serviceId,
  eh.hizmet_adi AS serviceName,
  eh.kategori AS category,
  kh.adet AS quantity,
  kh.birim_fiyat AS unitPrice,
  kh.toplam_tutar AS totalAmount,
  kh.eklenme_zamani AS addedAt
`;

const paymentSelectColumns = `
  p.odeme_id AS id,
  p.rezervasyon_id AS reservationId,
  p.konaklama_id AS stayId,
  p.odeme_zamani AS paymentTime,
  p.tutar AS amount,
  p.odeme_yontemi AS paymentMethod,
  p.odeme_durumu AS status,
  p.dekont_veya_pos_kodu AS receiptCode,
  p.tahsil_eden_kullanici_id AS collectedByUserId
`;

function toNullableNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}

function mapExtraService(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    name: row.name,
    category: row.category ?? null,
    unitPrice: Number(row.unitPrice),
    vatRate: toNullableNumber(row.vatRate),
    description: row.description ?? null,
  };
}

function mapStay(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    reservationId: toNullableNumber(row.reservationId),
    reservationCode: row.reservationCode ?? null,
    guestId: Number(row.guestId),
    guestFirstName: row.guestFirstName,
    guestLastName: row.guestLastName,
    roomId: Number(row.roomId),
    roomNumber: row.roomNumber,
    roomTypeId: Number(row.roomTypeId),
    roomTypeName: row.roomTypeName,
    checkInTime: row.checkInTime,
    checkOutTime: row.checkOutTime ?? null,
    keyCardUid: row.keyCardUid ?? null,
    status: row.status,
    notes: row.notes ?? null,
  };
}

function mapStaySummary(row) {
  if (!row) {
    return null;
  }

  return {
    nights: Number(row.gece_sayisi ?? 0),
    roomTotal: Number(row.oda_tutari ?? 0),
    serviceTotal: Number(row.hizmet_tutari ?? 0),
    grandTotal: Number(row.toplam_tutar ?? 0),
  };
}

function mapStayServiceItem(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    stayId: Number(row.stayId),
    serviceId: Number(row.serviceId),
    serviceName: row.serviceName,
    category: row.category ?? null,
    quantity: Number(row.quantity),
    unitPrice: Number(row.unitPrice),
    totalAmount: Number(row.totalAmount),
    addedAt: row.addedAt,
  };
}

function mapPayment(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    reservationId: toNullableNumber(row.reservationId),
    stayId: toNullableNumber(row.stayId),
    paymentTime: row.paymentTime,
    amount: Number(row.amount),
    paymentMethod: row.paymentMethod,
    status: row.status,
    receiptCode: row.receiptCode ?? null,
    collectedByUserId: toNullableNumber(row.collectedByUserId),
  };
}

function mapCheckoutResult(row) {
  if (!row) {
    return null;
  }

  return {
    stayId: Number(row.konaklama_id),
    paymentId: toNullableNumber(row.odeme_id),
    totalAmount: Number(row.toplam_tutar ?? 0),
    previousPaid: Number(row.onceki_odeme ?? 0),
    balancePaid: Number(row.bakiye ?? 0),
  };
}

async function resolveCheckInRoomId(connection, { reservationId, roomId }) {
  if (reservationId === null) {
    return roomId;
  }

  const [keys] = await connection.execute(
    'SELECT oda_id AS roomId FROM Rezervasyon WHERE rezervasyon_id = ?',
    [reservationId],
  );
  if (!keys[0]) {
    throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
  }
  return keys[0].roomId;
}

async function lockAndValidateReservationForCheckIn(
  connection,
  { reservationId, expectedRoomId, lockedRoom, onlineBookingEnabled },
) {
  const [reservationRows] = await connection.execute(
    `SELECT
       rezervasyon_id AS id,
       misafir_id AS guestId,
       oda_id AS roomId,
       durum AS status,
       DATE_FORMAT(giris_tarihi, '%Y-%m-%d') AS checkIn,
       DATE_FORMAT(cikis_tarihi, '%Y-%m-%d') AS checkOut,
       yetiskin_sayisi AS adults,
       cocuk_sayisi AS children
     FROM Rezervasyon
     WHERE rezervasyon_id = ?
     LIMIT 1
     FOR UPDATE`,
    [reservationId],
  );

  const reservation = reservationRows[0] ?? null;
  if (!reservation) {
    const notFoundError = new Error('Rezervasyon bulunamadı.');
    notFoundError.code = 'RESERVATION_NOT_FOUND';
    throw notFoundError;
  }

  if (reservation.roomId === null || reservation.roomId === undefined) {
    const noRoomError = new Error('Rezervasyona atanmış bir oda bulunamadı.');
    noRoomError.code = 'RESERVATION_ROOM_MISSING';
    throw noRoomError;
  }

  if (reservation.status !== 'Onaylandi') {
    const invalidStatusError = new Error('Check-in için onaylanmış rezervasyon gerekir.');
    invalidStatusError.code = 'RESERVATION_INVALID_STATUS';
    throw invalidStatusError;
  }

  if (onlineBookingEnabled) {
    if (Number(reservation.roomId) !== Number(expectedRoomId)) {
      throw createAppError('CONFLICT', 'Rezervasyon eş zamanlı değiştirildi. Kaydı yeniden yükleyin.', 409);
    }
    await assertRoomBookable(connection, {
      roomId: Number(reservation.roomId),
      checkIn: reservation.checkIn,
      checkOut: reservation.checkOut,
      adults: reservation.adults,
      children: reservation.children,
      excludeReservationId: reservationId,
    }, lockedRoom);
  }

  return {
    guestId: Number(reservation.guestId),
    roomId: Number(reservation.roomId),
  };
}

async function assertTodayRoomBookable(connection, { roomId, reservationId, lockedRoom }) {
  if (reservationId === null && lockedRoom && lockedRoom.status !== 'Bos') {
    throw createAppError('CONFLICT', 'Doğrudan giriş için oda boş olmalıdır.', 409);
  }

  const [days] = await connection.execute(
    `SELECT DATE_FORMAT(CURRENT_DATE, '%Y-%m-%d') AS checkIn,
       DATE_FORMAT(CURRENT_DATE + INTERVAL 1 DAY, '%Y-%m-%d') AS checkOut`,
    [],
  );
  await assertRoomBookable(connection, {
    roomId,
    checkIn: days[0].checkIn,
    checkOut: days[0].checkOut,
    adults: 1,
    children: 0,
    excludeReservationId: reservationId,
  }, lockedRoom);
}

async function copyOnlineServiceSnapshot(connection, { stayId, reservationId }) {
  // Copy the confirmed service snapshot once, in the stay transaction.
  // A second check-in is rejected by the locked reservation status.
  await connection.execute(
    `INSERT INTO KonaklamaHizmeti (konaklama_id, hizmet_id, adet, birim_fiyat)
     SELECT ?, h.hizmet_id, h.adet, h.birim_fiyat
     FROM RezervasyonTutmaHizmeti AS h
     INNER JOIN RezervasyonTutma AS t ON t.tutma_id = h.tutma_id
     WHERE t.rezervasyon_id = ?`,
    [stayId, reservationId],
  );
}

function extractFirstProcedureRow(resultSets) {
  if (!Array.isArray(resultSets) || resultSets.length === 0) {
    return null;
  }

  if (Array.isArray(resultSets[0])) {
    return resultSets[0][0] ?? null;
  }

  return resultSets[0] ?? null;
}

export function createStayRepository(pool, { onlineBookingEnabled = false } = {}) {
  return {
    /**
     * Amaç: Tanımlı tüm ek hizmetleri kimlik sırasıyla listeler.
     * Tablolar: EkHizmet (okuma).
     * SQL Kuralları: `hizmet_id ASC` sıralamasıyla parametreli okuma yapar.
     */
    async listExtraServices() {
      const [rows] = await pool.execute(
        `SELECT ${extraServiceSelectColumns}
         FROM EkHizmet
         ORDER BY hizmet_id ASC`,
        [],
      );

      return rows.map(mapExtraService);
    },

    /**
     * Amaç: Kimliğe göre tek bir ek hizmet kaydını getirir.
     * Tablolar: EkHizmet (okuma).
     * SQL Kuralları: `hizmet_id = ?` ile `LIMIT 1` sorgusu çalıştırır.
     */
    async findExtraServiceById(serviceId) {
      const [rows] = await pool.execute(
        `SELECT ${extraServiceSelectColumns}
         FROM EkHizmet
         WHERE hizmet_id = ?
         LIMIT 1`,
        [serviceId],
      );

      return mapExtraService(rows[0] ?? null);
    },

    /**
     * Amaç: Konaklamaları durum, oda ve misafir filtreleriyle sayfalı olarak listeler.
     * Tablolar: Konaklama, Misafir, Oda, OdaTipi, Rezervasyon (okuma).
     * SQL Kuralları: Dinamik `WHERE` koşulları ve `LIMIT ? OFFSET ?` ile `konaklama_id DESC` sıralı sorgu çalıştırır.
     */
    async findAllStays({ status, roomId, guestId, limit = 50, offset = 0 } = {}) {
      const conditions = [];
      const parameters = [];

      if (status !== undefined) {
        conditions.push('k.durum = ?');
        parameters.push(status);
      }

      if (roomId !== undefined) {
        conditions.push('k.oda_id = ?');
        parameters.push(roomId);
      }

      if (guestId !== undefined) {
        conditions.push('k.misafir_id = ?');
        parameters.push(guestId);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      parameters.push(limit, offset);

      const [rows] = await pool.execute(
        `${stayBaseQuery}
         ${whereClause}
         ORDER BY k.konaklama_id DESC
         LIMIT ? OFFSET ?`,
        parameters,
      );

      return rows.map(mapStay);
    },

    /**
     * Amaç: Tek bir konaklamayı misafir, oda ve varsa rezervasyon bilgileriyle getirir.
     * Tablolar: Konaklama, Misafir, Oda, OdaTipi, Rezervasyon (okuma).
     * SQL Kuralları: `konaklama_id = ?` ile `LIMIT 1` sorgusu çalıştırır.
     */
    async findStayById(stayId) {
      const [rows] = await pool.execute(
        `${stayBaseQuery}
         WHERE k.konaklama_id = ?
         LIMIT 1`,
        [stayId],
      );

      return mapStay(rows[0] ?? null);
    },

    /**
     * Amaç: Bir konaklamanın gece sayısı, oda tutarı, hizmet tutarı ve genel toplam özetini hesaplar.
     * Tablolar: Konaklama, Oda, OdaTipi, KonaklamaHizmeti (yordam içinde okuma).
     * SQL Kuralları: `sp_konaklama_tutari` saklı yordamını çağırır; konaklama bulunamazsa SQLSTATE 45000 fırlatır.
     */
    async getStaySummary(stayId) {
      const [resultSets] = await pool.execute('CALL sp_konaklama_tutari(?)', [stayId]);
      return mapStaySummary(extractFirstProcedureRow(resultSets));
    },

    /**
     * Amaç: Bir konaklamaya eklenmiş tüm ekstra hizmet kalemlerini listeler.
     * Tablolar: KonaklamaHizmeti, EkHizmet (okuma).
     * SQL Kuralları: `konaklama_id = ?` filtresiyle `islem_id ASC` sıralı JOIN sorgusu çalıştırır.
     */
    async listStayServices(stayId) {
      const [rows] = await pool.execute(
        `SELECT ${stayServiceSelectColumns}
         FROM KonaklamaHizmeti AS kh
         INNER JOIN EkHizmet AS eh ON eh.hizmet_id = kh.hizmet_id
         WHERE kh.konaklama_id = ?
         ORDER BY kh.islem_id ASC`,
        [stayId],
      );

      return rows.map(mapStayServiceItem);
    },

    /**
     * Amaç: Tek bir konaklama hizmeti satırını işlem kimliğine göre getirir.
     * Tablolar: KonaklamaHizmeti, EkHizmet (okuma).
     * SQL Kuralları: `islem_id = ?` ile `LIMIT 1` sorgusu çalıştırır.
     */
    async findStayServiceById(itemId) {
      const [rows] = await pool.execute(
        `SELECT ${stayServiceSelectColumns}
         FROM KonaklamaHizmeti AS kh
         INNER JOIN EkHizmet AS eh ON eh.hizmet_id = kh.hizmet_id
         WHERE kh.islem_id = ?
         LIMIT 1`,
        [itemId],
      );

      return mapStayServiceItem(rows[0] ?? null);
    },

    /**
     * Amaç: Bir konaklamaya ve (varsa) bağlı rezervasyonuna ait tüm ödemeleri listeler.
     * Tablolar: Odeme (okuma).
     * SQL Kuralları: `konaklama_id = ?` (veya `rezervasyon_id = ?`) koşuluyla `odeme_id ASC` sıralı okuma yapar.
     */
    async listPaymentsForStay(stayId, reservationId = null) {
      if (reservationId !== null && reservationId !== undefined) {
        const [rows] = await pool.execute(
          `SELECT ${paymentSelectColumns}
           FROM Odeme AS p
           WHERE p.konaklama_id = ? OR p.rezervasyon_id = ?
           ORDER BY p.odeme_id ASC`,
          [stayId, reservationId],
        );

        return rows.map(mapPayment);
      }

      const [rows] = await pool.execute(
        `SELECT ${paymentSelectColumns}
         FROM Odeme AS p
         WHERE p.konaklama_id = ?
         ORDER BY p.odeme_id ASC`,
        [stayId],
      );

      return rows.map(mapPayment);
    },

    /**
     * Amaç: Rezervasyonlu veya doğrudan (walk-in) misafir girişini tek bir transaction içinde gerçekleştirir.
     * Tablolar: Oda (kilitleme/yazma), Rezervasyon (kilitleme/yazma), Konaklama (yazma), RezervasyonTutmaHizmeti (okuma), KonaklamaHizmeti (yazma).
     * SQL Kuralları: `READ COMMITTED` + `FOR UPDATE OF o` ve `FOR UPDATE` kilitleri alır; `konaklama_baglama_insert` trigger'ı ve `uq_konaklama_aktif_oda` tekil indeksiyle aktif oda çakışmasını önler, çevrimiçi hizmet snapshot'ını kopyalar.
     */
    async checkIn({
      reservationId = null,
      guestId = null,
      roomId = null,
      keyCardUid = null,
      notes = null,
      userId = null,
    }) {
      const connection = await pool.getConnection();
      let transactionStarted = false;

      try {
        if (onlineBookingEnabled) {
          await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
        }
        await connection.beginTransaction();
        transactionStarted = true;

        let resolvedGuestId = guestId;
        let resolvedRoomId = roomId;
        let lockedRoom = null;

        if (onlineBookingEnabled) {
          // Resolve keys first, then lock the room before reservation rows.
          resolvedRoomId = await resolveCheckInRoomId(connection, { reservationId, roomId });
          lockedRoom = await lockRoom(connection, resolvedRoomId);
        }

        if (reservationId !== null) {
          const resolved = await lockAndValidateReservationForCheckIn(connection, {
            reservationId,
            expectedRoomId: resolvedRoomId,
            lockedRoom,
            onlineBookingEnabled,
          });
          resolvedGuestId = resolved.guestId;
          resolvedRoomId = resolved.roomId;
        }

        if (onlineBookingEnabled) {
          await assertTodayRoomBookable(connection, {
            roomId: resolvedRoomId,
            reservationId,
            lockedRoom,
          });
        }

        const [insertResult] = await connection.execute(
          `INSERT INTO Konaklama (
             rezervasyon_id,
             misafir_id,
             oda_id,
             personel_id,
             fiili_giris_zamani,
             kapi_karti_uid,
             durum,
             notlar
           ) VALUES (?, ?, ?, (SELECT personel_id FROM Kullanici WHERE kullanici_id = ?), CURRENT_TIMESTAMP, ?, 'DevamEdiyor', ?)`,
          [reservationId, resolvedGuestId, resolvedRoomId, userId ?? null, keyCardUid, notes],
        );

        await connection.execute(
          `UPDATE Oda
           SET durum = 'Dolu'
           WHERE oda_id = ?`,
          [resolvedRoomId],
        );

        if (reservationId !== null) {
          if (onlineBookingEnabled) {
            await copyOnlineServiceSnapshot(connection, {
              stayId: insertResult.insertId,
              reservationId,
            });
          }
          await connection.execute(
            `UPDATE Rezervasyon
             SET durum = 'GirisYapildi'
             WHERE rezervasyon_id = ?`,
            [reservationId],
          );
        }

        await connection.commit();
        return Number(insertResult.insertId);
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.rollback();
          } catch {
            // A failed rollback must not return an open transaction to the pool.
            connection.destroy();
          }
        }
        throw error;
      } finally {
        connection.release();
      }
    },

    /**
     * Amaç: Aktif bir konaklamaya transaction ve satır kilidi altında ek hizmet kalemi ekler.
     * Tablolar: Konaklama (kilitleme), EkHizmet (paylaşımlı okuma), KonaklamaHizmeti (yazma).
     * SQL Kuralları: `Konaklama` satırını `FOR UPDATE` ile kilitleyip açık olduğunu doğrular (checkout yarışını önler), `EkHizmet` fiyatını `FOR SHARE` ile okur ve `KonaklamaHizmeti` tablosuna yazar.
     */
    async addStayService({ stayId, serviceId, quantity, unitPrice = null, userId = null }) {
      return withInventoryTransaction(pool, async (connection) => {
        const [stayRows] = await connection.execute(
          `SELECT k.konaklama_id AS id, k.durum AS status, k.fiili_cikis_zamani AS checkOutTime
           FROM Konaklama AS k
           WHERE k.konaklama_id = ?
           FOR UPDATE`,
          [stayId],
        );
        const stay = stayRows[0] ?? null;
        if (!stay) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Konaklama bulunamadı.', 404);
        }
        if (stay.status !== 'DevamEdiyor' || stay.checkOutTime !== null) {
          throw createAppError(
            'CONFLICT',
            'Yalnızca devam eden konaklamalara ek hizmet eklenebilir.',
            409,
          );
        }

        const [serviceRows] = await connection.execute(
          `SELECT ${extraServiceSelectColumns}
           FROM EkHizmet
           WHERE hizmet_id = ?
           FOR SHARE`,
          [serviceId],
        );
        const extraService = serviceRows[0] ?? null;
        if (!extraService) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Ek hizmet bulunamadı.', 404);
        }

        const resolvedUnitPrice = unitPrice !== null && unitPrice !== undefined
          ? unitPrice
          : Number(extraService.unitPrice);

        const [result] = await connection.execute(
          `INSERT INTO KonaklamaHizmeti (konaklama_id, hizmet_id, adet, birim_fiyat, ekleyen_personel_id)
           VALUES (?, ?, ?, ?, (SELECT personel_id FROM Kullanici WHERE kullanici_id = ?))`,
          [stayId, serviceId, quantity, resolvedUnitPrice, userId ?? null],
        );

        return Number(result.insertId);
      });
    },

    /**
     * Amaç: Konaklama çıkışını (check-out), kalan bakiye tahsilatını ve oda/rezervasyon durum güncellemesini atomik olarak tamamlar.
     * Tablolar: Konaklama, Oda, Rezervasyon, Odeme, KonaklamaHizmeti (saklı yordam içinde okuma/yazma).
     * SQL Kuralları: `sp_check_out` saklı yordamını çağırır; yordam içindeki `Konaklama UPDATE` trigger'ı odayı `Temizlikte` yapar ve bakiye tahsilatında `trg_odeme_log_ai` çalışır.
     */
    async checkOut({ stayId, paymentMethod, userId, checkOutTime = null, receiptCode = null }) {
      const [resultSets] = await pool.execute(
        'CALL sp_check_out(?, ?, ?, ?, ?)',
        [stayId, paymentMethod, userId, checkOutTime, receiptCode],
      );

      const checkout = mapCheckoutResult(extractFirstProcedureRow(resultSets));

      // The Konaklama UPDATE trigger changes the room inside sp_check_out's
      // transaction. A second write after COMMIT could overwrite a newer state.
      return checkout;
    },

    /**
     * Amaç: Ödemeleri rezervasyon, konaklama ve durum filtreleriyle sayfalı olarak listeler.
     * Tablolar: Odeme (okuma).
     * SQL Kuralları: Dinamik `WHERE` koşulları ve `LIMIT ? OFFSET ?` ile `odeme_id DESC` sıralı sorgu çalıştırır.
     */
    async findAllPayments({ reservationId, stayId, status, limit = 50, offset = 0 } = {}) {
      const conditions = [];
      const parameters = [];

      if (reservationId !== undefined) {
        conditions.push('p.rezervasyon_id = ?');
        parameters.push(reservationId);
      }

      if (stayId !== undefined) {
        conditions.push('p.konaklama_id = ?');
        parameters.push(stayId);
      }

      if (status !== undefined) {
        conditions.push('p.odeme_durumu = ?');
        parameters.push(status);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      parameters.push(limit, offset);

      const [rows] = await pool.execute(
        `SELECT ${paymentSelectColumns}
         FROM Odeme AS p
         ${whereClause}
         ORDER BY p.odeme_id DESC
         LIMIT ? OFFSET ?`,
        parameters,
      );

      return rows.map(mapPayment);
    },

    /**
     * Amaç: Kimliğe göre tek bir ödeme kaydını getirir.
     * Tablolar: Odeme (okuma).
     * SQL Kuralları: `odeme_id = ?` ile `LIMIT 1` sorgusu çalıştırır.
     */
    async findPaymentById(paymentId) {
      const [rows] = await pool.execute(
        `SELECT ${paymentSelectColumns}
         FROM Odeme AS p
         WHERE p.odeme_id = ?
         LIMIT 1`,
        [paymentId],
      );

      return mapPayment(rows[0] ?? null);
    },

    /**
     * Amaç: Rezervasyon veya açık konaklama için tamamlanmış bir ödeme kaydı oluşturur; checkout yarışı ve çevrimiçi ön ödeme kuralını transaction içinde korur.
     * Tablolar: Odeme (yazma), Konaklama (kilitleme), Rezervasyon (kilitleme), RezervasyonTutma (okuma).
     * SQL Kuralları: `stayId` varsa `Konaklama` satırını `FOR UPDATE` ile kilitleyip açık olduğunu ve `reservationId` eşleşmesini doğrular; çevrimiçi rezervasyon ön ödemesinde `Rezervasyon` satırını kilitleyip tutma kaynağını denetler; `trg_odeme_log_ai` tetiklenir.
     */
    async createPayment({
      reservationId = null,
      stayId = null,
      amount,
      paymentMethod,
      receiptCode = null,
      collectedByUserId,
    }) {
      const insertPayment = async (executor, resolvedReservationId = reservationId) => {
        const [result] = await executor.execute(
          `INSERT INTO Odeme (
             rezervasyon_id,
             konaklama_id,
             tutar,
             odeme_yontemi,
             odeme_durumu,
             dekont_veya_pos_kodu,
             tahsil_eden_kullanici_id
           ) VALUES (?, ?, ?, ?, 'Tamamlandi', ?, ?)`,
          [resolvedReservationId, stayId, amount, paymentMethod, receiptCode, collectedByUserId],
        );

        return Number(result.insertId);
      };

      if (stayId !== null) {
        return withInventoryTransaction(pool, async (connection) => {
          const [stayRows] = await connection.execute(
            `SELECT k.konaklama_id AS id, k.rezervasyon_id AS reservationId,
                    k.durum AS status, k.fiili_cikis_zamani AS checkOutTime
             FROM Konaklama AS k
             WHERE k.konaklama_id = ?
             FOR UPDATE`,
            [stayId],
          );
          const stay = stayRows[0] ?? null;
          if (!stay) {
            throw createAppError('RESOURCE_NOT_FOUND', 'Konaklama bulunamadı.', 404);
          }
          if (stay.status !== 'DevamEdiyor' || stay.checkOutTime !== null) {
            throw createAppError('CONFLICT', 'Kapanmış konaklamaya ödeme eklenemez.', 409);
          }
          const stayReservationId = toNullableNumber(stay.reservationId);
          if (reservationId !== null && stayReservationId !== reservationId) {
            throw createAppError(
              'CONFLICT',
              'Gönderilen rezervasyon kimliği bu konaklamayla eşleşmiyor.',
              409,
            );
          }
          const resolvedReservationId = reservationId !== null ? reservationId : stayReservationId;
          return insertPayment(connection, resolvedReservationId);
        });
      }

      if (!onlineBookingEnabled || reservationId === null) {
        return insertPayment(pool, reservationId);
      }
      return withInventoryTransaction(pool, async (connection) => {
        // Lock the reservation before reading its online source. Approval uses
        // the same row lock, so its demo prepayment cannot race this endpoint.
        const [reservations] = await connection.execute(
          'SELECT rezervasyon_id AS id FROM Rezervasyon WHERE rezervasyon_id = ? FOR UPDATE',
          [reservationId],
        );
        if (!reservations.length) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
        }
        const [holds] = await connection.execute(
          'SELECT tutma_id FROM RezervasyonTutma WHERE rezervasyon_id = ? LIMIT 1',
          [reservationId],
        );
        if (holds.length) {
          throw createAppError('CONFLICT', 'Çevrimiçi rezervasyonun demo ön ödemesi yalnızca onay işlemiyle kaydedilebilir.', 409);
        }
        return insertPayment(connection, reservationId);
      });
    },
  };
}
