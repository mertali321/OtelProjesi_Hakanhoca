import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createRoomTypeRoutes(roomTypeController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const allowStaff = requireRole('Yonetici', 'Resepsiyon');
  const allowManager = requireRole('Yonetici');

  router.get('/', authenticate, allowStaff, roomTypeController.list);
  router.get('/:id/included-services', authenticate, allowStaff, roomTypeController.getIncludedServices);
  router.put('/:id/included-services', authenticate, allowManager, roomTypeController.replaceIncludedServices);
  router.get('/:id', authenticate, allowStaff, roomTypeController.getById);
  router.post('/', authenticate, allowManager, roomTypeController.create);
  router.patch('/:id', authenticate, allowManager, roomTypeController.update);
  router.delete('/:id', authenticate, allowManager, roomTypeController.remove);

  return router;
}
