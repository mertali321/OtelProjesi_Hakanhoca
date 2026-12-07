import { createAppError } from '../utils/errors.js';

export function createSeasonPriceService(model) {
  return {
    async listSeasonPrices(filters = {}) {
      return model.findAll(filters);
    },

    async createSeasonPrice(data) {
      try {
        return await model.create(data);
      } catch (error) {
        if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Oda tipi bulunamadı.', 404);
        }
        throw error;
      }
    },

    async updateSeasonPrice(id, fields) {
      let updated;
      try {
        updated = await model.update(id, fields);
      } catch (error) {
        if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Oda tipi bulunamadı.', 404);
        }
        throw error;
      }

      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Güncellenecek sezon fiyatı bulunamadı.', 404);
      }
      return updated;
    },

    async deleteSeasonPrice(id) {
      const deleted = await model.remove(id);
      if (!deleted) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Silinecek sezon fiyatı bulunamadı.', 404);
      }
    },
  };
}
