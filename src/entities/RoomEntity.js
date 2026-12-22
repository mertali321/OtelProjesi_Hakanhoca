/**
 * Oda, OdaTipi, SezonFiyati ve EkHizmet varlık (Entity) tanımları ve satır dönüştürücüleri.
 * Veritabanındaki ham SQL satırlarını temiz API nesnelerine çevirir.
 */

export const ROOM_TYPE_TABLE = 'OdaTipi';
export const ROOM_TABLE = 'Oda';
export const EXTRA_SERVICE_TABLE = 'EkHizmet';
export const SEASON_PRICE_TABLE = 'SezonFiyati';

export function toRoomEntity(row) {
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

export function toRoomTypeEntity(row) {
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

export function toExtraServiceEntity(row) {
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
