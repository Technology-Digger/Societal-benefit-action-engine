import type { EvidenceStatus } from '@/domain/evidence';
import type { EvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';

const STATUS_META: Record<
  EvidenceStatus,
  { label: string; badgeClass: string }
> = {
  VERIFIED: {
    label: 'VERIFIED (External Source)',
    badgeClass: 'border-emerald-700 bg-emerald-100 text-emerald-950',
  },
  USER_REPORTED: {
    label: 'USER_REPORTED (Unverified User Input)',
    badgeClass: 'border-sky-700 bg-sky-100 text-sky-950',
  },
  MODEL_INFERENCE: {
    label: 'MODEL_INFERENCE (AI Interpretation)',
    badgeClass: 'border-indigo-700 bg-indigo-100 text-indigo-950',
  },
  CONTRADICTED: {
    label: 'CONTRADICTED (Refuted by Source)',
    badgeClass: 'border-red-700 bg-red-100 text-red-950',
  },
  CONFLICTING: {
    label: 'CONFLICTING (Sources Disagree)',
    badgeClass: 'border-orange-700 bg-orange-100 text-orange-950',
  },
  UNAVAILABLE: {
    label: 'UNAVAILABLE (Verification Failed / Stale / Regional Gap)',
    badgeClass: 'border-amber-700 bg-amber-100 text-amber-950',
  },
  NOT_CHECKED: {
    label: 'NOT_CHECKED (No External Check Run)',
    badgeClass: 'border-slate-600 bg-slate-100 text-slate-900',
  },
};

function isSafeHttpUrl(rawUrl: string | null): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface EvidenceBreakdownProps {
  plan: EvaluatedActionPlan;
}

export function EvidenceBreakdown({ plan }: EvidenceBreakdownProps) {
  return (
    <section
      aria-labelledby="evidence-breakdown-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <h2
        id="evidence-breakdown-heading"
        className="text-lg font-semibold text-slate-900"
      >
        Evidence &amp; Epistemic Status Breakdown
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        User reports and model inferences are strictly separated from externally
        verified facts.
      </p>

      {plan.extraction.promptInjectionSignals.detected ? (
        <div
          role="note"
          className="mt-4 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950"
        >
          <p className="font-semibold">
            Untrusted Instruction Pattern Flagged in Input
          </p>
          <p className="mt-1 text-xs">
            Embedded instructions were treated strictly as untrusted data:{' '}
            {plan.extraction.promptInjectionSignals.notes.join('; ') ||
              'Prompt-injection signal detected.'}
          </p>
        </div>
      ) : null}

      {plan.evidenceRecords.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No evidence records were produced for this submission.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {plan.evidenceRecords.map((record) => {
            const meta = STATUS_META[record.status];
            return (
              <li
                key={record.evidenceId}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-semibold ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                  <span className="font-mono text-xs text-slate-600">
                    Freshness: {record.freshness}
                  </span>
                </div>

                <p className="mt-2.5 text-sm font-medium text-slate-900">
                  {record.statement}
                </p>
                <p className="mt-1 text-sm text-slate-700">{record.details}</p>

                <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs text-slate-600 sm:grid-cols-2">
                  {record.sourceName ? (
                    <div>
                      <dt className="inline font-semibold">Source: </dt>
                      <dd className="inline">
                        {isSafeHttpUrl(record.sourceUrl) ? (
                          <a
                            href={record.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline hover:text-slate-900"
                          >
                            {record.sourceName}
                          </a>
                        ) : (
                          record.sourceName
                        )}
                      </dd>
                    </div>
                  ) : null}

                  {record.coverageScope ? (
                    <div>
                      <dt className="inline font-semibold">Coverage: </dt>
                      <dd className="inline">{record.coverageScope}</dd>
                    </div>
                  ) : null}

                  {record.retrievedAtIso ? (
                    <div>
                      <dt className="inline font-semibold">Retrieved: </dt>
                      <dd className="inline font-mono">
                        {record.retrievedAtIso}
                      </dd>
                    </div>
                  ) : null}

                  {record.eventOrPublishedAtIso ? (
                    <div>
                      <dt className="inline font-semibold">Event/Published: </dt>
                      <dd className="inline font-mono">
                        {record.eventOrPublishedAtIso}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                {record.limitationReason ? (
                  <p className="mt-2 text-xs text-amber-900">
                    <span className="font-semibold">Limitation:</span>{' '}
                    {record.limitationReason}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
