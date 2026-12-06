function validateCredentials(body) {
  const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : [];
  const valid = keys.length === 2 && keys.includes('username') && keys.includes('password')
    && typeof body.username === 'string' && body.username.trim().length > 0
    && body.username.length <= 50 && typeof body.password === 'string'
    && body.password.length > 0 && body.password.length <= 1024;

  if (!valid) {
    const error = new Error('Invalid login input');
    error.code = 'INVALID_INPUT';
    throw error;
  }

  return { username: body.username.trim(), password: body.password };
}

export function createAuthController(authService) {
  return {
    async login(request, response) {
      const { username, password } = validateCredentials(request.body);
      const result = await authService.login(username, password);
      response.status(200).json(result);
    },

    currentUser(request, response) {
      response.status(200).json({ user: request.user });
    },
  };
}
