import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createCustomerAuthModel } from '../models/customerAuthModel.js';
import { createCustomerAuthService } from '../services/customerAuthService.js';
import { createAuthenticate, noStore } from '../middlewares/auth.js';
import { createAppError } from '../utils/errors.js';

export function createCustomerAuthenticate({ pool, jwtSecret, service: existingService }) {
  const service = existingService ?? createCustomerAuthService({ model: createCustomerAuthModel(pool), jwtSecret });
  return createAuthenticate(service, {
    property: 'customer',
    cacheControlNoStore: true,
    createMissingError: () => createAppError('UNAUTHORIZED', 'Geçerli bir müşteri oturumu gereklidir.', 401),
  });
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
  router.get('/me', createCustomerAuthenticate({ pool, jwtSecret, service }), (request, response) => {
    response.status(200).json({ user: request.customer });
  });

  return router;
}
