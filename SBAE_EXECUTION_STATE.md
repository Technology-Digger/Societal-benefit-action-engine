# SBAE Execution State & Account Handoff

> **TEMPORARY FILE:** Keep during active development and account handoffs. Remove only during Stage 8 final release audit after all checks pass and the user explicitly approves release cleanup.
> **SECURITY:** Never store API keys, passwords, tokens, or secrets in this file.

---

## 1. Project Identity

- **Project:** Societal Benefit Action Engine (SBAE) (`societal-benefit-action-engine`) — PromptWars × Hollow 1.0
- **Mission:** Transform messy real-world information (text, voice/editable transcripts, images, PDFs, supported audio, weather/disaster, traffic/road incidents, medical notes, civic/utility issues, news/public alerts, mixed attachments) into structured, evidence-backed, risk-aware, and safe action plans.
- **Development Model Constraint:** **Gemini 4 Hydrogen only** (sole permitted engineering model; agent-driven development).
- **Locked Architecture & Stack:**
  - Modular Monolith: Next.js App Router (`16.5.0`), React (`19.3.1`), TypeScript (`6.0.3`, `strict: true`), Tailwind CSS (`4.3.5`), Zod (`4.6.7`), official `@google/genai` SDK (`3.7.0`), Vitest (`5.1.2`), React Testing Library (`16.3.3`), Playwright (`1.65.2`), `axe-core` (`4.14.1`), StrykerJS (planned for Stage 3/7 critical policy mutation testing).
  - Module Boundaries (`src/`): `domain/`, `application/`, `infrastructure/`, `app/`, `features/`, `shared/`.
- **Competition Constraints:**
  - Public GitHub repository, **under 10 MB** total size, **exactly one branch (`main`)**, maximum **two submission attempts**, **no submission without explicit user approval**.

---

## 2. Execution Roadmap

- [x] **Stage 1:** Workspace foundation and scaffold (`COMPLETED`)
- [x] **Stage 2:** Gemini adapter and strict schemas (`COMPLETED`)
- [ ] **Stage 3:** Domain normalization, evidence engine, deterministic risk and safe-action policies (`NEXT`)
- [ ] **Stage 4:** Multimodal input and processing (text, image, PDF, supported audio)
- [ ] **Stage 5:** Frontend and user experience
- [ ] **Stage 6:** External verification integrations where genuinely supported
- [ ] **Stage 7:** Testing, security and accessibility hardening
- [ ] **Stage 8:** Release audit, deployment verification and submission preparation

---

## 3. Live Execution Status

- **Current Stage:** Stage 2 — Gemini Adapter & Strict Schemas (`COMPLETED`; awaiting Stage 3 instruction)
- **Current Task:** Stage 2 complete and verified.
- **Overall Status:** `COMPLETED` (Stage 2)
- **Skills Registration Status:**
  - `.agents/skills.json` (`{"entries": [{"path": "Skills"}]}`) active; all 8 skills verified in Antigravity `<skills>`. Documented in `docs/agent-skills-audit.md`.
- **Completed Tasks (Stage 2):**
  - Inspected `@google/genai@3.7.0` TypeScript declarations (`GoogleGenAI`, `ApiError`, `GenerateContentConfig`, `Part`).
  - Created `docs/agent-skills-audit.md`.
  - Implemented strict Zod v4 schemas (`src/shared/schemas/analysis.ts`, `src/shared/schemas/action-plan.ts`): analysis request, normalized input metadata, Gemini extraction response, entities, claims to verify, ambiguities/missing info, model inferences, draft actions, prompt-injection signals, and final action-plan contract.
  - Implemented structured error types (`src/shared/errors/gemini-errors.ts`) and secret/PII redacting logger (`src/shared/logging/safe-logger.ts`).
  - Implemented typed extraction port (`src/application/extraction-port.ts`).
  - Implemented pure multimodal request builder with prompt-injection delimiting/escaping (`src/infrastructure/gemini/request-builder.ts`).
  - Implemented server-only Gemini extraction adapter (`src/infrastructure/gemini/gemini-adapter.ts`) with `import 'server-only'`, strict timeout (`AbortController`), bounded retries with exponential backoff + jitter + clamped `Retry-After`, fail-fast on 400/401/403/404/validation/config errors, and Zod `safeParse()` on all model outputs.
  - Added 16 new mocked unit & contract tests (`tests/contract/gemini-adapter.contract.test.ts` [11 tests], `tests/unit/request-builder-and-security.test.ts` [5 tests]) plus `tests/mocks/server-only.ts`.
