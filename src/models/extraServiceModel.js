const extraServiceColumns = `
  hizmet_id AS id,
  hizmet_adi AS name,
  kategori AS category,
  birim_fiyat AS unitPrice,
  kdv_orani AS vatRate,
  aciklama AS description
`;

const columnMap = {
  name: 'hizmet_adi',
  category: 'kategori',
  unitPrice: 'birim_fiyat',
  vatRate: 'kdv_orani',
  description: 'aciklama',
};

function mapExtraServiceRow(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    name: row.name,
    category: row.category ?? null,
    unitPrice: Number(row.unitPrice),
    vatRate: row.vatRate === null || row.vatRate === undefined ? 20 : Number(row.vatRate),
    description: row.description ?? null,
  };
}

export function createExtraServiceModel(pool) {
  /**
   * Amaç: Tek bir ek hizmeti kimliğine göre getirir.
   * Tablolar: EkHizmet (okuma).
   * SQL Kuralları: Parametreli `WHERE hizmet_id = ? LIMIT 1` sorgusu kullanır.
   */
  async function findById(id) {
    const [rows] = await pool.execute(
      `SELECT ${extraServiceColumns}
       FROM EkHizmet
       WHERE hizmet_id = ?
       LIMIT 1`,
      [id],
    );
    return mapExtraServiceRow(rows[0] ?? null);
  }

  return {
    /**
     * Amaç: Tüm ek hizmet kataloğunu listeler.
     * Tablolar: EkHizmet (okuma).
     * SQL Kuralları: `hizmet_id ASC` sırasıyla deterministik sıralama uygular.
     */
    async findAll() {
      const [rows] = await pool.execute(
        `SELECT ${extraServiceColumns}
         FROM EkHizmet
         ORDER BY hizmet_id ASC`,
      );
      return rows.map(mapExtraServiceRow);
    },

    findById,

    /**
     * Amaç: Kataloğa yeni bir ek hizmet kaydı ekler.
     * Tablolar: EkHizmet (yazma).
     * SQL Kuralları: Parametreli `INSERT INTO EkHizmet` sonrası eklenen satırı `insertId` ile geri okur.
     */
    async create({ name, category = null, unitPrice, vatRate = 20, description = null }) {
      const [result] = await pool.execute(
        `INSERT INTO EkHizmet (
          hizmet_adi,
          kategori,
          birim_fiyat,
          kdv_orani,
          aciklama
        ) VALUES (?, ?, ?, ?, ?)`,
        [name, category, unitPrice, vatRate, description],
      );
      return findById(result.insertId);
    },

    /**
     * Amaç: Mevcut bir ek hizmet kaydının gönderilen alanlarını günceller.
     * Tablolar: EkHizmet (yazma).
     * SQL Kuralları: Yalnızca izinli sütun eşlemesindeki alanlar için `SET` üretir; kayıt yoksa `null` döner.
     */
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
        `UPDATE EkHizmet
         SET ${assignments.join(', ')}
         WHERE hizmet_id = ?`,
        parameters,
      );

      if (result.affectedRows === 0) {
        return null;
      }

      return findById(id);
    },

    /**
     * Amaç: Bir ek hizmet kaydını katalogdan siler.
     * Tablolar: EkHizmet (silme).
     * SQL Kuralları: Yabancı anahtar kısıtı varsa MySQL 1451 (`ER_ROW_IS_REFERENCED_2`) hatasını üst katmana iletir.
     */
    async remove(id) {
      const [result] = await pool.execute(
        `DELETE FROM EkHizmet
         WHERE hizmet_id = ?`,
        [id],
      );
      return result.affectedRows > 0;
    },
  };
}
