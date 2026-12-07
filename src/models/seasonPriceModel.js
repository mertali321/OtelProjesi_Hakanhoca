import { createAppError } from '../utils/errors.js';
import { parseDateRange } from '../utils/validators.js';

const seasonPriceColumns = `
  s.sezon_fiyati_id AS id,
  s.oda_tipi_id AS roomTypeId,
  ot.tip_adi AS roomTypeName,
  s.sezon_adi AS seasonName,
  DATE_FORMAT(s.baslangic_tarihi, '%Y-%m-%d') AS startDate,
  DATE_FORMAT(s.bitis_tarihi, '%Y-%m-%d') AS endDate,
  s.gecelik_fiyat AS nightlyPrice,
  s.para_birimi AS currency,
  (CURRENT_DATE BETWEEN s.baslangic_tarihi AND s.bitis_tarihi) AS isActiveToday
`;

const columnMap = {
  roomTypeId: 'oda_tipi_id',
  seasonName: 'sezon_adi',
  startDate: 'baslangic_tarihi',
  endDate: 'bitis_tarihi',
  nightlyPrice: 'gecelik_fiyat',
  currency: 'para_birimi',
};

function formatDateValue(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value);
}

function mapSeasonPriceRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    roomTypeId: Number(row.roomTypeId),
    roomTypeName: row.roomTypeName,
    seasonName: row.seasonName,
    startDate: formatDateValue(row.startDate),
    endDate: formatDateValue(row.endDate),
    nightlyPrice: Number(row.nightlyPrice),
    currency: row.currency ?? 'TRY',
    isActiveToday: Boolean(row.isActiveToday),
  };
}

async function ensureRoomTypeAndNoOverlap(
  connection,
  { roomTypeId, currency, startDate, endDate, excludeId = null },
) {
  const [roomTypeRows] = await connection.execute(
    `SELECT oda_tipi_id
     FROM OdaTipi
     WHERE oda_tipi_id = ?
     FOR UPDATE`,
    [roomTypeId],
  );
  if (!roomTypeRows[0]) {
    throw createAppError('RESOURCE_NOT_FOUND', 'Oda tipi bulunamadı.', 404);
  }

  const hasExcludeId = excludeId !== null && excludeId !== undefined;
  const excludeClause = hasExcludeId ? '\n       AND sezon_fiyati_id <> ?' : '';
  const parameters = hasExcludeId
    ? [roomTypeId, currency, excludeId, endDate, startDate]
    : [roomTypeId, currency, endDate, startDate];

  const [conflicts] = await connection.execute(
    `SELECT sezon_fiyati_id
     FROM SezonFiyati
     WHERE oda_tipi_id = ?
       AND para_birimi = ?${excludeClause}
       AND baslangic_tarihi <= ?
       AND bitis_tarihi >= ?
     LIMIT 1`,
    parameters,
  );
  if (conflicts[0]) {
    throw createAppError(
      'CONFLICT',
      'Bu oda tipi için seçilen tarih aralığı mevcut bir sezon fiyatıyla çakışıyor.',
      409,
    );
  }
}

