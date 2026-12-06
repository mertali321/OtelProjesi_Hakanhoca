import { createAppError } from './errors.js';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const POSITIVE_INT_STRING_PATTERN = /^[1-9]\d*$/;
const SIGNED_INT_STRING_PATTERN = /^-?\d+$/;

/**
 * Doğrulama hataları için standart 400 VALIDATION_ERROR nesnesi üretir.
 */
export function validationError(message) {
  return createAppError('VALIDATION_ERROR', message, 400);
}

/**
 * Değerin dizi veya null olmayan düz bir JSON nesnesi olup olmadığını kontrol eder.
 */
export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * İstek gövdesinin düz bir JSON nesnesi olduğunu doğrular.
 */
export function assertPlainObject(
  value,
  message = 'İstek gövdesi geçerli bir JSON nesnesi olmalıdır.',
) {
  if (!isPlainObject(value)) {
    throw validationError(message);
  }
}

/**
 * Nesnede yalnızca izin verilen anahtarların bulunduğunu doğrular.
 */
export function assertAllowedKeys(
  body,
  allowedKeys,
  messagePrefix = 'Desteklenmeyen alan gönderildi',
) {
  const allowedSet = allowedKeys instanceof Set ? allowedKeys : new Set(allowedKeys);
  for (const key of Object.keys(body)) {
    if (!allowedSet.has(key)) {
      throw validationError(`${messagePrefix}: ${key}.`);
    }
  }
}

/**
 * Pozitif tam sayı kimlik (ID) değerini doğrular ve sayıya çevirir.
 * Varsayılan olarak yalnızca metin (URL/sorgu parametresi) kabul eder;
 * `allowNumber: true` verildiğinde tam sayı değerleri de kabul eder.
 */
export function parsePositiveInt(
  value,
  label = 'Kimlik',
  { allowNumber = false, message } = {},
) {
  const errorMessage = message ?? `${label} pozitif bir tam sayı olmalıdır.`;

  if (allowNumber && typeof value === 'number') {
    if (!Number.isInteger(value) || value <= 0) {
      throw validationError(errorMessage);
    }
    return value;
  }

  if (typeof value !== 'string' || !POSITIVE_INT_STRING_PATTERN.test(value)) {
    throw validationError(errorMessage);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw validationError(errorMessage);
  }

  return parsed;
}

/**
 * Belirli aralıktaki tam sayıyı (sayı veya isteğe bağlı olarak metin) doğrular.
 */
export function parseIntInRange(
  value,
  label,
  {
    min = Number.MIN_SAFE_INTEGER,
    max = Number.MAX_SAFE_INTEGER,
    allowString = false,
    nullable = false,
    message,
  } = {},
) {
  if (nullable && value === null) {
    return null;
  }

  let parsed = value;
  if (allowString && typeof value === 'string') {
    if (!SIGNED_INT_STRING_PATTERN.test(value)) {
      throw validationError(message ?? `${label} geçerli bir tam sayı olmalıdır.`);
    }
    parsed = Number(value);
  }

  if (
    typeof parsed !== 'number'
    || !Number.isSafeInteger(parsed)
    || parsed < min
    || parsed > max
  ) {
    throw validationError(
      message ?? `${label} ${min} ile ${max} arasında bir tam sayı olmalıdır.`,
    );
  }

  return parsed;
}

/**
 * Belirli aralıktaki ondalıklı/gerçek sayıyı doğrular.
 */
export function parseNumberInRange(
  value,
  label,
  {
    min = -Infinity,
    max = Infinity,
    minExclusive = false,
    roundToCents = false,
    message,
  } = {},
) {
  const belowMin = minExclusive ? value <= min : value < min;
  if (typeof value !== 'number' || !Number.isFinite(value) || belowMin || value > max) {
    throw validationError(message ?? `${label} geçerli bir sayı olmalıdır.`);
  }

  return roundToCents ? Math.round(value * 100) / 100 : value;
}

/**
 * YYYY-MM-DD biçimindeki ISO tarih metnini takvim geçerliliğiyle birlikte doğrular.
 */
