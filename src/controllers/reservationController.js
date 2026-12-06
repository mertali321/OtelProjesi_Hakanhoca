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

const ALLOWED_CREATE_FIELDS = new Set([
  'guestId',
  'roomId',
  'checkIn',
  'checkOut',
  'adults',
  'children',
  'prepaymentAmount',
  'status',
]);

const ALLOWED_UPDATE_FIELDS = new Set([
  'roomId',
  'checkIn',
  'checkOut',
  'adults',
  'children',
  'prepaymentAmount',
  'status',
]);

const validateBodyPositiveInt = (value, fieldName) =>
  parseIntInRange(value, fieldName, {
    min: 1,
    message: `${fieldName} pozitif bir tam sayı olmalıdır.`,
  });

const validateAdults = (value) =>
  parseIntInRange(value, 'Yetişkin sayısı', { min: 1, max: 20 });

const validateChildren = (value) =>
  parseIntInRange(value, 'Çocuk sayısı', { min: 0, max: 20 });

const validatePrepaymentAmount = (value) =>
  parseNumberInRange(value, 'Ön ödeme tutarı', {
    min: 0,
    max: 99999999.99,
    message: 'Ön ödeme tutarı 0 veya daha büyük geçerli bir sayı olmalıdır.',
  });

const validateStatus = (value, allowed = RESERVATION_STATUSES) =>
  parseEnum(value, allowed, 'status', {
    message: `status geçerli bir rezervasyon durumu olmalıdır (${allowed.join(', ')}).`,
  });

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

  const checkIn = parseIsoDate(body.checkIn, 'checkIn');
  const checkOut = parseIsoDate(body.checkOut, 'checkOut');
  parseDateRange(checkIn, checkOut, { strict: true });

  return {
    guestId: validateBodyPositiveInt(body.guestId, 'guestId'),
    roomId: validateBodyPositiveInt(body.roomId, 'roomId'),
    checkIn,
    checkOut,
    adults: body.adults === undefined ? 1 : validateAdults(body.adults),
    children: body.children === undefined ? 0 : validateChildren(body.children),
    prepaymentAmount:
      body.prepaymentAmount === undefined ? 0 : validatePrepaymentAmount(body.prepaymentAmount),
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

  if (body.roomId !== undefined) {
    updates.roomId = validateBodyPositiveInt(body.roomId, 'roomId');
  }
  if (body.checkIn !== undefined) {
    updates.checkIn = parseIsoDate(body.checkIn, 'checkIn');
  }
  if (body.checkOut !== undefined) {
    updates.checkOut = parseIsoDate(body.checkOut, 'checkOut');
  }
  if (updates.checkIn !== undefined && updates.checkOut !== undefined) {
    parseDateRange(updates.checkIn, updates.checkOut, { strict: true });
  }
  if (body.adults !== undefined) {
    updates.adults = validateAdults(body.adults);
  }
  if (body.children !== undefined) {
    updates.children = validateChildren(body.children);
  }
  if (body.prepaymentAmount !== undefined) {
    updates.prepaymentAmount = validatePrepaymentAmount(body.prepaymentAmount);
  }
  if (body.status !== undefined) {
    updates.status = validateStatus(body.status, RESERVATION_STATUSES);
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
