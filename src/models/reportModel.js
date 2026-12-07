function toNullableNumber(value) {
  return value == null ? null : Number(value);
}

function formatDateOnly(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
    return match ? match[1] : value;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return null;
}

function formatDateTime(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return String(value);
}

function parseDetails(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'object') {
    return value;
  }
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function mapDailyMovement(row) {
  return {
    movement: row.hareket ?? row.movement,
    reservationId: toNullableNumber(row.rezervasyon_id ?? row.reservationId),
    stayId: toNullableNumber(row.konaklama_id ?? row.stayId),
    guestId: Number(row.misafir_id ?? row.guestId),
    firstName: row.ad ?? row.firstName,
    lastName: row.soyad ?? row.lastName,
    roomId: toNullableNumber(row.oda_id ?? row.roomId),
    roomNumber: row.oda_numarasi ?? row.roomNumber ?? null,
    plannedDate: formatDateOnly(row.planlanan_tarih ?? row.plannedDate),
  };
}

function mapOverdueOrWalkIn(row) {
  return {
    stayId: Number(row.stayId ?? row.konaklama_id),
    reservationId: toNullableNumber(row.reservationId ?? row.rezervasyon_id),
    guestId: Number(row.guestId ?? row.misafir_id),
    firstName: row.firstName ?? row.ad,
    lastName: row.lastName ?? row.soyad,
    roomId: Number(row.roomId ?? row.oda_id),
    roomNumber: row.roomNumber ?? row.oda_numarasi,
    actualCheckIn: formatDateTime(row.actualCheckIn ?? row.fiili_giris_zamani),
    plannedCheckOut: formatDateOnly(row.plannedCheckOut ?? row.cikis_tarihi),
    status: row.status ?? row.durum,
    category: row.category ?? ((row.reservationId ?? row.rezervasyon_id) == null ? 'WalkIn' : 'GecikmisCikis'),
  };
}

function mapRoomStatus(row) {
  return {
    id: Number(row.id ?? row.oda_id),
    roomNumber: row.roomNumber ?? row.oda_numarasi,
    floor: Number(row.floor ?? row.kat),
    roomTypeId: Number(row.roomTypeId ?? row.oda_tipi_id),
    roomTypeName: row.roomTypeName ?? row.tip_adi,
    status: row.status ?? row.durum,
    lastCleanedAt: formatDateTime(row.lastCleanedAt ?? row.son_temizlik_zamani),
  };
}

function mapMonthlyReport(row) {
  if (!row) {
    return null;
  }

  return {
    monthStart: formatDateOnly(row.ay_baslangici ?? row.monthStart),
    roomCount: Number(row.oda_sayisi ?? row.roomCount ?? 0),
    capacityNights: Number(row.kapasite_gece ?? row.capacityNights ?? 0),
    occupiedNights: Number(row.dolu_gece ?? row.occupiedNights ?? 0),
    occupancyRate: Number(row.doluluk_yuzdesi ?? row.occupancyRate ?? 0),
    revenue: Number(row.gelir ?? row.revenue ?? 0),
  };
}

function mapAuditLog(row) {
  return {
    id: Number(row.id ?? row.log_id),
    userId: toNullableNumber(row.userId ?? row.kullanici_id),
    username: row.username ?? row.kullanici_adi ?? null,
    action: row.action ?? row.islem_turu,
    tableName: row.tableName ?? row.etkilenen_tablo,
    recordId: toNullableNumber(row.recordId ?? row.kayit_id),
    createdAt: formatDateTime(row.createdAt ?? row.islem_zamani),
    ipAddress: row.ipAddress ?? row.ip_adresi ?? null,
    details: parseDetails(row.details ?? row.yapilan_islem_detayi),
  };
}

function mapActiveHold(row) {
  return {
    holdId: String(row.tutma_id ?? row.holdId),
    roomId: Number(row.oda_id ?? row.roomId),
    roomNumber: row.oda_numarasi ?? row.roomNumber,
    roomTypeId: Number(row.oda_tipi_id ?? row.roomTypeId),
    roomTypeName: row.tip_adi ?? row.roomTypeName,
    guestId: Number(row.misafir_id ?? row.guestId),
    firstName: row.ad ?? row.firstName,
    lastName: row.soyad ?? row.lastName,
    checkIn: formatDateOnly(row.giris_tarihi ?? row.checkIn),
    checkOut: formatDateOnly(row.cikis_tarihi ?? row.checkOut),
    totalPrice: Number(row.toplam_tutar ?? row.totalPrice ?? 0),
    startedAt: formatDateTime(row.baslangic_zamani ?? row.startedAt),
    expiresAt: formatDateTime(row.bitis_zamani ?? row.expiresAt),
    lastSeenAt: formatDateTime(row.son_gorulme_zamani ?? row.lastSeenAt),
    remainingExclusiveSeconds: Number(row.kalan_tekil_saniye ?? row.remainingExclusiveSeconds ?? 0),
    activeViewers: Number(row.odadaki_aktif_bakan_sayisi ?? row.activeViewers ?? 1),
    allowedViewers: Number(row.izin_verilen_bakan_kotasi ?? row.allowedViewers ?? 1),
    lockStatus: row.kilit_durumu ?? row.lockStatus ?? 'Secildi_OdemeBekliyor',
  };
}

