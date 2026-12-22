import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { createHealthRepository } from './repositories/healthRepository.js';
import { createHealthService } from './services/healthService.js';
import { createHealthController } from './controllers/healthController.js';
import { createHealthRoutes } from './routes/healthRoutes.js';
import { createErrorHandler, notFound } from './middlewares/errorHandler.js';
import { createRequestLogger } from './middlewares/requestLogger.js';
import { createNullLogger } from './utils/logger.js';
import { createAuthRepository } from './repositories/authRepository.js';
import { createAuthService } from './services/authService.js';
import { createAuthController } from './controllers/authController.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createRoomTypeRepository } from './repositories/roomTypeRepository.js';
import { createIncludedServiceRepository } from './repositories/includedServiceRepository.js';
import { createRoomTypeService } from './services/roomTypeService.js';
import { createRoomTypeController } from './controllers/roomTypeController.js';
import { createRoomTypeRoutes } from './routes/roomTypeRoutes.js';
import { createExtraServiceRepository } from './repositories/extraServiceRepository.js';
import { createExtraServiceService } from './services/extraServiceService.js';
import { createExtraServiceController } from './controllers/extraServiceController.js';
import { createExtraServiceRoutes } from './routes/extraServiceRoutes.js';
import { createSeasonPriceRepository } from './repositories/seasonPriceRepository.js';
import { createSeasonPriceService } from './services/seasonPriceService.js';
import { createSeasonPriceController } from './controllers/seasonPriceController.js';
import { createSeasonPriceRoutes } from './routes/seasonPriceRoutes.js';
import { createRoomRepository } from './repositories/roomRepository.js';
import { createRoomService } from './services/roomService.js';
import { createRoomController } from './controllers/roomController.js';
import { createRoomRoutes } from './routes/roomRoutes.js';
import { createGuestRepository } from './repositories/guestRepository.js';
import { createGuestService } from './services/guestService.js';
import { createGuestController } from './controllers/guestController.js';
import { createGuestRoutes } from './routes/guestRoutes.js';
import { createReservationRepository } from './repositories/reservationRepository.js';
import { createReservationService } from './services/reservationService.js';
import { createReservationController } from './controllers/reservationController.js';
import { createReservationRoutes } from './routes/reservationRoutes.js';
import { createStayRepository } from './repositories/stayRepository.js';
import { createStayService } from './services/stayService.js';
import { createStayController } from './controllers/stayController.js';
import { createPaymentRoutes, createStayRoutes } from './routes/stayRoutes.js';
import { createReportRepository } from './repositories/reportRepository.js';
import { createReportService } from './services/reportService.js';
import { createReportController } from './controllers/reportController.js';
import { createReportRoutes } from './routes/reportRoutes.js';
import { createRfidRepository } from './repositories/rfidRepository.js';
import { createRfidService } from './services/rfidService.js';
import { createRfidController } from './controllers/rfidController.js';
import { createRfidRoutes } from './routes/rfidRoutes.js';
import { noStore } from './middlewares/auth.js';
import { createCustomerAuthRouter } from './routes/customerAuthRoutes.js';
import { createBookingRouter } from './routes/bookingRoutes.js';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(dirname, '../public');

export function createApp({ pool, auth, onlineBookingEnabled = false, logger = createNullLogger() }) {
  const app = express();
  const healthModel = createHealthRepository(pool, { onlineBookingEnabled });
  const healthService = createHealthService(healthModel);
  const healthController = createHealthController(healthService);

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(createRequestLogger(logger));
  app.use('/api/v1/auth', noStore);
  app.use('/api/v1/customer-auth', noStore);
  app.use('/api/v1/booking', noStore);
  app.use(express.json({ limit: '16kb' }));
  app.use('/panel', express.static(publicDir));
  if (onlineBookingEnabled) {
    app.use('/booking', express.static(path.join(publicDir, 'booking')));
  }

  app.get('/', (request, response) => {
    if (onlineBookingEnabled && /\btext\/html\b/i.test(request.get('accept') || '')) {
      response.redirect('/booking/');
      return;
    }
    response.status(200).json({
      name: 'Otel Yönetim Sistemi',
      status: 'ok',
      endpoints: {
        liveness: '/api/v1/health/live',
        readiness: '/api/v1/health/ready',
      },
    });
  });

  app.use('/api/v1/health', createHealthRoutes(healthController));
  if (auth) {
    const authModel = createAuthRepository(pool);
    const authService = createAuthService({ model: authModel, jwtSecret: auth.jwtSecret });
    const authController = createAuthController(authService, logger);
    app.use('/api/v1/auth', createAuthRoutes(authController, authService));
    if (onlineBookingEnabled) {
      const customerConfig = { pool, jwtSecret: auth.jwtSecret };
      app.use('/api/v1/customer-auth', createCustomerAuthRouter(customerConfig));
      app.use('/api/v1/booking', createBookingRouter(customerConfig));
    }

    const roomTypeModel = createRoomTypeRepository(pool);
    const includedServiceModel = createIncludedServiceRepository(pool);
    const roomTypeService = createRoomTypeService(roomTypeModel, includedServiceModel);
    const roomTypeController = createRoomTypeController(roomTypeService);
    app.use('/api/v1/room-types', createRoomTypeRoutes(roomTypeController, authService));

    const extraServiceModel = createExtraServiceRepository(pool);
    const extraServiceService = createExtraServiceService(extraServiceModel);
    const extraServiceController = createExtraServiceController(extraServiceService);
    app.use('/api/v1/extra-services', createExtraServiceRoutes(extraServiceController, authService));

    const seasonPriceModel = createSeasonPriceRepository(pool);
    const seasonPriceService = createSeasonPriceService(seasonPriceModel);
    const seasonPriceController = createSeasonPriceController(seasonPriceService);
    app.use('/api/v1/season-prices', createSeasonPriceRoutes(seasonPriceController, authService));

    const roomModel = createRoomRepository(pool);
    const roomService = createRoomService(roomModel);
    const roomController = createRoomController(roomService);
    app.use('/api/v1/rooms', createRoomRoutes(roomController, authService));

    const guestModel = createGuestRepository(pool);
    const guestService = createGuestService(guestModel);
    const guestController = createGuestController(guestService);
    app.use('/api/v1/guests', createGuestRoutes(guestController, authService));

    const reservationModel = createReservationRepository(pool, { onlineBookingEnabled });
    const reservationService = createReservationService(reservationModel);
    const reservationController = createReservationController(reservationService);
    app.use('/api/v1/reservations', createReservationRoutes(reservationController, authService));

    const stayModel = createStayRepository(pool, { onlineBookingEnabled });
    const stayService = createStayService(stayModel);
    const stayController = createStayController(stayService);
    app.use('/api/v1/stays', createStayRoutes(stayController, authService));
    app.use('/api/v1/payments', createPaymentRoutes(stayController, authService));

    const reportModel = createReportRepository(pool, { onlineBookingEnabled });
    const reportService = createReportService(reportModel);
    const reportController = createReportController(reportService);
    app.use('/api/v1/reports', createReportRoutes(reportController, authService));

    const rfidModel = createRfidRepository(pool);
    const rfidService = createRfidService(rfidModel);
    const rfidController = createRfidController(rfidService, logger);
    app.use('/api/v1/rfid', createRfidRoutes(rfidController, authService));
  }
  app.use(notFound);
  app.use(createErrorHandler(logger));

  return app;
}
