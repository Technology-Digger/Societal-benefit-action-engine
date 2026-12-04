import { describe, expect, it } from 'vitest';
import { ActionPlanService } from '@/application/action-plan-service';
import type { ExtractionPort } from '@/application/extraction-port';
import type { ClaimVerifierPort } from '@/domain/evidence-engine';
import { parseEvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';

const MOCK_EXTRACTION_PORT: ExtractionPort = {
  extractStructuredSignals: async (request) => ({
    model: 'gemini-2.5-flash',
    metadata: {
      requestId: request.requestId,
      receivedAtIso: '2026-12-04T23:00:00.000Z',
      hasText: true,
      hasTranscript: false,
      attachmentCount: 0,
      mediaTypes: [],
      totalPayloadBytes: 48,
      userLocationHint: request.userLocationHint ?? null,
    },
    extraction: {
      detectedDomains: ['weather_hazard'],
      primaryIntent: 'Assess flash flood safety',
      situationSummary: 'Flash flood reported near Oak Ave.',
      entities: {
        locations: ['Oak Ave'],
        datesAndTimes: ['tonight'],
        peopleOrGroupsAtRisk: [],
        symptoms: [],
        medications: [],
        hazards: ['flash flood'],
        organizations: [],
        deadlines: [],
      },
      claimsToVerify: [
        {
          id: 'c-1',
          claim: 'Flash flood warning active for Oak Ave.',
          claimType: 'hazard_alert',
          location: 'Oak Ave',
          eventTime: 'tonight',
          sourceHint: 'NWS',
        },
      ],
      ambiguitiesAndMissingInfo: ['Exact block number missing.'],
      modelInferences: [
        {
          id: 'inf-1',
          inference: 'Low-lying streets may flood quickly.',
          basis: 'User reported flash flood.',
        },
      ],
      draftActions: [
        {
          id: 'a-1',
          title: 'Move to higher ground',
          rationale: 'Avoid low-lying flooded areas.',
          priority: 'HIGH',
          requiresHumanConfirmation: false,
        },
      ],
      promptInjectionSignals: { detected: false, notes: [] },
    },
  }),
};

describe('ActionPlanService end-to-end deterministic assembly', () => {
  it('assembles a valid EvaluatedActionPlan with NOT_CHECKED claims when no verifier is configured', async () => {
    const service = new ActionPlanService({
      extractionPort: MOCK_EXTRACTION_PORT,
      now: () => new Date('2026-12-04T23:05:00.000Z'),
    });

    const plan = await service.analyzeAndPlan({
      requestId: 'req-svc-1',
      text: 'Flash flood on Oak Ave tonight, water rising fast.',
      userLocationHint: 'Austin, TX',
      attachments: [],
    });

    const check = parseEvaluatedActionPlan(plan);
    expect(check.success).toBe(true);
    expect(plan.emergencyScreen.triggered).toBe(true);
    expect(plan.riskAssessment.level).toBe('CRITICAL');
    expect(
      plan.evidenceRecords.some((r) => r.status === 'NOT_CHECKED'),
    ).toBe(true);
    expect(
      plan.evidenceRecords.some((r) => r.status === 'MODEL_INFERENCE'),
    ).toBe(true);
    expect(
      plan.evidenceRecords.some((r) => r.status === 'USER_REPORTED'),
    ).toBe(true);
  });

  it('incorporates ClaimVerifierPort results when provided', async () => {
    const verifierPort: ClaimVerifierPort = {
      verifyClaim: async () => ({
        kind: 'verified',
        sourceName: 'National Weather Service',
        sourceUrl: 'https://api.weather.gov/alerts/1',
        coverageScope: 'Travis County',
        retrievedAtIso: '2026-12-04T23:04:00.000Z',
        eventOrPublishedAtIso: '2026-12-04T22:30:00.000Z',
        details: 'Active flash flood warning.',
        limitationReason: null,
      }),
    };

    const service = new ActionPlanService({
      extractionPort: MOCK_EXTRACTION_PORT,
      verifierPort,
      now: () => new Date('2026-12-04T23:05:00.000Z'),
    });

    const plan = await service.analyzeAndPlan({
      requestId: 'req-svc-2',
      text: 'Flash flood on Oak Ave tonight.',
      userLocationHint: 'Austin, TX',
      attachments: [],
    });

    expect(plan.evidenceRecords.some((r) => r.status === 'VERIFIED')).toBe(true);
  });

  it('returns a schema-validated emergency degraded-mode plan when Gemini fails and emergency pre-screen triggered', async () => {
    const failingPort: ExtractionPort = {
      extractStructuredSignals: async () => {
        throw new Error('Gemini timeout');
      },
    };
    const service = new ActionPlanService({
      extractionPort: failingPort,
      now: () => new Date('2026-12-04T23:05:00.000Z'),
    });

    const plan = await service.analyzeAndPlan({
      requestId: 'req-emg-fallback',
      text: 'Person has crushing chest pain.',
      attachments: [],
    });

    expect(parseEvaluatedActionPlan(plan).success).toBe(true);
    expect(plan.emergencyScreen.triggered).toBe(true);
    expect(plan.riskAssessment.level).toBe('CRITICAL');
    expect(plan.actions[0]?.authorization).toBe('IMMEDIATE_ESCALATION');
    expect(plan.disclosures.some((d) => /extraction failed/i.test(d))).toBe(true);
  });

  it('rethrows provider error when extraction fails and no emergency was detected', async () => {
    const failingPort: ExtractionPort = {
      extractStructuredSignals: async () => {
        throw new Error('Gemini unavailable');
      },
    };
    const service = new ActionPlanService({ extractionPort: failingPort });

    await expect(
      service.analyzeAndPlan({
        requestId: 'req-non-emg-fail',
        text: 'What are library hours tomorrow?',
        attachments: [],
      }),
    ).rejects.toThrow('Gemini unavailable');
  });

  it('preserves attachment metadata in evidenceRecords for attachment-only requests without inventing userReportedStatements', async () => {
    const service = new ActionPlanService({
      extractionPort: MOCK_EXTRACTION_PORT,
      now: () => new Date('2026-12-04T23:05:00.000Z'),
    });

    const plan = await service.analyzeAndPlan({
      requestId: 'req-att-only',
      attachments: [
        {
          id: 'att-1',
          filename: 'street-flood.png',
          mimeType: 'image/png',
          base64Data: 'AQID',
          byteSize: 3,
        },
      ],
    });

    expect(plan.userReportedStatements).toEqual([]);
    expect(
      plan.evidenceRecords.some(
        (r) =>
          r.status === 'USER_REPORTED' &&
          r.statement.includes('street-flood.png'),
      ),
    ).toBe(true);
  });
});
