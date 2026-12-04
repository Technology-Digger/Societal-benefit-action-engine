import 'server-only';

export interface OriginCheckResult {
  allowed: boolean;
  origin: string | null;
  reason: string;
}

const LOCAL_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
] as const;

export function parseAllowedOrigins(
  rawEnv: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Set<string> {
  const allowed = new Set<string>();

  if (nodeEnv !== 'production') {
    for (const devOrigin of LOCAL_DEV_ORIGINS) {
      allowed.add(devOrigin);
    }
  }

  if (rawEnv) {
    for (const entry of rawEnv.split(',')) {
      const trimmed = entry.trim();
      if (!trimmed || trimmed === '*') continue;
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore malformed configured entries
      }
    }
  }

  return allowed;
}

/**
 * Validates request Origin against an explicit allowlist.
 * - Never trusts Host, Referer, or X-Forwarded-Host as proof of origin.
 * - Rejects malformed or untrusted Origin headers with allowed: false (HTTP 403).
 * - Missing Origin headers (typical of non-browser/server-to-server calls) are allowed
 *   unless requireOriginHeader is explicitly set to true.
 */
export function validateRequestOrigin(
  request: Request,
  options: {
    allowedOrigins?: Set<string>;
    requireOriginHeader?: boolean;
  } = {},
): OriginCheckResult {
  const rawOrigin = request.headers.get('origin');

  if (rawOrigin === null) {
    if (options.requireOriginHeader) {
      return {
        allowed: false,
        origin: null,
        reason: 'Origin header is required.',
      };
    }
    return {
      allowed: true,
      origin: null,
      reason: 'No Origin header present (non-browser or same-origin non-CORS call).',
    };
  }

  const trimmed = rawOrigin.trim();
  if (trimmed === '' || trimmed === 'null') {
    return {
      allowed: false,
      origin: trimmed,
      reason: 'Empty or null Origin header is not allowed.',
    };
  }

  let normalizedOrigin: string;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        allowed: false,
        origin: trimmed,
        reason: 'Unsupported Origin protocol.',
      };
    }
    normalizedOrigin = parsed.origin;
  } catch {
    return {
      allowed: false,
      origin: trimmed,
      reason: 'Malformed Origin header.',
    };
  }

  const allowedSet =
    options.allowedOrigins ??
    parseAllowedOrigins(process.env.ALLOWED_ORIGINS, process.env.NODE_ENV);

  if (!allowedSet.has(normalizedOrigin)) {
    return {
      allowed: false,
      origin: normalizedOrigin,
      reason: 'Origin is not in the configured allowlist.',
    };
  }

  return {
    allowed: true,
    origin: normalizedOrigin,
    reason: 'Origin allowed.',
  };
}
