import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createReservationRoutes(reservationController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');

  router.get('/availability', authenticate, staffRoles, reservationController.checkAvailability);
  router.get('/', authenticate, staffRoles, reservationController.list);
  router.get('/:id', authenticate, staffRoles, reservationController.getById);
  router.post('/', authenticate, staffRoles, reservationController.create);
  router.patch('/:id', authenticate, staffRoles, reservationController.update);
  router.post('/:id/cancel', authenticate, staffRoles, reservationController.cancel);
  router.post('/:id/approve', authenticate, staffRoles, reservationController.approve);

  return router;
}
