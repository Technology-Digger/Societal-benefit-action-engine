export const EVIDENCE_STATUSES = [
  'USER_REPORTED',
  'MODEL_INFERENCE',
  'VERIFIED',
  'CONTRADICTED',
  'CONFLICTING',
  'UNAVAILABLE',
  'NOT_CHECKED',
] as const;

export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];

export interface EvidenceClaim {
  id: string;
  statement: string;
  status: EvidenceStatus;
  sourceNote?: string;
}

/**
 * Only claims explicitly marked VERIFIED count as independently verified.
 * Model inferences, unavailable checks, and user reports are never treated as verified.
 */
export function isIndependentlyVerified(status: EvidenceStatus): boolean {
  return status === 'VERIFIED';
}
