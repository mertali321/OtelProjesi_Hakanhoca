import { verifyPassword } from '../utils/password.js';
import { createAccessToken, verifyAccessToken, TOKEN_TTL_SECONDS } from '../utils/token.js';
import { createAppError } from '../utils/errors.js';

function isAllowedStaff(user) {
  return user !== null
    && (user.accountActive === 1 || user.accountActive === true)
    && (user.staffActive === 1 || user.staffActive === true)
    && ['Yonetici', 'Resepsiyon'].includes(user.role);
}

function publicUser(user) {
  return { id: user.id, username: user.username, role: user.role };
}

export function createAuthService({ model, jwtSecret }) {
  return {
    async login(username, password) {
      const user = await model.findByUsername(username);
      const allowed = isAllowedStaff(user);
      const passwordMatches = await verifyPassword(password, allowed ? user.passwordHash : null);

      if (!allowed || !passwordMatches) {
        throw createAppError('INVALID_CREDENTIALS', 'Kullanıcı adı veya parola hatalı.', 401);
      }

      return {
        token: createAccessToken(user.id, jwtSecret),
        tokenType: 'Bearer',
        expiresIn: TOKEN_TTL_SECONDS,
        user: publicUser(user),
      };
    },

    async authenticate(token) {
      let userId;
      try {
        userId = verifyAccessToken(token, jwtSecret);
      } catch {
        throw createAppError('UNAUTHORIZED', 'Geçerli bir oturum gereklidir.', 401);
      }

      // Rol veya aktiflik değişiklikleri token süresi dolmadan da geçerli olur.
      const user = await model.findById(userId);
      if (!isAllowedStaff(user)) {
        throw createAppError('UNAUTHORIZED', 'Geçerli bir oturum gereklidir.', 401);
      }

      return publicUser(user);
    },
  };
}
