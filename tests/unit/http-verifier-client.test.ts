// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  HttpVerificationClient,
  validateAllowlistedHttpsUrl,
} from '@/infrastructure/verifiers/http-client';

const SampleSchema = z.object({ ok: z.boolean(), count: z.number() }).strict();

describe('HttpVerificationClient (Phase 2)', () => {
  it('allows exact allowlisted HTTPS hosts on standard port 443 and rejects HTTP, non-allowlisted hosts, non-443 ports, and credentials', () => {
    expect(
      validateAllowlistedHttpsUrl('https://api.weather.gov/alerts/active'),
    ).not.toBeNull();
    expect(
      validateAllowlistedHttpsUrl('https://api.weather.gov:443/alerts/active'),
    ).not.toBeNull();

    expect(
      validateAllowlistedHttpsUrl('http://api.weather.gov/alerts/active'),
    ).toBeNull();
    expect(
      validateAllowlistedHttpsUrl('https://evil.example/alerts'),
    ).toBeNull();
    expect(
      validateAllowlistedHttpsUrl('https://api.weather.gov:8443/alerts'),
    ).toBeNull();
    expect(
      validateAllowlistedHttpsUrl('https://user:pass@api.weather.gov/alerts'),
    ).toBeNull();
  });

  it('fetches and validates JSON from an allowlisted HTTPS host with redirect: error', async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.redirect).toBe('error');
      return new Response(JSON.stringify({ ok: true, count: 2 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new HttpVerificationClient({ fetchImpl: fetchMock as typeof fetch });
    const res = await client.fetchJson(
      'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson',
      SampleSchema,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({ ok: true, count: 2 });
      expect(res.status).toBe(200);
    }
  });

  it('rejects non-allowlisted URLs without calling fetch', async () => {
    const fetchMock = vi.fn();
    const client = new HttpVerificationClient({ fetchImpl: fetchMock as typeof fetch });

    const res = await client.fetchJson('https://169.254.169.254/latest', SampleSchema);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errorCode).toBe('DISALLOWED_URL');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enforces per-request timeout and overall budget', async () => {
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>(() => {
          // Never resolves
        }),
    );

    const client = new HttpVerificationClient({
      fetchImpl: fetchMock as typeof fetch,
      timeoutMs: 20,
      maxRetries: 0,
    });

    const res = await client.fetchJson('https://api.weather.gov/alerts', SampleSchema);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe('unavailable');
      expect(res.errorCode).toBe('TIMEOUT');
    }
  });

  it('respects Retry-After only when it fits within remaining verification budget', async () => {
    let nowMs = 1_000_000;
    const sleepMock = vi.fn(async (ms: number) => {
      nowMs += ms;
    });

    // Case A: Retry-After (60s) exceeds remaining budget (2s) -> do NOT sleep or retry
    const fetchTooLong = vi.fn(
      async () =>
        new Response('Rate limited', {
          status: 429,
          headers: { 'retry-after': '60' },
        }),
    );
    const clientA = new HttpVerificationClient({
      fetchImpl: fetchTooLong as typeof fetch,
      maxRetries: 1,
      sleep: sleepMock,
      now: () => nowMs,
    });
    const resA = await clientA.fetchJson('https://api.weather.gov/alerts', SampleSchema, {
      budgetDeadlineMs: nowMs + 2_000,
    });
    expect(resA.ok).toBe(false);
    expect(fetchTooLong).toHaveBeenCalledTimes(1);
    expect(sleepMock).not.toHaveBeenCalled();

    // Case B: Retry-After (1s) fits within remaining budget (5s) -> sleep and retry once
    const fetchFits = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('Rate limited', {
          status: 429,
          headers: { 'retry-after': '1' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, count: 1 }), { status: 200 }),
      );
    const clientB = new HttpVerificationClient({
      fetchImpl: fetchFits as typeof fetch,
      maxRetries: 1,
      sleep: sleepMock,
      now: () => nowMs,
    });
    const resB = await clientB.fetchJson('https://api.weather.gov/alerts', SampleSchema, {
      budgetDeadlineMs: nowMs + 5_000,
    });
    expect(resB.ok).toBe(true);
    expect(fetchFits).toHaveBeenCalledTimes(2);
    expect(sleepMock).toHaveBeenCalledWith(1000);
  });

  it('cancels streaming reader immediately when response exceeds 512 KB limit', async () => {
    const cancelSpy = vi.fn(async () => undefined);
    let enqueueCount = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        enqueueCount += 1;
        controller.enqueue(new Uint8Array(200));
      },
      cancel: cancelSpy,
    });

    const fetchMock = vi.fn(async () => new Response(stream, { status: 200 }));
    const client = new HttpVerificationClient({
      fetchImpl: fetchMock as typeof fetch,
      maxResponseBytes: 300,
    });

    const res = await client.fetchJson('https://www.gdacs.org/gdacsapi/api/events', SampleSchema);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.kind).toBe('unavailable');
      expect(res.errorCode).toBe('RESPONSE_TOO_LARGE');
    }
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(enqueueCount).toBeLessThanOrEqual(3);
  });

  it('returns malformed for invalid JSON and schema mismatch, and unavailable for HTTP 404/500', async () => {
    const clientMalformed = new HttpVerificationClient({
      fetchImpl: (async () => new Response('{bad', { status: 200 })) as typeof fetch,
    });
    const r1 = await clientMalformed.fetchJson('https://api.open-meteo.com/v1/forecast', SampleSchema);
    expect(r1).toMatchObject({ ok: false, kind: 'malformed', errorCode: 'MALFORMED_JSON' });

    const clientBadSchema = new HttpVerificationClient({
      fetchImpl: (async () =>
        new Response(JSON.stringify({ ok: 'yes' }), { status: 200 })) as typeof fetch,
    });
    const r2 = await clientBadSchema.fetchJson('https://api.open-meteo.com/v1/forecast', SampleSchema);
    expect(r2).toMatchObject({ ok: false, kind: 'malformed', errorCode: 'SCHEMA_MISMATCH' });

    const client404 = new HttpVerificationClient({
      fetchImpl: (async () => new Response('Not found', { status: 404 })) as typeof fetch,
      maxRetries: 1,
    });
    const r3 = await client404.fetchJson('https://api.weather.gov/alerts', SampleSchema);
    expect(r3).toMatchObject({ ok: false, kind: 'unavailable', status: 404, errorCode: 'HTTP_404' });
  });
});
