const guestColumns = `
  misafir_id AS id,
  tc_kimlik_no AS nationalId,
  pasaport_no AS passportNumber,
  ad AS firstName,
  soyad AS lastName,
  telefon AS phone,
  email AS email,
  DATE_FORMAT(dogum_tarihi, '%Y-%m-%d') AS birthDate,
  uyruk AS nationality,
  cinsiyet AS gender,
  kara_liste_mi AS blacklisted,
  kara_liste_nedeni AS blacklistReason,
  created_at AS createdAt
`;

const fieldColumnMap = {
  nationalId: 'tc_kimlik_no',
  passportNumber: 'pasaport_no',
  firstName: 'ad',
  lastName: 'soyad',
  phone: 'telefon',
  email: 'email',
  birthDate: 'dogum_tarihi',
  nationality: 'uyruk',
  gender: 'cinsiyet',
  blacklisted: 'kara_liste_mi',
  blacklistReason: 'kara_liste_nedeni',
};

export function createGuestRepository(pool) {
  return {
    async findAll({ search, blacklisted, limit = 50, offset = 0 } = {}) {
      const conditions = [];
      const params = [];

      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          '(ad LIKE ? OR soyad LIKE ? OR telefon LIKE ? OR email LIKE ? OR tc_kimlik_no LIKE ? OR pasaport_no LIKE ?)',
        );
        params.push(pattern, pattern, pattern, pattern, pattern, pattern);
      }

      if (typeof blacklisted === 'boolean') {
        conditions.push('kara_liste_mi = ?');
        params.push(blacklisted ? 1 : 0);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit, offset);

      const [rows] = await pool.execute(
        `SELECT ${guestColumns}
         FROM Misafir
         ${whereClause}
         ORDER BY misafir_id DESC
         LIMIT ? OFFSET ?`,
        params,
      );

      return rows;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `SELECT ${guestColumns}
         FROM Misafir
         WHERE misafir_id = ?
         LIMIT 1`,
        [id],
      );

      return rows[0] ?? null;
    },

    async create(data) {
      const [result] = await pool.execute(
        `INSERT INTO Misafir (
           tc_kimlik_no,
           pasaport_no,
           ad,
           soyad,
           telefon,
           email,
           dogum_tarihi,
           uyruk,
           cinsiyet,
           kara_liste_mi,
           kara_liste_nedeni
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          data.nationalId,
          data.passportNumber,
          data.firstName,
          data.lastName,
          data.phone,
          data.email,
          data.birthDate,
          data.nationality,
          data.gender,
          data.blacklisted ? 1 : 0,
          data.blacklistReason,
        ],
      );

      return this.findById(result.insertId);
    },

    async update(id, fields) {
      const assignments = [];
      const params = [];

      for (const [key, value] of Object.entries(fields)) {
        if (!Object.hasOwn(fieldColumnMap, key)) {
          continue;
        }
        assignments.push(`${fieldColumnMap[key]} = ?`);
        params.push(key === 'blacklisted' ? (value ? 1 : 0) : value);
      }

      if (assignments.length === 0) {
        return null;
      }

      params.push(id);

      const [result] = await pool.execute(
        `UPDATE Misafir
         SET ${assignments.join(', ')}
         WHERE misafir_id = ?`,
        params,
      );

      if (result.affectedRows === 0) {
        return null;
      }

      return this.findById(id);
    },

    async remove(id) {
      const [result] = await pool.execute(
        'DELETE FROM Misafir WHERE misafir_id = ?',
        [id],
      );

      return result.affectedRows > 0;
    },
  };
}
