const customerColumns = `
  k.kullanici_id AS id,
  k.misafir_id AS guestId,
  k.kullanici_adi AS username,
  k.rol AS role,
  k.aktif_mi AS accountActive
`;

export function createCustomerAuthRepository(pool) {
  return {
    async register({ username, passwordHash, firstName, lastName, phone, email }) {
      const connection = await pool.getConnection();
      let transactionStarted = false;
      let connectionDestroyed = false;

      try {
        await connection.beginTransaction();
        transactionStarted = true;
        // E-posta doğrulanmadığı için mevcut bir misafirle otomatik eşleştirme yapılmaz.
        const [guestResult] = await connection.execute(
          'INSERT INTO Misafir (ad, soyad, telefon, email) VALUES (?, ?, ?, ?)',
          [firstName, lastName, phone, email],
        );
        const [userResult] = await connection.execute(
          `INSERT INTO Kullanici (misafir_id, kullanici_adi, sifre_hash, rol)
           VALUES (?, ?, ?, 'Misafir')`,
          [guestResult.insertId, username, passwordHash],
        );

        await connection.commit();
        return {
          id: Number(userResult.insertId),
          guestId: Number(guestResult.insertId),
          username,
          role: 'Misafir',
        };
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.rollback();
          } catch {
            // Geri alınamayan bağlantı havuza dönerek başka isteğe taşınmamalı.
            connection.destroy();
            connectionDestroyed = true;
          }
        }
        throw error;
      } finally {
        if (!connectionDestroyed) {
          connection.release();
        }
      }
    },

    async findByUsername(username) {
      const [rows] = await pool.execute(
        `SELECT ${customerColumns}, k.sifre_hash AS passwordHash
         FROM Kullanici AS k
         INNER JOIN Misafir AS m ON m.misafir_id = k.misafir_id
         WHERE k.kullanici_adi = ? AND k.personel_id IS NULL
         LIMIT 1`,
        [username],
      );
      return rows[0] ?? null;
    },

    async findById(id) {
      const [rows] = await pool.execute(
        `SELECT ${customerColumns}
         FROM Kullanici AS k
         INNER JOIN Misafir AS m ON m.misafir_id = k.misafir_id
         WHERE k.kullanici_id = ? AND k.personel_id IS NULL
         LIMIT 1`,
        [id],
      );
      return rows[0] ?? null;
    },
  };
}
