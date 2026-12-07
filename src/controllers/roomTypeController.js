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
  'capacity',
  'bedCount',
  'description',
  'squareMeters',
  'defaultPrice',
]);

const FIELD_VALIDATORS = {
  name: (value) =>
    parseTrimmedString(value, 'Oda tipi adı', {
      min: 1,
      max: 50,
      typeMessage: 'Oda tipi adı metin olmalıdır.',
      rangeMessage: 'Oda tipi adı 1 ile 50 karakter arasında olmalıdır.',
    }),
  capacity: (value) => parseIntInRange(value, 'Kapasite', { min: 1, max: 20 }),
  bedCount: (value) => parseIntInRange(value, 'Yatak sayısı', { min: 1, max: 20 }),
  description: (value) =>
    parseTrimmedString(value, 'Açıklama', {
      max: 1000,
      nullable: true,
      typeMessage: 'Açıklama en fazla 1000 karakterlik bir metin veya null olmalıdır.',
      rangeMessage: 'Açıklama en fazla 1000 karakterlik bir metin veya null olmalıdır.',
    }),
  squareMeters: (value) =>
    parseIntInRange(value, 'Metrekare', {
      min: 1,
      max: 1000,
      nullable: true,
      message: 'Metrekare 1 ile 1000 arasında bir tam sayı veya null olmalıdır.',
    }),
  defaultPrice: (value) =>
    parseNumberInRange(value, 'Varsayılan fiyat', {
      min: 0,
      minExclusive: true,
      max: 99999999.99,
      message: 'Varsayılan fiyat 0 ile 99999999.99 arasında pozitif bir sayı olmalıdır.',
    }),
};

function assertRequestBody(body) {
  assertPlainObject(body);
  assertAllowedKeys(body, ALLOWED_FIELDS);
}

function parseRoomTypeId(request) {
  return parsePositiveInt(request.params.id, 'Oda tipi kimliği');
}

function validateCreateBody(body) {
  assertRequestBody(body);

  return {
    name: FIELD_VALIDATORS.name(body.name),
    capacity: FIELD_VALIDATORS.capacity(body.capacity),
    bedCount: FIELD_VALIDATORS.bedCount(body.bedCount),
    description: Object.hasOwn(body, 'description')
      ? FIELD_VALIDATORS.description(body.description)
      : null,
    squareMeters: Object.hasOwn(body, 'squareMeters')
      ? FIELD_VALIDATORS.squareMeters(body.squareMeters)
      : null,
    defaultPrice: FIELD_VALIDATORS.defaultPrice(body.defaultPrice),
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

function validateIncludedServicesBody(body) {
  assertPlainObject(body);
  assertAllowedKeys(body, ['serviceIds']);

  if (!Array.isArray(body.serviceIds)) {
    throw validationError('serviceIds bir dizi olmalıdır.');
  }

  const serviceIds = body.serviceIds.map((item) =>
    parseIntInRange(item, 'Ek hizmet kimliği', {
      min: 1,
      message: 'Her ek hizmet kimliği pozitif bir tam sayı olmalıdır.',
    }),
  );

  return [...new Set(serviceIds)];
}

export function createRoomTypeController(roomTypeService) {
  return {
    async list(request, response) {
      const items = await roomTypeService.listRoomTypes();
      response.status(200).json({ items });
    },

    async getById(request, response) {
      const roomType = await roomTypeService.getRoomTypeById(parseRoomTypeId(request));
      response.status(200).json({ roomType });
    },

    async create(request, response) {
      const payload = validateCreateBody(request.body);
      const roomType = await roomTypeService.createRoomType(payload);
      response.status(201).json({ roomType });
    },

    async update(request, response) {
      const id = parseRoomTypeId(request);
      const fields = validateUpdateBody(request.body);
      const roomType = await roomTypeService.updateRoomType(id, fields);
      response.status(200).json({ roomType });
    },

    async remove(request, response) {
      await roomTypeService.deleteRoomType(parseRoomTypeId(request));
      response.status(204).end();
    },

    async getIncludedServices(request, response) {
      const result = await roomTypeService.getIncludedServices(parseRoomTypeId(request));
      response.status(200).json(result);
    },

    async replaceIncludedServices(request, response) {
      const id = parseRoomTypeId(request);
      const serviceIds = validateIncludedServicesBody(request.body);
      const result = await roomTypeService.replaceIncludedServices(id, serviceIds);
      response.status(200).json(result);
    },
  };
}
