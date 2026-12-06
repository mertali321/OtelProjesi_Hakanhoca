import { createAppError } from '../utils/errors.js';
import {
  assertAllowedKeys,
  assertPlainObject,
  parseEnum,
  parseIsoDate,
  parseOptionalBoolean,
  parsePagination,
  parsePositiveInt,
  parseTrimmedString,
  validationError,
} from '../utils/validators.js';

const ALLOWED_GENDERS = new Set(['Erkek', 'Kadin', 'Belirtilmemis']);
const ALLOWED_BODY_FIELDS = new Set([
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
]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const NATIONAL_ID_REGEX = /^\d{11}$/;

function parseGuestId(rawId) {
  return parsePositiveInt(rawId, 'Misafir kimliği', {
    allowNumber: true,
    message: 'Geçerli bir misafir kimliği (id) gereklidir.',
  });
}

function formatDate(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    return DATE_REGEX.test(value.slice(0, 10)) ? value.slice(0, 10) : value;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return null;
}

function formatGuest(row) {
  return {
    id: row.id,
    nationalId: row.nationalId ?? null,
    passportNumber: row.passportNumber ?? null,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    email: row.email ?? null,
    birthDate: formatDate(row.birthDate),
    nationality: row.nationality ?? 'T.C.',
    gender: row.gender ?? null,
    blacklisted: Boolean(row.blacklisted),
    blacklistReason: row.blacklistReason ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : (row.createdAt ?? null),
  };
}

function validateStringRange(value, fieldLabel, min, max) {
  return parseTrimmedString(value, fieldLabel, {
    min,
    max,
    typeMessage: `${fieldLabel} alanı metin olmalıdır.`,
    rangeMessage: `${fieldLabel} alanı ${min} ile ${max} karakter arasında olmalıdır.`,
  });
}

const FIELD_VALIDATORS = {
  firstName: (value) => validateStringRange(value, 'Ad (firstName)', 1, 50),
  lastName: (value) => validateStringRange(value, 'Soyad (lastName)', 1, 50),
  phone: (value) => validateStringRange(value, 'Telefon (phone)', 5, 20),
  nationality: (value) => validateStringRange(value, 'Uyruk (nationality)', 1, 50),
  nationalId: (value) => {
    if (value === null) {
      return null;
    }
    if (typeof value !== 'string' || !NATIONAL_ID_REGEX.test(value.trim())) {
      throw validationError('T.C. kimlik numarası (nationalId) 11 haneli rakam veya null olmalıdır.');
    }
    return value.trim();
  },
  passportNumber: (value) =>
    value === null ? null : validateStringRange(value, 'Pasaport numarası (passportNumber)', 1, 20),
  email: (value) => {
    if (value === null) {
      return null;
    }
    if (typeof value !== 'string') {
      throw validationError('E-posta (email) alanı metin veya null olmalıdır.');
    }
    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed.length > 100 || !EMAIL_REGEX.test(trimmed)) {
      throw validationError('Geçerli bir e-posta adresi (en fazla 100 karakter) girin.');
    }
    return trimmed;
  },
  birthDate: (value) =>
    parseIsoDate(value, 'birthDate', {
      nullable: true,
      trim: true,
      message: 'Doğum tarihi (birthDate) geçerli bir YYYY-MM-DD takvim tarihi olmalıdır.',
    }),
  gender: (value) =>
    parseEnum(value, ALLOWED_GENDERS, 'gender', {
      nullable: true,
      message: 'Cinsiyet (gender) Erkek, Kadin, Belirtilmemis veya null olmalıdır.',
    }),
  blacklisted: (value) => {
    if (value === undefined) {
      throw validationError('Kara liste durumu (blacklisted) boolean olmalıdır.');
    }
    return parseOptionalBoolean(value, 'blacklisted', {
      message: 'Kara liste durumu (blacklisted) boolean olmalıdır.',
    });
  },
  blacklistReason: (value) =>
    parseTrimmedString(value, 'Kara liste nedeni (blacklistReason)', {
      max: 1000,
      nullable: true,
      emptyToNull: true,
      typeMessage: 'Kara liste nedeni (blacklistReason) metin veya null olmalıdır.',
      rangeMessage: 'Kara liste nedeni (blacklistReason) en fazla 1000 karakter olabilir.',
    }),
};

