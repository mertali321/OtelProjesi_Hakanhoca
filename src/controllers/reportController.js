import { AUDIT_ACTIONS } from '../services/reportService.js';
import { createAppError } from '../utils/errors.js';

function validationError(message) {
  return createAppError('VALIDATION_ERROR', message, 400);
}

function parseIntInRange(rawValue, { min, max, label }) {
  if (typeof rawValue !== 'string' || !/^-?\d+$/.test(rawValue.trim())) {
    throw validationError(`${label} ${min} ile ${max} arasında bir tam sayı olmalıdır.`);
  }
  const parsed = Number(rawValue.trim());
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw validationError(`${label} ${min} ile ${max} arasında bir tam sayı olmalıdır.`);
  }
  return parsed;
}

function validateMonthlyQuery(query = {}) {
  const now = new Date();
  const year = query.year !== undefined && query.year !== ''
    ? parseIntInRange(String(query.year), { min: 2000, max: 2100, label: 'Yıl (year)' })
    : now.getFullYear();

  const month = query.month !== undefined && query.month !== ''
    ? parseIntInRange(String(query.month), { min: 1, max: 12, label: 'Ay (month)' })
    : now.getMonth() + 1;

  return { year, month };
}

function validateAuditQuery(query = {}) {
  const filters = {
    table: undefined,
    action: undefined,
    limit: 50,
    offset: 0,
  };

  if (query.table !== undefined && query.table !== '') {
    if (typeof query.table !== 'string') {
      throw validationError('Tablo filtresi (table) metin olmalıdır.');
    }
    const trimmed = query.table.trim();
    if (trimmed.length < 1 || trimmed.length > 50) {
      throw validationError('Tablo filtresi (table) 1 ile 50 karakter arasında olmalıdır.');
    }
    filters.table = trimmed;
  }

  if (query.action !== undefined && query.action !== '') {
    if (typeof query.action !== 'string' || !AUDIT_ACTIONS.includes(query.action.trim())) {
      throw validationError(
        `İşlem türü (action) geçerli bir değer olmalıdır (${AUDIT_ACTIONS.join(', ')}).`,
      );
    }
    filters.action = query.action.trim();
  }

  if (query.limit !== undefined && query.limit !== '') {
    filters.limit = parseIntInRange(String(query.limit), {
      min: 1,
      max: 100,
      label: 'Limit (limit)',
    });
  }

  if (query.offset !== undefined && query.offset !== '') {
    const rawOffset = String(query.offset).trim();
    if (!/^\d+$/.test(rawOffset)) {
      throw validationError('Offset (offset) 0 veya daha büyük bir tam sayı olmalıdır.');
    }
    const offset = Number(rawOffset);
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw validationError('Offset (offset) 0 veya daha büyük bir tam sayı olmalıdır.');
    }
    filters.offset = offset;
  }

  return filters;
}

export function createReportController(reportService) {
  return {
    async dailyMovements(request, response) {
      const result = await reportService.getDailyMovements();
      response.status(200).json(result);
    },

    async roomStatus(request, response) {
      const result = await reportService.getRoomStatus();
      response.status(200).json(result);
    },

    async monthly(request, response) {
      const { year, month } = validateMonthlyQuery(request.query);
      const result = await reportService.getMonthlyReport({ year, month });
      response.status(200).json(result);
    },

    async auditLogs(request, response) {
      const filters = validateAuditQuery(request.query);
      const result = await reportService.listAuditLogs(filters);
      response.status(200).json(result);
    },
  };
}
