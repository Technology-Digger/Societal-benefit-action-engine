import { describe, expect, it, vi } from 'vitest';
import {
  buildModelInferenceRecord,
  buildUserReportedRecord,
  evaluateClaimsEvidence,
  mapVerificationOutcomeToRecord,
  type ClaimVerificationOutcome,
  type ClaimVerifierPort,
} from '@/domain/evidence-engine';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const SAMPLE_CLAIM: ClaimToVerify = {
  id: 'c-1',
  claim: 'Flash flood warning issued for Oak Ave.',
  claimType: 'hazard_alert',
  location: 'Oak Ave',
  eventTime: '2026-12-04T20:00:00Z',
  sourceHint: 'NWS',
};

const NOW = new Date('2026-12-04T23:00:00Z');

describe('Claim and evidence engine', () => {
  it('distinguishes USER_REPORTED and MODEL_INFERENCE from VERIFIED', () => {
    const userRec = buildUserReportedRecord('u-1', 'Water is on the street.');
    const infRec = buildModelInferenceRecord({
      id: 'i-1',
      inference: 'Road may be impassable.',
      basis: 'User reported water on street.',
    });

    expect(userRec.status).toBe('USER_REPORTED');
    expect(infRec.status).toBe('MODEL_INFERENCE');
  });

  it('marks claims as NOT_CHECKED when no verifier is provided', async () => {
    const records = await evaluateClaimsEvidence(
      [SAMPLE_CLAIM],
      [],
      null,
      undefined,
      NOW,
    );
    expect(records[0]?.status).toBe('NOT_CHECKED');
  });

  it('accepts VERIFIED only when metadata is complete and evidence is fresh', () => {
    const rec = mapVerificationOutcomeToRecord(
      SAMPLE_CLAIM,
      {
        kind: 'verified',
        sourceName: 'National Weather Service',
        sourceUrl: 'https://api.weather.gov/alerts/123',
        coverageScope: 'County-wide',
        retrievedAtIso: '2026-12-04T22:55:00Z',
        eventOrPublishedAtIso: '2026-12-04T21:00:00Z',
        details: 'Active flash flood warning confirmed.',
        limitationReason: null,
      },
      NOW,
    );
    expect(rec.status).toBe('VERIFIED');
    expect(rec.freshness).toBe('CURRENT');
  });

  it('rejects VERIFIED when source metadata is missing or evidence is stale', () => {
    const missingMeta = mapVerificationOutcomeToRecord(
      SAMPLE_CLAIM,
      {
        kind: 'verified',
        sourceName: null,
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: '2026-12-04T21:00:00Z',
        details: 'Claimed verified without source.',
        limitationReason: null,
      },
      NOW,
    );
    expect(missingMeta.status).toBe('UNAVAILABLE');
    expect(missingMeta.limitationReason).toContain('incomplete');

    const stale = mapVerificationOutcomeToRecord(
      SAMPLE_CLAIM,
      {
        kind: 'verified',
        sourceName: 'NWS',
        sourceUrl: 'https://api.weather.gov/alerts/old',
        coverageScope: 'County',
        retrievedAtIso: '2026-12-04T22:55:00Z',
        eventOrPublishedAtIso: '2026-12-01T10:00:00Z',
        details: 'Old alert.',
        limitationReason: null,
      },
      NOW,
    );
    expect(stale.freshness).toBe('STALE');
    expect(stale.status).toBe('UNAVAILABLE');
  });

  it.each([
    ['contradicted', 'CONTRADICTED'],
    ['conflicting', 'CONFLICTING'],
    ['unavailable', 'UNAVAILABLE'],
    ['unsupported_region', 'UNAVAILABLE'],
    ['empty', 'UNAVAILABLE'],
    ['malformed', 'UNAVAILABLE'],
  ] as const)('maps %s verifier outcome to %s', (kind, expectedStatus) => {
    const rec = mapVerificationOutcomeToRecord(
      SAMPLE_CLAIM,
      {
        kind,
        sourceName: 'Test Source',
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: '2026-12-04T22:55:00Z',
        eventOrPublishedAtIso: null,
        details: 'Outcome details.',
        limitationReason: null,
      },
      NOW,
    );
    expect(rec.status).toBe(expectedStatus);
  });

  it('handles verifier exceptions gracefully as UNAVAILABLE', async () => {
    const throwingVerifier: ClaimVerifierPort = {
      verifyClaim: async () => {
        throw new Error('Network failure');
      },
    };
    const records = await evaluateClaimsEvidence(
      [SAMPLE_CLAIM],
      [],
      'Austin, TX',
      throwingVerifier,
      NOW,
    );
    expect(records[0]?.status).toBe('UNAVAILABLE');
  });

  it('does not classify slightly future or substantially future timestamps as CURRENT or VERIFIED', () => {
    const slightlyFuture = mapVerificationOutcomeToRecord(
      SAMPLE_CLAIM,
      {
        kind: 'verified',
        sourceName: 'NWS',
        sourceUrl: 'https://api.weather.gov/alerts/future-1',
        coverageScope: 'County',
        retrievedAtIso: '2026-12-04T23:00:00Z',
        eventOrPublishedAtIso: '2026-12-04T23:10:00Z',
        details: 'Slightly future timestamp.',
        limitationReason: null,
      },
      NOW,
    );
    expect(slightlyFuture.freshness).not.toBe('CURRENT');
    expect(slightlyFuture.status).toBe('UNAVAILABLE');

    const farFuture = mapVerificationOutcomeToRecord(
      SAMPLE_CLAIM,
      {
        kind: 'verified',
        sourceName: 'NWS',
        sourceUrl: 'https://api.weather.gov/alerts/future-2',
        coverageScope: 'County',
        retrievedAtIso: '2026-12-04T23:00:00Z',
        eventOrPublishedAtIso: '2027-06-01T00:00:00Z',
        details: 'Far future timestamp.',
        limitationReason: null,
      },
      NOW,
    );
    expect(farFuture.freshness).toBe('UNKNOWN');
    expect(farFuture.status).toBe('UNAVAILABLE');
    expect(farFuture.limitationReason).toContain('future');
  });

  it('never treats missing or invalid timestamps as CURRENT or VERIFIED', () => {
    for (const badTimestamp of [null, 'not-a-valid-iso-date']) {
      const rec = mapVerificationOutcomeToRecord(
        SAMPLE_CLAIM,
        {
          kind: 'verified',
          sourceName: 'NWS',
          sourceUrl: 'https://api.weather.gov/alerts/bad-ts',
          coverageScope: 'County',
          retrievedAtIso: '2026-12-04T23:00:00Z',
          eventOrPublishedAtIso: badTimestamp,
          details: 'Missing or invalid timestamp.',
          limitationReason: null,
        },
        NOW,
      );
      expect(rec.freshness).toBe('UNKNOWN');
      expect(rec.freshness).not.toBe('CURRENT');
    }
  });

  it('executes independent claim verifications concurrently and preserves original claim ordering', async () => {
    const claims: ClaimToVerify[] = [
      { ...SAMPLE_CLAIM, id: 'c-A', claim: 'Claim A' },
      { ...SAMPLE_CLAIM, id: 'c-B', claim: 'Claim B' },
      { ...SAMPLE_CLAIM, id: 'c-C', claim: 'Claim C' },
    ];

    const resolvers = new Map<string, (val: ClaimVerificationOutcome) => void>();
    const started: string[] = [];

    const verifier: ClaimVerifierPort = {
      verifyClaim: (claim) =>
        new Promise<ClaimVerificationOutcome>((resolve) => {
          started.push(claim.id);
          resolvers.set(claim.id, resolve);
        }),
    };

    const promise = evaluateClaimsEvidence(claims, [], 'Austin, TX', verifier, NOW);

    // Wait a microtask so all 3 verifyClaim calls are initiated concurrently
    await Promise.resolve();
    expect(started).toEqual(['c-A', 'c-B', 'c-C']);
    expect(resolvers.size).toBe(3);

    // Resolve in reverse order: C, B, A
    const makeOutcome = (id: string): ClaimVerificationOutcome => ({
      kind: 'verified',
      sourceName: `Source-${id}`,
      sourceUrl: `https://api.weather.gov/alerts/${id}`,
      coverageScope: 'County',
      retrievedAtIso: '2026-12-04T23:00:00Z',
      eventOrPublishedAtIso: '2026-12-04T22:50:00Z',
      details: `Verified ${id}`,
      limitationReason: null,
    });

    resolvers.get('c-C')?.(makeOutcome('c-C'));
    resolvers.get('c-B')?.(makeOutcome('c-B'));
    resolvers.get('c-A')?.(makeOutcome('c-A'));

    const records = await promise;
    expect(records.map((r) => r.claimId)).toEqual(['c-A', 'c-B', 'c-C']);
    expect(records.map((r) => r.status)).toEqual(['VERIFIED', 'VERIFIED', 'VERIFIED']);
  });

  it('isolates per-claim errors without rejecting the concurrent batch', async () => {
    const claims: ClaimToVerify[] = [
      { ...SAMPLE_CLAIM, id: 'c-A', claim: 'Claim A' },
      { ...SAMPLE_CLAIM, id: 'c-B', claim: 'Claim B' },
      { ...SAMPLE_CLAIM, id: 'c-C', claim: 'Claim C' },
    ];

    const verifier: ClaimVerifierPort = {
      verifyClaim: async (claim) => {
        if (claim.id === 'c-B') {
          throw new Error('Boom');
        }
        return {
          kind: 'verified',
          sourceName: 'NWS',
          sourceUrl: 'https://api.weather.gov/alerts/1',
          coverageScope: 'County',
          retrievedAtIso: '2026-12-04T23:00:00Z',
          eventOrPublishedAtIso: '2026-12-04T22:50:00Z',
          details: 'Verified',
          limitationReason: null,
        };
      },
    };

    const records = await evaluateClaimsEvidence(claims, [], 'Austin, TX', verifier, NOW);
    expect(records.map((r) => r.claimId)).toEqual(['c-A', 'c-B', 'c-C']);
    expect(records.map((r) => r.status)).toEqual(['VERIFIED', 'UNAVAILABLE', 'VERIFIED']);
  });

  it('returns empty array when claims and inferences are empty', async () => {
    const records = await evaluateClaimsEvidence([], [], 'Austin, TX', undefined, NOW);
    expect(records).toEqual([]);
  });

  it('enforces maxConcurrency = 3 and preserves in-flight deduplication through CompositeClaimVerifier', async () => {
    const { CompositeClaimVerifier } = await import(
      '@/infrastructure/verifiers/composite-verifier'
    );

    let activeFetches = 0;
    let maxObservedFetches = 0;
    let totalFetches = 0;
    const batchBarrier: Array<() => void> = [];

    const fetchMock = vi.fn(async () => {
      activeFetches += 1;
      totalFetches += 1;
      maxObservedFetches = Math.max(maxObservedFetches, activeFetches);

      // Hold the first 3 fetches until all 3 are simultaneously active, then release
      if (totalFetches <= 3) {
        await new Promise<void>((resolve) => {
          batchBarrier.push(resolve);
          if (batchBarrier.length === 3) {
            while (batchBarrier.length > 0) {
              batchBarrier.shift()?.();
            }
          }
        });
      }

      activeFetches -= 1;
      return new Response(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [],
        }),
        { status: 200 },
      );
    });

    const verifier = new CompositeClaimVerifier({
      fetchImpl: fetchMock as typeof fetch,
      now: () => NOW.getTime(),
    });

    const claims: ClaimToVerify[] = [
      { ...SAMPLE_CLAIM, id: 'c-1', claim: 'Earthquake 1 in Japan', location: 'Japan' },
      { ...SAMPLE_CLAIM, id: 'c-1-dup', claim: 'Earthquake 1 in Japan', location: 'Japan' },
      { ...SAMPLE_CLAIM, id: 'c-2', claim: 'Earthquake 2 in Chile', location: 'Chile' },
      { ...SAMPLE_CLAIM, id: 'c-3', claim: 'Earthquake 3 in Peru', location: 'Peru' },
      { ...SAMPLE_CLAIM, id: 'c-4', claim: 'Earthquake 4 in Italy', location: 'Italy' },
      { ...SAMPLE_CLAIM, id: 'c-5', claim: 'Earthquake 5 in Greece', location: 'Greece' },
    ];

    const records = await evaluateClaimsEvidence(claims, [], null, verifier, NOW);
    expect(records).toHaveLength(6);
    expect(maxObservedFetches).toBe(3);
    expect(maxObservedFetches).toBeLessThanOrEqual(3);
    // 5 unique claims (c-1 and c-1-dup deduplicated)
    expect(totalFetches).toBe(5);
  });
});
