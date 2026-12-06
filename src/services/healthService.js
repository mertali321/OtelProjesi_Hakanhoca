export function createHealthService(healthModel) {
  return {
    async checkReadiness() {
      try {
        await healthModel.checkDatabase();
      } catch (cause) {
        const error = new Error('Veritabanı bağlantısı veya şema doğrulaması başarısız.', { cause });
        error.status = 503;
        error.code = 'DB_UNAVAILABLE';
        throw error;
      }
    },
  };
}
