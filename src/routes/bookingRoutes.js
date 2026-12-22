import { Router } from 'express';
import { noStore } from '../middlewares/auth.js';
import { createCustomerAuthenticate } from './customerAuthRoutes.js';
import { createBookingRepository } from '../repositories/bookingRepository.js';
import { createBookingService } from '../services/bookingService.js';
import { createBookingController } from '../controllers/bookingController.js';

export function createBookingRouter({ pool, jwtSecret }) {
  const router = Router();
  const service = createBookingService(createBookingRepository(pool));
  const controller = createBookingController(service);

  router.use(noStore);
  router.get('/room-types', controller.listRoomTypes);
  router.get('/availability', controller.checkAvailability);
  router.get('/services', controller.listServices);
  router.use(createCustomerAuthenticate({ pool, jwtSecret }));
  router.post('/holds', controller.createHold);
  router.get('/holds/current', controller.getCurrentHold);
  router.post('/holds/:id/heartbeat', controller.heartbeat);
  router.delete('/holds/:id', controller.releaseHold);
  router.post('/holds/:id/confirm', controller.confirmHold);
  router.get('/reservations', controller.listReservations);
  router.post('/reservations/:id/cancel', controller.cancelReservation);
  return router;
}
