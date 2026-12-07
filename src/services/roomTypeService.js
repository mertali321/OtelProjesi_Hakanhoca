import { createAppError } from '../utils/errors.js';

function assertRoomTypeFound(result, message = 'Oda tipi bulunamadı.') {
  if (!result) {
    throw createAppError('RESOURCE_NOT_FOUND', message, 404);
  }
  return result;
}

function requireIncludedServiceModel(includedServiceModel) {
  if (!includedServiceModel) {
    throw createAppError('INTERNAL_ERROR', 'Dahil hizmet modeli yapılandırılmadı.', 500);
  }
  return includedServiceModel;
}

export function createRoomTypeService(model, includedServiceModel = null) {
  return {
    async listRoomTypes() {
      return model.findAll();
    },

    async getRoomTypeById(id) {
      return assertRoomTypeFound(await model.findById(id));
    },

    async createRoomType(data) {
      return model.create(data);
    },

    async updateRoomType(id, fields) {
      return assertRoomTypeFound(
        await model.update(id, fields),
        'Güncellenecek oda tipi bulunamadı.',
      );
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

      assertRoomTypeFound(deleted, 'Silinecek oda tipi bulunamadı.');
    },

    async getIncludedServices(roomTypeId) {
      const includedModel = requireIncludedServiceModel(includedServiceModel);
      return assertRoomTypeFound(await includedModel.findByRoomTypeId(roomTypeId));
    },

    async replaceIncludedServices(roomTypeId, serviceIds) {
      const includedModel = requireIncludedServiceModel(includedServiceModel);
      let result;
      try {
        result = await includedModel.replaceForRoomType(roomTypeId, serviceIds);
      } catch (error) {
        if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Seçilen ek hizmetlerden biri bulunamadı.', 404);
        }
        throw error;
      }
      return assertRoomTypeFound(result);
    },
  };
}
