import type { EvidenceStatus } from '@/domain/evidence';
import type { ClaimToVerify, ModelInference } from '@/shared/schemas/analysis';

export type EvidenceFreshness = 'CURRENT' | 'STALE' | 'UNKNOWN';

export interface EvidenceRecord {
  evidenceId: string;
  claimId: string;
  statement: string;
  status: EvidenceStatus;
  sourceName: string | null;
  sourceUrl: string | null;
  coverageScope: string | null;
  retrievedAtIso: string | null;
  eventOrPublishedAtIso: string | null;
  freshness: EvidenceFreshness;
  details: string;
  limitationReason: string | null;
}

export type VerifierOutcomeKind =
  | 'verified'
  | 'contradicted'
  | 'conflicting'
  | 'unavailable'
  | 'unsupported_region'
  | 'empty'
  | 'malformed'
  | 'not_checked';

export interface ClaimVerificationOutcome {
  kind: VerifierOutcomeKind;
  sourceName: string | null;
  sourceUrl: string | null;
  coverageScope: string | null;
  retrievedAtIso: string | null;
  eventOrPublishedAtIso: string | null;
  freshnessOverride?: EvidenceFreshness;
  details: string;
  limitationReason: string | null;
}

export interface ClaimVerifierPort {
  verifyClaim(
    claim: ClaimToVerify,
    locationHint: string | null,
  ): Promise<ClaimVerificationOutcome>;
}

const DEFAULT_STALE_HOURS = 24;

export function evaluateFreshness(
  eventOrPublishedAtIso: string | null,
  now: Date,
  maxAgeHours: number = DEFAULT_STALE_HOURS,
): EvidenceFreshness {
  if (!eventOrPublishedAtIso) {
    return 'UNKNOWN';
  }
  const parsedMs = Date.parse(eventOrPublishedAtIso);
  if (Number.isNaN(parsedMs)) {
    return 'UNKNOWN';
  }
  if (parsedMs > now.getTime()) {
    return 'UNKNOWN';
  }
  const ageHours = (now.getTime() - parsedMs) / (1000 * 60 * 60);
  if (ageHours > maxAgeHours) {
    return 'STALE';
  }
  return 'CURRENT';
}

export function buildUserReportedRecord(
  claimId: string,
  statement: string,
): EvidenceRecord {
  return {
    evidenceId: `ev-user-${claimId}`,
    claimId,
    statement,
    status: 'USER_REPORTED',
    sourceName: 'User-provided input',
    sourceUrl: null,
    coverageScope: 'User narrative',
    retrievedAtIso: null,
    eventOrPublishedAtIso: null,
    freshness: 'UNKNOWN',
    details: 'Directly reported by the user; not independently verified.',
    limitationReason: 'User-reported statements are not external verification.',
  };
}

export function buildModelInferenceRecord(
  inference: ModelInference,
): EvidenceRecord {
  return {
    evidenceId: `ev-inf-${inference.id}`,
    claimId: inference.id,
    statement: inference.inference,
    status: 'MODEL_INFERENCE',
    sourceName: 'Gemini extraction model',
    sourceUrl: null,
    coverageScope: 'Model interpretation',
    retrievedAtIso: null,
    eventOrPublishedAtIso: null,
    freshness: 'UNKNOWN',
    details: `Inferred by model based on: ${inference.basis}`,
    limitationReason: 'Model inference is never treated as verified fact.',
  };
}

