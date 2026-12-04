import { z } from 'zod';
import { EvidenceClaimSchema } from '@/shared/schemas/evidence';
import {
  GeminiExtractionResponseSchema,
  NormalizedInputMetadataSchema,
} from '@/shared/schemas/analysis';

export const ActionPlanContractSchema = z
  .object({
    contractVersion: z.literal('1.0'),
    requestMetadata: NormalizedInputMetadataSchema,
    extraction: GeminiExtractionResponseSchema,
    evidenceClaims: z.array(EvidenceClaimSchema).max(50),
    disclosures: z.array(z.string().trim().min(1).max(400)).min(1).max(10),
    generatedAtIso: z.iso.datetime(),
  })
  .strict();

export type ActionPlanContract = z.infer<typeof ActionPlanContractSchema>;

export function parseActionPlanContract(raw: unknown) {
  return ActionPlanContractSchema.safeParse(raw);
}
