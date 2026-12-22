import { createNullLogger } from '../utils/logger.js';

const authErrors = {
  INVALID_CREDENTIALS: { status: 401, message: 'Kullanıcı adı veya parola hatalı.' },
  UNAUTHORIZED: { status: 401, message: 'Geçerli bir erişim belirteci gereklidir.' },
  FORBIDDEN: { status: 403, message: 'Bu işlem için yetkiniz bulunmuyor.' },
  INVALID_INPUT: { status: 400, message: 'Geçerli username ve password alanlarını gönderin.' },
  TOO_MANY_REQUESTS: { status: 429, message: 'Çok fazla giriş denemesi yapıldı. Daha sonra tekrar deneyin.' },
};

function getCleanPath(request) {
  return (request.originalUrl || request.url || '/').split('?')[0];
}

export function notFound(request, response) {
  response.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'İstenen adres bulunamadı.',
    },
  });
}

// Express, dört parametreli fonksiyonu hata middleware'i olarak tanır.
export function createErrorHandler(logger = createNullLogger()) {
  return function errorHandler(error, request, response, next) {
    if (response.headersSent) {
      next(error);
      return;
    }

    const cleanPath = getCleanPath(request);

    if (Object.hasOwn(authErrors, error.code)) {
      const { status, message } = authErrors[error.code];
      logger.error('API', `${request.method} ${cleanPath} ${status}`, { code: error.code, message });
      response.status(status).json({ error: { code: error.code, message } });
      return;
    }

    if (error.expose && Number.isInteger(error.status) && typeof error.code === 'string') {
      logger.error('API', `${request.method} ${cleanPath} ${error.status}`, {
        code: error.code,
        message: error.message,
      });
      response.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
      return;
    }

    if (error.code === 'DB_UNAVAILABLE' && error.status === 503) {
      const message = 'Veritabanı bağlantısı veya şema doğrulaması başarısız.';
      logger.error('API', `${request.method} ${cleanPath} 503`, { code: 'DB_UNAVAILABLE', message });
      response.status(503).json({
        error: {
          code: 'DB_UNAVAILABLE',
          message,
        },
      });
      return;
    }

    if (error.type === 'entity.parse.failed') {
      const message = 'İstek gövdesi geçerli bir JSON olmalıdır.';
      logger.error('API', `${request.method} ${cleanPath} 400`, { code: 'INVALID_JSON', message });
      response.status(400).json({
        error: { code: 'INVALID_JSON', message },
      });
      return;
    }

    if (error.type === 'entity.too.large') {
      const message = 'İstek gövdesi izin verilen boyutu aşıyor.';
      logger.error('API', `${request.method} ${cleanPath} 413`, { code: 'PAYLOAD_TOO_LARGE', message });
      response.status(413).json({
        error: { code: 'PAYLOAD_TOO_LARGE', message },
      });
      return;
    }

    // SQL, bağlantı bilgileri ve hata yığını API yanıtına veya loglara ham olarak eklenmez.
    const message = 'Beklenmeyen bir sunucu hatası oluştu.';
    logger.error('API', `${request.method} ${cleanPath} 500`, {
      code: 'INTERNAL_ERROR',
      message,
      errorName: error?.name || 'Error',
    });
    response.status(500).json({
      error: { code: 'INTERNAL_ERROR', message },
    });
  };
}

export const errorHandler = createErrorHandler();
