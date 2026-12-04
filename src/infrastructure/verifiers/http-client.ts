import 'server-only';
import type { z } from 'zod';
import { redactSensitiveText } from '@/shared/logging/safe-logger';

export const ALLOWED_VERIFIER_HOSTS = new Set<string>([
  'api.weather.gov',
  'earthquake.usgs.gov',
  'www.gdacs.org',
  'api.open-meteo.com',
  'geocoding-api.open-meteo.com',
]);

export const DEFAULT_VERIFIER_TIMEOUT_MS = 4_000;
export const DEFAULT_VERIFIER_BUDGET_MS = 8_000;
export const DEFAULT_MAX_RESPONSE_BYTES = 512 * 1024; // 512 KB
export const DEFAULT_VERIFIER_USER_AGENT =
  process.env.SBAE_USER_AGENT?.trim() ||
  'SocietalBenefitActionEngine/1.0 (contact: sbae-admin@example.invalid)';

export type VerifierHttpResult<T> =
  | {
      ok: true;
      data: T;
      status: number;
      retrievedAtIso: string;
    }
  | {
      ok: false;
      kind: 'unavailable' | 'malformed';
      status?: number;
      errorCode: string;
      message: string;
      retrievedAtIso: string;
    };

export interface HttpVerificationClientOptions {
  allowedHosts?: ReadonlySet<string>;
  timeoutMs?: number;
  maxResponseBytes?: number;
  maxRetries?: number;
  userAgent?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface FetchJsonOptions {
  headers?: Record<string, string>;
  budgetDeadlineMs?: number;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseRetryAfterMs(response: Response): number | undefined {
  const raw = response.headers.get('retry-after');
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(raw);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return undefined;
}

export function validateAllowlistedHttpsUrl(
  rawUrl: string,
  allowedHosts: ReadonlySet<string> = ALLOWED_VERIFIER_HOSTS,
): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return null;
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    return null;
  }
  if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
    return null;
  }

  return parsed;
}

async function readBoundedResponseBytes(
  response: Response,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; message: string }> {
  const rawContentLength = response.headers.get('content-length');
  if (rawContentLength !== null) {
    const declared = Number(rawContentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel('Content-Length exceeds limit').catch(() => undefined);
      return {
        ok: false,
        message: `Response Content-Length (${declared} bytes) exceeds ${maxBytes} byte limit.`,
      };
    }
  }

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      return {
        ok: false,
        message: `Response body (${buf.byteLength} bytes) exceeds ${maxBytes} byte limit.`,
      };
    }
    return { ok: true, bytes: buf };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel('Response size limit exceeded').catch(() => undefined);
        return {
          ok: false,
          message: `Response stream exceeded ${maxBytes} byte limit.`,
        };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: combined };
}

export class HttpVerificationClient {
  private readonly allowedHosts: ReadonlySet<string>;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  private readonly maxRetries: number;
  private readonly userAgent: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;

  constructor(options: HttpVerificationClientOptions = {}) {
    this.allowedHosts = options.allowedHosts ?? ALLOWED_VERIFIER_HOSTS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_VERIFIER_TIMEOUT_MS;
    this.maxResponseBytes =
      options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
    this.maxRetries = Math.max(0, options.maxRetries ?? 1);
    this.userAgent = options.userAgent ?? DEFAULT_VERIFIER_USER_AGENT;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? (() => Date.now());
  }

