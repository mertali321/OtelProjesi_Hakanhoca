const authErrors = {
  INVALID_CREDENTIALS: { status: 401, message: 'Kullanıcı adı veya parola hatalı.' },
  UNAUTHORIZED: { status: 401, message: 'Geçerli bir erişim belirteci gereklidir.' },
  FORBIDDEN: { status: 403, message: 'Bu işlem için yetkiniz bulunmuyor.' },
  INVALID_INPUT: { status: 400, message: 'Geçerli username ve password alanlarını gönderin.' },
  TOO_MANY_REQUESTS: { status: 429, message: 'Çok fazla giriş denemesi yapıldı. Daha sonra tekrar deneyin.' },
};

export function notFound(request, response) {
  response.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'İstenen adres bulunamadı.',
    },
  });
}

// Express, dört parametreli fonksiyonu hata middleware'i olarak tanır.
export function errorHandler(error, request, response, next) {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (Object.hasOwn(authErrors, error.code)) {
    const { status, message } = authErrors[error.code];
    response.status(status).json({ error: { code: error.code, message } });
    return;
  }

  if (error.expose && Number.isInteger(error.status) && typeof error.code === 'string') {
    response.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
    return;
  }

  if (error.code === 'DB_UNAVAILABLE' && error.status === 503) {
    response.status(503).json({
      error: {
        code: 'DB_UNAVAILABLE',
        message: 'Veritabanı bağlantısı veya şema doğrulaması başarısız.',
      },
    });
    return;
  }

  if (error.type === 'entity.parse.failed') {
    response.status(400).json({
      error: { code: 'INVALID_JSON', message: 'İstek gövdesi geçerli bir JSON olmalıdır.' },
    });
    return;
  }

  if (error.type === 'entity.too.large') {
    response.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'İstek gövdesi izin verilen boyutu aşıyor.' },
    });
    return;
  }

  // SQL, bağlantı bilgileri ve hata yığını API yanıtına eklenmez.
  response.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Beklenmeyen bir sunucu hatası oluştu.' },
  });
}
