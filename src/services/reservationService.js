import crypto from 'node:crypto';
import { createAppError } from '../utils/errors.js';

export const RESERVATION_STATUSES = [
  'Onaylandi',
  'Beklemede',
  'Iptal',
  'GirisYapildi',
  'Tamamlandi',
];

export const CREATE_RESERVATION_STATUSES = ['Onaylandi', 'Beklemede'];

function assertEditableReservation(reservation, fields = {}) {
  if (['GirisYapildi', 'Tamamlandi', 'Iptal'].includes(reservation.status)
      || ['GirisYapildi', 'Tamamlandi'].includes(fields.status)) {
    throw createAppError('CONFLICT', 'Rezervasyon durumu yalnızca ilgili check-in veya check-out işlemiyle ilerletilebilir.', 409);
  }
}

function generateReservationCode() {
  return `REZ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function mapDatabaseError(error) {
  if (error?.sqlState === '45000' || error?.errno === 1644) {
    const message = error.sqlMessage || error.message || '';

    if (message.includes('Oda tipi bulunamadı')) {
      throw createAppError('RESOURCE_NOT_FOUND', 'Oda tipi bulunamadı.', 404);
    }

    if (
      message.includes('Çıkış tarihi giriş tarihinden sonra olmalı')
      || message.includes('Rezervasyon için oda seçilmelidir')
    ) {
      throw createAppError('VALIDATION_ERROR', message, 400);
    }

    throw createAppError(
      'CONFLICT',
      message || 'Rezervasyon işlemi mevcut kayıtlarla çelişiyor.',
      409,
    );
  }

  if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
    throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen misafir, oda veya kullanıcı bulunamadı.', 404);
  }

  if (error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062) {
    throw createAppError('CONFLICT', 'Bu rezervasyon kodu zaten kayıtlı.', 409);
  }

  throw error;
}

export function createReservationService(reservationModel) {
  return {
    async checkAvailability({ checkIn, checkOut, roomTypeId }) {
      try {
        const items = await reservationModel.findAvailableRooms({
          checkIn,
          checkOut,
          roomTypeId,
        });
        return { items };
      } catch (error) {
        mapDatabaseError(error);
      }
    },

    async listReservations(filters = {}) {
      const items = await reservationModel.findAll(filters);
      return { items };
    },

    async getReservationById(id) {
      const reservation = await reservationModel.findById(id);
      if (!reservation) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }

      return { reservation };
    },

    async createReservation(data, createdByUserId = null) {
      const roomTypeId = await reservationModel.findRoomTypeIdByRoomId(data.roomId);
      if (roomTypeId === null) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen oda bulunamadı.', 404);
      }

      let totalPrice;
      try {
        totalPrice = await reservationModel.calculateRoomPrice({
          roomTypeId,
          checkIn: data.checkIn,
          checkOut: data.checkOut,
        });
      } catch (error) {
        mapDatabaseError(error);
      }

      let insertedId;
      try {
        insertedId = await reservationModel.create({
          guestId: data.guestId,
          roomId: data.roomId,
          reservationCode: generateReservationCode(),
          checkIn: data.checkIn,
          checkOut: data.checkOut,
          adults: data.adults,
          children: data.children,
          status: data.status,
          totalPrice,
          prepaymentAmount: data.prepaymentAmount,
          createdByUserId,
        });
      } catch (error) {
        mapDatabaseError(error);
      }

      const reservation = await reservationModel.findById(insertedId);
      if (!reservation) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oluşturulan rezervasyon bulunamadı.', 404);
      }

      return { reservation };
    },

    async updateReservation(id, fields) {
      const existing = await reservationModel.findById(id);
      if (!existing) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }

      assertEditableReservation(existing, fields);

      const nextRoomId = fields.roomId !== undefined ? fields.roomId : existing.roomId;
      const nextCheckIn = fields.checkIn ?? existing.checkIn;
      const nextCheckOut = fields.checkOut ?? existing.checkOut;

      if (nextCheckIn >= nextCheckOut) {
        throw createAppError(
          'VALIDATION_ERROR',
          'Çıkış tarihi giriş tarihinden sonra olmalıdır.',
          400,
        );
      }

      const updateFields = { ...fields };

      if (
        fields.roomId !== undefined
        || fields.checkIn !== undefined
        || fields.checkOut !== undefined
      ) {
        if (nextRoomId === null || nextRoomId === undefined) {
          throw createAppError('VALIDATION_ERROR', 'Rezervasyon için oda seçilmelidir.', 400);
        }

        const roomTypeId = await reservationModel.findRoomTypeIdByRoomId(nextRoomId);
        if (roomTypeId === null) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen oda bulunamadı.', 404);
        }

        try {
          updateFields.totalPrice = await reservationModel.calculateRoomPrice({
            roomTypeId,
            checkIn: nextCheckIn,
            checkOut: nextCheckOut,
          });
        } catch (error) {
          mapDatabaseError(error);
        }
      }

      let updated;
      try {
        updated = await reservationModel.update(id, updateFields);
      } catch (error) {
        mapDatabaseError(error);
      }

      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }

      const reservation = await reservationModel.findById(id);
      if (!reservation) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }

      return { reservation };
    },

    async approveReservation(id, approvedByUserId) {
      let approved;
      try {
        approved = await reservationModel.approve(id, approvedByUserId);
      } catch (error) {
        mapDatabaseError(error);
      }
      if (!approved) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }
      return this.getReservationById(id);
    },

    async cancelReservation(id) {
      const existing = await reservationModel.findById(id);
      if (!existing) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }
      assertEditableReservation(existing);
      let updated;
      try {
        updated = await reservationModel.cancel(id);
      } catch (error) {
        mapDatabaseError(error);
      }

      if (!updated) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }

      const reservation = await reservationModel.findById(id);
      if (!reservation) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
      }

      return { reservation };
    },
  };
}
