const roomTypeColumns = `
  oda_tipi_id AS id,
  tip_adi AS name,
  kapasite AS capacity,
  yatak_sayisi AS bedCount,
  aciklama AS description,
  metrekare AS squareMeters,
  varsayilan_fiyat AS defaultPrice
`;

const columnMap = {
  name: 'tip_adi',
  capacity: 'kapasite',
  bedCount: 'yatak_sayisi',
  description: 'aciklama',
  squareMeters: 'metrekare',
  defaultPrice: 'varsayilan_fiyat',
};

function mapRoomTypeRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    name: row.name,
    capacity: Number(row.capacity),
    bedCount: Number(row.bedCount),
    description: row.description ?? null,
    squareMeters: row.squareMeters === null || row.squareMeters === undefined
      ? null
      : Number(row.squareMeters),
    defaultPrice: Number(row.defaultPrice),
  };
}

export function createRoomTypeModel(pool) {
  async function findById(id) {
    const [rows] = await pool.execute(
      `SELECT ${roomTypeColumns}
       FROM OdaTipi
       WHERE oda_tipi_id = ?
       LIMIT 1`,
      [id],
    );
    return mapRoomTypeRow(rows[0] ?? null);
  }

  return {
    async findAll() {
      const [rows] = await pool.execute(
        `SELECT ${roomTypeColumns}
         FROM OdaTipi
         ORDER BY oda_tipi_id ASC`,
      );
      return rows.map(mapRoomTypeRow);
    },

    findById,

    async create({ name, capacity, bedCount, description = null, squareMeters = null, defaultPrice }) {
      const [result] = await pool.execute(
        `INSERT INTO OdaTipi (
          tip_adi,
          kapasite,
          yatak_sayisi,
          aciklama,
          metrekare,
          varsayilan_fiyat
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [name, capacity, bedCount, description, squareMeters, defaultPrice],
      );
      return findById(result.insertId);
    },

    async update(id, fields) {
      const assignments = [];
      const parameters = [];

      for (const [key, column] of Object.entries(columnMap)) {
        if (Object.hasOwn(fields, key)) {
          assignments.push(`${column} = ?`);
          parameters.push(fields[key]);
        }
      }

      if (assignments.length === 0) {
        return findById(id);
      }

      parameters.push(id);
      const [result] = await pool.execute(
        `UPDATE OdaTipi
         SET ${assignments.join(', ')}
         WHERE oda_tipi_id = ?`,
        parameters,
      );

      if (result.affectedRows === 0) {
        return null;
      }

      return findById(id);
    },

    async remove(id) {
      const [result] = await pool.execute(
        `DELETE FROM OdaTipi
         WHERE oda_tipi_id = ?`,
        [id],
      );
      return result.affectedRows > 0;
    },
  };
}