export function parseIsoDate(
  value,
  fieldName,
  { nullable = false, trim = false, message } = {},
) {
  if (nullable && value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    throw validationError(
      message ?? `${fieldName} YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.`,
    );
  }

  const candidate = trim ? value.trim() : value;
  const match = ISO_DATE_PATTERN.exec(candidate);
  if (!match) {
    throw validationError(
      message ?? `${fieldName} YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() + 1 !== month
    || date.getUTCDate() !== day
  ) {
    throw validationError(message ?? `${fieldName} geçerli bir takvim tarihi olmalıdır.`);
  }

  return candidate;
}

/**
 * İki ISO tarih metni arasındaki sıralamayı doğrular.
 * `strict: true` ise bitiş tarihi başlangıçtan kesinlikle büyük olmalıdır.
 */
export function parseDateRange(
  startDate,
  endDate,
  {
    strict = true,
    message = strict
      ? 'Çıkış tarihi giriş tarihinden sonra olmalıdır.'
      : 'Başlangıç tarihi bitiş tarihinden sonra olamaz.',
  } = {},
) {
  if (strict ? startDate >= endDate : startDate > endDate) {
    throw validationError(message);
  }
  return { startDate, endDate };
}

/**
 * Değerin izin verilen sabit değerlerden (enum) biri olduğunu doğrular.
 */
export function parseEnum(
  value,
  allowedValues,
  label,
  { nullable = false, message } = {},
) {
  if (nullable && value === null) {
    return null;
  }

  const list = Array.isArray(allowedValues) ? allowedValues : Array.from(allowedValues);
  if (typeof value !== 'string' || !list.includes(value)) {
    throw validationError(
      message ?? `${label} geçerli bir değer olmalıdır (${list.join(', ')}).`,
    );
  }

  return value;
}

/**
 * Metin alanını kırpar (trim) ve uzunluk sınırlarını doğrular.
 */
export function parseTrimmedString(
  value,
  label,
  {
    min = 0,
    max = Infinity,
    nullable = false,
    emptyToNull = false,
    typeMessage,
    rangeMessage,
  } = {},
) {
  if (nullable && (value === null || (emptyToNull && value === undefined))) {
    return null;
  }

  if (typeof value !== 'string') {
    throw validationError(typeMessage ?? `${label} metin olmalıdır.`);
  }

  const trimmed = value.trim();
  if (emptyToNull && trimmed.length === 0) {
    return null;
  }

  if (trimmed.length < min || trimmed.length > max) {
    throw validationError(
      rangeMessage ?? `${label} ${min} ile ${max} karakter arasında olmalıdır.`,
    );
  }

  return trimmed;
}

/**
 * Sorgu parametrelerinden sayfalama (limit ve offset) değerlerini ayrıştırır.
 */
export function parsePagination(
  query = {},
  { defaultLimit = 50, maxLimit = 100, allowEmptyString = false } = {},
) {
  let limit = defaultLimit;
  let offset = 0;

  const hasLimit = query.limit !== undefined && (!allowEmptyString || query.limit !== '');
  if (hasLimit) {
    limit = parseIntInRange(String(query.limit), 'limit', {
      min: 1,
      max: maxLimit,
      allowString: true,
      message: `limit 1 ile ${maxLimit} arasında bir tam sayı olmalıdır.`,
    });
  }

  const hasOffset = query.offset !== undefined && (!allowEmptyString || query.offset !== '');
  if (hasOffset) {
    offset = parseIntInRange(String(query.offset), 'offset', {
      min: 0,
      allowString: true,
      message: 'offset 0 veya daha büyük bir tam sayı olmalıdır.',
    });
  }

  return { limit, offset };
}

/**
 * İsteğe bağlı boolean değerini (veya sorgudaki 'true'/'false' metnini) doğrular.
 */
export function parseOptionalBoolean(
  value,
  label,
  { allowString = false, allowEmptyString = false, message } = {},
) {
  if (value === undefined || (allowEmptyString && value === '')) {
    return undefined;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  if (allowString) {
    if (value === 'true') {
      return true;
    }
    if (value === 'false') {
      return false;
    }
  }

  throw validationError(message ?? `${label} boolean (true/false) olmalıdır.`);
}
