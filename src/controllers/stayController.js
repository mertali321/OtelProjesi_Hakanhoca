import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  STAY_STATUSES,
} from '../services/stayService.js';
import {
  assertAllowedKeys,
  assertPlainObject,
  parseEnum,
  parseIntInRange,
  parseNumberInRange,
  parsePagination,
  parsePositiveInt,
  parseTrimmedString,
  validationError,
} from '../utils/validators.js';

const ALLOWED_CHECK_IN_FIELDS = new Set([
  'reservationId',
  'guestId',
  'roomId',
  'keyCardUid',
  'notes',
]);

const ALLOWED_ADD_SERVICE_FIELDS = new Set(['serviceId', 'quantity']);
const ALLOWED_CHECK_OUT_FIELDS = new Set(['paymentMethod', 'receiptCode', 'checkOutTime']);
const ALLOWED_CREATE_PAYMENT_FIELDS = new Set([
  'reservationId',
  'stayId',
  'amount',
  'paymentMethod',
  'receiptCode',
]);

const MYSQL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;

const validateBodyPositiveInt = (value, fieldName) =>
  parseIntInRange(value, fieldName, {
    min: 1,
    message: `${fieldName} pozitif bir tam sayı olmalıdır.`,
  });

const validateOptionalString = (value, fieldName, maxLength) =>
  parseTrimmedString(value, fieldName, {
    max: maxLength,
    nullable: true,
    emptyToNull: true,
    typeMessage: `${fieldName} en fazla ${maxLength} karakterlik bir metin veya null olmalıdır.`,
    rangeMessage: `${fieldName} en fazla ${maxLength} karakter olabilir.`,
  });

const validatePaymentMethod = (value) =>
  parseEnum(value, PAYMENT_METHODS, 'paymentMethod', {
    message: `paymentMethod geçerli bir ödeme yöntemi olmalıdır (${PAYMENT_METHODS.join(', ')}).`,
  });