export function createReportModel(pool, { onlineBookingEnabled = false } = {}) {
  return {
    async findTodayArrivals() {
      const [rows] = await pool.execute(
        `SELECT r.rezervasyon_id AS reservationId, r.rezervasyon_kodu AS reservationCode,
           r.misafir_id AS guestId, CONCAT_WS(' ', m.ad, m.soyad) AS guestFullName,
           r.oda_id AS roomId, o.oda_numarasi AS roomNumber,
           DATE_FORMAT(r.giris_tarihi, '%Y-%m-%d') AS plannedArrivalDate,
           DATE_FORMAT(k.fiili_giris_zamani, '%Y-%m-%d %H:%i:%s') AS actualArrivalTime,
           r.durum AS status, k.konaklama_id AS stayId
         FROM Rezervasyon AS r
         INNER JOIN Misafir AS m ON m.misafir_id = r.misafir_id
         LEFT JOIN Oda AS o ON o.oda_id = r.oda_id
         LEFT JOIN Konaklama AS k ON k.konaklama_id = (
           SELECT MAX(latest.konaklama_id) FROM Konaklama AS latest
           WHERE latest.rezervasyon_id = r.rezervasyon_id
         )
         WHERE r.giris_tarihi = CURRENT_DATE
            OR (k.fiili_giris_zamani >= CURRENT_DATE
                AND k.fiili_giris_zamani < CURRENT_DATE + INTERVAL 1 DAY)
         UNION ALL
         SELECT NULL, NULL, k.misafir_id, CONCAT_WS(' ', m.ad, m.soyad),
           k.oda_id, o.oda_numarasi, NULL,
           DATE_FORMAT(k.fiili_giris_zamani, '%Y-%m-%d %H:%i:%s'),
           k.durum, k.konaklama_id
         FROM Konaklama AS k
         INNER JOIN Misafir AS m ON m.misafir_id = k.misafir_id
         INNER JOIN Oda AS o ON o.oda_id = k.oda_id
         WHERE k.rezervasyon_id IS NULL
           AND k.fiili_giris_zamani >= CURRENT_DATE
           AND k.fiili_giris_zamani < CURRENT_DATE + INTERVAL 1 DAY
         ORDER BY roomNumber ASC, reservationId ASC, stayId ASC`,
      );
      return rows.map((row) => ({
        reservationId: toNullableNumber(row.reservationId),
        reservationCode: row.reservationCode ?? null,
        guestId: Number(row.guestId),
        guestFullName: row.guestFullName,
        roomId: toNullableNumber(row.roomId),
        roomNumber: row.roomNumber ?? null,
        plannedArrivalDate: formatDateOnly(row.plannedArrivalDate),
        actualArrivalTime: row.actualArrivalTime ?? null,
        status: row.status,
        stayId: toNullableNumber(row.stayId),
      }));
    },

    async findDailyMovements() {
      const [rows] = await pool.execute(
        `SELECT
           hareket,
           rezervasyon_id,
           konaklama_id,
           misafir_id,
           ad,
           soyad,
           oda_id,
           oda_numarasi,
           planlanan_tarih
         FROM vw_gunluk_giris_cikis
         ORDER BY hareket ASC, oda_numarasi ASC, rezervasyon_id ASC`,
      );

      return rows.map(mapDailyMovement);
    },

    async findOverdueOrWalkInStays() {
      const [rows] = await pool.execute(
        `SELECT
           k.konaklama_id AS stayId,
           k.rezervasyon_id AS reservationId,
           k.misafir_id AS guestId,
           m.ad AS firstName,
           m.soyad AS lastName,
           k.oda_id AS roomId,
           o.oda_numarasi AS roomNumber,
           k.fiili_giris_zamani AS actualCheckIn,
           r.cikis_tarihi AS plannedCheckOut,
           k.durum AS status,
           CASE
             WHEN k.rezervasyon_id IS NULL THEN 'WalkIn'
             ELSE 'GecikmisCikis'
           END AS category
         FROM Konaklama AS k
         INNER JOIN Misafir AS m ON m.misafir_id = k.misafir_id
         INNER JOIN Oda AS o ON o.oda_id = k.oda_id
         LEFT JOIN Rezervasyon AS r ON r.rezervasyon_id = k.rezervasyon_id
         WHERE k.fiili_cikis_zamani IS NULL
           AND NOT (k.durum <=> 'Ayrildi')
           AND (k.rezervasyon_id IS NULL OR r.cikis_tarihi < CURRENT_DATE)
         ORDER BY o.oda_numarasi ASC, k.konaklama_id ASC`,
      );

      return rows.map(mapOverdueOrWalkIn);
    },

    async findRoomStatus() {
      const [rows] = await pool.execute(
        `SELECT
           oda_id AS id,
           oda_numarasi AS roomNumber,
           kat AS floor,
           oda_tipi_id AS roomTypeId,
           tip_adi AS roomTypeName,
           durum AS status,
           son_temizlik_zamani AS lastCleanedAt
         FROM vw_oda_durumu
         ORDER BY oda_numarasi ASC`,
      );

      return rows.map(mapRoomStatus);
    },

    async getMonthlyReport(year, month) {
      const [rows] = await pool.execute('CALL sp_aylik_rapor(?, ?)', [year, month]);
      const resultSet = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
      return mapMonthlyReport(resultSet?.[0] ?? null);
    },

    async findAuditLogs({ table, action, limit = 50, offset = 0 } = {}) {
      const conditions = [];
      const parameters = [];

      if (table !== undefined) {
        conditions.push('l.etkilenen_tablo = ?');
        parameters.push(table);
      }

      if (action !== undefined) {
        conditions.push('l.islem_turu = ?');
        parameters.push(action);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      parameters.push(limit, offset);

      const [rows] = await pool.execute(
        `SELECT
           l.log_id AS id,
           l.kullanici_id AS userId,
           k.kullanici_adi AS username,
           l.islem_turu AS action,
           l.etkilenen_tablo AS tableName,
           l.kayit_id AS recordId,
           l.islem_zamani AS createdAt,
           l.ip_adresi AS ipAddress,
           l.yapilan_islem_detayi AS details
         FROM IslemLog AS l
         LEFT JOIN Kullanici AS k ON k.kullanici_id = l.kullanici_id
         ${whereClause}
         ORDER BY l.islem_zamani DESC, l.log_id DESC
         LIMIT ? OFFSET ?`,
        parameters,
      );

      return rows.map(mapAuditLog);
    },

    /**
     * Amaç: Kesin bitiş süresi dolmamış oda seçimlerini çalışan paneline getirir.
     * Tablolar: RezervasyonTutma, Oda, OdaTipi, Misafir (salt okuma).
     * SQL Kuralları: UTC bitişini ve yarı-açık tarih örtüşmesini kullanır.
     */
    async findActiveHolds() {
      if (!onlineBookingEnabled) {
        return [];
      }
      const [rows] = await pool.execute(
        `SELECT
           h.tutma_id, h.oda_id, o.oda_numarasi, o.oda_tipi_id, ot.tip_adi,
           h.misafir_id, m.ad, m.soyad, h.giris_tarihi, h.cikis_tarihi, h.toplam_tutar,
           DATE_FORMAT(h.bitis_zamani - INTERVAL 5 MINUTE, '%Y-%m-%dT%H:%i:%s.%fZ') AS baslangic_zamani,
           DATE_FORMAT(h.bitis_zamani, '%Y-%m-%dT%H:%i:%s.%fZ') AS bitis_zamani,
           NULL AS son_gorulme_zamani,
           GREATEST(0, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(6), h.bitis_zamani)) AS kalan_tekil_saniye,
           (SELECT COUNT(*) FROM RezervasyonTutma AS other
            WHERE other.oda_id = h.oda_id AND other.rezervasyon_id IS NULL
              AND other.birakilma_zamani IS NULL AND other.bitis_zamani > UTC_TIMESTAMP(6)
              AND other.giris_tarihi < h.cikis_tarihi
              AND other.cikis_tarihi > h.giris_tarihi) AS odadaki_aktif_bakan_sayisi,
           1 AS izin_verilen_bakan_kotasi,
           'Secildi_OdemeBekliyor' AS kilit_durumu
         FROM RezervasyonTutma AS h
         INNER JOIN Oda AS o ON o.oda_id = h.oda_id
         INNER JOIN OdaTipi AS ot ON ot.oda_tipi_id = o.oda_tipi_id
         INNER JOIN Misafir AS m ON m.misafir_id = h.misafir_id
         WHERE h.rezervasyon_id IS NULL AND h.birakilma_zamani IS NULL
           AND h.bitis_zamani > UTC_TIMESTAMP(6)
         ORDER BY h.bitis_zamani ASC, o.oda_numarasi ASC`,
      );

      return rows.map(mapActiveHold);
    },
  };
}
