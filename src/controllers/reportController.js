import { AUDIT_ACTIONS } from '../services/reportService.js';
import {
  parseEnum,
  parseIntInRange,
  parsePagination,
  parseTrimmedString,
} from '../utils/validators.js';

function validateMonthlyQuery(query = {}) {
  const now = new Date();
  const year = query.year !== undefined && query.year !== ''
    ? parseIntInRange(String(query.year).trim(), 'Yıl (year)', {
        min: 2000,
        max: 2100,
        allowString: true,
        message: 'Yıl (year) 2000 ile 2100 arasında bir tam sayı olmalıdır.',
      })
    : now.getFullYear();

  const month = query.month !== undefined && query.month !== ''
    ? parseIntInRange(String(query.month).trim(), 'Ay (month)', {
        min: 1,
        max: 12,
        allowString: true,
        message: 'Ay (month) 1 ile 12 arasında bir tam sayı olmalıdır.',
      })
    : now.getMonth() + 1;

  return { year, month };
}

function validateAuditQuery(query = {}) {
  const { limit, offset } = parsePagination(query, { allowEmptyString: true });
  const filters = {
    table: undefined,
    action: undefined,
    limit,
    offset,
  };

  if (query.table !== undefined && query.table !== '') {
    filters.table = parseTrimmedString(query.table, 'Tablo filtresi (table)', {
      min: 1,
      max: 50,
      typeMessage: 'Tablo filtresi (table) metin olmalıdır.',
      rangeMessage: 'Tablo filtresi (table) 1 ile 50 karakter arasında olmalıdır.',
    });
  }

  if (query.action !== undefined && query.action !== '') {
    const actionCandidate = typeof query.action === 'string' ? query.action.trim() : query.action;
    filters.action = parseEnum(actionCandidate, AUDIT_ACTIONS, 'İşlem türü (action)', {
      message: `İşlem türü (action) geçerli bir değer olmalıdır (${AUDIT_ACTIONS.join(', ')}).`,
    });
  }

  return filters;
}

export function createReportController(reportService) {
  return {
    async todayArrivals(request, response) {
      response.status(200).json(await reportService.getTodayArrivals());
    },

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

    async activeHolds(request, response) {
      const result = await reportService.getActiveHolds();
      response.status(200).json(result);
    },
  };
}
