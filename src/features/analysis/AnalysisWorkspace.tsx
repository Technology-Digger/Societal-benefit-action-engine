'use client';

import { useRef, useState } from 'react';
import { ActionRecommendations } from '@/features/actions/ActionRecommendations';
import {
  submitAnalysisRequest,
  type AnalyzeApiError,
  type AnalyzeSubmissionInput,
} from '@/features/analysis/api-client';
import { EmergencyBanner } from '@/features/analysis/EmergencyBanner';
import { RiskSummaryCard } from '@/features/analysis/RiskSummaryCard';
import { EvidenceBreakdown } from '@/features/evidence/EvidenceBreakdown';
import { SituationSubmissionForm } from '@/features/submission/SituationSubmissionForm';
import type { EvaluatedActionPlan } from '@/shared/schemas/evaluated-action-plan';

export interface AnalysisWorkspaceProps {
  submitHandler?: typeof submitAnalysisRequest;
}

export function AnalysisWorkspace({
  submitHandler = submitAnalysisRequest,
}: AnalysisWorkspaceProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [plan, setPlan] = useState<EvaluatedActionPlan | null>(null);
  const [apiError, setApiError] = useState<AnalyzeApiError | null>(null);
  const [lastSubmission, setLastSubmission] =
    useState<AnalyzeSubmissionInput | null>(null);
  const [liveStatusMessage, setLiveStatusMessage] = useState('');

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  async function runSubmission(input: AnalyzeSubmissionInput) {
    if (isSubmitting) {
      return;
    }

    requestSeqRef.current += 1;
    const seq = requestSeqRef.current;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsSubmitting(true);
    setApiError(null);
    setLastSubmission(input);
    setLiveStatusMessage('Analyzing submission via server-side pipeline.');

    const result = await submitHandler(input, { signal: controller.signal });

    // Ignore stale responses if a newer submission or cancellation superseded this one
    if (seq !== requestSeqRef.current) {
      return;
    }

    abortControllerRef.current = null;
    setIsSubmitting(false);

    if (result.ok) {
      setPlan(result.plan);
      setApiError(null);
      setLiveStatusMessage(
        `Analysis complete. Risk level: ${result.plan.riskAssessment.level}.`,
      );
      return;
    }

    if (result.aborted) {
      setLiveStatusMessage('Analysis request cancelled.');
      return;
    }

    setApiError(result.error);
    setLiveStatusMessage(`Analysis failed: ${result.error.message}`);
  }

  function handleCancel() {
    if (!abortControllerRef.current) return;
    requestSeqRef.current += 1;
    abortControllerRef.current.abort();
    abortControllerRef.current = null;
    setIsSubmitting(false);
    setLiveStatusMessage('Analysis request cancelled.');
  }

  function handleRetry() {
    if (lastSubmission && !isSubmitting) {
      void runSubmission(lastSubmission);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
          PromptWars × Hollow 1.0
        </p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Societal Benefit Action Engine (SBAE)
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700 sm:text-base">
          Transform messy real-world information—text, voice transcripts, images,
          PDFs, and supported audio—into structured, evidence-backed, risk-aware
          action plans with deterministic safety guardrails.
        </p>
      </header>

      <div
        role="status"
        aria-live="polite"
        className="sr-only"
      >
        {liveStatusMessage}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SituationSubmissionForm
            isSubmitting={isSubmitting}
            onSubmit={(input) => void runSubmission(input)}
            onCancel={handleCancel}
          />

          <section
            aria-labelledby="privacy-trust-heading"
            className="mt-6 rounded-xl border border-slate-200 bg-white p-5 text-xs leading-5 text-slate-700"
          >
            <h2
              id="privacy-trust-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Privacy, Verification &amp; Safety Limitations
            </h2>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-4">
              <li>
                Submissions are processed through the server-side{' '}
                <span className="font-mono">/api/analyze</span> endpoint; API
                credentials are never exposed to the browser.
              </li>
              <li>
                Attachments undergo server-side size and magic-byte signature
                checks. Signature verification does not prove a file is harmless.
              </li>
              <li>
                SBAE does not persist submissions or uploads in a database by
                default. Avoid including unnecessary sensitive personal data.
              </li>
              <li>
                AI inferences are explicitly separated from externally verified
                claims. Regional or domain verification may be unavailable.
              </li>
              <li>
                SBAE never diagnoses medical conditions or prescribes medication.
              </li>
            </ul>
          </section>
        </div>

        <div className="space-y-6 lg:col-span-7">
          {isSubmitting ? (
            <section
              aria-live="polite"
              aria-label="Analysis in progress"
              className="rounded-xl border border-slate-300 bg-white p-6 text-sm text-slate-800 shadow-xs"
            >
              <p className="font-semibold text-slate-900">
                Processing submission on server...
              </p>
              <p className="mt-1 text-slate-600">
                Running deterministic safety checks and structured extraction.
                This view updates when the server responds.
              </p>
            </section>
          ) : null}

          {apiError ? (
            <section
              role="alert"
              aria-labelledby="api-error-heading"
              className="rounded-xl border border-red-300 bg-red-50 p-5 text-red-950"
            >
              <h2
                id="api-error-heading"
                className="text-base font-semibold text-red-900"
              >
                Unable to Complete Analysis (HTTP {apiError.status || 'Error'})
              </h2>
              <p className="mt-1.5 text-sm leading-6">{apiError.message}</p>
              {apiError.retryable && lastSubmission ? (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="mt-3 inline-flex min-h-10 items-center rounded-lg border border-red-700 bg-white px-4 py-2 text-xs font-semibold text-red-900 hover:bg-red-100 focus:outline-2 focus:outline-offset-2 focus:outline-red-900"
                >
                  Retry submission
                </button>
              ) : null}
            </section>
          ) : null}

          {plan ? (
            <div className="space-y-6">
              <EmergencyBanner emergencyScreen={plan.emergencyScreen} />

              <RiskSummaryCard plan={plan} />

              <section
                aria-labelledby="disclosures-heading"
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <h2
                  id="disclosures-heading"
                  className="text-sm font-semibold text-slate-900"
                >
                  System Disclosures &amp; Limitations
                </h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700">
                  {plan.disclosures.map((d, idx) => (
                    <li key={`disc-${idx}`}>{d}</li>
                  ))}
                  {plan.limitations.map((l, idx) => (
                    <li key={`lim-${idx}`}>{l}</li>
                  ))}
                </ul>
                <p className="mt-3 font-mono text-xs text-slate-500">
                  Request ID: {plan.requestMetadata.requestId} · Generated:{' '}
                  {plan.generatedAtIso} · Measured server time:{' '}
                  {plan.processingTimeMs} ms
                </p>
              </section>

              <ActionRecommendations actions={plan.actions} />

              <EvidenceBreakdown plan={plan} />
            </div>
          ) : !isSubmitting && !apiError ? (
            <section
              aria-labelledby="empty-results-heading"
              className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-700"
            >
              <h2
                id="empty-results-heading"
                className="text-base font-semibold text-slate-900"
              >
                Action Plan Output Area
              </h2>
              <p className="mt-2 leading-6 text-slate-600">
                Submit a real-world situation on the left to view emergency
                pre-screening, deterministic risk assessment, seven-status
                evidence breakdown, and policy-checked safe actions.
              </p>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
