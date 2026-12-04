import { z } from 'zod';
import { EVIDENCE_STATUSES } from '@/domain/evidence';

export const EvidenceStatusSchema = z.enum(EVIDENCE_STATUSES);

export const EvidenceClaimSchema = z.object({
  id: z.string().min(1, 'Claim id is required'),
  statement: z.string().min(1, 'Claim statement is required'),
  status: EvidenceStatusSchema,
  sourceNote: z.string().min(1).optional(),
});

export type EvidenceClaimInput = z.input<typeof EvidenceClaimSchema>;
export type EvidenceClaimOutput = z.infer<typeof EvidenceClaimSchema>;

export function parseEvidenceClaim(raw: unknown) {
  return EvidenceClaimSchema.safeParse(raw);
}
