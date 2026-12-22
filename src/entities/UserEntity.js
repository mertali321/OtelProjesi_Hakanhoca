/**
 * Kullanici & Personel varlık (Entity) / güvenli çıktı (DTO) dönüştürücüleri.
 * Parola özeti (sifre_hash) hiçbir zaman API cevabına sızdırılmaz.
 */

export const USER_TABLE = 'Kullanici';
export const STAFF_TABLE = 'Personel';

export function toPublicStaffUser(user) {
  if (!user) {
    return null;
  }

  return {
    id: Number(user.id),
    username: user.username,
    role: user.role,
    staffId: user.staffId === null || user.staffId === undefined ? null : Number(user.staffId),
  };
}

export function toPublicCustomerUser(user) {
  if (!user) {
    return null;
  }

  return {
    id: Number(user.id),
    guestId: Number(user.guestId),
    username: user.username,
    role: 'Misafir',
  };
}
