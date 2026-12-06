import { createAppError } from '../utils/errors.js';

export const STAY_STATUSES = ['DevamEdiyor', 'Ayrildi'];
export const PAYMENT_METHODS = ['Nakit', 'KrediKarti', 'HavaleEFT', 'Doviz'];
export const PAYMENT_STATUSES = [
  'Tamamlandi',
  'Beklemede',
  'Iptal',
  'Iade',
  'IadeEdildi',
  'Hatali',
];

function isTriggerError(error) {
  return error?.sqlState === '45000' || error?.errno === 1644;
}

function mapCheckInError(error) {
  if (error?.code === 'RESERVATION_NOT_FOUND') {
    throw createAppError('RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
  }

  if (error?.code === 'RESERVATION_ROOM_MISSING') {
    throw createAppError('CONFLICT', 'Rezervasyona atanmış bir oda bulunamadı.', 409);
  }

  if (error?.code === 'RESERVATION_INVALID_STATUS') {
    throw createAppError('CONFLICT', 'Check-in için onaylanmış rezervasyon gerekir.', 409);
  }

  if (error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062) {
    throw createAppError('CONFLICT', 'Bu odada zaten aktif bir konaklama bulunuyor.', 409);
  }

  if (isTriggerError(error)) {
    throw createAppError(
      'CONFLICT',
      error.sqlMessage || error.message || 'Check-in işlemi çakışma nedeniyle gerçekleştirilemedi.',
      409,
    );
  }

  if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
    throw createAppError(
      'RESOURCE_NOT_FOUND',
      'Belirtilen misafir, oda veya rezervasyon bulunamadı.',
      404,
    );
  }

  throw error;
}

function mapCheckOutError(error) {
  if (isTriggerError(error)) {
    throw createAppError(
      'CONFLICT',
      error.sqlMessage || error.message || 'Check-out işlemi gerçekleştirilemedi.',
      409,
    );
  }

  if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
    throw createAppError('RESOURCE_NOT_FOUND', 'İlgili kayıt bulunamadı.', 404);
  }

  throw error;
}

function mapPaymentError(error) {
  if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
    throw createAppError('RESOURCE_NOT_FOUND', 'Belirtilen rezervasyon veya konaklama bulunamadı.', 404);
  }

  if (isTriggerError(error)) {
    throw createAppError(
      'CONFLICT',
      error.sqlMessage || error.message || 'Ödeme işlemi gerçekleştirilemedi.',
      409,
    );
  }

  throw error;
}

export function createStayService(stayModel) {
  return {
    async listExtraServices() {
      const items = await stayModel.listExtraServices();
      return { items };
    },

    async listStays(filters = {}) {
      const items = await stayModel.findAllStays(filters);
      return { items };
    },

    async getStayById(stayId) {
      const stay = await stayModel.findStayById(stayId);
      if (!stay) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Konaklama bulunamadı.', 404);
      }

      const [summary, services, payments] = await Promise.all([
        stayModel.getStaySummary(stayId),
        stayModel.listStayServices(stayId),
        stayModel.listPaymentsForStay(stayId, stay.reservationId),
      ]);

      return { stay, summary, services, payments };
    },

    async checkIn(payload) {
      let stayId;
      try {
        stayId = await stayModel.checkIn(payload);
      } catch (error) {
        mapCheckInError(error);
      }

      const stay = await stayModel.findStayById(stayId);
      if (!stay) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oluşturulan konaklama bulunamadı.', 404);
      }

      return { stay };
    },

    async addStayService(stayId, { serviceId, quantity }) {
      const stay = await stayModel.findStayById(stayId);
      if (!stay) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Konaklama bulunamadı.', 404);
      }

      if (stay.status !== 'DevamEdiyor') {
        throw createAppError(
          'CONFLICT',
          'Yalnızca devam eden konaklamalara ek hizmet eklenebilir.',
          409,
        );
      }

      const extraService = await stayModel.findExtraServiceById(serviceId);
      if (!extraService) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Ek hizmet bulunamadı.', 404);
      }

      let insertedId;
      try {
        insertedId = await stayModel.addStayService({
          stayId,
          serviceId,
          quantity,
          unitPrice: extraService.unitPrice,
        });
      } catch (error) {
        if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Konaklama veya ek hizmet bulunamadı.', 404);
        }
        throw error;
      }

      const item = await stayModel.findStayServiceById(insertedId);
      if (!item) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Eklenen hizmet kaydı bulunamadı.', 404);
      }

      return { item };
    },

    async checkOut(stayId, { paymentMethod, receiptCode, checkOutTime, userId }) {
      let checkout;
      try {
        checkout = await stayModel.checkOut({
          stayId,
          paymentMethod,
          userId,
          checkOutTime,
          receiptCode,
        });
      } catch (error) {
        mapCheckOutError(error);
      }

      return { checkout };
    },

    async listPayments(filters = {}) {
      const items = await stayModel.findAllPayments(filters);
      return { items };
    },

    async createPayment(payload) {
      let insertedId;
      try {
        insertedId = await stayModel.createPayment(payload);
      } catch (error) {
        mapPaymentError(error);
      }

      const payment = await stayModel.findPaymentById(insertedId);
      if (!payment) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oluşturulan ödeme bulunamadı.', 404);
      }

      return { payment };
    },
  };
}
