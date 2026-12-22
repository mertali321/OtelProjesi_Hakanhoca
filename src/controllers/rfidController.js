import {
  RFID_CARD_TYPES,
  RFID_UID_PATTERN,
  normalizeRfidUid,
} from '../services/rfidService.js';
import {
  assertAllowedKeys,
  assertPlainObject,
  parseEnum,
  parseIntInRange,
  parseOptionalBoolean,
  parsePositiveInt,
  parseTrimmedString,
  validationError,
} from '../utils/validators.js';

const ALLOWED_SCAN_FIELDS = new Set(['uid', 'targetRoomId']);
const ALLOWED_CREATE_CARD_FIELDS = new Set(['uid', 'cardType', 'roomId', 'label', 'isActive']);
const ALLOWED_UPDATE_CARD_FIELDS = new Set(['uid', 'cardType', 'roomId', 'label', 'isActive']);
const ALLOWED_ENROLLMENT_FIELDS = new Set(['active', 'durationMinutes', 'clearCaptured']);

function validateUid(value) {
  if (typeof value !== 'string') {
    throw validationError('uid metin olmalıdır (ör. AC:9F:1A:06).');
  }
  const normalized = normalizeRfidUid(value);
  if (!RFID_UID_PATTERN.test(normalized)) {
    throw validationError('uid geçerli bir hex biçiminde olmalıdır (ör. AC:9F:1A:06).');
  }
  return normalized;
}

function validateOptionalRoomId(value) {
  if (value === undefined || value === null) {
    return null;
  }
  return parseIntInRange(value, 'roomId', {
    min: 1,
    message: 'roomId pozitif bir tam sayı veya null olmalıdır.',
  });
}

function validateOptionalLabel(value) {
  return parseTrimmedString(value, 'label', {
    max: 100,
    nullable: true,
    emptyToNull: true,
    typeMessage: 'label en fazla 100 karakterlik metin veya null olmalıdır.',
    rangeMessage: 'label en fazla 100 karakter olabilir.',
  });
}

function validateCardType(value) {
  return parseEnum(value, RFID_CARD_TYPES, 'cardType', {
    message: `cardType geçerli bir değer olmalıdır (${RFID_CARD_TYPES.join(', ')}).`,
  });
}

export function createRfidController(rfidService, logger) {
  return {
    async scan(request, response) {
      assertPlainObject(request.body, 'İstek gövdesi geçerli bir nesne olmalıdır.');
      assertAllowedKeys(request.body, ALLOWED_SCAN_FIELDS, 'Geçersiz alan');

      const uid = validateUid(request.body.uid);
      const targetRoomId = request.body.targetRoomId !== undefined && request.body.targetRoomId !== null
        ? validateOptionalRoomId(request.body.targetRoomId)
        : null;

      const result = await rfidService.scanCard({
        uid,
        targetRoomId,
        userId: request.user?.id ?? null,
      });
      logger?.info('RFID', 'Kart okutuldu', {
        uid,
        code: result.code,
        allowed: Boolean(result.allowed),
        roomNumber: result.roomNumber ?? null,
      });
      response.status(200).json(result);
    },

    async getOverview(request, response) {
      const overview = await rfidService.getOverview();
      response.status(200).json(overview);
    },

    async createCard(request, response) {
      assertPlainObject(request.body, 'İstek gövdesi geçerli bir nesne olmalıdır.');
      assertAllowedKeys(request.body, ALLOWED_CREATE_CARD_FIELDS, 'Geçersiz alan');

      const uid = validateUid(request.body.uid);
      const cardType = request.body.cardType === undefined
        ? 'OdaKarti'
        : validateCardType(request.body.cardType);
      const roomId = cardType === 'Master'
        ? null
        : validateOptionalRoomId(request.body.roomId);
      const label = validateOptionalLabel(request.body.label);
      const isActive = request.body.isActive === undefined
        ? true
        : parseOptionalBoolean(request.body.isActive, 'isActive');

      const card = await rfidService.createCard({
        uid,
        cardType,
        roomId,
        label,
        isActive,
      });
      response.status(201).json({ card });
    },

    async updateCard(request, response) {
      const cardId = parsePositiveInt(request.params.id, 'Kart kimliği');
      assertPlainObject(request.body, 'İstek gövdesi geçerli bir nesne olmalıdır.');
      assertAllowedKeys(request.body, ALLOWED_UPDATE_CARD_FIELDS, 'Geçersiz alan');

      const updates = {};
      if (request.body.uid !== undefined) {
        updates.uid = validateUid(request.body.uid);
      }
      if (request.body.cardType !== undefined) {
        updates.cardType = validateCardType(request.body.cardType);
      }
      if (request.body.roomId !== undefined) {
        updates.roomId = validateOptionalRoomId(request.body.roomId);
      }
      if (request.body.label !== undefined) {
        updates.label = validateOptionalLabel(request.body.label);
      }
      if (request.body.isActive !== undefined) {
        updates.isActive = parseOptionalBoolean(request.body.isActive, 'isActive');
      }

      if (Object.keys(updates).length === 0) {
        throw validationError('Güncellemek için en az bir alan gönderilmelidir.');
      }

      const card = await rfidService.updateCard(cardId, updates);
      response.status(200).json({ card });
    },

    async deleteCard(request, response) {
      const cardId = parsePositiveInt(request.params.id, 'Kart kimliği');
      const result = await rfidService.deleteCard(cardId);
      response.status(200).json(result);
    },

    async setEnrollmentMode(request, response) {
      assertPlainObject(request.body, 'İstek gövdesi geçerli bir nesne olmalıdır.');
      assertAllowedKeys(request.body, ALLOWED_ENROLLMENT_FIELDS, 'Geçersiz alan');

      if (typeof request.body.active !== 'boolean') {
        throw validationError('active alanı boolean (true/false) olmalıdır.');
      }

      const durationMinutes = request.body.durationMinutes === undefined
        ? 5
        : parseIntInRange(request.body.durationMinutes, 'durationMinutes', {
            min: 1,
            max: 60,
            message: 'durationMinutes 1 ile 60 arasında bir tam sayı olmalıdır.',
          });

      const clearCaptured = request.body.clearCaptured === undefined
        ? false
        : parseOptionalBoolean(request.body.clearCaptured, 'clearCaptured');

      const enrollment = await rfidService.setEnrollmentMode({
        active: request.body.active,
        durationMinutes,
        clearCaptured,
        userId: request.user?.id ?? null,
      });
      response.status(200).json({ enrollment });
    },
  };
}