function validateField(key, value) {
  const validator = FIELD_VALIDATORS[key];
  if (!validator) {
    throw validationError(`Desteklenmeyen alan: ${key}.`);
  }
  return validator(value);
}

function validateListQuery(query = {}) {
  const { limit, offset } = parsePagination(query, { allowEmptyString: true });

  const search = query.search !== undefined
    ? parseTrimmedString(query.search, 'search', {
        max: 100,
        nullable: true,
        emptyToNull: true,
        typeMessage: 'Arama parametresi (search) metin olmalıdır.',
        rangeMessage: 'Arama parametresi (search) en fazla 100 karakter olabilir.',
      }) ?? undefined
    : undefined;

  const blacklisted = parseOptionalBoolean(query.blacklisted, 'blacklisted', {
    allowString: true,
    allowEmptyString: true,
    message: 'Kara liste filtresi (blacklisted) true veya false olmalıdır.',
  });

  return { search, blacklisted, limit, offset };
}

function validateCreateBody(body) {
  assertPlainObject(body);
  assertAllowedKeys(body, ALLOWED_BODY_FIELDS, 'Desteklenmeyen alan');

  const blacklisted = body.blacklisted !== undefined
    ? validateField('blacklisted', body.blacklisted)
    : false;

  const validatedReason = body.blacklistReason !== undefined
    ? validateField('blacklistReason', body.blacklistReason)
    : null;

  return {
    nationalId: body.nationalId !== undefined ? validateField('nationalId', body.nationalId) : null,
    passportNumber: body.passportNumber !== undefined ? validateField('passportNumber', body.passportNumber) : null,
    firstName: validateField('firstName', body.firstName),
    lastName: validateField('lastName', body.lastName),
    phone: validateField('phone', body.phone),
    email: body.email !== undefined ? validateField('email', body.email) : null,
    birthDate: body.birthDate !== undefined ? validateField('birthDate', body.birthDate) : null,
    nationality: body.nationality !== undefined ? validateField('nationality', body.nationality) : 'T.C.',
    gender: body.gender !== undefined ? validateField('gender', body.gender) : null,
    blacklisted,
    blacklistReason: blacklisted ? validatedReason : null,
  };
}

function validateUpdateBody(body) {
  assertPlainObject(body);

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw validationError('Güncelleme için en az bir geçerli alan gönderilmelidir.');
  }

  assertAllowedKeys(body, ALLOWED_BODY_FIELDS, 'Desteklenmeyen alan');

  const updates = {};
  for (const key of keys) {
    if (body[key] === undefined) {
      continue;
    }
    updates[key] = validateField(key, body[key]);
  }

  if (Object.keys(updates).length === 0) {
    throw validationError('Güncelleme için en az bir geçerli alan gönderilmelidir.');
  }

  if (updates.blacklisted === false) {
    updates.blacklistReason = null;
  }

  return updates;
}

export function createGuestService(model) {
  return {
    async listGuests(query) {
      const filters = validateListQuery(query);
      const rows = await model.findAll(filters);
      return rows.map(formatGuest);
    },

    async getGuestById(rawId) {
      const id = parseGuestId(rawId);
      const row = await model.findById(id);
      if (!row) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Misafir bulunamadı.', 404);
      }
      return formatGuest(row);
    },

    async createGuest(body) {
      const payload = validateCreateBody(body);
      const created = await model.create(payload);
      return formatGuest(created);
    },

    async updateGuest(rawId, body) {
      const id = parseGuestId(rawId);
      const updates = validateUpdateBody(body);
      const updated = await model.update(id, updates);
      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Misafir bulunamadı.', 404);
      }
      return formatGuest(updated);
    },

    async deleteGuest(rawId) {
      const id = parseGuestId(rawId);
      let deleted;
      try {
        deleted = await model.remove(id);
      } catch (error) {
        if (error?.code === 'ER_ROW_IS_REFERENCED_2' || error?.errno === 1451) {
          throw createAppError(
            'CONFLICT',
            'Bu misafire bağlı rezervasyon veya konaklama kayıtları bulunduğu için silinemez.',
            409,
          );
        }
        throw error;
      }

      if (!deleted) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Misafir bulunamadı.', 404);
      }
    },
  };
}
