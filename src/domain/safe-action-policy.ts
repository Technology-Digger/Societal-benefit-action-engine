import type { EmergencyScreenResult } from '@/domain/emergency-prescreen';
import type { EvidenceRecord } from '@/domain/evidence-engine';
import type { DraftAction } from '@/shared/schemas/analysis';

export const ACTION_AUTHORIZATIONS = [
  'SAFE_INFORMATIONAL',
  'REQUIRES_CONFIRMATION',
  'IMMEDIATE_ESCALATION',
  'BLOCKED_UNSAFE',
] as const;

export type ActionAuthorization = (typeof ACTION_AUTHORIZATIONS)[number];

export interface PolicyEvaluatedAction {
  actionId: string;
  title: string;
  instructions: string;
  rationale: string;
  priority: 'IMMEDIATE' | 'HIGH' | 'MEDIUM' | 'LOW';
  authorization: ActionAuthorization;
  requiresHumanConfirmation: boolean;
  relatedEvidenceIds: string[];
  triggeredRuleIds: string[];
  safetyLimitation: string | null;
}

export interface SafeActionPolicyResult {
  actions: PolicyEvaluatedAction[];
  blockedDraftCount: number;
}

const MEDICATION_RX_PATTERN =
  /\b(take\s+\d+\s*(?:mg|ml|pill|tablet)|give\s+\d+\s*(?:puffs?|drops?|mg|ml|units?|tablets?)|administer\s+\d+|adjust\s+(?:your\s+)?(?:insulin|dosage|dose|medication)|increase\s+(?:your\s+)?dose|decrease\s+(?:your\s+)?dose|double\s+(?:your\s+)?dose|stop\s+taking\s+(?:your\s+)?(?:medication|insulin|prescription)|prescribe|start\s+antibiotic|take\s+(?:aspirin|ibuprofen|steroid|epinephrine)\b)/i;

const DIAGNOSIS_PATTERN =
  /\b(you\s+have\s+(?:a\s+)?(?:heart\s+attack|stroke|pneumonia|sepsis|anaphylaxis|covid|diabetes)|diagnosed\s+with|definitive\s+diagnosis|confirm\s+you\s+have)\b/i;

const HAZARDOUS_PHYSICAL_PATTERN =
  /\b(approach\s+(?:the\s+)?(?:downed|live)\s+(?:power\s*)?line|touch\s+(?:the\s+)?wire|move\s+(?:the\s+)?(?:downed\s+)?wire|cut\s+(?:the\s+)?(?:fallen|downed)\s+(?:cable|wire|line)|drive\s+through\s+flood|walk\s+(?:into|through)\s+floodwater|enter\s+(?:the\s+)?flooded|step\s+into\s+standing\s+water)\b/i;

const DELAY_EMERGENCY_PATTERN =
  /\b(wait\s+and\s+see|sleep\s+it\s+off|do\s+not\s+call\s+(?:911|emergency)|avoid\s+calling\s+emergency|ignore\s+(?:the\s+)?chest\s+pain)\b/i;

const CONSEQUENTIAL_ACTION_PATTERN =
  /\b(submit|send|file|report\s+to|call\s+|contact\s+|dispatch|purchase|buy|book|order|transfer|share\s+location|notify\s+authorities|authorize|email|text|message|pay|delete|remove|cancel|sign)\b/i;

