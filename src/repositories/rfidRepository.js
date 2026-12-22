import { createAppError } from '../utils/errors.js';
import {
  toRfidCardEntity as mapCard,
  toRfidEnrollmentEntity as mapEnrollment,
  toRfidLogEntity as mapLog,
} from '../entities/RfidEntity.js';

function toNullableNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}

function resolvePresenceState(stayRow) {
  if (!stayRow.konaklama_id) {
    return 'KonaklamaYok';
  }

  const sameStay = Number(stayRow.aktif_konaklama_id) === Number(stayRow.konaklama_id);
  if (sameStay && Boolean(stayRow.odada_mi)) {
    return 'Odada';
  }
  if (sameStay && !Boolean(stayRow.odada_mi)) {
    return 'Disarida';
  }
  return 'HenuzGirmedi';
}

function truncateDetail(text, maxLength = 255) {
  const safe = String(text ?? '').trim();
  return safe.length > maxLength ? `${safe.slice(0, maxLength - 3)}...` : safe;
}

async function insertAccessLog(executor, {
  uid,
  cardId = null,
  roomId = null,
  stayId = null,
  result,
  action,
  detail,
}) {
  await executor.execute(
    `INSERT INTO RfidErisimLog (
       kart_uid, kart_id, oda_id, konaklama_id, sonuc, aksiyon, detay, okutma_zamani
     ) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [uid, cardId, roomId, stayId, result, action, truncateDetail(detail)],
  );
}

async function fetchCardById(executor, cardId) {
  const [rows] = await executor.execute(
    `SELECT k.kart_id, k.kart_uid, k.kart_tipi, k.oda_id, o.oda_numarasi,
            k.etiket, k.aktif_mi, k.created_at, k.updated_at
     FROM RfidKart AS k
     LEFT JOIN Oda AS o ON o.oda_id = k.oda_id
     WHERE k.kart_id = ?
     LIMIT 1`,
    [cardId],
  );
  return mapCard(rows[0] ?? null);
}

async function fetchEnrollment(executor) {
  const [rows] = await executor.execute(
    `SELECT ayar_id, tanimlama_modu_aktif, tanimlama_modu_bitis,
            son_yakalanan_uid, son_yakalanan_zaman,
            (tanimlama_modu_bitis IS NULL OR tanimlama_modu_bitis > NOW()) AS not_expired
     FROM RfidAyar
     WHERE ayar_id = 1
     LIMIT 1`,
    [],
  );
  return mapEnrollment(rows[0] ?? null);
}

export function createRfidRepository(pool) {
  return {
    async scanCard({ uid, targetRoomId = null, userId = null }) {
      const connection = await pool.getConnection();
      let transactionStarted = false;
      let pendingAutoCheckout = null;

      try {
        await connection.beginTransaction();
        transactionStarted = true;

        const [cardRows] = await connection.execute(
          `SELECT k.kart_id, k.kart_uid, k.kart_tipi, k.oda_id, o.oda_numarasi,
                  k.etiket, k.aktif_mi
           FROM RfidKart AS k
           LEFT JOIN Oda AS o ON o.oda_id = k.oda_id
           WHERE k.kart_uid = ?
           LIMIT 1`,
          [uid],
        );
        const card = cardRows[0] ?? null;

        if (!card) {
          const [ayarRows] = await connection.execute(
            `SELECT tanimlama_modu_aktif,
                    (tanimlama_modu_bitis IS NULL OR tanimlama_modu_bitis > NOW()) AS not_expired
             FROM RfidAyar
             WHERE ayar_id = 1
             LIMIT 1
             FOR UPDATE`,
            [],
          );
          const ayar = ayarRows[0] ?? null;
          const enrollActive = Boolean(ayar && ayar.tanimlama_modu_aktif && ayar.not_expired);

          if (enrollActive) {
            await connection.execute(
              `UPDATE RfidAyar
               SET son_yakalanan_uid = ?, son_yakalanan_zaman = NOW()
               WHERE ayar_id = 1`,
              [uid],
            );
            await insertAccessLog(connection, {
              uid,
              roomId: targetRoomId,
              result: 'ENROLL_CAPTURED',
              action: 'KayitModuYakalama',
              detail: 'Yeni kart tanımlama modunda yakalandı',
            });
            await connection.commit();
            transactionStarted = false;
            return {
              allowed: false,
              code: 'ENROLL_CAPTURED',
              uid,
              message: 'Yeni kart tanımlama modunda yakalandı',
            };
          }

          await insertAccessLog(connection, {
            uid,
            roomId: targetRoomId,
            result: 'DENY',
            action: 'Reddedildi',
            detail: 'Kayıtsız kart',
          });
          await connection.commit();
          transactionStarted = false;
          return {
            allowed: false,
            code: 'UNKNOWN_CARD',
            uid,
            message: 'Kayıtsız kart reddedildi',
          };
        }

        const cardId = Number(card.kart_id);
        const cardRoomId = toNullableNumber(card.oda_id);
        const cardLabel = card.etiket ?? null;

        if (!card.aktif_mi) {
          await insertAccessLog(connection, {
            uid,
            cardId,
            roomId: targetRoomId ?? cardRoomId,
            result: 'DENY',
            action: 'Reddedildi',
            detail: 'Pasif kart',
          });
          await connection.commit();
          transactionStarted = false;
          return {
            allowed: false,
            code: 'INACTIVE_CARD',
            uid,
            roomId: cardRoomId,
            label: cardLabel,
            message: 'Pasif kart reddedildi',
          };
        }

        if (card.kart_tipi === 'Master') {
          const resolvedRoomId = targetRoomId ?? cardRoomId ?? null;
          await insertAccessLog(connection, {
            uid,
            cardId,
            roomId: resolvedRoomId,
            result: 'ALLOW',
            action: 'MasterErisim',
            detail: cardLabel ? `Master kart erişimi (${cardLabel})` : 'Master kart erişimi onaylandı',
          });
          await connection.commit();
          transactionStarted = false;
          return {
            allowed: true,
            code: 'MASTER_ACCESS',
            cardType: 'Master',
            uid,
            label: cardLabel,
            roomId: resolvedRoomId,
            message: 'Master kart erişimi onaylandı',
          };
        }

        if (!cardRoomId) {
          await insertAccessLog(connection, {
            uid,
            cardId,
            result: 'DENY',
            action: 'Reddedildi',
            detail: 'Karta bağlı oda tanımlı değil',
          });
          await connection.commit();
          transactionStarted = false;
          return {
            allowed: false,
            code: 'NO_ROOM_ASSIGNED',
            uid,
            label: cardLabel,
            message: 'Karta bağlı oda tanımlı değil',
          };
        }

        const [stayRows] = await connection.execute(
          `SELECT k.konaklama_id, k.oda_id, k.kapi_karti_uid,
                  o.oda_numarasi,
                  DATE_FORMAT(r.cikis_tarihi, '%Y-%m-%d') AS cikis_tarihi,
                  (r.cikis_tarihi IS NOT NULL AND CURDATE() > r.cikis_tarihi) AS past_checkout_date
           FROM Konaklama AS k
           INNER JOIN Oda AS o ON o.oda_id = k.oda_id
           LEFT JOIN Rezervasyon AS r ON r.rezervasyon_id = k.rezervasyon_id
           WHERE k.oda_id = ?
             AND k.durum = 'DevamEdiyor'
             AND k.fiili_cikis_zamani IS NULL
           ORDER BY k.konaklama_id DESC
           LIMIT 1
           FOR UPDATE`,
          [cardRoomId],
        );
        const stay = stayRows[0] ?? null;

        if (!stay) {
          await insertAccessLog(connection, {
            uid,
            cardId,
            roomId: cardRoomId,
            result: 'DENY',
            action: 'Reddedildi',
            detail: 'Odada aktif konaklama yok',
          });
          await connection.commit();
          transactionStarted = false;
          return {
            allowed: false,
            code: 'NO_ACTIVE_STAY',
            uid,
            roomId: cardRoomId,
            roomNumber: card.oda_numarasi ?? null,
            label: cardLabel,
            message: 'Odada aktif check-in bulunmuyor',
          };
        }

        const stayId = Number(stay.konaklama_id);
        const roomNumber = stay.oda_numarasi ?? card.oda_numarasi ?? null;

        const [presenceRows] = await connection.execute(
          `SELECT oda_id, odada_mi, aktif_konaklama_id, son_kart_uid, son_okutma_zamani,
                  TIMESTAMPDIFF(SECOND, son_okutma_zamani, NOW()) AS gecen_saniye
           FROM OdaRfidDurum
           WHERE oda_id = ?
           LIMIT 1
           FOR UPDATE`,
          [cardRoomId],
        );
        const presenceRow = presenceRows[0] ?? null;
        // Aktif konaklama icin daha once hic okutma yapilmadiysa (HenuzGirmedi)
        // ilk okutma daima "Odada" (ROOM_ENTER) olarak baslar.
        const hasPresenceForCurrentStay = Boolean(
          presenceRow && Number(presenceRow.aktif_konaklama_id) === stayId,
        );
        const currentlyInside = Boolean(
          hasPresenceForCurrentStay && Number(presenceRow.odada_mi) === 1,
        );

        const cooldownSeconds = Number(process.env.RFID_TOGGLE_COOLDOWN_SECONDS || 3);
        const elapsedSeconds = presenceRow?.gecen_saniye;
        const isRapidDuplicateScan = Boolean(
          hasPresenceForCurrentStay
          && presenceRow.son_kart_uid === uid
          && elapsedSeconds !== null
          && elapsedSeconds !== undefined
          && Number.isFinite(Number(elapsedSeconds))
          && Number(elapsedSeconds) >= 0
          && Number(elapsedSeconds) < cooldownSeconds,
        );

        if (isRapidDuplicateScan) {
          await connection.commit();
          transactionStarted = false;
          return {
            allowed: true,
            code: currentlyInside ? 'ROOM_ENTER' : 'ROOM_EXIT',
            cardType: 'OdaKarti',
            uid,
            label: cardLabel,
            roomId: cardRoomId,
            roomNumber,
            stayId,
            inRoom: currentlyInside,
            autoCheckedOut: false,
            debounced: true,
            message: currentlyInside
              ? 'Kart az önce okutuldu, misafir odada kalmaya devam ediyor'
              : 'Kart az önce okutuldu, mevcut çıkış durumu korundu',
          };
        }

        if (!currentlyInside) {
          await connection.execute(
            `INSERT INTO OdaRfidDurum (
               oda_id, odada_mi, aktif_konaklama_id, son_kart_uid, son_islem_turu, son_okutma_zamani
             ) VALUES (?, TRUE, ?, ?, 'Giris', NOW())
             ON DUPLICATE KEY UPDATE
               odada_mi = TRUE,
               aktif_konaklama_id = VALUES(aktif_konaklama_id),
               son_kart_uid = VALUES(son_kart_uid),
               son_islem_turu = 'Giris',
               son_okutma_zamani = NOW()`,
            [cardRoomId, stayId, uid],
          );

          if (!stay.kapi_karti_uid) {
            await connection.execute(
              `UPDATE Konaklama
               SET kapi_karti_uid = ?
               WHERE konaklama_id = ? AND kapi_karti_uid IS NULL`,
              [uid, stayId],
            );
          }

          await insertAccessLog(connection, {
            uid,
            cardId,
            roomId: cardRoomId,
            stayId,
            result: 'ALLOW',
            action: 'OdayaGiris',
            detail: `Oda ${roomNumber ?? cardRoomId} girişi onaylandı`,
          });

          await connection.commit();
          transactionStarted = false;
          return {
            allowed: true,
            code: 'ROOM_ENTER',
            cardType: 'OdaKarti',
            uid,
            label: cardLabel,
            roomId: cardRoomId,
            roomNumber,
            stayId,
            inRoom: true,
            autoCheckedOut: false,
            message: 'Odaya giriş onaylandı',
          };
        }

        // Guest is leaving the room
        await connection.execute(
          `INSERT INTO OdaRfidDurum (
             oda_id, odada_mi, aktif_konaklama_id, son_kart_uid, son_islem_turu, son_okutma_zamani
           ) VALUES (?, FALSE, ?, ?, 'Cikis', NOW())
           ON DUPLICATE KEY UPDATE
             odada_mi = FALSE,
             aktif_konaklama_id = VALUES(aktif_konaklama_id),
             son_kart_uid = VALUES(son_kart_uid),
             son_islem_turu = 'Cikis',
             son_okutma_zamani = NOW()`,
          [cardRoomId, stayId, uid],
        );

        const isPastCheckout = Boolean(stay.cikis_tarihi && stay.past_checkout_date);
        if (isPastCheckout) {
          // Commit presence update before calling sp_check_out because sp_check_out
          // starts its own transaction and acquires a lock on Konaklama.
          await connection.commit();
          transactionStarted = false;
          pendingAutoCheckout = {
            stayId,
            cardId,
            cardRoomId,
            roomNumber,
            cardLabel,
          };
        } else {
          await insertAccessLog(connection, {
            uid,
            cardId,
            roomId: cardRoomId,
            stayId,
            result: 'ALLOW',
            action: 'OdadanCikis',
            detail: `Oda ${roomNumber ?? cardRoomId} çıkışı onaylandı`,
          });

          await connection.commit();
          transactionStarted = false;
          return {
            allowed: true,
            code: 'ROOM_EXIT',
            cardType: 'OdaKarti',
            uid,
            label: cardLabel,
            roomId: cardRoomId,
            roomNumber,
            stayId,
            inRoom: false,
            autoCheckedOut: false,
            message: 'Odadan çıkış onaylandı',
          };
        }
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.rollback();
          } catch {
            connection.destroy();
          }
        }
        throw error;
      } finally {
        connection.release();
      }

      // Execute auto check-out outside the initial transaction
      const { stayId, cardId, cardRoomId, roomNumber, cardLabel } = pendingAutoCheckout;
      try {
        await pool.execute(
          'CALL sp_check_out(?, ?, ?, ?, ?)',
          [stayId, 'Nakit', userId ?? null, null, 'RFID-AUTO-CHECKOUT'],
        );

        await pool.execute(
          `UPDATE OdaRfidDurum
           SET aktif_konaklama_id = NULL
           WHERE oda_id = ?`,
          [cardRoomId],
        );

        await insertAccessLog(pool, {
          uid,
          cardId,
          roomId: cardRoomId,
          stayId,
          result: 'ALLOW',
          action: 'OtomatikCheckOut',
          detail: `Oda ${roomNumber ?? cardRoomId} çıkış tarihi geçtiği için otomatik check-out yapıldı`,
        });

        return {
          allowed: true,
          code: 'AUTO_CHECKOUT',
          cardType: 'OdaKarti',
          uid,
          label: cardLabel,
          roomId: cardRoomId,
          roomNumber,
          stayId,
          inRoom: false,
          autoCheckedOut: true,
          message: 'Odadan çıkış ve otomatik check-out tamamlandı',
        };
      } catch (checkoutError) {
        const warning = checkoutError.sqlMessage || checkoutError.message || 'Otomatik check-out tamamlanamadı';
        await insertAccessLog(pool, {
          uid,
          cardId,
          roomId: cardRoomId,
          stayId,
          result: 'ALLOW',
          action: 'OdadanCikis',
          detail: `Odadan çıkış (otomatik check-out engellendi: ${warning})`,
        });

        return {
          allowed: true,
          code: 'ROOM_EXIT_CHECKOUT_BLOCKED',
          cardType: 'OdaKarti',
          uid,
          label: cardLabel,
          roomId: cardRoomId,
          roomNumber,
          stayId,
          inRoom: false,
          autoCheckedOut: false,
          autoCheckoutWarning: warning,
          message: 'Odadan çıkış onaylandı ancak otomatik check-out tamamlanamadı',
        };
      }
    },

    async getOverview() {
      const [roomRows] = await pool.execute(
        `SELECT o.oda_id, o.oda_numarasi, o.kat, o.durum AS oda_durumu,
                k.konaklama_id,
                CONCAT(m.ad, ' ', m.soyad) AS misafir_adi,
                k.fiili_giris_zamani,
                DATE_FORMAT(r.cikis_tarihi, '%Y-%m-%d') AS cikis_tarihi,
                r.rezervasyon_kodu,
                d.odada_mi, d.aktif_konaklama_id, d.son_islem_turu, d.son_okutma_zamani
         FROM Oda AS o
         LEFT JOIN Konaklama AS k
           ON k.oda_id = o.oda_id
          AND k.durum = 'DevamEdiyor'
          AND k.fiili_cikis_zamani IS NULL
         LEFT JOIN Misafir AS m ON m.misafir_id = k.misafir_id
         LEFT JOIN Rezervasyon AS r ON r.rezervasyon_id = k.rezervasyon_id
         LEFT JOIN OdaRfidDurum AS d ON d.oda_id = o.oda_id
         ORDER BY o.oda_numarasi ASC`,
        [],
      );

      const [cardRows] = await pool.execute(
        `SELECT k.kart_id, k.kart_uid, k.kart_tipi, k.oda_id, o.oda_numarasi,
                k.etiket, k.aktif_mi, k.created_at, k.updated_at
         FROM RfidKart AS k
         LEFT JOIN Oda AS o ON o.oda_id = k.oda_id
         ORDER BY k.kart_tipi DESC, o.oda_numarasi ASC, k.kart_id ASC`,
        [],
      );

      const cards = cardRows.map(mapCard);
      const cardsByRoom = new Map();
      for (const card of cards) {
        if (card.roomId !== null) {
          if (!cardsByRoom.has(card.roomId)) {
            cardsByRoom.set(card.roomId, []);
          }
          cardsByRoom.get(card.roomId).push({
            id: card.id,
            uid: card.uid,
            cardType: card.cardType,
            label: card.label,
            isActive: card.isActive,
          });
        }
      }

      const rooms = roomRows.map((row) => {
        const roomId = Number(row.oda_id);
        return {
          roomId,
          roomNumber: row.oda_numarasi,
          floor: toNullableNumber(row.kat),
          roomStatus: row.oda_durumu,
          stay: row.konaklama_id
            ? {
                stayId: Number(row.konaklama_id),
                guestName: row.misafir_adi ?? null,
                checkInTime: row.fiili_giris_zamani ?? null,
                checkOutDate: row.cikis_tarihi ?? null,
                reservationCode: row.rezervasyon_kodu ?? null,
              }
            : null,
          presenceState: resolvePresenceState(row),
          lastScanAt: row.son_okutma_zamani ?? null,
          lastAction: row.son_islem_turu ?? null,
          assignedCards: cardsByRoom.get(roomId) ?? [],
        };
      });

      const enrollment = await fetchEnrollment(pool);

      const [logRows] = await pool.execute(
        `SELECT l.rfid_log_id, l.kart_uid, l.kart_id, l.oda_id, o.oda_numarasi,
                l.konaklama_id, l.sonuc, l.aksiyon, l.detay, l.okutma_zamani
         FROM RfidErisimLog AS l
         LEFT JOIN Oda AS o ON o.oda_id = l.oda_id
         ORDER BY l.rfid_log_id DESC
         LIMIT 40`,
        [],
      );

      return {
        rooms,
        cards,
        enrollment,
        recentLogs: logRows.map(mapLog),
      };
    },

    async createCard({ uid, cardType, roomId = null, label = null, isActive = true }) {
      const resolvedRoomId = cardType === 'Master' ? null : roomId;
      const connection = await pool.getConnection();
      let transactionStarted = false;

      try {
        await connection.beginTransaction();
        transactionStarted = true;

        if (resolvedRoomId !== null) {
          const [roomRows] = await connection.execute(
            'SELECT oda_id FROM Oda WHERE oda_id = ? LIMIT 1',
            [resolvedRoomId],
          );
          if (!roomRows[0]) {
            throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen oda bulunamadı.', 404);
          }
        }

        const [result] = await connection.execute(
          `INSERT INTO RfidKart (kart_uid, kart_tipi, oda_id, etiket, aktif_mi)
           VALUES (?, ?, ?, ?, ?)`,
          [uid, cardType, resolvedRoomId, label, isActive ? 1 : 0],
        );

        await connection.execute(
          `UPDATE RfidAyar
           SET son_yakalanan_uid = NULL, son_yakalanan_zaman = NULL
           WHERE ayar_id = 1 AND son_yakalanan_uid = ?`,
          [uid],
        );

        const card = await fetchCardById(connection, Number(result.insertId));
        await connection.commit();
        transactionStarted = false;
        return card;
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.rollback();
          } catch {
            connection.destroy();
          }
        }
        if (error.code === 'ER_DUP_ENTRY') {
          throw createAppError('DUPLICATE_UID', 'Bu kart UID zaten kayıtlı.', 409);
        }
        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
          throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen oda bulunamadı.', 404);
        }
        throw error;
      } finally {
        connection.release();
      }
    },

    async updateCard(cardId, updates) {
      const existing = await fetchCardById(pool, cardId);
      if (!existing) {
        throw createAppError('RESOURCE_NOT_FOUND', 'RFID kart bulunamadı.', 404);
      }

      const nextCardType = updates.cardType !== undefined ? updates.cardType : existing.cardType;
      const nextRoomId = nextCardType === 'Master'
        ? null
        : (updates.roomId !== undefined ? updates.roomId : existing.roomId);

      const fields = [];
      const parameters = [];

      if (updates.uid !== undefined) {
        fields.push('kart_uid = ?');
        parameters.push(updates.uid);
      }
      if (updates.cardType !== undefined) {
        fields.push('kart_tipi = ?');
        parameters.push(nextCardType);
      }
      if (updates.roomId !== undefined || nextCardType === 'Master') {
        if (nextRoomId !== null) {
          const [roomRows] = await pool.execute(
            'SELECT oda_id FROM Oda WHERE oda_id = ? LIMIT 1',
            [nextRoomId],
          );
          if (!roomRows[0]) {
            throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen oda bulunamadı.', 404);
          }
        }
        fields.push('oda_id = ?');
        parameters.push(nextRoomId);
      }
      if (updates.label !== undefined) {
        fields.push('etiket = ?');
        parameters.push(updates.label);
      }
      if (updates.isActive !== undefined) {
        fields.push('aktif_mi = ?');
        parameters.push(updates.isActive ? 1 : 0);
      }

      if (fields.length > 0) {
        parameters.push(cardId);
        try {
          await pool.execute(
            `UPDATE RfidKart SET ${fields.join(', ')} WHERE kart_id = ?`,
            parameters,
          );
        } catch (error) {
          if (error.code === 'ER_DUP_ENTRY') {
            throw createAppError('DUPLICATE_UID', 'Bu kart UID zaten kayıtlı.', 409);
          }
          if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen oda bulunamadı.', 404);
          }
          throw error;
        }
      }

      return fetchCardById(pool, cardId);
    },

    async deleteCard(cardId) {
      const [result] = await pool.execute(
        'DELETE FROM RfidKart WHERE kart_id = ?',
        [cardId],
      );
      if (!result || result.affectedRows === 0) {
        throw createAppError('RESOURCE_NOT_FOUND', 'RFID kart bulunamadı.', 404);
      }
      return { deleted: true, id: cardId };
    },

    async setEnrollmentMode({ active, durationMinutes = 5, clearCaptured = false, userId = null }) {
      const clearSql = clearCaptured
        ? ', son_yakalanan_uid = NULL, son_yakalanan_zaman = NULL'
        : '';

      if (active) {
        await pool.execute(
          `INSERT INTO RfidAyar (ayar_id, tanimlama_modu_aktif, tanimlama_modu_bitis, guncelleyen_kullanici_id)
           VALUES (1, 1, DATE_ADD(NOW(), INTERVAL ? MINUTE), ?)
           ON DUPLICATE KEY UPDATE
             tanimlama_modu_aktif = 1,
             tanimlama_modu_bitis = DATE_ADD(NOW(), INTERVAL ? MINUTE),
             guncelleyen_kullanici_id = VALUES(guncelleyen_kullanici_id)${clearSql}`,
          [durationMinutes, userId, durationMinutes],
        );
      } else {
        await pool.execute(
          `INSERT INTO RfidAyar (ayar_id, tanimlama_modu_aktif, tanimlama_modu_bitis, guncelleyen_kullanici_id)
           VALUES (1, 0, NULL, ?)
           ON DUPLICATE KEY UPDATE
             tanimlama_modu_aktif = 0,
             tanimlama_modu_bitis = NULL,
             guncelleyen_kullanici_id = VALUES(guncelleyen_kullanici_id)${clearSql}`,
          [userId],
        );
      }

      return fetchEnrollment(pool);
    },
  };
}
