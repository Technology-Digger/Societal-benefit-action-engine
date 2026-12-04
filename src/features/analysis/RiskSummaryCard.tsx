import type {
  EvaluatedActionPlan,
  RiskAssessmentSchema,
} from '@/shared/schemas/evaluated-action-plan';
import type { z } from 'zod';

type RiskLevel = z.infer<typeof RiskAssessmentSchema>['level'];

const RISK_STYLES: Record<
  RiskLevel,
  { badge: string; panel: string; label: string }
> = {
  CRITICAL: {
    badge: 'border-red-800 bg-red-800 text-white',
    panel: 'border-red-300 bg-red-50/60',
    label: 'CRITICAL RISK',
  },
  HIGH: {
    badge: 'border-orange-800 bg-orange-700 text-white',
    panel: 'border-orange-300 bg-orange-50/60',
    label: 'HIGH RISK',
  },
  MODERATE: {
    badge: 'border-amber-700 bg-amber-100 text-amber-950',
    panel: 'border-amber-300 bg-amber-50/50',
    label: 'MODERATE RISK',
  },
  LOW: {
    badge: 'border-emerald-700 bg-emerald-100 text-emerald-950',
    panel: 'border-emerald-300 bg-emerald-50/40',
    label: 'LOW RISK',
  },
  UNKNOWN: {
    badge: 'border-slate-700 bg-slate-800 text-white',
    panel: 'border-slate-300 bg-slate-100/70',
    label: 'UNKNOWN RISK (INSUFFICIENT EVIDENCE)',
  },
};

export interface RiskSummaryCardProps {
  plan: EvaluatedActionPlan;
}

export function RiskSummaryCard({ plan }: RiskSummaryCardProps) {
  const style = RISK_STYLES[plan.riskAssessment.level];

  return (
    <section
      aria-labelledby="risk-summary-heading"
      className={`rounded-xl border p-5 shadow-xs ${style.panel}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="risk-summary-heading"
            className="text-lg font-semibold text-slate-900"
          >
            Situation &amp; Deterministic Risk Assessment
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Primary domain:{' '}
            <span className="font-mono font-medium text-slate-800">
              {plan.primaryDomain}
            </span>
            {plan.secondaryDomains.length > 0 ? (
              <>
                {' '}
                · Secondary:{' '}
                <span className="font-mono text-slate-800">
                  {plan.secondaryDomains.join(', ')}
                </span>
              </>
            ) : null}
          </p>
        </div>
        <span
          className={`rounded-md border px-3 py-1 text-xs font-bold tracking-wide ${style.badge}`}
        >
          {style.label}
        </span>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-800">
        {plan.extraction.situationSummary}
      </p>

      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">
          Deterministic Risk Reasons
        </h3>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          {plan.riskAssessment.reasons.map((reason, idx) => (
            <li key={idx}>{reason}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-600">
          Triggered rules:{' '}
          <span className="font-mono">
            {plan.riskAssessment.triggeredRuleIds.join(', ')}
          </span>
          {plan.riskAssessment.insufficientEvidenceDisclosed
            ? ' · Insufficient independent verification disclosed.'
            : ''}
        </p>
      </div>

      {plan.missingInformationAndQuestions.length > 0 ? (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <h3 className="text-sm font-semibold text-amber-950">
            Missing Information &amp; Ambiguities
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
            {plan.missingInformationAndQuestions.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
