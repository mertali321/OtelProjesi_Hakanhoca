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
  async function ensureCanMarkVacant(id, status) {
    if (status === 'Bos' && await roomModel.hasActiveStay(id)) {
      throw createAppError('CONFLICT', 'Aktif konaklaması devam eden oda Boş durumuna alınamaz.', 409);
    }
  }

  async function loadRoom(id, notFoundMessage = 'Oda bulunamadı.') {
    const room = await roomModel.findById(id);
    if (!room) {
      throw createAppError('RESOURCE_NOT_FOUND', notFoundMessage, 404);
    }
    return { room };
  }

  function assertRoomFound(found) {
    if (!found) {
      throw createAppError('RESOURCE_NOT_FOUND', 'Oda bulunamadı.', 404);
    }
  }

  return {
    async listRooms(filters = {}) {
      const items = await roomModel.findAll(filters);
      return { items };
    },

    getRoomById(id) {
      return loadRoom(id);
    },

    async createRoom(data) {
      let insertedId;
      try {
        insertedId = await roomModel.create(data);
      } catch (error) {
        mapDatabaseError(error);
      }

      return loadRoom(insertedId, 'Oluşturulan oda bulunamadı.');
    },

    async updateRoom(id, fields) {
      await ensureCanMarkVacant(id, fields.status);

      let updated;
      try {
        updated = await roomModel.update(id, fields);
      } catch (error) {
        mapDatabaseError(error);
      }

      assertRoomFound(updated);
      return loadRoom(id);
    },

    async updateRoomStatus(id, status) {
      await ensureCanMarkVacant(id, status);

      const updated = await roomModel.updateStatus(id, status);
      assertRoomFound(updated);
      return loadRoom(id);
    },

    async deleteRoom(id) {
      let deleted;
      try {
        deleted = await roomModel.remove(id);
      } catch (error) {
        mapDatabaseError(error);
      }

      assertRoomFound(deleted);
    },
  };
}
