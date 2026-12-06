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
    reservationId: row.rezervasyon_id != null ? Number(row.rezervasyon_id) : (row.reservationId != null ? Number(row.reservationId) : null),
    stayId: row.konaklama_id != null ? Number(row.konaklama_id) : (row.stayId != null ? Number(row.stayId) : null),
    guestId: Number(row.misafir_id ?? row.guestId),
    firstName: row.ad ?? row.firstName,
    lastName: row.soyad ?? row.lastName,
    roomId: row.oda_id != null ? Number(row.oda_id) : (row.roomId != null ? Number(row.roomId) : null),
    roomNumber: row.oda_numarasi ?? row.roomNumber ?? null,
    plannedDate: formatDateOnly(row.planlanan_tarih ?? row.plannedDate),
  };
}

function mapOverdueOrWalkIn(row) {
  return {
    stayId: Number(row.stayId ?? row.konaklama_id),
    reservationId: row.reservationId != null ? Number(row.reservationId) : (row.rezervasyon_id != null ? Number(row.rezervasyon_id) : null),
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
    userId: row.userId != null ? Number(row.userId) : (row.kullanici_id != null ? Number(row.kullanici_id) : null),
    username: row.username ?? row.kullanici_adi ?? null,
    action: row.action ?? row.islem_turu,
    tableName: row.tableName ?? row.etkilenen_tablo,
    recordId: row.recordId != null ? Number(row.recordId) : (row.kayit_id != null ? Number(row.kayit_id) : null),
    createdAt: formatDateTime(row.createdAt ?? row.islem_zamani),
    ipAddress: row.ipAddress ?? row.ip_adresi ?? null,
    details: parseDetails(row.details ?? row.yapilan_islem_detayi),
  };
}

export function createReportModel(pool) {
  return {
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
  };
}
