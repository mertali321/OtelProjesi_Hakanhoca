import { ROOM_STATUSES } from '../services/roomService.js';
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

const ALLOWED_ROOM_FIELDS = new Set([
  'roomTypeId',
  'roomNumber',
  'floor',
  'status',
  'view',
  'smokingAllowed',
]);

const FIELD_VALIDATORS = {
  roomTypeId: (value) =>
    parseIntInRange(value, 'roomTypeId', {
      min: 1,
      message: 'roomTypeId pozitif bir tam sayı olmalıdır.',
    }),
  roomNumber: (value) =>
    parseTrimmedString(value, 'roomNumber', {
      min: 1,
      max: 10,
      typeMessage: 'roomNumber 1 ile 10 karakter arasında bir metin olmalıdır.',
      rangeMessage: 'roomNumber 1 ile 10 karakter arasında bir metin olmalıdır.',
    }),
  floor: (value) => parseIntInRange(value, 'floor', { min: -5, max: 200 }),
  status: (value) =>
    parseEnum(value, ROOM_STATUSES, 'status', {
      message: `status geçerli bir oda durumu olmalıdır (${ROOM_STATUSES.join(', ')}).`,
    }),
  view: (value) =>
    parseTrimmedString(value, 'view', {
      max: 50,
      nullable: true,
      emptyToNull: true,
      typeMessage: 'view en fazla 50 karakterlik bir metin veya null olmalıdır.',
      rangeMessage: 'view en fazla 50 karakter olabilir.',
    }),
  smokingAllowed: (value) => {
    if (value === undefined) {
      throw validationError('smokingAllowed boolean (true/false) olmalıdır.');
    }
    return parseOptionalBoolean(value, 'smokingAllowed');
  },
};

function validateListQuery(query) {
  const filters = {};

  if (query.roomTypeId !== undefined) {
    filters.roomTypeId = parsePositiveInt(query.roomTypeId, 'roomTypeId');
  }

  if (query.status !== undefined) {
    filters.status = FIELD_VALIDATORS.status(query.status);
  }

  if (query.floor !== undefined) {
    if (typeof query.floor !== 'string') {
      throw validationError('floor geçerli bir tam sayı olmalıdır.');
    }
    filters.floor = parseIntInRange(query.floor, 'floor', {
      allowString: true,
      message: 'floor geçerli bir tam sayı olmalıdır.',
    });
  }

  return filters;
}

function validateCreateBody(body) {
  assertPlainObject(body, 'İstek gövdesi geçerli bir nesne olmalıdır.');
  assertAllowedKeys(body, ALLOWED_ROOM_FIELDS, 'Geçersiz alan');

  return {
    roomTypeId: FIELD_VALIDATORS.roomTypeId(body.roomTypeId),
    roomNumber: FIELD_VALIDATORS.roomNumber(body.roomNumber),
    floor: FIELD_VALIDATORS.floor(body.floor),
    status: body.status === undefined ? 'Bos' : FIELD_VALIDATORS.status(body.status),
    view: body.view === undefined ? null : FIELD_VALIDATORS.view(body.view),
    smokingAllowed:
      body.smokingAllowed === undefined ? false : FIELD_VALIDATORS.smokingAllowed(body.smokingAllowed),
  };
}

function validateUpdateBody(body) {
  assertPlainObject(body, 'İstek gövdesi geçerli bir nesne olmalıdır.');
  assertAllowedKeys(body, ALLOWED_ROOM_FIELDS, 'Geçersiz alan');

  const updates = {};
  for (const key of ALLOWED_ROOM_FIELDS) {
    if (body[key] !== undefined) {
      updates[key] = FIELD_VALIDATORS[key](body[key]);
    }
  }

  if (Object.keys(updates).length === 0) {
    throw validationError('Güncellenecek en az bir alan gönderilmelidir.');
  }

  return updates;
}

function validateStatusBody(body) {
  assertPlainObject(body, 'İstek gövdesi geçerli bir nesne olmalıdır.');

  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'status') {
    throw validationError('İstek gövdesi yalnızca status alanını içermelidir.');
  }

  return FIELD_VALIDATORS.status(body.status);
}

export function createRoomController(roomService) {
  return {
    async list(request, response) {
      const filters = validateListQuery(request.query);
      const result = await roomService.listRooms(filters);
      response.status(200).json(result);
    },

    async getById(request, response) {
      const id = parsePositiveInt(request.params.id, 'Oda kimliği');
      const result = await roomService.getRoomById(id);
      response.status(200).json(result);
    },

    async create(request, response) {
      const data = validateCreateBody(request.body);
      const result = await roomService.createRoom(data);
      response.status(201).json(result);
    },

    async update(request, response) {
      const id = parsePositiveInt(request.params.id, 'Oda kimliği');
      const updates = validateUpdateBody(request.body);
      const result = await roomService.updateRoom(id, updates);
      response.status(200).json(result);
    },

    async updateStatus(request, response) {
      const id = parsePositiveInt(request.params.id, 'Oda kimliği');
      const status = validateStatusBody(request.body);
      const result = await roomService.updateRoomStatus(id, status);
      response.status(200).json(result);
    },

    async remove(request, response) {
      const id = parsePositiveInt(request.params.id, 'Oda kimliği');
      await roomService.deleteRoom(id);
      response.status(204).end();
    },
  };
}
