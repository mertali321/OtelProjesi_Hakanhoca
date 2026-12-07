import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createExtraServiceRoutes(extraServiceController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const allowStaff = requireRole('Yonetici', 'Resepsiyon');
  const allowManager = requireRole('Yonetici');

  router.get('/', authenticate, allowStaff, extraServiceController.list);
  router.post('/', authenticate, allowManager, extraServiceController.create);
  router.patch('/:id', authenticate, allowManager, extraServiceController.update);
  router.delete('/:id', authenticate, allowManager, extraServiceController.remove);

  return router;
}
