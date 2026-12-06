import { pbkdf2, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(pbkdf2);
const defaultIterations = 600000;
const maximumIterations = 1000000;
const dummySalt = 'OtelAuthenticationDummySalt';
const dummyDigest = Buffer.alloc(32);

export async function verifyPassword(password, storedHash) {
  const validPassword = typeof password === 'string' && password.length > 0 && password.length <= 1024;
  const match = typeof storedHash === 'string'
    ? /^pbkdf2:sha256:([1-9]\d{0,6})\$([^$\r\n]{1,128})\$([a-fA-F0-9]{64})$/.exec(storedHash)
    : null;
  const iterations = match ? Number(match[1]) : 0;
  const validHash = match !== null && iterations <= maximumIterations;

  // Eksik hesapta da aynı pahalı işlem yapılır. Hash içindeki aşırı iterasyon sayısı çalıştırılmaz.
  const digest = await deriveKey(
    validPassword ? password : '',
    validHash ? match[2] : dummySalt,
    validHash ? iterations : defaultIterations,
    32,
    'sha256',
  );
  const expectedDigest = validHash ? Buffer.from(match[3], 'hex') : dummyDigest;
  const matches = timingSafeEqual(digest, expectedDigest);
  return validPassword && validHash && matches;
}
