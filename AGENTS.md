# AGENTS.md — Societal Benefit Action Engine (SBAE)

Permanent engineering instructions for all development sessions on **Societal Benefit Action Engine (SBAE)** (PromptWars × Hollow 1.0).
**Do not delete this file during release cleanup.**

## A. Product Identity & Mission
- **Project:** Societal Benefit Action Engine (SBAE) (`societal-benefit-action-engine`).
- **Mission:** Transform messy real-world information (text, voice/editable transcripts, images, PDFs/documents, supported audio, weather/disaster alerts, traffic/road incidents, medical notes, civic/utility issues, news/public alerts, mixed attachments) into structured, evidence-backed, risk-aware, and safe action plans.

## B. Locked Architecture & Technology Stack
- **Architecture:** Modular Monolith using Next.js server-side API routes; primary deployment target is **Vercel** (do not introduce a separate FastAPI/Render backend unless a concrete technical requirement justifies it).
- **Stack:** Next.js App Router, React, TypeScript (`strict: true`), Tailwind CSS, Zod runtime validation, official `@google/genai` SDK, Vitest, React Testing Library, Playwright, `axe-core`, and StrykerJS for critical policy mutation testing.
- **Module Boundaries (`src/`):**
  - `src/domain/` — Pure business rules and models (no framework or provider dependencies).
  - `src/application/` — Use cases and interfaces/ports.
  - `src/infrastructure/` — Gemini adapter, external verification adapters, dependency composition.
  - `src/app/` — Next.js App Router pages and API routes.
  - `src/features/` — Input and result UI components.
  - `src/shared/` — Schemas, errors, configuration, logging, and validation.

## C. Model & Ownership
- **Gemini 4 Hydrogen** in Google Antigravity is the **sole permitted development model**. Do not switch to Claude, another AI model, or another coding agent.
- Perform all planning, implementation, testing, debugging, documentation, and reviews directly and honestly.

## D. Evidence-Status Definitions
Never present model-generated output as independently verified. Explicitly distinguish:
1. `USER_REPORTED` — Facts directly provided by the user.
2. `MODEL_INFERENCE` — Claims or interpretations inferred by the AI model.
3. `VERIFIED` — Claims confirmed against allowlisted, reliable external sources.
4. `CONTRADICTED` — Claims directly refuted by reliable external sources.
5. `CONFLICTING` — Claims with conflicting evidence across sources or inputs.
6. `UNAVAILABLE` — Verification could not be obtained (e.g., regional gap or service unavailable).
7. `NOT_CHECKED` — Verification has not been attempted.

Unknown or unavailable evidence must never silently become `VERIFIED`. Never invent sources, source links, timestamps, emergency numbers, traffic conditions, or verification results.

## E. Deterministic Risk & Safe-Action Policies
- Keep deterministic domain normalization, emergency detection, evidence classification, risk scoring, and safe-action policies strictly separate from AI extraction.
- Consequential actions must require explicit human confirmation.
- Never build fake analytics, fake progress, fabricated sources, fake activity feeds, or hardcoded AI results.

## F. Medical & Emergency Safety Restrictions
- Never diagnose medical conditions.
- Never prescribe medication or recommend medication dosage changes.
- Escalate obvious emergency red flags clearly and deterministically.
- Require qualified professional review where appropriate.

## G. Security & Privacy Requirements
- Keep `GEMINI_API_KEY` and all secrets strictly server-side. Never use `NEXT_PUBLIC_` for secrets.
- Never commit `.env` files or print credentials in logs, responses, or continuity files.
- Validate request sizes and file signatures; enforce origin checks and rate limits.
- Use timeouts and bounded retries; restrict external requests to allowlisted sources.
- Never let model output trigger arbitrary server-side URLs.
- Redact secrets and sensitive personal information from logs; do not persist sensitive uploads by default.

## H. Testing & Quality Targets
- Proactively apply the audited skills registered from `Skills/` via `.agents/skills.json` (`nextjs`, `typescript`, `zod`, `tdd`, `vitest`, `playwright`, `security-best-practices`, `web-accessibility`).
- Use TDD where appropriate and run `npx.cmd tsc --noEmit`, `npm.cmd run lint`, `npm.cmd test`, and `npm.cmd run build` after meaningful changes.
- Perform adversarial security, accessibility (`axe-core` + manual keyboard/screen-reader checks), and critical policy mutation testing (StrykerJS) before claiming readiness.
- Report actual command outputs, test results, and unresolved risks honestly.

## I. Competition Constraints
- Target score: `98+/100` (target, never a guarantee; never fabricate scores or metrics).
- Public GitHub repository, **under 10 MB**, **exactly one branch** (`main`), maximum **two submission attempts**.
- Never submit unfinished work or submit without explicit user approval.

## J. Git & Repository Constraints
- Keep `Skills/` intact and preserve all license/attribution files.
- Never force-push, rewrite Git history, or create extra branches.

## K. Deployment & Release Restrictions
- Do not deploy, publish, submit, post publicly, spend money, change repository visibility, or push public code without explicit user approval.

## L. Documentation Requirements
- Maintain `README.md` with honest setup, architecture, and current capability status.
- Maintain `SBAE_EXECUTION_STATE.md` (Antigravity execution ledger) and `CHATGPT_HANDOFF.md` (ChatGPT continuity handoff) during active development; remove them only during Stage 8 final release cleanup after user approval and after preserving essential status in permanent docs.

## M. Agent Operating Protocol
1. Read `README.md`, `AGENTS.md`, and `SBAE_EXECUTION_STATE.md` before starting work.
2. Inspect actual workspace files and Git status before editing.
3. Update `SBAE_EXECUTION_STATE.md` when starting a stage, after meaningful implementation, after tests, on blockers/decisions, and before ending a session or switching accounts.
4. Update `CHATGPT_HANDOFF.md` after every major stage, major decision, or direction change.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
