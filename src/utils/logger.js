import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';

const SENSITIVE_KEY_PATTERN = /pass|sifre|secret|token|authorization|api[-_]?key|cookie/i;
const SENSITIVE_TEXT_PATTERNS = [
  { pattern: /\bBearer\s+[^\s,;]+/gi, replacement: 'Bearer [REDACTED]' },
  { pattern: /\b(password|sifre|secret|token|api[-_]?key)\s*[:=]\s*[^\s,;]+/gi, replacement: '$1=[REDACTED]' },
];

export function createNullLogger() {
  return {
    info() {},
    warn() {},
    error() {},
    async flush() {},
  };
}

export function sanitizeText(value) {
  let text = String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  for (const { pattern, replacement } of SENSITIVE_TEXT_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

export function sanitizeMeta(value, depth = 0) {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return sanitizeText(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (depth >= 4) {
    return '[Truncated]';
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMeta(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [key, entry] of Object.entries(value)) {
      clean[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? '[REDACTED]'
        : sanitizeMeta(entry, depth + 1);
    }
    return clean;
  }
  return sanitizeText(value);
}

function formatLocalTimestamp(date = new Date()) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  const ms = pad(date.getMilliseconds(), 3);
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${ms}`;
}

export function formatLogLine(level, category, message, meta) {
  const timestamp = formatLocalTimestamp();
  const safeLevel = sanitizeText(level).toUpperCase();
  const safeCategory = sanitizeText(category).toUpperCase();
  const safeMessage = sanitizeText(message);
  let line = `[${timestamp}] [${safeLevel}] [${safeCategory}] ${safeMessage}`;

  if (meta && typeof meta === 'object') {
    const cleanMeta = sanitizeMeta(meta);
    if (cleanMeta && typeof cleanMeta === 'object' && Object.keys(cleanMeta).length > 0) {
      line += ` | ${JSON.stringify(cleanMeta)}`;
    }
  }

  return line;
}

export function createFileLogger({ logDir, enabled = true } = {}) {
  if (!enabled || !logDir) {
    return createNullLogger();
  }

  fs.mkdirSync(logDir, { recursive: true });
  const appLogPath = path.join(logDir, 'app.log');
  const errorLogPath = path.join(logDir, 'error.log');
  let queue = Promise.resolve();

  function appendLine(filePath, line) {
    queue = queue
      .then(() => fsPromises.appendFile(filePath, `${line}\n`, 'utf8'))
      .catch(() => {});
  }

  return {
    appLogPath,
    errorLogPath,

    info(category, message, meta) {
      appendLine(appLogPath, formatLogLine('INFO', category, message, meta));
    },

    warn(category, message, meta) {
      appendLine(appLogPath, formatLogLine('WARN', category, message, meta));
    },

    error(category, message, meta) {
      const line = formatLogLine('ERROR', category, message, meta);
      appendLine(appLogPath, line);
      appendLine(errorLogPath, line);
    },

    flush() {
      return queue;
    },
  };
}
