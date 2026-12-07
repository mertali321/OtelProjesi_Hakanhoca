import {
  CREATE_RESERVATION_STATUSES,
  RESERVATION_STATUSES,
} from '../services/reservationService.js';
import {
  assertAllowedKeys,
  assertPlainObject,
  isPlainObject,
  parseDateRange,
  parseEnum,
  parseIntInRange,
  parseIsoDate,
  parseNumberInRange,
  parsePagination,
  parsePositiveInt,
  validationError,
} from '../utils/validators.js';

const ALLOWED_UPDATE_FIELDS = new Set([
  'roomId',
  'checkIn',
  'checkOut',
  'adults',
  'children',
  'prepaymentAmount',
  'status',
]);

const ALLOWED_CREATE_FIELDS = new Set(['guestId', ...ALLOWED_UPDATE_FIELDS]);

const validateBodyPositiveInt = (value, fieldName) =>
  parseIntInRange(value, fieldName, {
    min: 1,
    message: `${fieldName} pozitif bir tam sayı olmalıdır.`,
  });

const validateStatus = (value, allowed = RESERVATION_STATUSES) =>
  parseEnum(value, allowed, 'status', {
    message: `status geçerli bir rezervasyon durumu olmalıdır (${allowed.join(', ')}).`,
  });

const FIELD_VALIDATORS = {
  guestId: (value) => validateBodyPositiveInt(value, 'guestId'),
  roomId: (value) => validateBodyPositiveInt(value, 'roomId'),
  checkIn: (value) => parseIsoDate(value, 'checkIn'),
  checkOut: (value) => parseIsoDate(value, 'checkOut'),
  adults: (value) => parseIntInRange(value, 'Yetişkin sayısı', { min: 1, max: 20 }),
  children: (value) => parseIntInRange(value, 'Çocuk sayısı', { min: 0, max: 20 }),
  prepaymentAmount: (value) =>
    parseNumberInRange(value, 'Ön ödeme tutarı', {
      min: 0,
      max: 99999999.99,
      message: 'Ön ödeme tutarı 0 veya daha büyük geçerli bir sayı olmalıdır.',
    }),
  status: (value) => validateStatus(value, RESERVATION_STATUSES),
};

function validateAvailabilityQuery(query) {
  const checkIn = parseIsoDate(query.checkIn, 'checkIn');
  const checkOut = parseIsoDate(query.checkOut, 'checkOut');
  parseDateRange(checkIn, checkOut, { strict: true });

  const roomTypeId = parsePositiveInt(query.roomTypeId, 'roomTypeId');
  return { checkIn, checkOut, roomTypeId };
}

function validateListQuery(query) {
  const { limit, offset } = parsePagination(query);
  const filters = { limit, offset };

  if (query.status !== undefined) {
    filters.status = validateStatus(query.status, RESERVATION_STATUSES);
  }

  if (query.guestId !== undefined) {
    filters.guestId = parsePositiveInt(query.guestId, 'guestId');
  }

  if (query.roomId !== undefined) {
    filters.roomId = parsePositiveInt(query.roomId, 'roomId');
  }

  if (query.from !== undefined) {
    filters.from = parseIsoDate(query.from, 'from');
  }

  if (query.to !== undefined) {
    filters.to = parseIsoDate(query.to, 'to');
  }

  if (filters.from !== undefined && filters.to !== undefined) {
    parseDateRange(filters.from, filters.to, { strict: false });
  }

  return filters;
}

function validateCreateBody(body) {
  assertPlainObject(body);
  assertAllowedKeys(body, ALLOWED_CREATE_FIELDS);

  const checkIn = FIELD_VALIDATORS.checkIn(body.checkIn);
  const checkOut = FIELD_VALIDATORS.checkOut(body.checkOut);
  parseDateRange(checkIn, checkOut, { strict: true });

  return {
    guestId: FIELD_VALIDATORS.guestId(body.guestId),
    roomId: FIELD_VALIDATORS.roomId(body.roomId),
    checkIn,
    checkOut,
    adults: body.adults === undefined ? 1 : FIELD_VALIDATORS.adults(body.adults),
    children: body.children === undefined ? 0 : FIELD_VALIDATORS.children(body.children),
    prepaymentAmount:
      body.prepaymentAmount === undefined
        ? 0
        : FIELD_VALIDATORS.prepaymentAmount(body.prepaymentAmount),
    status:
      body.status === undefined
        ? 'Onaylandi'
        : validateStatus(body.status, CREATE_RESERVATION_STATUSES),
  };
}

function validateUpdateBody(body) {
  assertPlainObject(body);
  assertAllowedKeys(body, ALLOWED_UPDATE_FIELDS);

  const updates = {};
  for (const key of ALLOWED_UPDATE_FIELDS) {
    if (body[key] !== undefined) {
      updates[key] = FIELD_VALIDATORS[key](body[key]);
    }
  }

  if (updates.checkIn !== undefined && updates.checkOut !== undefined) {
    parseDateRange(updates.checkIn, updates.checkOut, { strict: true });
  }

  if (Object.keys(updates).length === 0) {
    throw validationError('Güncellenecek en az bir alan gönderilmelidir.');
  }

  return updates;
}

export function createReservationController(reservationService) {
  return {
    async checkAvailability(request, response) {
      const query = validateAvailabilityQuery(request.query);
      const result = await reservationService.checkAvailability(query);
      response.status(200).json(result);
    },

    async list(request, response) {
      const filters = validateListQuery(request.query);
      const result = await reservationService.listReservations(filters);
      response.status(200).json(result);
    },

    async getById(request, response) {
      const id = parsePositiveInt(request.params.id, 'Rezervasyon kimliği');
      const result = await reservationService.getReservationById(id);
      response.status(200).json(result);
    },

    async create(request, response) {
      const data = validateCreateBody(request.body);
      const result = await reservationService.createReservation(data, request.user?.id ?? null);
      response.status(201).json(result);
    },

    async update(request, response) {
      const id = parsePositiveInt(request.params.id, 'Rezervasyon kimliği');
      const updates = validateUpdateBody(request.body);
      const result = await reservationService.updateReservation(id, updates);
      response.status(200).json(result);
    },

    async approve(request, response) {
      const id = parsePositiveInt(request.params.id, 'Rezervasyon kimliği');
      if (
        request.body !== undefined
        && (!isPlainObject(request.body) || Object.keys(request.body).length > 0)
      ) {
        throw validationError('Onay işlemi için ek alan gönderilmemelidir.');
      }
      const result = await reservationService.approveReservation(id, request.user.id);
      response.status(200).json(result);
    },

    async cancel(request, response) {
      const id = parsePositiveInt(request.params.id, 'Rezervasyon kimliği');
      const result = await reservationService.cancelReservation(id);
      response.status(200).json(result);
    },
  };
}
