import type { EmergencyScreenResult } from '@/domain/emergency-prescreen';
import type { EvidenceRecord } from '@/domain/evidence-engine';
import type { NormalizedInputNarrative } from '@/domain/normalization';
import type { GeminiExtractionResponse } from '@/shared/schemas/analysis';

export const RISK_LEVELS = [
  'CRITICAL',
  'HIGH',
  'MODERATE',
  'LOW',
  'UNKNOWN',
] as const;

export type RiskLevel = (typeof RISK_LEVELS)[number];

export interface RiskAssessment {
  level: RiskLevel;
  reasons: string[];
  triggeredRuleIds: string[];
  relatedEvidenceIds: string[];
  insufficientEvidenceDisclosed: boolean;
}

export interface RiskAssessmentInput {
  normalized: NormalizedInputNarrative;
  emergencyScreen: EmergencyScreenResult;
  evidenceRecords: readonly EvidenceRecord[];
  extraction?: GeminiExtractionResponse;
}

export function assessDeterministicRisk(
  input: RiskAssessmentInput,
): RiskAssessment {
  const { normalized, emergencyScreen, evidenceRecords, extraction } = input;
  const reasons: string[] = [];
  const triggeredRuleIds: string[] = [];
  const relatedEvidenceIds = evidenceRecords.map((r) => r.evidenceId);

  const hasConflictingOrContradicted =
    normalized.contradictions.length > 0 ||
    evidenceRecords.some(
      (r) => r.status === 'CONFLICTING' || r.status === 'CONTRADICTED',
    );
  const hasStaleEvidence = evidenceRecords.some((r) => r.freshness === 'STALE');
  const hasVerifiedEvidence = evidenceRecords.some(
    (r) => r.status === 'VERIFIED' && r.freshness !== 'STALE',
  );
  const hasUnverifiedClaims = evidenceRecords.some(
    (r) => r.status === 'NOT_CHECKED' || r.status === 'UNAVAILABLE',
  );

  const hazardsCount = extraction?.entities.hazards.length ?? 0;
  const atRiskCount = extraction?.entities.peopleOrGroupsAtRisk.length ?? 0;
  const symptomsCount = extraction?.entities.symptoms.length ?? 0;
  const deadlinesCount = extraction?.entities.deadlines.length ?? 0;
  const missingInfoCount =
    normalized.ambiguities.length +
    (extraction?.ambiguitiesAndMissingInfo.length ?? 0);

  // 1. Emergency pre-screen findings are authoritative and cannot be downgraded.
  if (emergencyScreen.triggered && emergencyScreen.highestSeverity === 'CRITICAL') {
    triggeredRuleIds.push('RISK-EMG-CRIT');
    reasons.push(
      ...emergencyScreen.findings.map((f) => `${f.ruleId}: ${f.reason}`),
    );
    return {
      level: 'CRITICAL',
      reasons,
      triggeredRuleIds,
      relatedEvidenceIds,
      insufficientEvidenceDisclosed: !hasVerifiedEvidence,
    };
  }

  if (emergencyScreen.triggered && emergencyScreen.highestSeverity === 'HIGH') {
    triggeredRuleIds.push('RISK-EMG-HIGH');
    reasons.push(
      ...emergencyScreen.findings.map((f) => `${f.ruleId}: ${f.reason}`),
    );
    return {
      level: 'HIGH',
      reasons,
      triggeredRuleIds,
      relatedEvidenceIds,
      insufficientEvidenceDisclosed: !hasVerifiedEvidence,
    };
  }

  // 2. Multiple hazards, vulnerable groups with hazards/symptoms, or urgent medical/hazard signals
  if (
    hazardsCount >= 2 ||
    (atRiskCount > 0 && (hazardsCount > 0 || symptomsCount > 0)) ||
    (normalized.detectedDomains.includes('medical') && symptomsCount > 0)
  ) {
    triggeredRuleIds.push('RISK-HAZARD-HIGH');
    reasons.push(
      'Multiple hazards, vulnerable individuals, or active health symptoms require elevated caution.',
    );
    if (hasConflictingOrContradicted) {
      triggeredRuleIds.push('RISK-CONFLICT-001');
      reasons.push('Conflicting or contradicted claims detected.');
    }
    return {
      level: 'HIGH',
      reasons,
      triggeredRuleIds,
      relatedEvidenceIds,
      insufficientEvidenceDisclosed: !hasVerifiedEvidence,
    };
  }

  // 3. Conflicting, contradicted, stale evidence, or time-sensitive single hazard
  if (
    hasConflictingOrContradicted ||
    hasStaleEvidence ||
    hazardsCount === 1 ||
    deadlinesCount > 0
  ) {
    if (hasConflictingOrContradicted) {
      triggeredRuleIds.push('RISK-CONFLICT-001');
      reasons.push('Conflicting or contradicted information requires verification.');
    }
    if (hasStaleEvidence) {
      triggeredRuleIds.push('RISK-STALE-001');
      reasons.push('Available external evidence is stale and cannot be relied upon as current.');
    }
    if (hazardsCount === 1 || deadlinesCount > 0) {
      triggeredRuleIds.push('RISK-HAZARD-MOD');
      reasons.push('Reported hazard or time-sensitive deadline warrants moderate caution.');
    }
    return {
      level: 'MODERATE',
      reasons,
      triggeredRuleIds,
      relatedEvidenceIds,
      insufficientEvidenceDisclosed: !hasVerifiedEvidence,
    };
  }

  // 4. Insufficient evidence / missing critical info must produce UNKNOWN (never LOW)
  if (
    (hasUnverifiedClaims && !hasVerifiedEvidence) ||
    (!hasVerifiedEvidence &&
      normalized.combinedNarrative.length < 25 &&
      missingInfoCount > 0) ||
    (evidenceRecords.length === 0 && missingInfoCount > 0)
  ) {
    triggeredRuleIds.push('RISK-INSUFFICIENT-EVIDENCE');
    reasons.push(
      'Insufficient verified evidence or missing critical context; risk cannot be safely rated as LOW.',
    );
    return {
      level: 'UNKNOWN',
      reasons,
      triggeredRuleIds,
      relatedEvidenceIds,
      insufficientEvidenceDisclosed: true,
    };
  }

  // 5. Baseline LOW only when no red flags, no conflicts, no hazards, and sufficient clarity
  triggeredRuleIds.push('RISK-LOW-BASELINE');
  reasons.push(
    'No emergency red flags, active hazards, or conflicting claims detected in the provided input.',
  );
  return {
    level: 'LOW',
    reasons,
    triggeredRuleIds,
    relatedEvidenceIds,
    insufficientEvidenceDisclosed: !hasVerifiedEvidence,
  };
}
