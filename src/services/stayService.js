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

const CHECK_IN_ERROR_MAP = {
  RESERVATION_NOT_FOUND: ['RESOURCE_NOT_FOUND', 'Rezervasyon bulunamadı.', 404],
  RESERVATION_ROOM_MISSING: ['CONFLICT', 'Rezervasyona atanmış bir oda bulunamadı.', 409],
  RESERVATION_INVALID_STATUS: ['CONFLICT', 'Check-in için onaylanmış rezervasyon gerekir.', 409],
  ER_DUP_ENTRY: ['CONFLICT', 'Bu odada zaten aktif bir konaklama bulunuyor.', 409],
};

function mapStayDatabaseError(error, { notFoundMessage, triggerFallback = null, extraCodes = null }) {
  const mapped = extraCodes?.[error?.code]
    ?? (extraCodes && error?.errno === 1062 ? extraCodes.ER_DUP_ENTRY : null);
  if (mapped) {
    throw createAppError(...mapped);
  }

  if (triggerFallback && (error?.sqlState === '45000' || error?.errno === 1644)) {
    throw createAppError('CONFLICT', error.sqlMessage || error.message || triggerFallback, 409);
  }

  if (error?.code === 'ER_NO_REFERENCED_ROW_2' || error?.errno === 1452) {
    throw createAppError('RESOURCE_NOT_FOUND', notFoundMessage, 404);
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
        mapStayDatabaseError(error, {
          notFoundMessage: 'Belirtilen misafir, oda veya rezervasyon bulunamadı.',
          triggerFallback: 'Check-in işlemi çakışma nedeniyle gerçekleştirilemedi.',
          extraCodes: CHECK_IN_ERROR_MAP,
        });
      }

      const stay = await stayModel.findStayById(stayId);
      if (!stay) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oluşturulan konaklama bulunamadı.', 404);
      }

      return { stay };
    },

    async addStayService(stayId, { serviceId, quantity, userId = null }) {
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
          userId,
        });
      } catch (error) {
        mapStayDatabaseError(error, {
          notFoundMessage: 'Konaklama veya ek hizmet bulunamadı.',
        });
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
        mapStayDatabaseError(error, {
          notFoundMessage: 'İlgili kayıt bulunamadı.',
          triggerFallback: 'Check-out işlemi gerçekleştirilemedi.',
        });
      }

      return { checkout };
    },

    async listPayments(filters = {}) {
      const items = await stayModel.findAllPayments(filters);
      return { items };
    },

    async createPayment(payload) {
      let reservationId = payload.reservationId;

      if (payload.stayId !== null) {
        const stay = await stayModel.findStayById(payload.stayId);
        if (!stay) {
          throw createAppError('RESOURCE_NOT_FOUND', 'Konaklama bulunamadı.', 404);
        }

        if (reservationId !== null && stay.reservationId !== reservationId) {
          throw createAppError(
            'CONFLICT',
            'Gönderilen rezervasyon kimliği bu konaklamayla eşleşmiyor.',
            409,
          );
        }

        if (reservationId === null && stay.reservationId !== null) {
          reservationId = stay.reservationId;
        }
      }

      let insertedId;
      try {
        insertedId = await stayModel.createPayment({
          ...payload,
          reservationId,
        });
      } catch (error) {
        mapStayDatabaseError(error, {
          notFoundMessage: 'Belirtilen rezervasyon veya konaklama bulunamadı.',
          triggerFallback: 'Ödeme işlemi gerçekleştirilemedi.',
        });
      }

      const payment = await stayModel.findPaymentById(insertedId);
      if (!payment) {
        throw createAppError('RESOURCE_NOT_FOUND', 'Oluşturulan ödeme bulunamadı.', 404);
      }

      return { payment };
    },
  };
}
