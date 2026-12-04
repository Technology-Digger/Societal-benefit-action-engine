import { ApiError, type GenerateContentResponse } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import {
  GeminiExtractionAdapter,
  type GeminiClientLike,
} from '@/infrastructure/gemini/gemini-adapter';
import { GeminiAdapterError } from '@/shared/errors/gemini-errors';
import { createSafeLogger } from '@/shared/logging/safe-logger';
import { parseActionPlanContract } from '@/shared/schemas/action-plan';

const VALID_EXTRACTION_PAYLOAD = {
  detectedDomains: ['weather_hazard', 'civic_utility'],
  primaryIntent: 'Assess flash flood warning and power outage safety',
  situationSummary:
    'User reports street flooding and downed power line near Oak Ave.',
  entities: {
    locations: ['Oak Ave'],
    datesAndTimes: ['tonight'],
    peopleOrGroupsAtRisk: ['elderly neighbor'],
    symptoms: [],
    medications: [],
    hazards: ['floodwater', 'downed power line'],
    organizations: ['local utility'],
    deadlines: [],
  },
  claimsToVerify: [
    {
      id: 'claim-1',
      claim: 'Flash flood warning is active for Oak Ave.',
      claimType: 'hazard_alert',
      location: 'Oak Ave',
      eventTime: 'tonight',
      sourceHint: 'National Weather Service',
    },
  ],
  ambiguitiesAndMissingInfo: ['Exact street block number is not provided.'],
  modelInferences: [
    {
      id: 'inf-1',
      inference: 'Downed line may be energized.',
      basis: 'User reported downed power line in wet conditions.',
    },
  ],
  draftActions: [
    {
      id: 'act-1',
      title: 'Stay clear of floodwater and downed lines',
      rationale: 'Water near downed lines poses severe electrocution risk.',
      priority: 'IMMEDIATE',
      requiresHumanConfirmation: false,
    },
    {
      id: 'act-2',
      title: 'Confirm emergency utility report submission',
      rationale: 'Contacting utility dispatch requires human confirmation.',
      priority: 'HIGH',
      requiresHumanConfirmation: true,
    },
  ],
  promptInjectionSignals: {
    detected: false,
    notes: [],
  },
};

const VALID_REQUEST = {
  requestId: 'req-001',
  text: 'Street flooding and downed power line on Oak Ave tonight.',
};

function makeResponse(text: string | undefined): GenerateContentResponse {
  return { text } as unknown as GenerateContentResponse;
}

