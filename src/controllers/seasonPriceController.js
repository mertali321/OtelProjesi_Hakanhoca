import {
  assertAllowedKeys,
  assertPlainObject,
  parseDateRange,
  parseEnum,
  parseIntInRange,
  parseIsoDate,
  parseNumberInRange,
  parsePositiveInt,
  parseTrimmedString,
  validationError,
} from '../utils/validators.js';

const ALLOWED_FIELDS = new Set([
  'roomTypeId',
  'seasonName',
  'startDate',
  'endDate',
  'nightlyPrice',
  'currency',
]);

const FIELD_VALIDATORS = {
  roomTypeId: (value) =>
    parseIntInRange(value, 'Oda tipi kimliği', {
      min: 1,
      message: 'Oda tipi kimliği pozitif bir tam sayı olmalıdır.',
    }),
  seasonName: (value) =>
    parseTrimmedString(value, 'Sezon adı', {
      min: 1,
      max: 50,
      typeMessage: 'Sezon adı metin olmalıdır.',
      rangeMessage: 'Sezon adı 1 ile 50 karakter arasında olmalıdır.',
    }),
  startDate: (value) => parseIsoDate(value, 'Başlangıç tarihi', { trim: true }),
  endDate: (value) => parseIsoDate(value, 'Bitiş tarihi', { trim: true }),
  nightlyPrice: (value) =>
    parseNumberInRange(value, 'Gecelik fiyat', {
      min: 0,
      minExclusive: true,
      max: 99999999.99,
      roundToCents: true,
      message: 'Gecelik fiyat 0 ile 99999999.99 arasında pozitif bir sayı olmalıdır.',
    }),
  currency: (value) =>
    parseEnum(value, ['TRY'], 'Para birimi', {
      message: 'Para birimi yalnızca TRY olabilir.',
    }),
};

function validateListQuery(query = {}) {
  assertAllowedKeys(query, ['roomTypeId']);

  if (query.roomTypeId === undefined || query.roomTypeId === '') {
    return {};
  }

  return {
    roomTypeId: parsePositiveInt(query.roomTypeId, 'Oda tipi kimliği'),
  };
}

function assertRequestBody(body) {
  assertPlainObject(body);
  assertAllowedKeys(body, ALLOWED_FIELDS);
}

function parseSeasonPriceId(request) {
  return parsePositiveInt(request.params.id, 'Sezon fiyatı kimliği');
}

function validateCreateBody(body) {
  assertRequestBody(body);

  const startDate = FIELD_VALIDATORS.startDate(body.startDate);
  const endDate = FIELD_VALIDATORS.endDate(body.endDate);
  parseDateRange(startDate, endDate, { strict: false });

  return {
    roomTypeId: FIELD_VALIDATORS.roomTypeId(body.roomTypeId),
    seasonName: FIELD_VALIDATORS.seasonName(body.seasonName),
    startDate,
    endDate,
    nightlyPrice: FIELD_VALIDATORS.nightlyPrice(body.nightlyPrice),
    currency:
      Object.hasOwn(body, 'currency') && body.currency !== undefined
        ? FIELD_VALIDATORS.currency(body.currency)
        : 'TRY',
  };
}

function validateUpdateBody(body) {
  assertRequestBody(body);

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw validationError('Güncelleme için en az bir geçerli alan gönderilmelidir.');
  }

  const fields = {};
  for (const key of keys) {
    fields[key] = FIELD_VALIDATORS[key](body[key]);
  }

  if (fields.startDate !== undefined && fields.endDate !== undefined) {
    parseDateRange(fields.startDate, fields.endDate, { strict: false });
  }

  return fields;
}

export function createSeasonPriceController(seasonPriceService) {
  return {
    async list(request, response) {
      const filters = validateListQuery(request.query);
      const items = await seasonPriceService.listSeasonPrices(filters);
      response.status(200).json({ items });
    },

    async create(request, response) {
      const payload = validateCreateBody(request.body);
      const seasonPrice = await seasonPriceService.createSeasonPrice(payload);
      response.status(201).json({ seasonPrice });
    },

    async update(request, response) {
      const id = parseSeasonPriceId(request);
      const fields = validateUpdateBody(request.body);
      const seasonPrice = await seasonPriceService.updateSeasonPrice(id, fields);
      response.status(200).json({ seasonPrice });
    },

    async remove(request, response) {
      const id = parseSeasonPriceId(request);
      await seasonPriceService.deleteSeasonPrice(id);
      response.status(204).end();
    },
  };
}