  async fetchJson<T>(
    rawUrl: string,
    schema: z.ZodType<T>,
    options: FetchJsonOptions = {},
  ): Promise<VerifierHttpResult<T>> {
    const retrievedAtIso = new Date(this.now()).toISOString();
    const validatedUrl = validateAllowlistedHttpsUrl(rawUrl, this.allowedHosts);
    if (!validatedUrl) {
      return {
        ok: false,
        kind: 'unavailable',
        errorCode: 'DISALLOWED_URL',
        message: 'External URL rejected by HTTPS and hostname allowlist policy.',
        retrievedAtIso,
      };
    }

    const deadlineMs =
      options.budgetDeadlineMs ?? this.now() + DEFAULT_VERIFIER_BUDGET_MS;

    let lastFailure: VerifierHttpResult<T> | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const remainingBudget = deadlineMs - this.now();
      if (remainingBudget <= 0) {
        return (
          lastFailure ?? {
            ok: false,
            kind: 'unavailable',
            errorCode: 'BUDGET_EXHAUSTED',
            message: 'Overall verification time budget exhausted.',
            retrievedAtIso: new Date(this.now()).toISOString(),
          }
        );
      }

      const attemptTimeoutMs = Math.min(this.timeoutMs, remainingBudget);
      const controller = new AbortController();
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          controller.abort();
          reject(new Error(`Request timed out after ${attemptTimeoutMs}ms.`));
        }, attemptTimeoutMs);
      });

      const fetchPromise = this.fetchImpl(validatedUrl.toString(), {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: {
          Accept: 'application/json, application/geo+json',
          'User-Agent': this.userAgent,
          ...options.headers,
        },
      });

      let response: Response;
      try {
        response = await Promise.race([fetchPromise, timeoutPromise]);
      } catch (err) {
        const isTimeout =
          err instanceof Error &&
          (err.name === 'AbortError' || /timed out/i.test(err.message));
        lastFailure = {
          ok: false,
          kind: 'unavailable',
          errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
          message: isTimeout
            ? 'External verification request timed out.'
            : redactSensitiveText(
                err instanceof Error ? err.message : 'Network error.',
              ),
          retrievedAtIso: new Date(this.now()).toISOString(),
        };

        if (attempt < this.maxRetries) {
          const retryDelay = Math.min(250, deadlineMs - this.now());
          if (retryDelay > 0) {
            await this.sleep(retryDelay);
            continue;
          }
        }
        return lastFailure;
      } finally {
        if (timeoutHandle !== undefined) {
          clearTimeout(timeoutHandle);
        }
      }

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        lastFailure = {
          ok: false,
          kind: 'unavailable',
          status: response.status,
          errorCode: `HTTP_${response.status}`,
          message: `External verification provider returned HTTP ${response.status}.`,
          retrievedAtIso: new Date(this.now()).toISOString(),
        };

        if (retryable && attempt < this.maxRetries) {
          const retryAfterMs = parseRetryAfterMs(response);
          const budgetLeft = deadlineMs - this.now();
          const waitMs = retryAfterMs !== undefined ? retryAfterMs : 250;
          if (waitMs > 0 && waitMs <= budgetLeft) {
            await this.sleep(waitMs);
            continue;
          }
        }
        return lastFailure;
      }

      const bounded = await readBoundedResponseBytes(
        response,
        this.maxResponseBytes,
      );
      if (!bounded.ok) {
        return {
          ok: false,
          kind: 'unavailable',
          status: response.status,
          errorCode: 'RESPONSE_TOO_LARGE',
          message: bounded.message,
          retrievedAtIso: new Date(this.now()).toISOString(),
        };
      }

      let rawJson: unknown;
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(
          bounded.bytes,
        );
        rawJson = JSON.parse(text);
      } catch {
        return {
          ok: false,
          kind: 'malformed',
          status: response.status,
          errorCode: 'MALFORMED_JSON',
          message: 'External verification provider returned malformed JSON.',
          retrievedAtIso: new Date(this.now()).toISOString(),
        };
      }

      const validated = schema.safeParse(rawJson);
      if (!validated.success) {
        return {
          ok: false,
          kind: 'malformed',
          status: response.status,
          errorCode: 'SCHEMA_MISMATCH',
          message:
            'External verification provider response failed schema validation.',
          retrievedAtIso: new Date(this.now()).toISOString(),
        };
      }

      return {
        ok: true,
        data: validated.data,
        status: response.status,
        retrievedAtIso: new Date(this.now()).toISOString(),
      };
    }

    return (
      lastFailure ?? {
        ok: false,
        kind: 'unavailable',
        errorCode: 'UNAVAILABLE',
        message: 'External verification unavailable.',
        retrievedAtIso: new Date(this.now()).toISOString(),
      }
    );
  }
}
