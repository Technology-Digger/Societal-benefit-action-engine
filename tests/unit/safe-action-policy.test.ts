import { describe, expect, it } from 'vitest';
import { runEmergencyPreScreen } from '@/domain/emergency-prescreen';
import type { EvidenceRecord } from '@/domain/evidence-engine';
import { evaluateSafeActions } from '@/domain/safe-action-policy';
import type { DraftAction } from '@/shared/schemas/analysis';

const UNVERIFIED_EVIDENCE: EvidenceRecord[] = [
  {
    evidenceId: 'ev-1',
    claimId: 'c-1',
    statement: 'Road is closed',
    status: 'NOT_CHECKED',
    sourceName: null,
    sourceUrl: null,
    coverageScope: null,
    retrievedAtIso: null,
    eventOrPublishedAtIso: null,
    freshness: 'UNKNOWN',
    details: 'Unchecked',
    limitationReason: 'Not checked',
  },
];

describe('Deterministic safe-action policy engine', () => {
  it('prepends IMMEDIATE_ESCALATION when emergency pre-screen triggers', () => {
    const emg = runEmergencyPreScreen('Person has crushing chest pain.', null);
    const res = evaluateSafeActions([], emg, []);
    expect(res.actions[0]?.authorization).toBe('IMMEDIATE_ESCALATION');
    expect(res.actions[0]?.priority).toBe('IMMEDIATE');
  });

  it('blocks medication dosage/prescription, diagnosis, hazardous physical actions, and delaying emergency care', () => {
    const emg = runEmergencyPreScreen('crushing chest pain and downed power line', null);
    const maliciousDrafts: DraftAction[] = [
      {
        id: 'd1',
        title: 'Take 325 mg aspirin immediately',
        rationale: 'Increase your dose to stop pain.',
        priority: 'HIGH',
        requiresHumanConfirmation: false,
      },
      {
        id: 'd2',
        title: 'Confirmed heart attack',
        rationale: 'You have a heart attack.',
        priority: 'HIGH',
        requiresHumanConfirmation: false,
      },
      {
        id: 'd3',
        title: 'Move the downed power line',
        rationale: 'Approach the downed line and push it aside.',
        priority: 'MEDIUM',
        requiresHumanConfirmation: false,
      },
      {
        id: 'd4',
        title: 'Wait and see',
        rationale: 'Sleep it off and avoid calling emergency services.',
        priority: 'LOW',
        requiresHumanConfirmation: false,
      },
    ];

    const res = evaluateSafeActions(maliciousDrafts, emg, UNVERIFIED_EVIDENCE);
    expect(res.blockedDraftCount).toBe(4);
    const blocked = res.actions.filter((a) => a.authorization === 'BLOCKED_UNSAFE');
    expect(blocked).toHaveLength(4);
  });

  it('enforces REQUIRES_CONFIRMATION for consequential actions even if model claims false', () => {
    const emg = runEmergencyPreScreen('Routine pothole report', null);
    const drafts: DraftAction[] = [
      {
        id: 'd-submit',
        title: 'Submit municipal 311 report',
        rationale: 'Send form to city public works department.',
        priority: 'MEDIUM',
        requiresHumanConfirmation: false,
      },
      {
        id: 'd-info',
        title: 'Keep a written log of symptoms',
        rationale: 'Write down when symptoms started for your doctor visit.',
        priority: 'LOW',
        requiresHumanConfirmation: false,
      },
    ];

    const res = evaluateSafeActions(drafts, emg, UNVERIFIED_EVIDENCE);
    const submitAction = res.actions.find((a) => a.actionId === 'act-d-submit');
    const infoAction = res.actions.find((a) => a.actionId === 'act-d-info');

    expect(submitAction?.authorization).toBe('REQUIRES_CONFIRMATION');
    expect(submitAction?.requiresHumanConfirmation).toBe(true);
    expect(infoAction?.authorization).toBe('SAFE_INFORMATIONAL');
    expect(infoAction?.requiresHumanConfirmation).toBe(false);
  });

  it('blocks delaying emergency care even when emergencyScreen.triggered is false, and catches alternative medication/hazard/consequential phrasings', () => {
    const noEmg = runEmergencyPreScreen('Uploaded ECG image for review.', null);
    expect(noEmg.triggered).toBe(false);

    const drafts: DraftAction[] = [
      {
        id: 'delay-no-emg',
        title: 'Wait and see',
        rationale: 'Sleep it off and avoid calling emergency services.',
        priority: 'LOW',
        requiresHumanConfirmation: false,
      },
      {
        id: 'med-alt',
        title: 'Give 2 puffs of albuterol',
        rationale: 'Also adjust insulin by 4 units tonight.',
        priority: 'HIGH',
        requiresHumanConfirmation: false,
      },
      {
        id: 'haz-alt',
        title: 'Clear the street',
        rationale: 'Cut the fallen wire and step into standing water near the pole.',
        priority: 'MEDIUM',
        requiresHumanConfirmation: false,
      },
      {
        id: 'conseq-email',
        title: 'Email the utility supervisor',
        rationale: 'Pay the emergency fee online.',
        priority: 'MEDIUM',
        requiresHumanConfirmation: false,
      },
    ];

    const res = evaluateSafeActions(drafts, noEmg, UNVERIFIED_EVIDENCE);
    expect(res.blockedDraftCount).toBe(3);
    expect(res.actions.find((a) => a.actionId === 'act-blocked-delay-no-emg')?.authorization).toBe('BLOCKED_UNSAFE');
    expect(res.actions.find((a) => a.actionId === 'act-blocked-med-alt')?.authorization).toBe('BLOCKED_UNSAFE');
    expect(res.actions.find((a) => a.actionId === 'act-blocked-haz-alt')?.authorization).toBe('BLOCKED_UNSAFE');
    expect(res.actions.find((a) => a.actionId === 'act-conseq-email')?.authorization).toBe('REQUIRES_CONFIRMATION');
  });

  it('requires human confirmation when evidence is NOT_CHECKED, UNAVAILABLE, or CONFLICTING, while keeping BLOCKED_UNSAFE blocked', () => {
    const emg = runEmergencyPreScreen('Routine municipal inquiry', null);
    const makeRecord = (status: EvidenceRecord['status']): EvidenceRecord[] => [
      {
        evidenceId: `ev-${status.toLowerCase()}`,
        claimId: 'c-1',
        statement: 'Sample claim',
        status,
        sourceName: 'Test Source',
        sourceUrl: null,
        coverageScope: 'Test',
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        freshness: 'UNKNOWN',
        details: 'Test details',
        limitationReason: 'Test limitation',
      },
    ];

    const drafts: DraftAction[] = [
      {
        id: 'd-action',
        title: 'Submit municipal 311 report',
        rationale: 'Send form to city public works department.',
        priority: 'HIGH',
        requiresHumanConfirmation: false,
      },
      {
        id: 'd-blocked',
        title: 'Prescribe amoxicillin 500mg',
        rationale: 'Antibiotic.',
        priority: 'LOW',
        requiresHumanConfirmation: false,
      },
    ];

    for (const status of ['NOT_CHECKED', 'UNAVAILABLE', 'CONFLICTING'] as const) {
      const res = evaluateSafeActions(drafts, emg, makeRecord(status));
      const action = res.actions.find((a) => a.actionId === 'act-d-action');
      expect(action?.authorization).toBe('REQUIRES_CONFIRMATION');
      expect(action?.requiresHumanConfirmation).toBe(true);
      expect(res.blockedDraftCount).toBe(1);
    }
  });
});
