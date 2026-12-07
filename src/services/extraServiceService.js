import { createAppError } from '../utils/errors.js';

export function createExtraServiceService(model) {
  return {
    async listExtraServices() {
      return model.findAll();
    },

    async createExtraService(data) {
      return model.create(data);
    },

    async updateExtraService(id, fields) {
      const updated = await model.update(id, fields);
      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Güncellenecek ek hizmet bulunamadı.', 404);
      }
      return updated;
    },

    async deleteExtraService(id) {
      let deleted;
      try {
        deleted = await model.remove(id);
      } catch (error) {
        if (error?.code === 'ER_ROW_IS_REFERENCED_2' || error?.errno === 1451) {
          throw createAppError(
            'CONFLICT',
            'Bu ek hizmet geçmiş konaklama veya rezervasyon kayıtlarında kullanıldığı için silinemez.',
            409,
          );
        }
        throw error;
      }

      if (!deleted) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Silinecek ek hizmet bulunamadı.', 404);
      }
    },
  };
}
