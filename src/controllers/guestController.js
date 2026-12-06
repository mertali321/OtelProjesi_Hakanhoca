export function createGuestController(guestService) {
  return {
    async list(request, response) {
      const items = await guestService.listGuests(request.query);
      response.status(200).json({ items });
    },

    async getById(request, response) {
      const guest = await guestService.getGuestById(request.params.id);
      response.status(200).json({ guest });
    },

    async create(request, response) {
      const guest = await guestService.createGuest(request.body);
      response.status(201).json({ guest });
    },

    async update(request, response) {
      const guest = await guestService.updateGuest(request.params.id, request.body);
      response.status(200).json({ guest });
    },

    async remove(request, response) {
      await guestService.deleteGuest(request.params.id);
      response.status(204).send();
    },
  };
}
