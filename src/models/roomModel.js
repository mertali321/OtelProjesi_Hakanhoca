const roomSelectColumns = `
  o.oda_id AS id,
  o.oda_tipi_id AS roomTypeId,
  ot.tip_adi AS roomTypeName,
  o.oda_numarasi AS roomNumber,
  o.kat AS floor,
  o.durum AS status,
  o.manzara AS view,
  o.sigara_icilebilir_mi AS smokingAllowed
`;

const roomBaseQuery = `
  SELECT ${roomSelectColumns}
  FROM Oda AS o
  INNER JOIN OdaTipi AS ot ON ot.oda_tipi_id = o.oda_tipi_id
`;

const patchColumnMap = {
  roomTypeId: 'oda_tipi_id',
  roomNumber: 'oda_numarasi',
  floor: 'kat',
  status: 'durum',
  view: 'manzara',
  smokingAllowed: 'sigara_icilebilir_mi',
};

function mapRoom(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    roomTypeId: Number(row.roomTypeId),
    roomTypeName: row.roomTypeName,
    roomNumber: row.roomNumber,
    floor: Number(row.floor),
    status: row.status,
    view: row.view ?? null,
    smokingAllowed: Boolean(row.smokingAllowed),
  };
}

export function createRoomModel(pool) {
  return {
    async findAll(filters = {}) {
      const conditions = [];
      const parameters = [];

      if (filters.roomTypeId !== undefined) {
        conditions.push('o.oda_tipi_id = ?');
        parameters.push(filters.roomTypeId);
      }

      if (filters.status !== undefined) {
        conditions.push('o.durum = ?');
        parameters.push(filters.status);
      }

      if (filters.floor !== undefined) {
        conditions.push('o.kat = ?');
        parameters.push(filters.floor);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const [rows] = await pool.execute(
        `${roomBaseQuery}
         ${whereClause}
         ORDER BY o.oda_numarasi ASC, o.oda_id ASC`,
        parameters,
      );

      return rows.map(mapRoom);
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `${roomBaseQuery}
         WHERE o.oda_id = ?
         LIMIT 1`,
        [id],
      );

      return mapRoom(rows[0] ?? null);
    },

    async create({ roomTypeId, roomNumber, floor, status, view, smokingAllowed }) {
      const [result] = await pool.execute(
        `INSERT INTO Oda (oda_tipi_id, oda_numarasi, kat, durum, manzara, sigara_icilebilir_mi)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [roomTypeId, roomNumber, floor, status, view, smokingAllowed ? 1 : 0],
      );

      return result.insertId;
    },

    async update(id, fields) {
      const assignments = [];
      const parameters = [];

      for (const [key, column] of Object.entries(patchColumnMap)) {
        if (fields[key] !== undefined) {
          assignments.push(`${column} = ?`);
          parameters.push(key === 'smokingAllowed' ? (fields[key] ? 1 : 0) : fields[key]);
        }
      }

      parameters.push(id);
      const [result] = await pool.execute(
        `UPDATE Oda
         SET ${assignments.join(', ')}
         WHERE oda_id = ?`,
        parameters,
      );

      return result.affectedRows > 0;
    },

    // Amaç: Odanın aktif (henüz çıkışı yapılmamış) bir konaklaması olup olmadığını kontrol etmek.
    // Tablolar: Konaklama
    // SQL Kuralları: Parametreli sorgu kullanılır; fiili_cikis_zamani IS NULL ve NULL güvenli eşitlik (<=>) ile durum 'Ayrildi' olmayan kayıtlar sayılır.
    async hasActiveStay(id) {
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS activeCount
         FROM Konaklama
         WHERE oda_id = ?
           AND fiili_cikis_zamani IS NULL
           AND NOT (durum <=> 'Ayrildi')`,
        [id],
      );

      return Number(rows?.[0]?.activeCount ?? 0) > 0;
    },

    async updateStatus(id, status) {
      const [result] = await pool.execute(
        `UPDATE Oda
         SET durum = ?
         WHERE oda_id = ?`,
        [status, id],
      );

      return result.affectedRows > 0;
    },

    async remove(id) {
      const [result] = await pool.execute(
        `DELETE FROM Oda
         WHERE oda_id = ?`,
        [id],
      );

      return result.affectedRows > 0;
    },
  };
}
