// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ActionPlanService } from '@/application/action-plan-service';
import type { ExtractionPort } from '@/application/extraction-port';
import {
  evaluateClaimsEvidence,
  mapVerificationOutcomeToRecord,
} from '@/domain/evidence-engine';
import { CompositeClaimVerifier } from '@/infrastructure/verifiers/composite-verifier';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const NOW_MS = Date.parse('2026-12-05T00:00:00.000Z');
const NOW_DATE = new Date(NOW_MS);

describe('CompositeClaimVerifier & freshness regression tests (Phase 4)', () => {
  it('routes unsupported claim types (traffic_condition, civic_infrastructure, medical_fact) to NOT_CHECKED without calling fetch', async () => {
    const fetchMock = vi.fn();
    const verifier = new CompositeClaimVerifier({
      fetchImpl: fetchMock as typeof fetch,
      now: () => NOW_MS,
    });

    for (const claimType of [
      'traffic_condition',
      'civic_infrastructure',
      'medical_fact',
    ] as const) {
      const outcome = await verifier.verifyClaim(
        {
          id: `c-${claimType}`,
          claim: `Sample ${claimType} claim`,
          claimType,
          location: 'Austin, TX',
          eventTime: null,
          sourceHint: null,
        },
        null,
      );
      expect(outcome.kind).toBe('not_checked');
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('deduplicates equivalent claim lookups within CompositeClaimVerifier', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              properties: {
                event: 'Flash Flood Warning',
                status: 'Actual',
                effective: '2026-12-04T22:00:00Z',
                expires: '2026-12-05T04:00:00Z',
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const verifier = new CompositeClaimVerifier({
      fetchImpl: fetchMock as typeof fetch,
      now: () => NOW_MS,
    });

    const claim: ClaimToVerify = {
      id: 'c-dup',
      claim: 'Flash flood warning active in Austin.',
      claimType: 'hazard_alert',
      location: 'Austin, TX',
      eventTime: null,
      sourceHint: null,
    };

    const [r1, r2] = await Promise.all([
      verifier.verifyClaim(claim, null),
      verifier.verifyClaim(claim, null),
    ]);
    expect(r1.kind).toBe('verified');
    expect(r2.kind).toBe('verified');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves historical USGS earthquake as VERIFIED through evaluateClaimsEvidence while rejecting missing/future timestamps even with freshnessOverride', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              id: 'us6000jllz',
              properties: {
                mag: 7.8,
                place: '26 km ENE of Nurdağı, Turkey',
                time: Date.parse('2023-02-06T01:17:34.000Z'),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const verifier = new CompositeClaimVerifier({
      fetchImpl: fetchMock as typeof fetch,
      now: () => NOW_MS,
    });

    const records = await evaluateClaimsEvidence(
      [
        {
          id: 'c-hist',
          claim: 'Major earthquake struck Turkey.',
          claimType: 'hazard_alert',
          location: 'Turkey',
          eventTime: '2023-02-06',
          sourceHint: null,
        },
      ],
      [],
      null,
      verifier,
      NOW_DATE,
    );

    expect(records[0]?.status).toBe('VERIFIED');
    expect(records[0]?.eventOrPublishedAtIso).toBe('2023-02-06T01:17:34.000Z');

    // Guardrail: freshnessOverride MUST NOT bypass missing or future timestamps
    const missingTs = mapVerificationOutcomeToRecord(
      {
        id: 'c-miss',
        claim: 'Test',
        claimType: 'hazard_alert',
        location: null,
        eventTime: null,
        sourceHint: null,
      },
      {
        kind: 'verified',
        sourceName: 'Test',
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: '2026-12-05T00:00:00Z',
        eventOrPublishedAtIso: null,
        freshnessOverride: 'CURRENT',
        details: 'Missing event time',
        limitationReason: null,
      },
      NOW_DATE,
    );
    expect(missingTs.status).toBe('UNAVAILABLE');

    const futureTs = mapVerificationOutcomeToRecord(
      {
        id: 'c-fut',
        claim: 'Test',
        claimType: 'hazard_alert',
        location: null,
        eventTime: null,
        sourceHint: null,
      },
      {
        kind: 'verified',
        sourceName: 'Test',
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: '2026-12-05T00:00:00Z',
        eventOrPublishedAtIso: '2026-12-06T00:00:00Z',
        freshnessOverride: 'CURRENT',
        details: 'Future event time',
        limitationReason: null,
      },
      NOW_DATE,
    );
    expect(futureTs.status).toBe('UNAVAILABLE');
  });

  it('enforces verification time budget and preserves emergency escalation & CRITICAL risk when providers fail', async () => {
    const failingFetch = vi.fn(async () => new Response('Error', { status: 503 }));
    const verifier = new CompositeClaimVerifier({
      fetchImpl: failingFetch as typeof fetch,
      now: () => NOW_MS,
    });

    const extractionPort: ExtractionPort = {
      extractStructuredSignals: async (req) => ({
        model: 'gemini-2.5-flash',
        metadata: {
          requestId: req.requestId,
          receivedAtIso: NOW_DATE.toISOString(),
          hasText: true,
          hasTranscript: false,
          attachmentCount: 0,
          mediaTypes: [],
          totalPayloadBytes: 32,
          userLocationHint: 'Austin, Texas',
        },
        extraction: {
          detectedDomains: ['weather_hazard', 'medical'],
          primaryIntent: 'Emergency help',
          situationSummary: 'User reports chest pain and flood warning.',
          entities: {
            locations: ['Austin'],
            datesAndTimes: [],
            peopleOrGroupsAtRisk: [],
            symptoms: ['chest pain'],
            medications: [],
            hazards: ['flash flood'],
            organizations: [],
            deadlines: [],
          },
          claimsToVerify: [
            {
              id: 'c-1',
              claim: 'Flash flood warning active in Austin.',
              claimType: 'hazard_alert',
              location: 'Austin, Texas',
              eventTime: null,
              sourceHint: null,
            },
          ],
          ambiguitiesAndMissingInfo: [],
          modelInferences: [],
          draftActions: [],
          promptInjectionSignals: { detected: false, notes: [] },
        },
      }),
    };

    const service = new ActionPlanService({
      extractionPort,
      verifierPort: verifier,
      now: () => NOW_DATE,
    });

    const plan = await service.analyzeAndPlan({
      requestId: 'req-p4-emg',
      text: 'Crushing chest pain during flash flood in Austin.',
      userLocationHint: 'Austin, Texas',
      attachments: [],
    });

    expect(plan.emergencyScreen.triggered).toBe(true);
    expect(plan.riskAssessment.level).toBe('CRITICAL');
    expect(plan.evidenceRecords.some((r) => r.status === 'UNAVAILABLE')).toBe(
      true,
    );
  });

  it('returns UNAVAILABLE when budget is exhausted immediately', async () => {
    const fetchMock = vi.fn();
    const verifier = new CompositeClaimVerifier({
      fetchImpl: fetchMock as typeof fetch,
      now: () => NOW_MS,
      totalBudgetMs: 0,
    });

    const res = await verifier.verifyClaim(
      {
        id: 'c-budget',
        claim: 'Earthquake in Japan',
        claimType: 'hazard_alert',
        location: 'Japan',
        eventTime: '2026-12-04',
        sourceHint: null,
      },
      null,
    );
    expect(res.kind).toBe('unavailable');
    expect(res.limitationReason).toContain('budget');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns not_checked without network calls for traffic_condition, civic_infrastructure, and medical_fact claims', async () => {
    const fetchMock = vi.fn();
    const verifier = new CompositeClaimVerifier({
      fetchImpl: fetchMock as typeof fetch,
      now: () => NOW_MS,
    });

    for (const claimType of ['traffic_condition', 'civic_infrastructure', 'medical_fact'] as const) {
      const res = await verifier.verifyClaim(
        {
          id: `c-${claimType}`,
          claim: `Sample ${claimType} claim`,
          claimType,
          location: 'Austin, TX',
          eventTime: '2026-12-04',
          sourceHint: null,
        },
        null,
      );
      expect(res.kind).toBe('not_checked');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to GDACS and returns verified when NWS returns empty for a US flood claim', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.weather.gov')) {
        return new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), { status: 200 });
      }
      if (url.includes('gdacs.org')) {
        return new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {
                  eventtype: 'FL',
                  name: 'Flood in Texas',
                  country: 'United States',
                  fromdate: new Date(NOW_MS - 3600_000).toISOString(),
                  todate: new Date(NOW_MS).toISOString(),
                  iscurrent: true,
                  alertlevel: 'Orange',
                  url: { report: 'https://www.gdacs.org/report.aspx?eventid=1' },
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const verifier = new CompositeClaimVerifier({
      fetchImpl: fetchMock as typeof fetch,
      now: () => NOW_MS,
    });

    const res = await verifier.verifyClaim(
      {
        id: 'c-us-flood',
        claim: 'Flash flood in United States',
        claimType: 'hazard_alert',
        location: 'Austin, TX, United States',
        eventTime: '2026-12-04',
        sourceHint: null,
      },
      'Austin, TX, United States',
    );

    expect(res.kind).toBe('verified');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
