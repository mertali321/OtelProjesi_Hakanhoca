const userColumns = `
  k.kullanici_id AS id,
  k.kullanici_adi AS username,
  k.rol AS role,
  k.aktif_mi AS accountActive,
  p.aktif_mi AS staffActive
`;

export function createAuthRepository(pool) {
  return {
    async findByUsername(username) {
      const [rows] = await pool.execute(
        `SELECT ${userColumns}, k.sifre_hash AS passwordHash
         FROM Kullanici AS k
         INNER JOIN Personel AS p ON p.personel_id = k.personel_id
         WHERE k.kullanici_adi = ?
         LIMIT 1`,
        [username],
      );
      return rows[0] ?? null;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `SELECT ${userColumns}
         FROM Kullanici AS k
         INNER JOIN Personel AS p ON p.personel_id = k.personel_id
         WHERE k.kullanici_id = ?
         LIMIT 1`,
        [id],
      );
      return rows[0] ?? null;
    },
  };
}
