import 'server-only';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiterPort {
  check(key: string): RateLimitDecision;
}

export interface InMemoryRateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  maxTrackedKeys?: number;
  now?: () => number;
}

interface BucketEntry {
  count: number;
  windowStartMs: number;
}

/**
 * Process-local bounded in-memory rate limiter.
 * NOTE: This limiter is NOT distributed; on multi-instance serverless deployments
 * (e.g., Vercel), each instance enforces its own local window.
 */
export class InMemoryRateLimiter implements RateLimiterPort {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxTrackedKeys: number;
  private readonly now: () => number;
  private readonly buckets = new Map<string, BucketEntry>();

  constructor(options: InMemoryRateLimiterOptions) {
    this.maxRequests = Math.max(1, options.maxRequests);
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxTrackedKeys = Math.max(10, options.maxTrackedKeys ?? 1000);
    this.now = options.now ?? (() => Date.now());
  }

  private pruneExpired(currentMs: number): void {
    for (const [key, entry] of this.buckets.entries()) {
      if (currentMs - entry.windowStartMs >= this.windowMs) {
        this.buckets.delete(key);
      }
    }
  }

  private evictOldestIfFull(): void {
    while (this.buckets.size >= this.maxTrackedKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }

  check(key: string): RateLimitDecision {
    const currentMs = this.now();
    this.pruneExpired(currentMs);

    const existing = this.buckets.get(key);
    if (!existing) {
      this.evictOldestIfFull();
      this.buckets.set(key, { count: 1, windowStartMs: currentMs });
      return {
        allowed: true,
        limit: this.maxRequests,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: 0,
      };
    }

    const elapsed = currentMs - existing.windowStartMs;
    if (elapsed >= this.windowMs) {
      this.buckets.set(key, { count: 1, windowStartMs: currentMs });
      return {
        allowed: true,
        limit: this.maxRequests,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: 0,
      };
    }

    if (existing.count >= this.maxRequests) {
      const remainingMs = Math.max(0, this.windowMs - elapsed);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSeconds: 0,
    };
  }

  get trackedKeyCount(): number {
    return this.buckets.size;
  }
}

/**
 * Extracts a client rate-limit key without trusting arbitrary client-spoofable IP headers.
 * Only reads platform-provided `x-vercel-forwarded-for` when running on Vercel (`VERCEL === '1'`).
 * Otherwise falls back to a conservative shared bucket key.
 */
export function resolveRateLimitKey(
  request: Request,
  isVercelRuntime: boolean = process.env.VERCEL === '1',
): string {
  if (isVercelRuntime) {
    const vercelIp = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
    if (vercelIp && vercelIp.length > 0 && vercelIp.length <= 64) {
      return `vercel:${vercelIp}`;
    }
  }
  return 'global:untrusted-client';
}
