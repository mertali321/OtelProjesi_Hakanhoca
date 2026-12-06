import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createCustomerAuthModel } from '../models/customerAuthModel.js';
import { createCustomerAuthService } from '../services/customerAuthService.js';
import { noStore } from '../middlewares/auth.js';
import { createAppError } from '../utils/errors.js';

export function createCustomerAuthenticate({ pool, jwtSecret }) {
  const service = createCustomerAuthService({ model: createCustomerAuthModel(pool), jwtSecret });
  return async function authenticateCustomer(request, response, next) {
    response.set('Cache-Control', 'no-store');
    const match = /^Bearer ([^\s]+)$/i.exec(request.get('Authorization') || '');
    if (!match) {
      response.set('WWW-Authenticate', 'Bearer');
      next(createAppError('UNAUTHORIZED', 'Geçerli bir müşteri oturumu gereklidir.', 401));
      return;
    }
    try {
      request.customer = await service.authenticate(match[1]);
      next();
    } catch (error) {
      if (error.code === 'UNAUTHORIZED') {
        response.set('WWW-Authenticate', 'Bearer');
      }
      next(error);
    }
  };
}

export function createCustomerAuthRouter({ pool, jwtSecret }) {
  const router = Router();
  const service = createCustomerAuthService({ model: createCustomerAuthModel(pool), jwtSecret });
  // Kayıt ve giriş, IP başına aynı 15 dakikalık bütçeyi kullanır.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(request, response, next) {
      next(createAppError('TOO_MANY_REQUESTS', 'Çok fazla kimlik doğrulama isteği yapıldı.', 429));
    },
  });

  router.use(noStore);
  router.post('/register', authLimiter, async (request, response) => {
    response.status(201).json(await service.register(request.body));
  });
  router.post('/login', authLimiter, async (request, response) => {
    response.status(200).json(await service.login(request.body));
  });
  router.get('/me', createCustomerAuthenticate({ pool, jwtSecret }), (request, response) => {
    response.status(200).json({ user: request.customer });
  });

  return router;
}
