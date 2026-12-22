/**
 * Misafir varlık (Entity) tanımı ve satır dönüştürücüsü.
 */

export const GUEST_TABLE = 'Misafir';

export const GUEST_FIELDS = [
  'id',
  'nationalId',
  'passportNumber',
  'firstName',
  'lastName',
  'phone',
  'email',
  'birthDate',
  'nationality',
  'gender',
  'blacklisted',
  'blacklistReason',
  'createdAt',
];

export function toGuestEntity(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    nationalId: row.nationalId ?? null,
    passportNumber: row.passportNumber ?? null,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    email: row.email ?? null,
    birthDate: row.birthDate ?? null,
    nationality: row.nationality ?? null,
    gender: row.gender ?? null,
    blacklisted: Boolean(row.blacklisted),
    blacklistReason: row.blacklistReason ?? null,
    createdAt: row.createdAt ?? null,
  };
}
