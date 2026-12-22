/**
 * RFID kapı kartı, oda erişim durumu, tanımlama modu ve erişim logu varlık (Entity) tanımları.
 */

export const RFID_CARD_TABLE = 'RfidKart';
export const RFID_STATUS_TABLE = 'OdaRfidDurum';
export const RFID_LOG_TABLE = 'RfidErisimLog';
export const RFID_SETTING_TABLE = 'RfidAyar';

function toNullableNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}

export function toRfidCardEntity(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.kart_id),
    uid: row.kart_uid,
    cardType: row.kart_tipi,
    roomId: toNullableNumber(row.oda_id),
    roomNumber: row.oda_numarasi ?? null,
    label: row.etiket ?? null,
    isActive: Boolean(row.aktif_mi),
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

export function toRfidEnrollmentEntity(row) {
  if (!row) {
    return {
      active: false,
      expiresAt: null,
      capturedUid: null,
      capturedAt: null,
    };
  }

  const flagActive = Boolean(row.tanimlama_modu_aktif);
  const notExpired = row.not_expired === undefined || row.not_expired === null
    ? true
    : Boolean(row.not_expired);

  return {
    active: flagActive && notExpired,
    expiresAt: row.tanimlama_modu_bitis ?? null,
    capturedUid: row.son_yakalanan_uid ?? null,
    capturedAt: row.son_yakalanan_zaman ?? null,
  };
}

export function toRfidLogEntity(row) {
  return {
    id: Number(row.rfid_log_id),
    uid: row.kart_uid,
    cardId: toNullableNumber(row.kart_id),
    roomId: toNullableNumber(row.oda_id),
    roomNumber: row.oda_numarasi ?? null,
    stayId: toNullableNumber(row.konaklama_id),
    result: row.sonuc,
    action: row.aksiyon,
    detail: row.detay,
    scannedAt: row.okutma_zamani,
  };
}
