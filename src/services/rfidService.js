export const RFID_CARD_TYPES = Object.freeze(['OdaKarti', 'Master']);
export const RFID_UID_PATTERN = /^[0-9A-F]{2}(:[0-9A-F]{2}){3,6}$/;
export const DEFAULT_RFID_BRIDGE_KEY = 'rfid-local-demo-key';

export function normalizeRfidUid(rawUid) {
  return String(rawUid ?? '').trim().toUpperCase();
}

export function createRfidService(rfidModel) {
  return {
    async scanCard({ uid, targetRoomId = null, userId = null }) {
      return rfidModel.scanCard({ uid, targetRoomId, userId });
    },

    async getOverview() {
      return rfidModel.getOverview();
    },

    async createCard(payload) {
      return rfidModel.createCard(payload);
    },

    async updateCard(cardId, payload) {
      return rfidModel.updateCard(cardId, payload);
    },

    async deleteCard(cardId) {
      return rfidModel.deleteCard(cardId);
    },

    async setEnrollmentMode(payload) {
      return rfidModel.setEnrollmentMode(payload);
    },
  };
}
