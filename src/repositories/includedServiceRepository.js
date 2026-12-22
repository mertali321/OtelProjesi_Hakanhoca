import { createAppError } from '../utils/errors.js';

function mapIncludedServiceRow(row) {
  return {
    id: Number(row.id),
    name: row.name,
    category: row.category ?? null,
    unitPrice: Number(row.unitPrice),
    description: row.description ?? null,
  };
}

async function queryIncludedItems(executor, roomTypeId) {
  const [rows] = await executor.execute(
    `SELECT
       eh.hizmet_id AS id,
       eh.hizmet_adi AS name,
       eh.kategori AS category,
       eh.birim_fiyat AS unitPrice,
       eh.aciklama AS description
     FROM OdaTipiUcretsizHizmet AS otuh
     JOIN EkHizmet AS eh ON eh.hizmet_id = otuh.hizmet_id
     WHERE otuh.oda_tipi_id = ?
     ORDER BY eh.hizmet_id ASC`,
    [roomTypeId],
  );

  const items = rows.map(mapIncludedServiceRow);
  return {
    roomTypeId: Number(roomTypeId),
    serviceIds: items.map((item) => item.id),
    items,
  };
}

export function createIncludedServiceRepository(pool) {
  return {
    /**
     * Amaç: Bir oda tipine tanımlı ücretsiz ek hizmetleri listeler.
     * Tablolar: OdaTipi (varlık kontrolü), OdaTipiUcretsizHizmet + EkHizmet (JOIN okuma).
     * SQL Kuralları: Önce `OdaTipi` kaydını doğrular; yoksa `null` döner, varsa `hizmet_id ASC` sırasıyla hizmetleri getirir.
     */
    async findByRoomTypeId(roomTypeId) {
      const [roomTypeRows] = await pool.execute(
        `SELECT oda_tipi_id
         FROM OdaTipi
         WHERE oda_tipi_id = ?
         LIMIT 1`,
        [roomTypeId],
      );
      if (!roomTypeRows[0]) {
        return null;
      }

      return queryIncludedItems(pool, roomTypeId);
    },

    /**
     * Amaç: Bir oda tipine dahil ücretsiz ek hizmet listesini atomik olarak yeniler.
     * Tablolar: OdaTipi (kilitleme), EkHizmet (varlık doğrulama), OdaTipiUcretsizHizmet (silme/ekleme).
     * SQL Kuralları: Tek transaction içinde `OdaTipi` satırını `FOR UPDATE` ile kilitler, tüm `serviceIds` değerlerinin `EkHizmet` içinde bulunduğunu `FOR SHARE` kilidiyle doğrular, eski eşleşmeleri silip yenilerini ekler.
     */
    async replaceForRoomType(roomTypeId, serviceIds) {
      const uniqueServiceIds = [...new Set(serviceIds.map(Number))];
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        const [roomTypeRows] = await connection.execute(
          `SELECT oda_tipi_id
           FROM OdaTipi
           WHERE oda_tipi_id = ?
           FOR UPDATE`,
          [roomTypeId],
        );
        if (!roomTypeRows[0]) {
          await connection.rollback();
          return null;
        }

        if (uniqueServiceIds.length > 0) {
          const placeholders = uniqueServiceIds.map(() => '?').join(', ');
          const [serviceRows] = await connection.execute(
            `SELECT hizmet_id
             FROM EkHizmet
             WHERE hizmet_id IN (${placeholders})
             FOR SHARE`,
            uniqueServiceIds,
          );
          if (serviceRows.length !== uniqueServiceIds.length) {
            throw createAppError('RESOURCE_NOT_FOUND', 'Seçilen ek hizmetlerden biri bulunamadı.', 404);
          }
        }

        await connection.execute(
          `DELETE FROM OdaTipiUcretsizHizmet
           WHERE oda_tipi_id = ?`,
          [roomTypeId],
        );

        for (const serviceId of uniqueServiceIds) {
          await connection.execute(
            `INSERT INTO OdaTipiUcretsizHizmet (oda_tipi_id, hizmet_id)
             VALUES (?, ?)`,
            [roomTypeId, serviceId],
          );
        }

        const result = await queryIncludedItems(connection, roomTypeId);
        await connection.commit();
        return result;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },
  };
}
