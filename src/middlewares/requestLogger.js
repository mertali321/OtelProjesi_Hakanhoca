const STATIC_ASSET_PATTERN = /\.(css|js|png|jpe?g|webp|svg|ico|woff2?|map)$/i;

export function createRequestLogger(logger) {
  return function requestLogger(request, response, next) {
    const cleanPath = (request.originalUrl || request.url || '/').split('?')[0];
    if (STATIC_ASSET_PATTERN.test(cleanPath)) {
      next();
      return;
    }

    const startedAt = process.hrtime.bigint();
    response.on('finish', () => {
      const durationMs = Math.round(Number(process.hrtime.bigint() - startedAt) / 1e6);
      const actor = request.user
        ? { userId: request.user.id, role: request.user.role }
        : request.customer
          ? { customerId: request.customer.id, role: 'Misafir' }
          : {};
      const statusCode = response.statusCode;
      const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';

      logger[level]('HTTP', `${request.method} ${cleanPath} ${statusCode} ${durationMs}ms`, {
        ip: request.ip,
        ...actor,
      });
    });

    next();
  };
}
