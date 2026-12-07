import { createAppError } from '../utils/errors.js';

export const AUDIT_ACTIONS = ['INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT'];

export function createReportService(reportModel) {
  return {
    async getTodayArrivals() {
      return { items: await reportModel.findTodayArrivals() };
    },

    async getDailyMovements() {
      const [movements, overdueOrWalkIn] = await Promise.all([
        reportModel.findDailyMovements(),
        reportModel.findOverdueOrWalkInStays(),
      ]);

      const checkIns = [];
      const checkOuts = [];

      for (const item of movements) {
        if (item.movement === 'Giris') {
          checkIns.push(item);
        } else if (item.movement === 'Cikis') {
          checkOuts.push(item);
        }
      }

      return {
        checkIns,
        checkOuts,
        overdueOrWalkIn,
      };
    },

    async getRoomStatus() {
      const items = await reportModel.findRoomStatus();
      const summary = {
        total: items.length,
        Bos: 0,
        Dolu: 0,
        Temizlikte: 0,
        Tadilatta: 0,
        Arizali: 0,
      };

      for (const room of items) {
        if (Object.hasOwn(summary, room.status)) {
          summary[room.status] += 1;
        }
      }

      return {
        summary,
        items,
      };
    },

    async getMonthlyReport({ year, month }) {
      let report;
      try {
        report = await reportModel.getMonthlyReport(year, month);
      } catch (error) {
        if (error?.sqlState === '45000' || error?.errno === 1644) {
          throw createAppError(
            'VALIDATION_ERROR',
            error.sqlMessage || error.message || 'Geçerli yıl ve ay girilmelidir.',
            400,
          );
        }
        throw error;
      }

      if (!report) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Aylık rapor verisi oluşturulamadı.', 404);
      }

      return { report };
    },

    async listAuditLogs(filters = {}) {
      const items = await reportModel.findAuditLogs(filters);
      return { items };
    },

    async getActiveHolds() {
      const items = await reportModel.findActiveHolds();
      return { items };
    },
  };
}
