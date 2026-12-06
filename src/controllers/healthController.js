export function createHealthController(healthService) {
  return {
    live(request, response) {
      response.status(200).json({ status: 'ok' });
    },

    async ready(request, response) {
      await healthService.checkReadiness();
      response.status(200).json({ status: 'ready' });
    },
  };
}
