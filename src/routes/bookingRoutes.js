import { Router } from 'express';
import { createCustomerAuthenticate } from './customerAuthRoutes.js';
import { createBookingModel } from '../models/bookingModel.js';
import { createBookingService } from '../services/bookingService.js';

export function createBookingRouter({ pool, jwtSecret }) {
  const router = Router();
  const service = createBookingService(createBookingModel(pool));
  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/availability', async (request, response) => response.json(await service.availability(request.query)));
  router.get('/services', async (request, response) => response.json(await service.services()));
  router.use(createCustomerAuthenticate({ pool, jwtSecret }));
  router.post('/holds', async (request, response) => response.status(201).json(await service.createHold(request.customer, request.body)));
  router.get('/holds/current', async (request, response) => response.json(await service.currentHold(request.customer)));
  router.delete('/holds/:id', async (request, response) => {
    await service.releaseHold(request.customer, request.params.id);
    response.status(204).end();
  });
  router.post('/holds/:id/confirm', async (request, response) => {
    const result = await service.submitRequest(request.customer, request.params.id);
    response.json(result);
  });
  router.get('/reservations', async (request, response) => response.json(await service.reservations(request.customer)));
  return router;
}
