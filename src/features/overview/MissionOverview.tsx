import { EVIDENCE_STATUSES } from '@/domain/evidence';

const SUPPORTED_DOMAINS = [
  'Weather and disaster alerts',
  'Traffic and road incidents',
  'Medical notes and health-related safety',
  'Civic and utility problems',
  'News, public alerts, and mixed attachments',
] as const;

export function MissionOverview() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <header className="border-b border-slate-200 pb-8">
        <p className="text-sm font-semibold tracking-wide text-slate-700 uppercase">
          PromptWars × Hollow 1.0 · Stage 1 Foundation
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Societal Benefit Action Engine (SBAE)
        </h1>
        <p className="mt-4 text-base leading-7 text-slate-700">
          SBAE is designed to transform messy real-world information—text,
          voice transcripts, images, PDFs, and supported audio—into structured,
          evidence-backed, risk-aware, and safe action plans.
        </p>
      </header>

      <section
        aria-labelledby="stage-status-heading"
        className="mt-8 rounded-lg border border-amber-300 bg-amber-50 p-5 text-slate-900"
      >
        <h2 id="stage-status-heading" className="text-base font-semibold">
          Current System Status: Stage 1 Scaffold
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-800">
          This is the foundational application shell. Multimodal extraction,
          external source verification, deterministic risk scoring, and AI
          action-plan generation are not yet active and will be implemented in
          Stages 2–6.
        </p>
      </section>

      <div className="mt-10 grid gap-8 md:grid-cols-2">
        <section
          aria-labelledby="domains-heading"
          className="rounded-lg border border-slate-200 bg-white p-6"
        >
          <h2 id="domains-heading" className="text-lg font-semibold text-slate-900">
            Target Real-World Domains
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-slate-700">
            {SUPPORTED_DOMAINS.map((domain) => (
              <li key={domain}>{domain}</li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="safety-heading"
          className="rounded-lg border border-slate-200 bg-white p-6"
        >
          <h2 id="safety-heading" className="text-lg font-semibold text-slate-900">
            Safety &amp; Epistemic Guardrails
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-slate-700">
            <li>Never treats model inference as independently verified fact.</li>
            <li>Never diagnoses medical conditions or prescribes medication.</li>
            <li>Requires explicit human confirmation for consequential actions.</li>
            <li>Discloses unavailable or regional verification gaps honestly.</li>
          </ul>
        </section>
      </div>

      <section
        aria-labelledby="evidence-heading"
        className="mt-8 rounded-lg border border-slate-200 bg-white p-6"
      >
        <h2 id="evidence-heading" className="text-lg font-semibold text-slate-900">
          Evidence Classification Taxonomy
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          Every extracted claim will be explicitly labeled with one of seven
          epistemic statuses:
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {EVIDENCE_STATUSES.map((status) => (
            <li
              key={status}
              className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-800"
            >
              {status}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
