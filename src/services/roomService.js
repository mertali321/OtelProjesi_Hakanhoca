import { createAppError } from '../utils/errors.js';

export const ROOM_STATUSES = ['Bos', 'Dolu', 'Temizlikte', 'Tadilatta', 'Arizali'];

function mapDatabaseError(error) {
  if (error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062) {
    throw createAppError('CONFLICT', 'Bu oda numarası zaten kayıtlı.', 409);
  }

  if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
    throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen oda tipi bulunamadı.', 404);
  }

  if (error?.code === 'ER_ROW_IS_REFERENCED_2' || error?.errno === 1451) {
    throw createAppError(
      'CONFLICT',
      'Bu oda başka kayıtlar tarafından kullanıldığı için silinemez.',
      409,
    );
  }

  throw error;
}

export function createRoomService(roomModel) {
  return {
    async listRooms(filters = {}) {
      const items = await roomModel.findAll(filters);
      return { items };
    },

    async getRoomById(id) {
      const room = await roomModel.findById(id);
      if (!room) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
      }

      return { room };
    },

    async createRoom(data) {
      let insertedId;
      try {
        insertedId = await roomModel.create(data);
      } catch (error) {
        mapDatabaseError(error);
      }

      const room = await roomModel.findById(insertedId);
      if (!room) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oluşturulan oda bulunamadı.', 404);
      }

      return { room };
    },

    async updateRoom(id, fields) {
      let updated;
      try {
        updated = await roomModel.update(id, fields);
      } catch (error) {
        mapDatabaseError(error);
      }

      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
      }

      const room = await roomModel.findById(id);
      if (!room) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
      }

      return { room };
    },

    async updateRoomStatus(id, status) {
      const updated = await roomModel.updateStatus(id, status);
      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
      }

      const room = await roomModel.findById(id);
      if (!room) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
      }

      return { room };
    },

    async deleteRoom(id) {
      let deleted;
      try {
        deleted = await roomModel.remove(id);
      } catch (error) {
        mapDatabaseError(error);
      }

      if (!deleted) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
      }
    },
  };
}
