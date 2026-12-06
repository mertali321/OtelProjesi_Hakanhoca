import jwt from 'jsonwebtoken';

export const TOKEN_TTL_SECONDS = 900;
export const TOKEN_ISSUER = 'otel-yonetim-sistemi';
export const TOKEN_AUDIENCE = 'otel-management-api';

export function createAccessToken(userId, jwtSecret) {
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Token için geçerli bir kullanıcı kimliği gereklidir.');
  }

  return jwt.sign({}, jwtSecret, {
    algorithm: 'HS256',
    subject: String(userId),
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
    expiresIn: TOKEN_TTL_SECONDS,
  });
}

export function verifyAccessToken(token, jwtSecret) {
  if (typeof token !== 'string' || token.length > 4096) {
    throw new Error('Geçersiz erişim tokenı.');
  }

  const payload = jwt.verify(token, jwtSecret, {
    algorithms: ['HS256'],
    issuer: TOKEN_ISSUER,
    audience: TOKEN_AUDIENCE,
    maxAge: TOKEN_TTL_SECONDS,
  });

  // İmza doğrulaması yanında uygulamanın beklediği zorunlu alanlar denetlenir.
  if (typeof payload !== 'object' || payload === null
      || !Number.isSafeInteger(payload.exp) || !Number.isSafeInteger(payload.iat)
      || payload.exp <= payload.iat || payload.exp - payload.iat > TOKEN_TTL_SECONDS
      || typeof payload.sub !== 'string' || !/^[1-9]\d*$/.test(payload.sub)) {
    throw new Error('Geçersiz erişim tokenı alanları.');
  }

  const userId = Number(payload.sub);
  if (!Number.isSafeInteger(userId)) {
    throw new Error('Geçersiz erişim tokenı kimliği.');
  }

  return userId;
}
