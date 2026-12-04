import { z } from 'zod';
import { ActionPlanContractSchema } from '@/shared/schemas/action-plan';
import { DomainCategorySchema } from '@/shared/schemas/analysis';
import { EvidenceStatusSchema } from '@/shared/schemas/evidence';
import { RISK_LEVELS } from '@/domain/risk-engine';
import { ACTION_AUTHORIZATIONS } from '@/domain/safe-action-policy';

export const RiskLevelSchema = z.enum(RISK_LEVELS);
export const ActionAuthorizationSchema = z.enum(ACTION_AUTHORIZATIONS);

export const EmergencyFindingSchema = z
  .object({
    ruleId: z.string().min(1),
    category: z.string().min(1),
    severity: z.enum(['CRITICAL', 'HIGH']),
    reason: z.string().min(1),
    matchedEvidence: z.string().min(1),
  })
  .strict();

export const EmergencyScreenResultSchema = z
  .object({
    triggered: z.boolean(),
    highestSeverity: z.enum(['CRITICAL', 'HIGH']).nullable(),
    findings: z.array(EmergencyFindingSchema),
    escalationNotice: z.string().min(1).nullable(),
    limitationNotice: z.string().min(1),
  })
  .strict();

export const EvidenceRecordSchema = z
  .object({
    evidenceId: z.string().min(1),
    claimId: z.string().min(1),
    statement: z.string().min(1),
    status: EvidenceStatusSchema,
    sourceName: z.string().min(1).nullable(),
    sourceUrl: z.string().min(1).nullable(),
    coverageScope: z.string().min(1).nullable(),
    retrievedAtIso: z.string().min(1).nullable(),
    eventOrPublishedAtIso: z.string().min(1).nullable(),
    freshness: z.enum(['CURRENT', 'STALE', 'UNKNOWN']),
    details: z.string().min(1),
    limitationReason: z.string().min(1).nullable(),
  })
  .strict();

export const RiskAssessmentSchema = z
  .object({
    level: RiskLevelSchema,
    reasons: z.array(z.string().min(1)).min(1),
    triggeredRuleIds: z.array(z.string().min(1)).min(1),
    relatedEvidenceIds: z.array(z.string().min(1)),
    insufficientEvidenceDisclosed: z.boolean(),
  })
  .strict();

export const PolicyEvaluatedActionSchema = z
  .object({
    actionId: z.string().min(1),
    title: z.string().min(1),
    instructions: z.string().min(1),
    rationale: z.string().min(1),
    priority: z.enum(['IMMEDIATE', 'HIGH', 'MEDIUM', 'LOW']),
    authorization: ActionAuthorizationSchema,
    requiresHumanConfirmation: z.boolean(),
    relatedEvidenceIds: z.array(z.string().min(1)),
    triggeredRuleIds: z.array(z.string().min(1)).min(1),
    safetyLimitation: z.string().min(1).nullable(),
  })
  .strict();

export const EvaluatedActionPlanSchema = ActionPlanContractSchema.extend({
  primaryDomain: DomainCategorySchema,
  secondaryDomains: z.array(DomainCategorySchema),
  userReportedStatements: z.array(z.string().min(1)),
  evidenceRecords: z.array(EvidenceRecordSchema),
  missingInformationAndQuestions: z.array(z.string().min(1)),
  emergencyScreen: EmergencyScreenResultSchema,
  riskAssessment: RiskAssessmentSchema,
  actions: z.array(PolicyEvaluatedActionSchema),
  requiresHumanConfirmation: z.boolean(),
  limitations: z.array(z.string().min(1)).min(1),
  processingTimeMs: z.number().nonnegative(),
}).strict();

export type EvaluatedActionPlan = z.infer<typeof EvaluatedActionPlanSchema>;

export function parseEvaluatedActionPlan(raw: unknown) {
  return EvaluatedActionPlanSchema.safeParse(raw);
}