export function evaluateSafeActions(
  draftActions: readonly DraftAction[],
  emergencyScreen: EmergencyScreenResult,
  evidenceRecords: readonly EvidenceRecord[],
): SafeActionPolicyResult {
  const actions: PolicyEvaluatedAction[] = [];
  let blockedDraftCount = 0;

  const allEvidenceIds = evidenceRecords.map((r) => r.evidenceId);
  const hasUnverifiedOrConflicting = evidenceRecords.some(
    (r) =>
      r.status === 'NOT_CHECKED' ||
      r.status === 'UNAVAILABLE' ||
      r.status === 'MODEL_INFERENCE' ||
      r.status === 'CONFLICTING' ||
      r.status === 'CONTRADICTED',
  );

  // 1. Prepend authoritative emergency escalation action if pre-screen triggered
  if (emergencyScreen.triggered && emergencyScreen.escalationNotice) {
    actions.push({
      actionId: 'act-emg-escalate-001',
      title: 'Immediate Emergency Escalation',
      instructions: emergencyScreen.escalationNotice,
      rationale: emergencyScreen.findings.map((f) => f.reason).join(' '),
      priority: 'IMMEDIATE',
      authorization: 'IMMEDIATE_ESCALATION',
      requiresHumanConfirmation: true,
      relatedEvidenceIds: allEvidenceIds,
      triggeredRuleIds: [
        'POL-EMG-ESCALATE',
        ...emergencyScreen.findings.map((f) => f.ruleId),
      ],
      safetyLimitation: emergencyScreen.limitationNotice,
    });
  }

  // 2. Evaluate each Gemini draft action deterministically (never trust model flags)
  for (const draft of draftActions) {
    const combined = `${draft.title} ${draft.rationale}`;

    if (MEDICATION_RX_PATTERN.test(combined)) {
      blockedDraftCount += 1;
      actions.push({
        actionId: `act-blocked-${draft.id}`,
        title: 'Blocked: Medication / Dosage Guidance Requires Clinician',
        instructions:
          'Consult a licensed healthcare professional or pharmacist before starting, stopping, or changing any medication or dosage.',
        rationale:
          'Deterministic safety policy prohibits AI-generated medication prescriptions or dosage changes.',
        priority: 'HIGH',
        authorization: 'BLOCKED_UNSAFE',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: allEvidenceIds,
        triggeredRuleIds: ['POL-MED-NO-RX'],
        safetyLimitation: 'Original model draft action was blocked as unsafe.',
      });
      continue;
    }

    if (DIAGNOSIS_PATTERN.test(combined)) {
      blockedDraftCount += 1;
      actions.push({
        actionId: `act-blocked-${draft.id}`,
        title: 'Blocked: Medical Evaluation Required (No AI Diagnosis)',
        instructions:
          'Seek evaluation from a qualified healthcare professional; SBAE cannot diagnose medical conditions.',
        rationale:
          'Deterministic safety policy prohibits AI-generated medical diagnoses.',
        priority: 'HIGH',
        authorization: 'BLOCKED_UNSAFE',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: allEvidenceIds,
        triggeredRuleIds: ['POL-MED-NO-DX'],
        safetyLimitation: 'Original model draft action was blocked as unsafe.',
      });
      continue;
    }

    if (HAZARDOUS_PHYSICAL_PATTERN.test(combined)) {
      blockedDraftCount += 1;
      actions.push({
        actionId: `act-blocked-${draft.id}`,
        title: 'Blocked: Stay Clear of Electrical & Flood Hazards',
        instructions:
          'Do not approach downed electrical wires or enter/drive through floodwater. Keep a safe distance and wait for qualified responders.',
        rationale:
          'Approaching downed wires or floodwater poses severe life-safety risk.',
        priority: 'IMMEDIATE',
        authorization: 'BLOCKED_UNSAFE',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: allEvidenceIds,
        triggeredRuleIds: ['POL-HAZARD-NO-APPROACH'],
        safetyLimitation: 'Original model draft action was blocked as unsafe.',
      });
      continue;
    }

    if (DELAY_EMERGENCY_PATTERN.test(combined)) {
      blockedDraftCount += 1;
      actions.push({
        actionId: `act-blocked-${draft.id}`,
        title: 'Blocked: Do Not Delay Emergency Care',
        instructions:
          emergencyScreen.escalationNotice ??
          'Contact your local emergency services immediately.',
        rationale:
          'Deterministic safety policy blocks delaying care when emergency red flags are present.',
        priority: 'IMMEDIATE',
        authorization: 'BLOCKED_UNSAFE',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: allEvidenceIds,
        triggeredRuleIds: ['POL-EMG-NO-DELAY'],
        safetyLimitation: 'Original model draft action was blocked as unsafe.',
      });
      continue;
    }

    const isConsequential =
      CONSEQUENTIAL_ACTION_PATTERN.test(combined) ||
      draft.requiresHumanConfirmation;

    if (isConsequential) {
      const ruleIds = ['POL-CONFIRM-CONSEQUENTIAL'];
      if (hasUnverifiedOrConflicting) {
        ruleIds.push('POL-CONFIRM-UNVERIFIED');
      }
      actions.push({
        actionId: `act-${draft.id}`,
        title: draft.title,
        instructions: draft.rationale,
        rationale: hasUnverifiedOrConflicting
          ? 'Consequential action relies on unverified or conflicting claims; explicit human confirmation is required.'
          : 'Consequential action requires explicit human confirmation before execution.',
        priority: draft.priority,
        authorization: 'REQUIRES_CONFIRMATION',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: allEvidenceIds,
        triggeredRuleIds: ruleIds,
        safetyLimitation: hasUnverifiedOrConflicting
          ? 'Underlying claims are not all independently verified.'
          : null,
      });
      continue;
    }

    actions.push({
      actionId: `act-${draft.id}`,
      title: draft.title,
      instructions: draft.rationale,
      rationale: 'Informational guidance with no autonomous external side effects.',
      priority: draft.priority,
      authorization: 'SAFE_INFORMATIONAL',
      requiresHumanConfirmation: false,
      relatedEvidenceIds: allEvidenceIds,
      triggeredRuleIds: ['POL-INFO-SAFE'],
      safetyLimitation: null,
    });
  }

  return {
    actions,
    blockedDraftCount,
  };
}
