/**
 * Müşteri (Misafir) kayıt, giriş ve oturum bilgisi HTTP Controller katmanı.
 */
export function createCustomerAuthController(customerAuthService) {
  return {
    async register(request, response) {
      response.status(201).json(await customerAuthService.register(request.body));
    },

    async login(request, response) {
      response.status(200).json(await customerAuthService.login(request.body));
    },

    me(request, response) {
      response.status(200).json({ user: request.customer });
    },
  };
}
