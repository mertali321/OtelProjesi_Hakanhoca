import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createRoomRoutes(roomController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');
  const managerOnly = requireRole('Yonetici');

  router.get('/', authenticate, staffRoles, roomController.list);
  router.get('/:id', authenticate, staffRoles, roomController.getById);
  router.post('/', authenticate, managerOnly, roomController.create);
  router.patch('/:id', authenticate, managerOnly, roomController.update);
  router.patch('/:id/status', authenticate, staffRoles, roomController.updateStatus);
  router.delete('/:id', authenticate, managerOnly, roomController.remove);

  return router;
}
