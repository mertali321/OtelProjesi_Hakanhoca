import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createAuthRoutes(authController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  // Sayaç her uygulama sürecinde bellekte tutulur ve yeniden başlatmada sıfırlanır.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(request, response, next) {
      const error = new Error('Login rate limit exceeded');
      error.code = 'TOO_MANY_REQUESTS';
      next(error);
    },
  });

  router.post('/login', loginLimiter, authController.login);
  router.get('/me', authenticate, authController.currentUser);
  router.get('/admin', authenticate, requireRole('Yonetici'), authController.currentUser);

  return router;
}