- **Pending Tasks (Stage 3+):**
  - Stage 3: Deterministic domain normalization, evidence classification engine, risk assessment engine, and safe-action policy (with StrykerJS mutation testing).
  - Stages 4–8: Multimodal upload/API pipeline, frontend UX, external verification adapters, Playwright + axe-core + security hardening, and release audit.
- **Files Created or Modified (Stage 2):**
  - Created: `docs/agent-skills-audit.md`, `src/shared/schemas/analysis.ts`, `src/shared/schemas/action-plan.ts`, `src/shared/errors/gemini-errors.ts`, `src/shared/logging/safe-logger.ts`, `src/application/extraction-port.ts`, `src/infrastructure/gemini/request-builder.ts`, `src/infrastructure/gemini/gemini-adapter.ts`, `tests/mocks/server-only.ts`, `tests/contract/gemini-adapter.contract.test.ts`, `tests/unit/request-builder-and-security.test.ts`.
  - Modified: `tests/setup.ts`, `vitest.config.ts`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`.
- **Commands Actually Executed & Results (Stage 2):**
  - `npx.cmd tsc --noEmit` -> exit 0 (0 errors).
  - `npm.cmd run lint` -> exit 0 (0 errors/warnings).
  - `npm.cmd test` -> exit 0 (`3 passed (3)` files, `19 passed (19)` tests).
  - `npx.cmd vitest run tests/contract` -> exit 0 (`1 passed (1)` file, `11 passed (11)` tests).
  - `npm.cmd run build` (`next build --webpack`) -> exit 0 (`/` and `/_not-found` static).
- **Decisions and Reasons:**
  - Used `GeminiExtractionResponseSchema` with `.strict()` and `safeParse()` in `parseAndValidateExtractionOutput` rather than trusting SDK JSON output or TypeScript casts.
  - Separated `buildGeminiExtractionRequest` from `GeminiExtractionAdapter` so multimodal part construction and prompt-injection defenses are unit-tested without network calls.
  - Added `server-only` alias in `vitest.config.ts` (`tests/mocks/server-only.ts`) so Vitest can test server-only modules while Next.js continues enforcing server-only boundaries at build time.
- **Known Risks, Limitations & Blockers:**
  - Live Gemini API execution has not been tested yet (requires user-provided `GEMINI_API_KEY` in `.env.local` when live integration testing is desired).
  - Git CLI is not installed/accessible on `PATH` (user is creating the GitHub repo manually; do not run Git init/commit/push until user instructs).
  - Playwright E2E (`tests/e2e/home.spec.ts`) has not been run yet (browser binaries not downloaded).
- **Exact Next Task:**
  - **Stage 3:** Implement pure deterministic domain normalization, evidence classification engine, risk scoring engine, and safe-action policy in `src/domain/` and `src/application/` with TDD unit tests.

---

## 4. Handoff Snapshot

- **Previous account completed:** Stage 1 (scaffold) and Stage 2 (strict Zod schemas + server-only `@google/genai` adapter + 19 passing tests).
- **Currently unfinished:** Stages 3–8; manual Git setup by user; live Gemini API test (needs `GEMINI_API_KEY`).
- **Interrupted command/operation:** None.
- **Workspace safe state:** Yes (`Skills/` untouched; no secrets committed or exposed in client bundle).
- **Inspect first:** `AGENTS.md`, `README.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`, `src/shared/schemas/analysis.ts`, `src/infrastructure/gemini/gemini-adapter.ts`.
- **Exact next prompt/instruction:** Begin Stage 3 — deterministic domain normalization, evidence engine, risk assessment, and safe-action policies.
