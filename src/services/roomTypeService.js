import { createAppError } from '../utils/errors.js';

export function createRoomTypeService(model) {
  return {
    async listRoomTypes() {
      return model.findAll();
    },

    async getRoomTypeById(id) {
      const roomType = await model.findById(id);
      if (!roomType) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oda tipi bulunamadı.', 404);
      }
      return roomType;
    },

    async createRoomType(data) {
      return model.create(data);
    },

    async updateRoomType(id, fields) {
      const updated = await model.update(id, fields);
      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Güncellenecek oda tipi bulunamadı.', 404);
      }
      return updated;
    },

    async deleteRoomType(id) {
      let deleted;
      try {
        deleted = await model.remove(id);
      } catch (error) {
        if (error?.code === 'ER_ROW_IS_REFERENCED_2' || error?.errno === 1451) {
          throw createAppError(
            'CONFLICT',
            'Bu oda tipine bağlı odalar veya rezervasyon oda talepleri bulunduğu için silinemez.',
            409,
          );
        }
        throw error;
      }

      if (!deleted) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Silinecek oda tipi bulunamadı.', 404);
      }
    },
  };
}
