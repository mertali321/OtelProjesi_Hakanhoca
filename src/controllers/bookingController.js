/**
 * Online müşteri rezervasyonu (vitrin, müsaitlik, 5 dk kademeli tutma ve onay) HTTP Controller katmanı.
 */
export function createBookingController(bookingService) {
  return {
    async listRoomTypes(request, response) {
      response.json(await bookingService.roomTypes(request.query));
    },

    async checkAvailability(request, response) {
      response.json(await bookingService.availability(request.query));
    },

    async listServices(_request, response) {
      response.json(await bookingService.services());
    },

    async createHold(request, response) {
      response.status(201).json(await bookingService.createHold(request.customer, request.body));
    },

    async getCurrentHold(request, response) {
      response.json(await bookingService.currentHold(request.customer));
    },

    async heartbeat(request, response) {
      response.json(await bookingService.heartbeat(request.customer, request.params.id));
    },

    async releaseHold(request, response) {
      await bookingService.releaseHold(request.customer, request.params.id);
      response.status(204).end();
    },

    async confirmHold(request, response) {
      response.json(await bookingService.submitRequest(request.customer, request.params.id));
    },

    async listReservations(request, response) {
      response.json(await bookingService.reservations(request.customer));
    },

    async cancelReservation(request, response) {
      response.json(await bookingService.cancelReservation(request.customer, request.params.id));
    },
  };
}
