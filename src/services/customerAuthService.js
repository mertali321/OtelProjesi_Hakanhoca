import { pbkdf2, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { verifyPassword } from '../utils/password.js';
import { createAppError } from '../utils/errors.js';

const deriveKey = promisify(pbkdf2);
const passwordIterations = 600000;
const tokenTtlSeconds = 900;
const tokenIssuer = 'otel-yonetim-sistemi';
export const CUSTOMER_TOKEN_AUDIENCE = 'otel-customer-api';

function validateObject(body, fields) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).length !== fields.length
      || !fields.every((field) => Object.hasOwn(body, field))) {
    throw createAppError('VALIDATION_ERROR', `Yalnızca ${fields.join(', ')} alanlarını gönderin.`, 400);
  }
}

function requiredText(value, name, minimum, maximum) {
  if (typeof value !== 'string' || value.trim().length < minimum || value.trim().length > maximum) {
    throw createAppError('VALIDATION_ERROR', `${name} ${minimum} ile ${maximum} karakter arasında olmalıdır.`, 400);
  }
  return value.trim();
}

function validateUsername(value) {
  const username = requiredText(value, 'username', 3, 50);
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
    throw createAppError('VALIDATION_ERROR', 'username yalnızca harf, rakam, nokta, alt çizgi ve tire içerebilir.', 400);
  }
  return username;
}

function validatePassword(value, minimum, maximum) {
  if (typeof value !== 'string' || value.length < minimum || value.length > maximum) {
    throw createAppError('VALIDATION_ERROR', `password ${minimum} ile ${maximum} karakter arasında olmalıdır.`, 400);
  }
  return value;
}

function isActiveCustomer(user) {
  return user !== null && user.role === 'Misafir'
    && (user.accountActive === 1 || user.accountActive === true)
    && Number.isSafeInteger(Number(user.id)) && Number(user.id) > 0
    && Number.isSafeInteger(Number(user.guestId)) && Number(user.guestId) > 0;
}

function publicCustomer(user) {
  return { id: Number(user.id), guestId: Number(user.guestId), username: user.username, role: 'Misafir' };
}

function sessionResponse(user, jwtSecret) {
  const token = jwt.sign({}, jwtSecret, {
    algorithm: 'HS256',
    subject: String(user.id),
    issuer: tokenIssuer,
    audience: CUSTOMER_TOKEN_AUDIENCE,
    expiresIn: tokenTtlSeconds,
  });
  return { token, tokenType: 'Bearer', expiresIn: tokenTtlSeconds, user: publicCustomer(user) };
}

function verifyCustomerToken(token, jwtSecret) {
  if (typeof token !== 'string' || token.length > 4096) {
    throw new Error('Invalid customer token');
  }
  const payload = jwt.verify(token, jwtSecret, {
    algorithms: ['HS256'], issuer: tokenIssuer, audience: CUSTOMER_TOKEN_AUDIENCE, maxAge: tokenTtlSeconds,
  });
  if (typeof payload !== 'object' || payload === null
      || typeof payload.sub !== 'string' || !/^[1-9]\d*$/.test(payload.sub)
      || !Number.isSafeInteger(Number(payload.sub))
      || !Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp)
      || payload.exp <= payload.iat || payload.exp - payload.iat > tokenTtlSeconds) {
    throw new Error('Invalid customer token claims');
  }
  return Number(payload.sub);
}

export function createCustomerAuthService({ model, jwtSecret }) {
  return {
    async register(body) {
      validateObject(body, ['username', 'password', 'firstName', 'lastName', 'phone', 'email']);
      const username = validateUsername(body.username);
      const password = validatePassword(body.password, 8, 128);
      const firstName = requiredText(body.firstName, 'firstName', 1, 50);
      const lastName = requiredText(body.lastName, 'lastName', 1, 50);
      const phone = requiredText(body.phone, 'phone', 5, 20);
      const email = requiredText(body.email, 'email', 3, 100);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw createAppError('VALIDATION_ERROR', 'Geçerli bir email adresi gönderin.', 400);
      }

      // Her hesap için rastgele tuz üretilir, pahalı türetme Node.js işçi havuzunda çalışır.
      const salt = randomBytes(24).toString('hex');
      const digest = await deriveKey(password, salt, passwordIterations, 32, 'sha256');
      const passwordHash = `pbkdf2:sha256:${passwordIterations}$${salt}$${digest.toString('hex')}`;
      let user;
      try {
        user = await model.register({ username, passwordHash, firstName, lastName, phone, email });
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY' || error.errno === 1062) {
          throw createAppError('CONFLICT', 'Bu kullanıcı adı kullanılıyor.', 409);
        }
        throw error;
      }
      return sessionResponse(user, jwtSecret);
    },

    async login(body) {
      validateObject(body, ['username', 'password']);
      const username = validateUsername(body.username);
      const password = validatePassword(body.password, 1, 1024);
      const user = await model.findByUsername(username);
      const allowed = isActiveCustomer(user);
      const matches = await verifyPassword(password, allowed ? user.passwordHash : null);
      if (!allowed || !matches) {
        throw createAppError('INVALID_CREDENTIALS', 'Kullanıcı adı veya parola hatalı.', 401);
      }
      return sessionResponse(user, jwtSecret);
    },

    async authenticate(token) {
      let id;
      try {
        id = verifyCustomerToken(token, jwtSecret);
      } catch {
        throw createAppError('UNAUTHORIZED', 'Geçerli bir müşteri oturumu gereklidir.', 401);
      }
      const user = await model.findById(id);
      if (!isActiveCustomer(user)) {
        throw createAppError('UNAUTHORIZED', 'Geçerli bir müşteri oturumu gereklidir.', 401);
      }
      return publicCustomer(user);
    },
  };
}
