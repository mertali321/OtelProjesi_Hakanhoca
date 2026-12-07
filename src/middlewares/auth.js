function unauthorized() {
  const error = new Error('Authentication required');
  error.code = 'UNAUTHORIZED';
  return error;
}

export function noStore(request, response, next) {
  response.set('Cache-Control', 'no-store');
  next();
}

export function createAuthenticate(authService, {
  property = 'user',
  createMissingError = unauthorized,
  cacheControlNoStore = false,
} = {}) {
  return async function authenticate(request, response, next) {
    if (cacheControlNoStore) {
      response.set('Cache-Control', 'no-store');
    }
    const match = /^Bearer ([^\s]+)$/i.exec(request.get('Authorization') || '');

    if (!match) {
      response.set('WWW-Authenticate', 'Bearer');
      next(createMissingError());
      return;
    }

    try {
      request[property] = await authService.authenticate(match[1]);
      next();
    } catch (error) {
      if (error.code === 'UNAUTHORIZED') {
        response.set('WWW-Authenticate', 'Bearer');
      }
      next(error);
    }
  };
}

export function requireRole(...roles) {
  return function authorize(request, response, next) {
    if (!request.user) {
      response.set('WWW-Authenticate', 'Bearer');
      next(unauthorized());
      return;
    }

    if (!roles.includes(request.user.role)) {
      const error = new Error('Role is not allowed');
      error.code = 'FORBIDDEN';
      next(error);
      return;
    }

    next();
  };
}
