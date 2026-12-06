import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createStayRoutes(stayController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');

  router.get('/extra-services', authenticate, staffRoles, stayController.listExtraServices);
  router.get('/', authenticate, staffRoles, stayController.listStays);
  router.post('/check-in', authenticate, staffRoles, stayController.checkIn);
  router.get('/:id', authenticate, staffRoles, stayController.getStayById);
  router.post('/:id/services', authenticate, staffRoles, stayController.addStayService);
  router.post('/:id/check-out', authenticate, staffRoles, stayController.checkOut);

  return router;
}

export function createPaymentRoutes(stayController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');

  router.get('/', authenticate, staffRoles, stayController.listPayments);
  router.post('/', authenticate, staffRoles, stayController.createPayment);

  return router;
}
