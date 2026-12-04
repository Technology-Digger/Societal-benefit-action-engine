import type { EvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';

export interface EmergencyBannerProps {
  emergencyScreen: EvaluatedActionPlan['emergencyScreen'];
}

export function EmergencyBanner({ emergencyScreen }: EmergencyBannerProps) {
  if (!emergencyScreen.triggered) {
    return null;
  }

  return (
    <section
      role="alert"
      aria-live="assertive"
      aria-labelledby="emergency-escalation-heading"
      className="rounded-xl border-2 border-red-700 bg-red-50 p-5 text-red-950 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="emergency-escalation-heading"
          className="text-lg font-bold text-red-900"
        >
          Immediate Emergency Escalation ({emergencyScreen.highestSeverity ?? 'CRITICAL'})
        </h2>
        <span className="rounded-md border border-red-700 bg-red-700 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white uppercase">
          Urgent Safety Notice
        </span>
      </div>

      {emergencyScreen.escalationNotice ? (
        <p className="mt-3 text-base font-semibold leading-6 text-red-950">
          {emergencyScreen.escalationNotice}
        </p>
      ) : null}

      {emergencyScreen.findings.length > 0 ? (
        <ul className="mt-4 space-y-2 border-t border-red-200 pt-3 text-sm">
          {emergencyScreen.findings.map((finding, index) => (
            <li key={`${finding.ruleId}-${index}`} className="leading-5">
              <span className="font-mono text-xs font-semibold text-red-900">
                [{finding.ruleId}]
              </span>{' '}
              <span>{finding.reason}</span>{' '}
              <span className="text-red-800">
                (Matched: &ldquo;{finding.matchedEvidence}&rdquo;)
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="mt-3 text-xs text-red-900">
        {emergencyScreen.limitationNotice}
      </p>
    </section>
  );
}
