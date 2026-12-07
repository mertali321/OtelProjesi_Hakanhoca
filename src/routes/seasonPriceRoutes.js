import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createSeasonPriceRoutes(seasonPriceController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const allowStaff = requireRole('Yonetici', 'Resepsiyon');
  const allowManager = requireRole('Yonetici');

  router.get('/', authenticate, allowStaff, seasonPriceController.list);
  router.post('/', authenticate, allowManager, seasonPriceController.create);
  router.patch('/:id', authenticate, allowManager, seasonPriceController.update);
  router.delete('/:id', authenticate, allowManager, seasonPriceController.remove);

  return router;
}
