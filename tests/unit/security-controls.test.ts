import { describe, expect, it } from 'vitest';
import {
  parseAllowedOrigins,
  validateRequestOrigin,
} from '@/infrastructure/security/origin-policy';
import {
  InMemoryRateLimiter,
  resolveRateLimitKey,
} from '@/infrastructure/security/rate-limiter';
import {
  BodyLimitError,
  readBoundedRequestBytes,
} from '@/shared/validation/body-reader';

describe('Body-limit streaming reader', () => {
  it('reads body below and exactly at the limit', async () => {
    const exactReq = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      body: 'abcde',
    });
    const bytes = await readBoundedRequestBytes(exactReq, 5);
    expect(bytes.byteLength).toBe(5);
  });

  it('rejects oversized Content-Length before reading stream', async () => {
    const req = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-length': '999999' },
      body: 'small',
    });
    await expect(readBoundedRequestBytes(req, 100)).rejects.toBeInstanceOf(
      BodyLimitError,
    );
  });

  it('rejects missing or misleading Content-Length when streamed body exceeds limit', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(60));
        controller.enqueue(new Uint8Array(60));
        controller.close();
      },
    });
    const req = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-length': '10' }, // misleadingly small
      body: stream,
      // @ts-expect-error duplex required in Node fetch Request for ReadableStream
      duplex: 'half',
    });
    await expect(readBoundedRequestBytes(req, 100)).rejects.toBeInstanceOf(
      BodyLimitError,
    );
  });
});

describe('Origin protection policy', () => {
  it('allows local dev origins in non-production and configured production origins', () => {
    const devAllowed = parseAllowedOrigins(undefined, 'development');
    expect(
      validateRequestOrigin(
        new Request('http://localhost:3000/api/analyze', {
          headers: { origin: 'http://localhost:3000' },
        }),
        { allowedOrigins: devAllowed },
      ).allowed,
    ).toBe(true);

    const prodAllowed = parseAllowedOrigins(
      'https://sbae.example.com, *',
      'production',
    );
    expect(prodAllowed.has('http://localhost:3000')).toBe(false);
    expect(
      validateRequestOrigin(
        new Request('https://sbae.example.com/api/analyze', {
          headers: { origin: 'https://sbae.example.com' },
        }),
        { allowedOrigins: prodAllowed },
      ).allowed,
    ).toBe(true);
  });

  it('rejects disallowed, malformed, null origins and ignores spoofed Host/X-Forwarded-Host', () => {
    const prodAllowed = parseAllowedOrigins('https://sbae.example.com', 'production');

    expect(
      validateRequestOrigin(
        new Request('https://sbae.example.com/api/analyze', {
          headers: {
            origin: 'https://evil.example',
            host: 'sbae.example.com',
            'x-forwarded-host': 'sbae.example.com',
          },
        }),
        { allowedOrigins: prodAllowed },
      ).allowed,
    ).toBe(false);

    expect(
      validateRequestOrigin(
        new Request('https://sbae.example.com/api/analyze', {
          headers: { origin: 'not-a-url' },
        }),
        { allowedOrigins: prodAllowed },
      ).allowed,
    ).toBe(false);

    expect(
      validateRequestOrigin(
        new Request('https://sbae.example.com/api/analyze', {
          headers: { origin: 'null' },
        }),
        { allowedOrigins: prodAllowed },
      ).allowed,
    ).toBe(false);
  });

  it('allows missing Origin by default unless requireOriginHeader is true', () => {
    const req = new Request('http://localhost:3000/api/analyze');
    expect(validateRequestOrigin(req).allowed).toBe(true);
    expect(
      validateRequestOrigin(req, { requireOriginHeader: true }).allowed,
    ).toBe(false);
  });
});

describe('Bounded InMemoryRateLimiter', () => {
  it('enforces limits, returns Retry-After, expires windows, and bounds tracked keys', () => {
    let nowMs = 1_000_000;
    const limiter = new InMemoryRateLimiter({
      maxRequests: 2,
      windowMs: 10_000,
      maxTrackedKeys: 10,
      now: () => nowMs,
    });

    expect(limiter.check('k1').allowed).toBe(true);
    expect(limiter.check('k1').allowed).toBe(true);
    const blocked = limiter.check('k1');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(10);

    // Advance past window
    nowMs += 10_001;
    expect(limiter.check('k1').allowed).toBe(true);

    // Bound tracked keys
    for (let i = 0; i < 15; i++) {
      limiter.check(`user-${i}`);
    }
    expect(limiter.trackedKeyCount).toBeLessThanOrEqual(10);
  });

  it('ignores untrusted client IP headers outside Vercel runtime', () => {
    const req = new Request('http://localhost:3000/api/analyze', {
      headers: { 'x-forwarded-for': '1.2.3.4' },
    });
    expect(resolveRateLimitKey(req, false)).toBe('global:untrusted-client');
    const vercelReq = new Request('https://sbae.example.com/api/analyze', {
      headers: { 'x-vercel-forwarded-for': '203.0.113.9' },
    });
    expect(resolveRateLimitKey(vercelReq, true)).toBe('vercel:203.0.113.9');
  });
});