describe('GeminiExtractionAdapter contract tests (mocked)', () => {
  it('1. parses a valid structured Gemini response and satisfies ActionPlanContract', async () => {
    const generateContent = vi
      .fn()
      .mockResolvedValue(makeResponse(JSON.stringify(VALID_EXTRACTION_PAYLOAD)));
    const client: GeminiClientLike = { models: { generateContent } };

    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      model: 'gemini-2.5-flash',
      clientFactory: () => client,
    });

    const result = await adapter.extractStructuredSignals(VALID_REQUEST);
    expect(result.extraction.detectedDomains).toEqual([
      'weather_hazard',
      'civic_utility',
    ]);
    expect(result.extraction.claimsToVerify).toHaveLength(1);

    const contractCheck = parseActionPlanContract({
      contractVersion: '1.0',
      requestMetadata: result.metadata,
      extraction: result.extraction,
      evidenceClaims: [
        {
          id: 'claim-1',
          statement: 'Flash flood warning is active for Oak Ave.',
          status: 'NOT_CHECKED',
        },
      ],
      disclosures: ['AI extraction has not been independently verified yet.'],
      generatedAtIso: new Date().toISOString(),
    });
    expect(contractCheck.success).toBe(true);
  });

  it('2. rejects malformed JSON with non-retryable VALIDATION_ERROR', async () => {
    const generateContent = vi.fn().mockResolvedValue(makeResponse('{bad json'));
    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      clientFactory: () => ({ models: { generateContent } }),
      maxRetries: 2,
    });

    await expect(
      adapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toMatchObject({
      category: 'VALIDATION_ERROR',
      retryable: false,
    });
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('3. rejects response missing required fields', async () => {
    const incomplete = { detectedDomains: ['medical'] };
    const generateContent = vi
      .fn()
      .mockResolvedValue(makeResponse(JSON.stringify(incomplete)));
    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      adapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toMatchObject({
      category: 'VALIDATION_ERROR',
      retryable: false,
    });
  });

  it('4. rejects invalid enum values in Gemini response', async () => {
    const badEnum = {
      ...VALID_EXTRACTION_PAYLOAD,
      detectedDomains: ['alien_invasion'],
    };
    const generateContent = vi
      .fn()
      .mockResolvedValue(makeResponse(JSON.stringify(badEnum)));
    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      adapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toMatchObject({
      category: 'VALIDATION_ERROR',
      retryable: false,
    });
  });

  it('5. rejects empty model response with VALIDATION_ERROR', async () => {
    const generateContent = vi.fn().mockResolvedValue(makeResponse('   '));
    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      adapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toMatchObject({
      category: 'VALIDATION_ERROR',
      retryable: false,
    });
  });

  it('6. enforces strict timeout and retries up to maxRetries before failing with TIMEOUT_ERROR', async () => {
    const generateContent = vi.fn().mockImplementation(
      () =>
        new Promise(() => {
          // Intentionally never resolves to trigger timeout
        }),
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      timeoutMs: 15,
      maxRetries: 1,
      baseDelayMs: 1,
      sleep,
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      adapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toMatchObject({
      category: 'TIMEOUT_ERROR',
      retryable: true,
    });
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('7. retries transient 503 provider failure and succeeds on retry', async () => {
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ message: 'Unavailable', status: 503 }))
      .mockResolvedValueOnce(
        makeResponse(JSON.stringify(VALID_EXTRACTION_PAYLOAD)),
      );
    const sleep = vi.fn().mockResolvedValue(undefined);

    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      maxRetries: 2,
      baseDelayMs: 5,
      random: () => 0.5,
      sleep,
      clientFactory: () => ({ models: { generateContent } }),
    });

    const result = await adapter.extractStructuredSignals(VALID_REQUEST);
    expect(result.extraction.primaryIntent).toBe(
      VALID_EXTRACTION_PAYLOAD.primaryIntent,
    );
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('8. handles HTTP 429 quota errors with bounded Retry-After backoff', async () => {
    const rateLimitError = Object.assign(
      new ApiError({ message: 'Quota exceeded', status: 429 }),
      { headers: { 'retry-after': '1' } },
    );
    const generateContent = vi.fn().mockRejectedValue(rateLimitError);
    const sleep = vi.fn().mockResolvedValue(undefined);

    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      maxRetries: 2,
      maxDelayMs: 1500,
      sleep,
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      adapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toMatchObject({
      category: 'QUOTA_EXCEEDED_ERROR',
      statusCode: 429,
      retryable: true,
    });
    expect(generateContent).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenNthCalledWith(1, 1000);
    expect(sleep).toHaveBeenNthCalledWith(2, 1000);
  });

  it('9. does not retry HTTP 401/403 authentication errors', async () => {
    const generateContent = vi
      .fn()
      .mockRejectedValue(new ApiError({ message: 'Forbidden', status: 403 }));
    const sleep = vi.fn().mockResolvedValue(undefined);

    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      maxRetries: 2,
      sleep,
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      adapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toMatchObject({
      category: 'AUTHENTICATION_ERROR',
      statusCode: 403,
      retryable: false,
    });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('10. fails fast without retry on missing API key or HTTP 400 invalid input', async () => {
    const originalEnvKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const noKeyAdapter = new GeminiExtractionAdapter({ apiKey: '' });
      await expect(
        noKeyAdapter.extractStructuredSignals(VALID_REQUEST),
      ).rejects.toMatchObject({
        category: 'CONFIG_ERROR',
        retryable: false,
      });
    } finally {
      if (originalEnvKey !== undefined) {
        process.env.GEMINI_API_KEY = originalEnvKey;
      }
    }

    const generateContent = vi
      .fn()
      .mockRejectedValue(new ApiError({ message: 'Bad request', status: 400 }));
    const badReqAdapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaTestFakeKey1234567890123456',
      maxRetries: 2,
      clientFactory: () => ({ models: { generateContent } }),
    });

    await expect(
      badReqAdapter.extractStructuredSignals(VALID_REQUEST),
    ).rejects.toBeInstanceOf(GeminiAdapterError);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it('14b. logs only redacted metadata during adapter execution', async () => {
    const logged: string[] = [];
    const logger = createSafeLogger((_level, payload) => {
      logged.push(payload);
    });
    const generateContent = vi
      .fn()
      .mockResolvedValue(makeResponse(JSON.stringify(VALID_EXTRACTION_PAYLOAD)));

    const adapter = new GeminiExtractionAdapter({
      apiKey: 'AIzaSecretKeyShouldNeverAppearInLogs12345',
      logger,
      clientFactory: () => ({ models: { generateContent } }),
    });

    await adapter.extractStructuredSignals({
      requestId: 'req-log-test',
      text: 'Patient john.doe@example.com called 555-123-4567',
    });

    const combined = logged.join('\n');
    expect(combined).not.toContain('AIzaSecretKeyShouldNeverAppearInLogs12345');
    expect(combined).not.toContain('john.doe@example.com');
    expect(combined).not.toContain('555-123-4567');
  });

  it('12. rejects missing required fields, invalid enums, empty responses, and malformed JSON with sanitized validationIssuePaths', async () => {
    const logged: string[] = [];
    const customLogger = {
      info: (event: string, meta?: Record<string, unknown>) =>
        logged.push(JSON.stringify({ event, meta })),
      warn: (event: string, meta?: Record<string, unknown>) =>
        logged.push(JSON.stringify({ event, meta })),
      error: (event: string, meta?: Record<string, unknown>) =>
        logged.push(JSON.stringify({ event, meta })),
    };

    const cases = [
      '', // empty
      '{"detectedDomains": ["weather_hazard"', // truncated JSON
      JSON.stringify({ detectedDomains: ['weather_hazard'] }), // missing required fields
      JSON.stringify({
        detectedDomains: ['not_a_real_domain'],
        primaryIntent: 'Check',
        situationSummary: 'Summary',
        entities: {
          locations: [],
          datesAndTimes: [],
          peopleOrGroupsAtRisk: [],
          symptoms: [],
          medications: [],
          hazards: [],
          organizations: [],
          deadlines: [],
        },
        claimsToVerify: [],
        ambiguitiesAndMissingInfo: [],
        modelInferences: [],
        draftActions: [],
        promptInjectionSignals: { detected: false, notes: [] },
      }), // invalid enum
    ];

    for (const raw of cases) {
      const adapter = new GeminiExtractionAdapter({
        apiKey: 'AIzaTestKey',
        logger: customLogger,
        clientFactory: () => ({
          models: {
            generateContent: vi.fn().mockResolvedValue({ text: raw }),
          },
        }),
      });

      await expect(
        adapter.extractStructuredSignals(VALID_REQUEST),
      ).rejects.toMatchObject({
        category: 'VALIDATION_ERROR',
        retryable: false,
      });
    }

    const combined = logged.join('\n');
    expect(combined).toContain('validationIssuePaths');
    expect(combined).not.toContain('not_a_real_domain');
  });
});