export function mapVerificationOutcomeToRecord(
  claim: ClaimToVerify,
  outcome: ClaimVerificationOutcome,
  now: Date = new Date(),
  maxAgeHours: number = DEFAULT_STALE_HOURS,
): EvidenceRecord {
  const baseId = `ev-claim-${claim.id}`;
  const freshness = evaluateFreshness(
    outcome.eventOrPublishedAtIso,
    now,
    maxAgeHours,
  );

  if (outcome.kind === 'not_checked') {
    return {
      evidenceId: baseId,
      claimId: claim.id,
      statement: claim.claim,
      status: 'NOT_CHECKED',
      sourceName: outcome.sourceName,
      sourceUrl: outcome.sourceUrl,
      coverageScope: outcome.coverageScope,
      retrievedAtIso: outcome.retrievedAtIso,
      eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
      freshness: 'UNKNOWN',
      details: outcome.details,
      limitationReason:
        outcome.limitationReason ??
        'No suitable external verification source covers this claim.',
    };
  }

  if (outcome.kind === 'verified') {
    if (!outcome.sourceName || !outcome.retrievedAtIso) {
      return {
        evidenceId: baseId,
        claimId: claim.id,
        statement: claim.claim,
        status: 'UNAVAILABLE',
        sourceName: outcome.sourceName,
        sourceUrl: outcome.sourceUrl,
        coverageScope: outcome.coverageScope,
        retrievedAtIso: outcome.retrievedAtIso,
        eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
        freshness,
        details: outcome.details,
        limitationReason:
          'Source metadata incomplete (missing sourceName or retrievedAtIso); verification rejected.',
      };
    }

    if (
      outcome.freshnessOverride &&
      (!outcome.eventOrPublishedAtIso ||
        Number.isNaN(Date.parse(outcome.eventOrPublishedAtIso)))
    ) {
      return {
        evidenceId: baseId,
        claimId: claim.id,
        statement: claim.claim,
        status: 'UNAVAILABLE',
        sourceName: outcome.sourceName,
        sourceUrl: outcome.sourceUrl,
        coverageScope: outcome.coverageScope,
        retrievedAtIso: outcome.retrievedAtIso,
        eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
        freshness: 'UNKNOWN',
        details: outcome.details,
        limitationReason:
          'Missing or invalid event/publication timestamp; verification rejected.',
      };
    }

    if (
      outcome.eventOrPublishedAtIso &&
      Date.parse(outcome.eventOrPublishedAtIso) > now.getTime()
    ) {
      return {
        evidenceId: baseId,
        claimId: claim.id,
        statement: claim.claim,
        status: 'UNAVAILABLE',
        sourceName: outcome.sourceName,
        sourceUrl: outcome.sourceUrl,
        coverageScope: outcome.coverageScope,
        retrievedAtIso: outcome.retrievedAtIso,
        eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
        freshness: 'UNKNOWN',
        details: outcome.details,
        limitationReason:
          'Event/publication timestamp is in the future and cannot be treated as current verification.',
      };
    }

    const effectiveFreshness = outcome.freshnessOverride ?? freshness;

    if (effectiveFreshness === 'STALE') {
      return {
        evidenceId: baseId,
        claimId: claim.id,
        statement: claim.claim,
        status: 'UNAVAILABLE',
        sourceName: outcome.sourceName,
        sourceUrl: outcome.sourceUrl,
        coverageScope: outcome.coverageScope,
        retrievedAtIso: outcome.retrievedAtIso,
        eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
        freshness: 'STALE',
        details: outcome.details,
        limitationReason:
          'External evidence is stale and cannot be treated as current verification.',
      };
    }

    return {
      evidenceId: baseId,
      claimId: claim.id,
      statement: claim.claim,
      status: 'VERIFIED',
      sourceName: outcome.sourceName,
      sourceUrl: outcome.sourceUrl,
      coverageScope: outcome.coverageScope,
      retrievedAtIso: outcome.retrievedAtIso,
      eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
      freshness: effectiveFreshness,
      details: outcome.details,
      limitationReason: outcome.limitationReason,
    };
  }

  if (outcome.kind === 'contradicted') {
    return {
      evidenceId: baseId,
      claimId: claim.id,
      statement: claim.claim,
      status: 'CONTRADICTED',
      sourceName: outcome.sourceName,
      sourceUrl: outcome.sourceUrl,
      coverageScope: outcome.coverageScope,
      retrievedAtIso: outcome.retrievedAtIso,
      eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
      freshness,
      details: outcome.details,
      limitationReason: outcome.limitationReason,
    };
  }

  if (outcome.kind === 'conflicting') {
    return {
      evidenceId: baseId,
      claimId: claim.id,
      statement: claim.claim,
      status: 'CONFLICTING',
      sourceName: outcome.sourceName,
      sourceUrl: outcome.sourceUrl,
      coverageScope: outcome.coverageScope,
      retrievedAtIso: outcome.retrievedAtIso,
      eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
      freshness,
      details: outcome.details,
      limitationReason:
        outcome.limitationReason ??
        'Credible sources or inputs conflict on this claim.',
    };
  }

  const defaultReasonByKind: Record<
    Exclude<
      VerifierOutcomeKind,
      'verified' | 'contradicted' | 'conflicting' | 'not_checked'
    >,
    string
  > = {
    unavailable: 'External verification source is currently unavailable.',
    unsupported_region:
      'No verified external source is integrated for this region or domain.',
    empty: 'External source returned no matching records.',
    malformed: 'External source returned a malformed response.',
  };

  return {
    evidenceId: baseId,
    claimId: claim.id,
    statement: claim.claim,
    status: 'UNAVAILABLE',
    sourceName: outcome.sourceName,
    sourceUrl: outcome.sourceUrl,
    coverageScope: outcome.coverageScope,
    retrievedAtIso: outcome.retrievedAtIso,
    eventOrPublishedAtIso: outcome.eventOrPublishedAtIso,
    freshness,
    details: outcome.details,
    limitationReason:
      outcome.limitationReason ?? defaultReasonByKind[outcome.kind],
  };
}

export async function evaluateClaimsEvidence(
  claims: readonly ClaimToVerify[],
  inferences: readonly ModelInference[],
  locationHint: string | null,
  verifier?: ClaimVerifierPort,
  now: Date = new Date(),
): Promise<EvidenceRecord[]> {
  const claimRecords = await Promise.all(
    claims.map(async (claim): Promise<EvidenceRecord> => {
      if (!verifier) {
        return {
          evidenceId: `ev-claim-${claim.id}`,
          claimId: claim.id,
          statement: claim.claim,
          status: 'NOT_CHECKED',
          sourceName: null,
          sourceUrl: null,
          coverageScope: null,
          retrievedAtIso: null,
          eventOrPublishedAtIso: null,
          freshness: 'UNKNOWN',
          details: 'Claim extracted for verification; no external check executed.',
          limitationReason: 'External verification adapter not executed.',
        };
      }

      try {
        const outcome = await verifier.verifyClaim(claim, locationHint);
        return mapVerificationOutcomeToRecord(claim, outcome, now);
      } catch {
        return {
          evidenceId: `ev-claim-${claim.id}`,
          claimId: claim.id,
          statement: claim.claim,
          status: 'UNAVAILABLE',
          sourceName: null,
          sourceUrl: null,
          coverageScope: null,
          retrievedAtIso: null,
          eventOrPublishedAtIso: null,
          freshness: 'UNKNOWN',
          details: 'External verification failed due to provider error.',
          limitationReason: 'Verification provider threw an unexpected error.',
        };
      }
    }),
  );

  const records: EvidenceRecord[] = [...claimRecords];

  for (const inf of inferences) {
    records.push(buildModelInferenceRecord(inf));
  }

  return records;
}
