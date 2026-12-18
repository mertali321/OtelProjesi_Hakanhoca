import crypto from 'node:crypto';
import { Router } from 'express';
import { createAuthenticate, requireRole } from '../middlewares/auth.js';
import { DEFAULT_RFID_BRIDGE_KEY } from '../services/rfidService.js';

function isValidBridgeKey(providedKey) {
  if (typeof providedKey !== 'string' || providedKey.length === 0) {
    return false;
  }
  const expectedKey = process.env.RFID_BRIDGE_KEY || DEFAULT_RFID_BRIDGE_KEY;
  const providedBuf = Buffer.from(providedKey, 'utf8');
  const expectedBuf = Buffer.from(expectedKey, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function createScanAuth(authService) {
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');

  return function scanAuth(request, response, next) {
    const apiKey = request.get('X-RFID-API-Key');
    if (apiKey !== undefined) {
      if (isValidBridgeKey(apiKey)) {
        request.rfidBridgeAuth = true;
        next();
        return;
      }
      const error = new Error('Invalid RFID bridge API key');
      error.code = 'UNAUTHORIZED';
      next(error);
      return;
    }

    authenticate(request, response, (authError) => {
      if (authError) {
        next(authError);
        return;
      }
      staffRoles(request, response, next);
    });
  };
}

export function createRfidRoutes(rfidController, authService) {
  const router = Router();
  const authenticate = createAuthenticate(authService);
  const staffRoles = requireRole('Yonetici', 'Resepsiyon');
  const managerOnly = requireRole('Yonetici');
  const scanAuth = createScanAuth(authService);

  router.post('/scan', scanAuth, rfidController.scan);
  router.get('/overview', authenticate, staffRoles, rfidController.getOverview);
  router.post('/cards', authenticate, staffRoles, rfidController.createCard);
  router.patch('/cards/:id', authenticate, staffRoles, rfidController.updateCard);
  router.delete('/cards/:id', authenticate, managerOnly, rfidController.deleteCard);
  router.post('/enrollment-mode', authenticate, staffRoles, rfidController.setEnrollmentMode);

  return router;
}
