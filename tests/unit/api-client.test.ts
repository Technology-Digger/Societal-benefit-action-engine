import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  buildAnalyzeFetchInit,
  submitAnalysisRequest,
} from '@/features/analysis/api-client';
import type { EvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';

export const SAMPLE_PLAN: EvaluatedActionPlan = {
  contractVersion: '1.0',
  requestMetadata: {
    requestId: 'req-ui-1',
    receivedAtIso: '2026-12-05T00:25:00.000Z',
    hasText: true,
    hasTranscript: false,
    attachmentCount: 0,
    mediaTypes: [],
    totalPayloadBytes: 42,
    userLocationHint: 'Austin, TX',
  },
  extraction: {
    detectedDomains: ['weather_hazard'],
    primaryIntent: 'Assess flash flood warning',
    situationSummary: 'Flash flood reported near Oak Ave.',
    entities: {
      locations: ['Oak Ave'],
      datesAndTimes: [],
      peopleOrGroupsAtRisk: [],
      symptoms: [],
      medications: [],
      hazards: ['flash flood'],
      organizations: [],
      deadlines: [],
    },
    claimsToVerify: [],
    ambiguitiesAndMissingInfo: [],
    modelInferences: [],
    draftActions: [],
    promptInjectionSignals: { detected: false, notes: [] },
  },
  evidenceClaims: [],
  disclosures: ['AI-extracted summaries are not independently verified facts.'],
  generatedAtIso: '2026-12-05T00:25:01.000Z',
  primaryDomain: 'weather_hazard',
  secondaryDomains: [],
  userReportedStatements: ['Flash flood on Oak Ave.'],
  evidenceRecords: [
    {
      evidenceId: 'ev-1',
      claimId: 'user-1',
      statement: 'Flash flood on Oak Ave.',
      status: 'USER_REPORTED',
      sourceName: 'User-provided input',
      sourceUrl: null,
      coverageScope: 'User narrative',
      retrievedAtIso: null,
      eventOrPublishedAtIso: null,
      freshness: 'UNKNOWN',
      details: 'Reported directly by user.',
      limitationReason: 'Not externally verified.',
    },
  ],
  missingInformationAndQuestions: [],
  emergencyScreen: {
    triggered: false,
    highestSeverity: null,
    findings: [],
    escalationNotice: null,
    limitationNotice:
      'Automated keyword screening cannot detect every emergency.',
  },
  riskAssessment: {
    level: 'MODERATE',
    reasons: ['Single reported hazard requires caution.'],
    triggeredRuleIds: ['RISK-HAZARD-MOD'],
    relatedEvidenceIds: ['ev-1'],
    insufficientEvidenceDisclosed: true,
  },
  actions: [
    {
      actionId: 'act-1',
      title: 'Monitor official weather advisories',
      instructions: 'Check local emergency management updates.',
      rationale: 'Informational guidance.',
      priority: 'HIGH',
      authorization: 'SAFE_INFORMATIONAL',
      requiresHumanConfirmation: false,
      relatedEvidenceIds: ['ev-1'],
      triggeredRuleIds: ['POL-INFO-SAFE'],
      safetyLimitation: null,
    },
  ],
  requiresHumanConfirmation: false,
  limitations: ['SBAE does not diagnose medical conditions or prescribe medication.'],
  processingTimeMs: 12,
};

describe('Frontend API client & browser-boundary checks', () => {
  it('builds JSON request when no files are attached and multipart FormData without Content-Type header when files are attached', () => {
    const jsonInit = buildAnalyzeFetchInit({
      text: 'Road closed.',
      userLocationHint: 'Austin',
      files: [],
    });
    expect(jsonInit.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(String(jsonInit.body))).toEqual({
      text: 'Road closed.',
      userLocationHint: 'Austin',
    });

    const png = new File([new Uint8Array([0x89, 0x50])], 'road.png', {
      type: 'image/png',
    });
    const multipartInit = buildAnalyzeFetchInit({
      text: 'Photo attached.',
      files: [png],
    });
    expect(multipartInit.headers).toBeUndefined();
    expect(multipartInit.body).toBeInstanceOf(FormData);
  });

  it('parses valid 200 EvaluatedActionPlan response', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify(SAMPLE_PLAN), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );

    const res = await submitAnalysisRequest(
      { text: 'Flash flood on Oak Ave.', files: [] },
      { fetchImpl: fetchMock },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.plan.riskAssessment.level).toBe('MODERATE');
    }
  });

  it.each([
    [400, 'INVALID_INPUT', false],
    [403, 'ORIGIN_NOT_ALLOWED', false],
    [413, 'PAYLOAD_TOO_LARGE', false],
    [415, 'UNSUPPORTED_MEDIA_TYPE', false],
    [429, 'RATE_LIMIT_EXCEEDED', true],
    [502, 'SERVER_ERROR', true],
  ] as const)(
    'maps HTTP %i to structured error %s (retryable=%s)',
    async (status, expectedCode, retryable) => {
      const fetchMock = vi.fn(
        async () =>
          new Response(
            JSON.stringify({ error: { code: expectedCode, message: 'Server msg' } }),
            {
              status,
              headers: status === 429 ? { 'Retry-After': '30' } : undefined,
            },
          ),
      );

      const res = await submitAnalysisRequest(
        { text: 'Test', files: [] },
        { fetchImpl: fetchMock },
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe(expectedCode);
        expect(res.error.retryable).toBe(retryable);
        if (status === 429) {
          expect(res.error.retryAfterSeconds).toBe(30);
          expect(res.error.message).toContain('30 seconds');
        }
      }
    },
  );

  it('does not import @google/genai or read GEMINI_API_KEY anywhere in src/features', () => {
    const featuresDir = path.resolve(process.cwd(), 'src/features');
    const files = fs.readdirSync(featuresDir, { recursive: true }) as string[];
    for (const rel of files) {
      if (!rel.endsWith('.ts') && !rel.endsWith('.tsx')) continue;
      const content = fs.readFileSync(path.join(featuresDir, rel), 'utf8');
      expect(content).not.toContain('@google/genai');
      expect(content).not.toContain('GEMINI_API_KEY');
    }
  });
});
