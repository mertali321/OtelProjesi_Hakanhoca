import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';

export function createReportRoutes(reportController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');
  const managerOnly = requireRole('Yonetici');

  router.get('/daily-movements', authenticate, staffRoles, reportController.dailyMovements);
  router.get('/today-arrivals', authenticate, staffRoles, reportController.todayArrivals);
  router.get('/room-status', authenticate, staffRoles, reportController.roomStatus);
  router.get('/active-holds', authenticate, staffRoles, reportController.activeHolds);
  router.get('/monthly', authenticate, managerOnly, reportController.monthly);
  router.get('/audit-logs', authenticate, managerOnly, reportController.auditLogs);

  return router;
}
