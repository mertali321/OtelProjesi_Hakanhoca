// Yerel Docker MySQL demo ortamında 'yonetici' ve 'resepsiyon' parolalarını günceller.
// Kullanım: npm run demo:staff-password -- <YeniParola> [composeProjectName]
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';

// Parolayı önce CLI argümanından, yoksa ortam değişkeninden al (varsayılan parola YOKTUR).
const password = process.argv[2] ?? process.env.DEMO_STAFF_PASSWORD;
const project = process.argv[3] || 'otel-booking-mxa7v8yg';

if (!password || password.length < 8) {
  console.error('Hata: En az 8 karakterli bir parola verin.');
  console.error('Örnek: npm run demo:staff-password -- <YeniParola> [composeProjectName]');
  process.exit(1);
}

// src/utils/password.js ile birebir uyumlu PBKDF2-SHA256 hash üret (600.000 tur, 32 bayt).
const salt = randomBytes(16).toString('hex');
const digest = pbkdf2Sync(password, salt, 600000, 32, 'sha256').toString('hex');
const hash = `pbkdf2:sha256:600000$${salt}$${digest}`;

// Tek tırnaklı heredoc (<<'SQL') sayesinde hash içindeki '$' karakterleri kabukta genişlemez.
const shellScript = `
set -e
MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot "$MYSQL_DATABASE" <<'SQL'
UPDATE Kullanici SET sifre_hash = '${hash}' WHERE kullanici_adi IN ('yonetici', 'resepsiyon');
SQL
`;

// WSL içindeki Docker Compose 'db' konteynerinde SQL güncellemesini çalıştır.
const args = [
  '-d', 'Ubuntu', '-u', 'root', '--',
  'docker', 'compose', '-p', project, '-f', 'compose.yaml',
  'exec', '-T', 'db', 'sh',
];
const result = spawnSync('wsl', args, {
  input: shellScript,
  encoding: 'utf8',
  stdio: ['pipe', 'inherit', 'inherit'],
});

if (result.error || result.status !== 0) {
  console.error('Parola güncellenemedi:', result.error?.message ?? `çıkış kodu ${result.status}`);
  process.exit(result.status ?? 1);
}

console.log(`'yonetici' ve 'resepsiyon' parolaları '${project}' projesinde güncellendi.`);
