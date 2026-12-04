import { describe, expect, it } from 'vitest';
import {
  buildModelInferenceRecord,
  buildUserReportedRecord,
  evaluateClaimsEvidence,
  mapVerificationOutcomeToRecord,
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
});
