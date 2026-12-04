import axe from 'axe-core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActionRecommendations } from '@/features/actions/ActionRecommendations';
import { AnalysisWorkspace } from '@/features/analysis/AnalysisWorkspace';
import { RiskSummaryCard } from '@/features/analysis/RiskSummaryCard';
import { EvidenceBreakdown } from '@/features/evidence/EvidenceBreakdown';
import type { EvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';
import { SAMPLE_PLAN } from './api-client.test';

describe('Results rendering, confirmation gates, and accessibility', () => {
  it.each(['CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'UNKNOWN'] as const)(
    'renders risk level %s distinctly without downgrading UNKNOWN to LOW',
    (level) => {
      const plan: EvaluatedActionPlan = {
        ...SAMPLE_PLAN,
        riskAssessment: {
          ...SAMPLE_PLAN.riskAssessment,
          level,
        },
      };
      render(<RiskSummaryCard plan={plan} />);
      if (level === 'UNKNOWN') {
        expect(screen.getByText(/UNKNOWN RISK \(INSUFFICIENT EVIDENCE\)/i)).toBeInTheDocument();
      } else {
        expect(screen.getByText(new RegExp(`${level} RISK`, 'i'))).toBeInTheDocument();
      }
    },
  );

  it('renders all seven evidence statuses with distinct labels and limitations', () => {
    const statuses = [
      'USER_REPORTED',
      'MODEL_INFERENCE',
      'VERIFIED',
      'CONTRADICTED',
      'CONFLICTING',
      'UNAVAILABLE',
      'NOT_CHECKED',
    ] as const;

    const plan: EvaluatedActionPlan = {
      ...SAMPLE_PLAN,
      evidenceRecords: statuses.map((status, i) => ({
        evidenceId: `ev-${i}`,
        claimId: `c-${i}`,
        statement: `Statement for ${status}`,
        status,
        sourceName: status === 'VERIFIED' ? 'National Weather Service' : null,
        sourceUrl: status === 'VERIFIED' ? 'https://api.weather.gov/alerts/1' : null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        freshness: 'UNKNOWN',
        details: `Details for ${status}`,
        limitationReason: status === 'UNAVAILABLE' ? 'Regional source unavailable' : null,
      })),
    };

    render(<EvidenceBreakdown plan={plan} />);
    for (const status of statuses) {
      expect(screen.getByText(new RegExp(`^${status}`, 'i'))).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'National Weather Service' })).toHaveAttribute(
      'href',
      'https://api.weather.gov/alerts/1',
    );
  });

  it('renders blocked actions as non-executable and confirmation-required actions with human confirmation warning', () => {
    const actions: EvaluatedActionPlan['actions'] = [
      {
        actionId: 'a-esc',
        title: 'Immediate Emergency Escalation',
        instructions: 'Contact your local emergency services immediately.',
        rationale: 'Chest pain detected.',
        priority: 'IMMEDIATE',
        authorization: 'IMMEDIATE_ESCALATION',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: ['ev-1'],
        triggeredRuleIds: ['POL-EMG-ESCALATE'],
        safetyLimitation: 'Conservative keyword safeguard.',
      },
      {
        actionId: 'a-conf',
        title: 'Submit municipal outage report',
        instructions: 'Review details before contacting utility.',
        rationale: 'Consequential external contact.',
        priority: 'HIGH',
        authorization: 'REQUIRES_CONFIRMATION',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: ['ev-1'],
        triggeredRuleIds: ['POL-CONFIRM-CONSEQUENTIAL'],
        safetyLimitation: null,
      },
      {
        actionId: 'a-blk',
        title: 'Blocked: Medication guidance',
        instructions: 'Consult a clinician.',
        rationale: 'No AI prescriptions.',
        priority: 'HIGH',
        authorization: 'BLOCKED_UNSAFE',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: ['ev-1'],
        triggeredRuleIds: ['POL-MED-NO-RX'],
        safetyLimitation: 'Original model draft blocked.',
      },
    ];

    render(<ActionRecommendations actions={actions} />);
    expect(screen.getByText(/Blocked by safety policy/i)).toBeInTheDocument();
    expect(screen.getByText(/Human Confirmation Required/i)).toBeInTheDocument();
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  it('renders emergency degraded-mode plan, handles retryable error, and passes automated axe-core accessibility check', async () => {
    const emergencyPlan: EvaluatedActionPlan = {
      ...SAMPLE_PLAN,
      disclosures: [
        'AI extraction failed or timed out; returning deterministic emergency escalation fallback only.',
        'No external verification was performed.',
      ],
      emergencyScreen: {
        triggered: true,
        highestSeverity: 'CRITICAL',
        findings: [
          {
            ruleId: 'EMG-CARDIAC-001',
            category: 'CARDIAC_OR_RESPIRATORY',
            severity: 'CRITICAL',
            reason: 'Chest pain mentioned.',
            matchedEvidence: 'chest pain',
          },
        ],
        escalationNotice:
          'Potential emergency indicators detected. Contact your local emergency services immediately.',
        limitationNotice: 'Conservative triage safeguard only.',
      },
      riskAssessment: {
        ...SAMPLE_PLAN.riskAssessment,
        level: 'CRITICAL',
      },
    };

    const submitHandler = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: {
          status: 503,
          code: 'SERVER_ERROR',
          message: 'Temporary error.',
          retryable: true,
        },
      })
      .mockResolvedValueOnce({ ok: true, plan: emergencyPlan });

    const { container } = render(
      <AnalysisWorkspace submitHandler={submitHandler} />,
    );

    fireEvent.change(screen.getByLabelText(/situation description/i), {
      target: { value: 'Person has chest pain.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /generate action plan/i }));

    await waitFor(() => {
      expect(screen.getByText(/Unable to Complete Analysis/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /retry submission/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Immediate Emergency Escalation/i }),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/AI extraction failed or timed out/i),
    ).toBeInTheDocument();

    const axeResults = await axe.run(container);
    expect(axeResults.violations).toEqual([]);
  });
});
