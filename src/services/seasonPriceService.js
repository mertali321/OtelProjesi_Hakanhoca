import { createAppError } from '../utils/errors.js';

async function withRoomTypeCheck(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
      throw createAppError('RESOURCE_NOT_FOUND', 'Oda tipi bulunamadı.', 404);
    }
    throw error;
  }
}

export function createSeasonPriceService(model) {
  return {
    async listSeasonPrices(filters = {}) {
      return model.findAll(filters);
    },

    async createSeasonPrice(data) {
      return withRoomTypeCheck(() => model.create(data));
    },

    async updateSeasonPrice(id, fields) {
      const updated = await withRoomTypeCheck(() => model.update(id, fields));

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
