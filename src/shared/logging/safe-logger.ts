const SENSITIVE_KEYS = new Set([
  'apikey',
  'api_key',
  'gemini_api_key',
  'authorization',
  'token',
  'secret',
  'password',
  'base64data',
  'text',
  'voicetranscript',
  'rawtext',
  'rawresponse',
  'medicalnote',
  'attachment',
  'attachments',
]);

const SECRET_AND_PII_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]'],
  [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]'],
  [/GEMINI_API_KEY\s*=\s*\S+/gi, 'GEMINI_API_KEY=[REDACTED]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]'],
  [/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g, '[REDACTED_PHONE]'],
  [/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_ID]'],
];

export function redactSensitiveText(input: string): string {
  let output = input;
  for (const [pattern, replacement] of SECRET_AND_PII_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

export function sanitizeLogMeta(value: unknown, depth = 0): unknown {
  if (depth > 4) {
    return '[TRUNCATED]';
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return redactSensitiveText(value.slice(0, 300));
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeLogMeta(item, depth + 1));
  }
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = sanitizeLogMeta(entryValue, depth + 1);
      }
    }
    return result;
  }
  return '[UNSUPPORTED_LOG_VALUE]';
}

export interface SafeLogger {
  info(event: string, meta?: Record<string, unknown>): void;
  warn(event: string, meta?: Record<string, unknown>): void;
  error(event: string, meta?: Record<string, unknown>): void;
}

export function createSafeLogger(
  sink: (level: 'info' | 'warn' | 'error', payload: string) => void = (
    level,
    payload,
  ) => {
    console[level](payload);
  },
): SafeLogger {
  const emit = (
    level: 'info' | 'warn' | 'error',
    event: string,
    meta?: Record<string, unknown>,
  ) => {
    const record = {
      level,
      event: redactSensitiveText(event),
      timestamp: new Date().toISOString(),
      ...(meta ? { meta: sanitizeLogMeta(meta) } : {}),
    };
    sink(level, JSON.stringify(record));
  };

  return {
    info: (event, meta) => emit('info', event, meta),
    warn: (event, meta) => emit('warn', event, meta),
    error: (event, meta) => emit('error', event, meta),
  };
}
