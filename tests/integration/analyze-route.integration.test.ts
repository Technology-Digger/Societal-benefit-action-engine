// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createAnalyzePostHandler } from '@/infrastructure/composition/analyze-handler';
import { ActionPlanService } from '@/application/action-plan-service';
import type {
  ExtractionPort,
  ExtractionResult,
} from '@/application/extraction-port';
import { InMemoryRateLimiter } from '@/infrastructure/security/rate-limiter';
import { GeminiAdapterError } from '@/shared/errors/gemini-errors';
import type { AnalysisRequest } from '@/shared/schemas/analysis';
import { parseEvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';
import { REQUEST_LIMITS } from '@/shared/validation/limits';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);

function makeMockExtractionPort(): ExtractionPort {
  return {
    extractStructuredSignals: vi.fn(
      async (request: AnalysisRequest): Promise<ExtractionResult> => ({
        model: 'gemini-2.5-flash',
        metadata: {
          requestId: request.requestId,
          receivedAtIso: '2026-12-05T00:10:00.000Z',
          hasText: Boolean(request.text),
          hasTranscript: Boolean(request.voiceTranscript),
          attachmentCount: request.attachments.length,
          mediaTypes: request.attachments.map((a) => a.mimeType),
          totalPayloadBytes: 100,
          userLocationHint: request.userLocationHint ?? null,
        },
        extraction: {
          detectedDomains: ['civic_utility'],
        primaryIntent: 'Assess reported street issue',
        situationSummary: 'User submitted civic report.',
        entities: {
          locations: ['Oak Ave'],
          datesAndTimes: [],
          peopleOrGroupsAtRisk: [],
          symptoms: [],
          medications: [],
          hazards: ['pothole'],
          organizations: [],
          deadlines: [],
        },
        claimsToVerify: [
          {
            id: 'c-1',
            claim: 'Street hazard reported on Oak Ave.',
            claimType: 'civic_infrastructure',
            location: 'Oak Ave',
            eventTime: null,
            sourceHint: null,
          },
        ],
        ambiguitiesAndMissingInfo: [],
        modelInferences: [],
        draftActions: [
          {
            id: 'a-1',
            title: 'Avoid the damaged pavement',
            rationale: 'Drive slowly around the hazard.',
            priority: 'LOW',
            requiresHumanConfirmation: false,
          },
        ],
        promptInjectionSignals: { detected: false, notes: [] },
      },
    })),
  };
}

function makeAllowedOrigins() {
  return new Set(['http://localhost:3000']);
}

describe('POST /api/analyze integration tests', () => {
  it('handles valid JSON text-only analysis and returns EvaluatedActionPlan', async () => {
    const extractionPort = makeMockExtractionPort();
    const handler = createAnalyzePostHandler({
      actionPlanService: new ActionPlanService({ extractionPort }),
      rateLimiter: new InMemoryRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      allowedOrigins: makeAllowedOrigins(),
    });

    const req = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Large pothole on Oak Ave.',
        userLocationHint: 'Austin, TX',
      }),
    });

    const res = await handler(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(parseEvaluatedActionPlan(body).success).toBe(true);
    expect(extractionPort.extractStructuredSignals).toHaveBeenCalledTimes(1);
  });

  it('handles valid multipart mixed text + PNG attachment upload', async () => {
    const extractionPort = makeMockExtractionPort();
    const handler = createAnalyzePostHandler({
      actionPlanService: new ActionPlanService({ extractionPort }),
      rateLimiter: new InMemoryRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      allowedOrigins: makeAllowedOrigins(),
    });

    const form = new FormData();
    form.set('text', 'Flooded street photo attached.');
    form.set(
      'attachments',
      new File([PNG_BYTES], 'street.png', { type: 'image/png' }),
    );

    const req = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body: form,
    });

    const res = await handler(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.requestMetadata.attachmentCount).toBe(1);
    expect(body.requestMetadata.mediaTypes).toEqual(['image/png']);
  });

  it('returns emergency degraded-mode 200 plan when Gemini fails on an emergency input', async () => {
    const failingPort: ExtractionPort = {
      extractStructuredSignals: vi.fn(async () => {
        throw new GeminiAdapterError({
          category: 'TIMEOUT_ERROR',
          message: 'Timed out',
          retryable: true,
        });
      }),
    };
    const handler = createAnalyzePostHandler({
      actionPlanService: new ActionPlanService({ extractionPort: failingPort }),
      rateLimiter: new InMemoryRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      allowedOrigins: makeAllowedOrigins(),
    });

    const req = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Person has crushing chest pain.' }),
    });

    const res = await handler(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.emergencyScreen.triggered).toBe(true);
    expect(body.riskAssessment.level).toBe('CRITICAL');
    expect(body.actions[0].authorization).toBe('IMMEDIATE_ESCALATION');
  });

  it('returns safe 5xx error when Gemini fails without an emergency (never fake 200)', async () => {
    const failingPort: ExtractionPort = {
      extractStructuredSignals: vi.fn(async () => {
        throw new GeminiAdapterError({
          category: 'CONFIG_ERROR',
          message: 'GEMINI_API_KEY missing: AIzaSecretLeakCheck',
          retryable: false,
        });
      }),
    };
    const handler = createAnalyzePostHandler({
      actionPlanService: new ActionPlanService({ extractionPort: failingPort }),
      rateLimiter: new InMemoryRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      allowedOrigins: makeAllowedOrigins(),
    });

    const req = new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Routine street light out.' }),
    });

    const res = await handler(req);
    expect(res.status).toBe(500);
    const raw = await res.text();
    expect(raw).not.toContain('AIzaSecretLeakCheck');
    expect(raw).toContain('SERVICE_CONFIGURATION_ERROR');
  });

  it('rejects disallowed origin (403), rate limit (429), wrong content-type (415), oversized body (413), spoofed file (415), and invalid JSON (400) WITHOUT calling Gemini', async () => {
    const extractionPort = makeMockExtractionPort();
    const limiter = new InMemoryRateLimiter({ maxRequests: 4, windowMs: 60_000 });
    const handler = createAnalyzePostHandler({
      actionPlanService: new ActionPlanService({ extractionPort }),
      rateLimiter: limiter,
      allowedOrigins: makeAllowedOrigins(),
    });

    // 1. Disallowed origin -> 403
    const badOrigin = await handler(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ text: 'Hello' }),
      }),
    );
    expect(badOrigin.status).toBe(403);

    // 2. Wrong content-type -> 415
    const badCt = await handler(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'Hello',
      }),
    );
    expect(badCt.status).toBe(415);

    // 3. Oversized body -> 413
    const oversized = await handler(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': String(REQUEST_LIMITS.maxBodyBytes + 100),
        },
        body: '{}',
      }),
    );
    expect(oversized.status).toBe(413);

    // 4. Spoofed attachment -> 415
    const spoofed = await handler(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          attachments: [
            {
              filename: 'fake.pdf',
              mimeType: 'application/pdf',
              base64Data: Buffer.from(PNG_BYTES).toString('base64'),
            },
          ],
        }),
      }),
    );
    expect(spoofed.status).toBe(415);

    // 5. Invalid JSON -> 400
    const badJson = await handler(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{broken',
      }),
    );
    expect(badJson.status).toBe(400);

    // 6. Rate limit exceeded -> 429 + Retry-After
    const rateLimited = await handler(
      new Request('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Hello' }),
      }),
    );
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers.get('Retry-After')).toBeTruthy();

    // Extraction port must NEVER be called for any of these rejections
    expect(extractionPort.extractStructuredSignals).not.toHaveBeenCalled();
  });
});
