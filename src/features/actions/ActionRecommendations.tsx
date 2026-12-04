'use client';

import { useState } from 'react';
import type { ActionAuthorization } from '@/domain/safe-action-policy';
import type { EvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';

const AUTH_META: Record<
  ActionAuthorization,
  { label: string; badgeClass: string; cardClass: string }
> = {
  IMMEDIATE_ESCALATION: {
    label: 'IMMEDIATE_ESCALATION',
    badgeClass: 'border-red-800 bg-red-800 text-white',
    cardClass: 'border-red-300 bg-red-50/60',
  },
  REQUIRES_CONFIRMATION: {
    label: 'REQUIRES_CONFIRMATION',
    badgeClass: 'border-amber-800 bg-amber-100 text-amber-950',
    cardClass: 'border-amber-300 bg-amber-50/50',
  },
  SAFE_INFORMATIONAL: {
    label: 'SAFE_INFORMATIONAL',
    badgeClass: 'border-emerald-700 bg-emerald-100 text-emerald-950',
    cardClass: 'border-slate-200 bg-slate-50/60',
  },
  BLOCKED_UNSAFE: {
    label: 'BLOCKED_UNSAFE',
    badgeClass: 'border-slate-800 bg-slate-900 text-white',
    cardClass: 'border-slate-400 bg-slate-100',
  },
};

export interface ActionRecommendationsProps {
  actions: EvaluatedActionPlan['actions'];
}

export function ActionRecommendations({ actions }: ActionRecommendationsProps) {
  const [acknowledgedIds, setAcknowledgedIds] = useState<Record<string, boolean>>({});

  function toggleAcknowledge(actionId: string) {
    setAcknowledgedIds((prev) => ({
      ...prev,
      [actionId]: !prev[actionId],
    }));
  }

  return (
    <section
      aria-labelledby="safe-actions-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <h2
        id="safe-actions-heading"
        className="text-lg font-semibold text-slate-900"
      >
        Prioritized Safe Actions &amp; Policy Gates
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        All actions are filtered by deterministic safety policies. SBAE never
        automatically contacts authorities, submits forms, or executes external
        changes.
      </p>

      {actions.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No actions returned for this submission.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {actions.map((action) => {
            const meta = AUTH_META[action.authorization];
            const isBlocked = action.authorization === 'BLOCKED_UNSAFE';
            const needsConfirm =
              action.authorization === 'REQUIRES_CONFIRMATION' &&
              action.requiresHumanConfirmation;

            return (
              <li
                key={action.actionId}
                className={`rounded-lg border p-4 ${meta.cardClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-semibold ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                  <span className="font-mono text-xs font-medium text-slate-700">
                    Priority: {action.priority}
                  </span>
                </div>

                <h3 className="mt-2.5 text-base font-semibold text-slate-900">
                  {action.title}
                </h3>
                <p className="mt-1 text-sm leading-6 text-slate-800">
                  {action.instructions}
                </p>
                <p className="mt-1.5 text-xs text-slate-600">
                  <span className="font-semibold">Rationale:</span>{' '}
                  {action.rationale}
                </p>

                {action.safetyLimitation ? (
                  <p className="mt-1.5 text-xs font-medium text-amber-950">
                    Safety note: {action.safetyLimitation}
                  </p>
                ) : null}

                <p className="mt-2 font-mono text-xs text-slate-600">
                  Rules: {action.triggeredRuleIds.join(', ')}
                  {action.relatedEvidenceIds.length > 0
                    ? ` · Evidence: ${action.relatedEvidenceIds.join(', ')}`
                    : ''}
                </p>

                {isBlocked ? (
                  <p className="mt-3 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900">
                    Blocked by safety policy — not an executable recommendation.
                  </p>
                ) : null}

                {needsConfirm ? (
                  <div className="mt-3 rounded-md border border-amber-300 bg-white p-3">
                    <p className="text-xs font-semibold text-amber-950">
                      Human Confirmation Required (Informational Only)
                    </p>
                    <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-slate-800">
                      <input
                        type="checkbox"
                        checked={Boolean(acknowledgedIds[action.actionId])}
                        onChange={() => toggleAcknowledge(action.actionId)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-400 text-slate-900 focus:outline-2 focus:outline-offset-1 focus:outline-slate-900"
                      />
                      <span>
                        I have reviewed this recommendation and understand SBAE
                        will not perform this consequential action automatically.
                      </span>
                    </label>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