export function createSeasonPriceModel(pool) {
  /**
   * Amaç: Tek bir sezon fiyatını oda tipi adıyla birlikte getirir.
   * Tablolar: SezonFiyati, OdaTipi (JOIN okuma).
   * SQL Kuralları: Parametreli `WHERE s.sezon_fiyati_id = ? LIMIT 1` sorgusu ve `CURRENT_DATE BETWEEN` aktiflik hesabı kullanır.
   */
  async function findById(id, executor = pool) {
    const [rows] = await executor.execute(
      `SELECT ${seasonPriceColumns}
       FROM SezonFiyati AS s
       JOIN OdaTipi AS ot ON ot.oda_tipi_id = s.oda_tipi_id
       WHERE s.sezon_fiyati_id = ?
       LIMIT 1`,
      [id],
    );
    return mapSeasonPriceRow(rows[0] ?? null);
  }

  return {
    /**
     * Amaç: Sezon fiyatlarını isteğe bağlı oda tipi filtresiyle listeler.
     * Tablolar: SezonFiyati, OdaTipi (JOIN okuma).
     * SQL Kuralları: `roomTypeId` varsa `WHERE s.oda_tipi_id = ?` uygular; `baslangic_tarihi ASC, sezon_fiyati_id ASC` ile sıralar.
     */
    async findAll({ roomTypeId } = {}) {
      const conditions = [];
      const parameters = [];

      if (roomTypeId !== undefined) {
        conditions.push('s.oda_tipi_id = ?');
        parameters.push(roomTypeId);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const [rows] = await pool.execute(
        `SELECT ${seasonPriceColumns}
         FROM SezonFiyati AS s
         JOIN OdaTipi AS ot ON ot.oda_tipi_id = s.oda_tipi_id
         ${whereClause}
         ORDER BY s.baslangic_tarihi ASC, s.sezon_fiyati_id ASC`,
        parameters,
      );
      return rows.map(mapSeasonPriceRow);
    },

    findById,

    /**
     * Amaç: Bir oda tipi ve para birimi için çakışmayan yeni bir sezon fiyatı ekler.
     * Tablolar: OdaTipi (kilitleme), SezonFiyati (çakışma kontrolü ve ekleme).
     * SQL Kuralları: Transaction içinde `OdaTipi` satırını `FOR UPDATE` ile kilitler; `baslangic_tarihi <= ? AND bitis_tarihi >= ?` çakışması varsa 409 fırlatır.
     */
    async create({ roomTypeId, seasonName, startDate, endDate, nightlyPrice, currency = 'TRY' }) {
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        await ensureRoomTypeAndNoOverlap(connection, {
          roomTypeId,
          currency,
          startDate,
          endDate,
        });

        const [result] = await connection.execute(
          `INSERT INTO SezonFiyati (
            oda_tipi_id,
            sezon_adi,
            baslangic_tarihi,
            bitis_tarihi,
            gecelik_fiyat,
            para_birimi
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          [roomTypeId, seasonName, startDate, endDate, nightlyPrice, currency],
        );

        const created = await findById(result.insertId, connection);
        await connection.commit();
        return created;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },

    /**
     * Amaç: Mevcut bir sezon fiyatını tarih aralığı ve çakışma kurallarını koruyarak günceller.
     * Tablolar: SezonFiyati (kilitleme, çakışma kontrolü ve güncelleme), OdaTipi (varlık kilidi).
     * SQL Kuralları: Transaction içinde mevcut kaydı `FOR UPDATE` ile okur; kendi `sezon_fiyati_id <> ?` dışında çakışma varsa 409 fırlatır.
     */
    async update(id, fields) {
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        const [existingRows] = await connection.execute(
          `SELECT
             sezon_fiyati_id AS id,
             oda_tipi_id AS roomTypeId,
             sezon_adi AS seasonName,
             DATE_FORMAT(baslangic_tarihi, '%Y-%m-%d') AS startDate,
             DATE_FORMAT(bitis_tarihi, '%Y-%m-%d') AS endDate,
             gecelik_fiyat AS nightlyPrice,
             para_birimi AS currency
           FROM SezonFiyati
           WHERE sezon_fiyati_id = ?
           FOR UPDATE`,
          [id],
        );
        const existing = existingRows[0];
        if (!existing) {
          await connection.rollback();
          return null;
        }

        const effectiveRoomTypeId = Object.hasOwn(fields, 'roomTypeId')
          ? fields.roomTypeId
          : Number(existing.roomTypeId);
        const effectiveCurrency = Object.hasOwn(fields, 'currency')
          ? fields.currency
          : (existing.currency ?? 'TRY');
        const effectiveStartDate = Object.hasOwn(fields, 'startDate')
          ? fields.startDate
          : formatDateValue(existing.startDate);
        const effectiveEndDate = Object.hasOwn(fields, 'endDate')
          ? fields.endDate
          : formatDateValue(existing.endDate);

        parseDateRange(effectiveStartDate, effectiveEndDate, { strict: false });

        await ensureRoomTypeAndNoOverlap(connection, {
          roomTypeId: effectiveRoomTypeId,
          currency: effectiveCurrency,
          startDate: effectiveStartDate,
          endDate: effectiveEndDate,
          excludeId: id,
        });

        const assignments = [];
        const parameters = [];

        for (const [key, column] of Object.entries(columnMap)) {
          if (Object.hasOwn(fields, key)) {
            assignments.push(`${column} = ?`);
            parameters.push(fields[key]);
          }
        }

        if (assignments.length > 0) {
          parameters.push(id);
          await connection.execute(
            `UPDATE SezonFiyati
             SET ${assignments.join(', ')}
             WHERE sezon_fiyati_id = ?`,
            parameters,
          );
        }

        const updated = await findById(id, connection);
        await connection.commit();
        return updated;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },

    /**
     * Amaç: Bir sezon fiyatı kaydını siler.
     * Tablolar: SezonFiyati (silme).
     * SQL Kuralları: Parametreli `DELETE FROM SezonFiyati WHERE sezon_fiyati_id = ?` çalıştırır.
     */
    async remove(id) {
      const [result] = await pool.execute(
        `DELETE FROM SezonFiyati
         WHERE sezon_fiyati_id = ?`,
        [id],
      );
      return result.affectedRows > 0;
    },
  };
}
