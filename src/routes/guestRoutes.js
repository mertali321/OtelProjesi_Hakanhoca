import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createGuestRoutes(guestController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');
  const managerOnly = requireRole('Yonetici');

  router.get('/', authenticate, staffRoles, guestController.list);
  router.get('/:id', authenticate, staffRoles, guestController.getById);
  router.post('/', authenticate, staffRoles, guestController.create);
  router.patch('/:id', authenticate, staffRoles, guestController.update);
  router.delete('/:id', authenticate, managerOnly, guestController.remove);

  return router;
}
