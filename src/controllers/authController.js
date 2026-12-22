import { createAppError } from '../utils/errors.js';
import { isPlainObject } from '../utils/validators.js';

function validateCredentials(body) {
  const keys = isPlainObject(body) ? Object.keys(body) : [];
  const valid = keys.length === 2 && keys.includes('username') && keys.includes('password')
    && typeof body.username === 'string' && body.username.trim().length > 0
    && body.username.length <= 50 && typeof body.password === 'string'
    && body.password.length > 0 && body.password.length <= 1024;

  if (!valid) {
    throw createAppError('INVALID_INPUT', 'Geçerli username ve password alanlarını gönderin.', 400);
  }

  return { username: body.username.trim(), password: body.password };
}

export function createAuthController(authService, logger) {
  return {
    async login(request, response) {
      const { username, password } = validateCredentials(request.body);
      const result = await authService.login(username, password);
      logger?.info('AUTH', 'Personel girişi başarılı', { username, role: result.user?.role });
      response.status(200).json(result);
    },

    currentUser(request, response) {
      response.status(200).json({ user: request.user });
    },
  };
}
