import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createCustomerAuthRepository } from '../repositories/customerAuthRepository.js';
import { createCustomerAuthService } from '../services/customerAuthService.js';
import { createCustomerAuthController } from '../controllers/customerAuthController.js';
import { createAuthenticate, noStore } from '../middlewares/auth.js';
import { createAppError } from '../utils/errors.js';

export function createCustomerAuthenticate({ pool, jwtSecret, service: existingService }) {
  const service = existingService ?? createCustomerAuthService({
    model: createCustomerAuthRepository(pool),
    jwtSecret,
  });
  return createAuthenticate(service, {
    property: 'customer',
    cacheControlNoStore: true,
    createMissingError: () => createAppError('UNAUTHORIZED', 'Geçerli bir müşteri oturumu gereklidir.', 401),
  });
}

export function createCustomerAuthRouter({ pool, jwtSecret }) {
  const router = Router();
  const service = createCustomerAuthService({ model: createCustomerAuthRepository(pool), jwtSecret });
  const controller = createCustomerAuthController(service);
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
  router.post('/register', authLimiter, controller.register);
  router.post('/login', authLimiter, controller.login);
  router.get('/me', createCustomerAuthenticate({ pool, jwtSecret, service }), controller.me);

  return router;
}
