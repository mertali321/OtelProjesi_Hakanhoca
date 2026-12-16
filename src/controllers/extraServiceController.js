import {
  assertAllowedKeys,
  assertPlainObject,
  parseIntInRange,
  parseNumberInRange,
  parsePositiveInt,
  parseTrimmedString,
  validationError,
} from '../utils/validators.js';

const ALLOWED_FIELDS = new Set([
  'name',
  'category',
  'unitPrice',
  'vatRate',
  'description',
]);

const FIELD_VALIDATORS = {
  name: (value) =>
    parseTrimmedString(value, 'Ek hizmet adı', {
      min: 1,
      max: 100,
      typeMessage: 'Ek hizmet adı metin olmalıdır.',
      rangeMessage: 'Ek hizmet adı 1 ile 100 karakter arasında olmalıdır.',
    }),
  category: (value) =>
    parseTrimmedString(value, 'Kategori', {
      max: 50,
      nullable: true,
      emptyToNull: true,
      typeMessage: 'Kategori en fazla 50 karakterlik bir metin veya null olmalıdır.',
      rangeMessage: 'Kategori en fazla 50 karakterlik bir metin veya null olmalıdır.',
    }),
  unitPrice: (value) =>
    parseNumberInRange(value, 'Birim fiyat', {
      min: 0,
      max: 99999999.99,
      roundToCents: true,
      message: 'Birim fiyat 0 ile 99999999.99 arasında geçerli bir sayı olmalıdır.',
    }),
  vatRate: (value) =>
    parseIntInRange(value, 'KDV oranı', {
      min: 0,
      max: 100,
      message: 'KDV oranı 0 ile 100 arasında bir tam sayı olmalıdır.',
    }),
  description: (value) =>
    parseTrimmedString(value, 'Açıklama', {
      max: 255,
      nullable: true,
      emptyToNull: true,
      typeMessage: 'Açıklama en fazla 255 karakterlik bir metin veya null olmalıdır.',
      rangeMessage: 'Açıklama en fazla 255 karakterlik bir metin veya null olmalıdır.',
    }),
};

function assertRequestBody(body) {
  assertPlainObject(body);
  assertAllowedKeys(body, ALLOWED_FIELDS);
}

function parseExtraServiceId(request) {
  return parsePositiveInt(request.params.id, 'Ek hizmet kimliği');
}

function validateCreateBody(body) {
  assertRequestBody(body);

  return {
    name: FIELD_VALIDATORS.name(body.name),
    category: Object.hasOwn(body, 'category')
      ? FIELD_VALIDATORS.category(body.category)
      : null,
    unitPrice: FIELD_VALIDATORS.unitPrice(body.unitPrice),
    vatRate: Object.hasOwn(body, 'vatRate')
      ? FIELD_VALIDATORS.vatRate(body.vatRate)
      : 20,
    description: Object.hasOwn(body, 'description')
      ? FIELD_VALIDATORS.description(body.description)
      : null,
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

  return fields;
}

export function createExtraServiceController(extraServiceService) {
  return {
    async list(request, response) {
      const items = await extraServiceService.listExtraServices();
      response.status(200).json({ items });
    },

    async create(request, response) {
      const payload = validateCreateBody(request.body);
      const service = await extraServiceService.createExtraService(payload);
      response.status(201).json({ service });
    },

    async update(request, response) {
      const id = parseExtraServiceId(request);
      const fields = validateUpdateBody(request.body);
      const service = await extraServiceService.updateExtraService(id, fields);
      response.status(200).json({ service });
    },

    async remove(request, response) {
      const id = parseExtraServiceId(request);
      await extraServiceService.deleteExtraService(id);
      response.status(204).end();
    },
  };
}