function formatDateToMysql(date) {
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function validateOptionalCheckOutTime(value) {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    throw validationError('checkOutTime geçerli bir tarih-saat metni olmalıdır.');
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const mysqlMatch = MYSQL_DATETIME_PATTERN.exec(trimmed);
  if (mysqlMatch) {
    const [, year, month, day, hour, minute, second] = mysqlMatch.map(Number);
    const checkDate = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    if (
      Number.isNaN(checkDate.getTime())
      || checkDate.getUTCFullYear() !== year
      || checkDate.getUTCMonth() !== month - 1
      || checkDate.getUTCDate() !== day
      || checkDate.getUTCHours() !== hour
      || checkDate.getUTCMinutes() !== minute
      || checkDate.getUTCSeconds() !== second
    ) {
      throw validationError('checkOutTime geçerli bir tarih-saat olmalıdır.');
    }
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw validationError('checkOutTime geçerli bir tarih-saat olmalıdır.');
  }

  return formatDateToMysql(parsed);
}

function assertRequestBody(body, allowedKeys) {
  assertPlainObject(body, 'İstek gövdesi geçerli bir nesne olmalıdır.');
  assertAllowedKeys(body, allowedKeys, 'Geçersiz alan');
}

function parseStayId(request) {
  return parsePositiveInt(request.params.id, 'Konaklama kimliği');
}

function validateListQuery(query, { idFields, statuses, statusLabel }) {
  const { limit, offset } = parsePagination(query);
  const filters = { limit, offset };

  for (const field of idFields) {
    if (query[field] !== undefined) {
      filters[field] = parsePositiveInt(query[field], field);
    }
  }

  if (query.status !== undefined) {
    filters.status = parseEnum(query.status, statuses, 'status', {
      message: `status geçerli bir ${statusLabel} olmalıdır (${statuses.join(', ')}).`,
    });
  }

  return filters;
}

function validateCheckInBody(body) {
  assertRequestBody(body, ALLOWED_CHECK_IN_FIELDS);

  const hasReservationId = body.reservationId !== undefined && body.reservationId !== null;
  const hasGuestId = body.guestId !== undefined && body.guestId !== null;
  const hasRoomId = body.roomId !== undefined && body.roomId !== null;

  if (hasReservationId && (hasGuestId || hasRoomId)) {
    throw validationError('reservationId ile birlikte guestId veya roomId gönderilemez.');
  }

  if (!hasReservationId && (!hasGuestId || !hasRoomId)) {
    throw validationError(
      'Check-in için reservationId veya birlikte guestId ve roomId gönderilmelidir.',
    );
  }

  return {
    reservationId: hasReservationId ? validateBodyPositiveInt(body.reservationId, 'reservationId') : null,
    guestId: hasGuestId ? validateBodyPositiveInt(body.guestId, 'guestId') : null,
    roomId: hasRoomId ? validateBodyPositiveInt(body.roomId, 'roomId') : null,
    keyCardUid: validateOptionalString(body.keyCardUid, 'keyCardUid', 50),
    notes: validateOptionalString(body.notes, 'notes', 2000),
  };
}

function validateAddServiceBody(body) {
  assertRequestBody(body, ALLOWED_ADD_SERVICE_FIELDS);

  const serviceId = validateBodyPositiveInt(body.serviceId, 'serviceId');
  const quantity =
    body.quantity === undefined
      ? 1
      : parseIntInRange(body.quantity, 'quantity', { min: 1, max: 100 });

  return { serviceId, quantity };
}

function validateCheckOutBody(body) {
  assertRequestBody(body, ALLOWED_CHECK_OUT_FIELDS);

  return {
    paymentMethod: validatePaymentMethod(body.paymentMethod),
    receiptCode: validateOptionalString(body.receiptCode, 'receiptCode', 100),
    checkOutTime: validateOptionalCheckOutTime(body.checkOutTime),
  };
}

function validateCreatePaymentBody(body) {
  assertRequestBody(body, ALLOWED_CREATE_PAYMENT_FIELDS);

  const hasReservationId = body.reservationId !== undefined && body.reservationId !== null;
  const hasStayId = body.stayId !== undefined && body.stayId !== null;

  if (!hasReservationId && !hasStayId) {
    throw validationError(
      'Ödeme kaydı için reservationId veya stayId alanlarından en az biri gönderilmelidir.',
    );
  }

  return {
    reservationId: hasReservationId ? validateBodyPositiveInt(body.reservationId, 'reservationId') : null,
    stayId: hasStayId ? validateBodyPositiveInt(body.stayId, 'stayId') : null,
    amount: parseNumberInRange(body.amount, 'amount', {
      min: 0,
      minExclusive: true,
      roundToCents: true,
      message: 'amount 0 değerinden büyük geçerli bir sayı olmalıdır.',
    }),
    paymentMethod: validatePaymentMethod(body.paymentMethod),
    receiptCode: validateOptionalString(body.receiptCode, 'receiptCode', 100),
  };
}

export function createStayController(stayService) {
  return {
    async listExtraServices(request, response) {
      const result = await stayService.listExtraServices();
      response.status(200).json(result);
    },

    async listStays(request, response) {
      const filters = validateListQuery(request.query, {
        idFields: ['roomId', 'guestId'],
        statuses: STAY_STATUSES,
        statusLabel: 'konaklama durumu',
      });
      const result = await stayService.listStays(filters);
      response.status(200).json(result);
    },

    async getStayById(request, response) {
      const stayId = parseStayId(request);
      const result = await stayService.getStayById(stayId);
      response.status(200).json(result);
    },

    async checkIn(request, response) {
      const payload = validateCheckInBody(request.body);
      const result = await stayService.checkIn({
        ...payload,
        userId: request.user?.id ?? null,
      });
      response.status(201).json(result);
    },

    async addStayService(request, response) {
      const stayId = parseStayId(request);
      const payload = validateAddServiceBody(request.body);
      const result = await stayService.addStayService(stayId, {
        ...payload,
        userId: request.user?.id ?? null,
      });
      response.status(201).json(result);
    },

    async checkOut(request, response) {
      const stayId = parseStayId(request);
      const payload = validateCheckOutBody(request.body);
      const result = await stayService.checkOut(stayId, {
        ...payload,
        userId: request.user.id,
      });
      response.status(200).json(result);
    },

    async listPayments(request, response) {
      const filters = validateListQuery(request.query, {
        idFields: ['reservationId', 'stayId'],
        statuses: PAYMENT_STATUSES,
        statusLabel: 'ödeme durumu',
      });
      const result = await stayService.listPayments(filters);
      response.status(200).json(result);
    },

    async createPayment(request, response) {
      const payload = validateCreatePaymentBody(request.body);
      const result = await stayService.createPayment({
        ...payload,
        collectedByUserId: request.user.id,
      });
      response.status(201).json(result);
    },
  };
}
