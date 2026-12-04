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
- **Essential Safety, Security, Evidence & Accessibility Rules:**
  - Evidence statuses: `USER_REPORTED`, `MODEL_INFERENCE`, `VERIFIED`, `CONTRADICTED`, `CONFLICTING`, `UNAVAILABLE`, `NOT_CHECKED`.
  - No medical diagnosis/prescriptions/dosage changes; human confirmation for consequential actions; `GEMINI_API_KEY` strictly server-side; no fake analytics/progress/sources.

---

## 2. Execution Roadmap

- [x] **Stage 1:** Workspace foundation and scaffold (`COMPLETED`)
- [ ] **Stage 2:** Gemini adapter and strict schemas (`NEXT`)
- [ ] **Stage 3:** Domain normalization, evidence engine, deterministic risk and safe-action policies
- [ ] **Stage 4:** Multimodal input and processing (text, image, PDF, supported audio)
- [ ] **Stage 5:** Frontend and user experience
- [ ] **Stage 6:** External verification integrations where genuinely supported
- [ ] **Stage 7:** Testing, security and accessibility hardening
- [ ] **Stage 8:** Release audit, deployment verification and submission preparation

---

## 3. Live Execution Status

- **Current Stage:** Stage 1 — Workspace foundation and scaffold (Complete; awaiting Stage 2 instruction)
- **Current Task:** Stage 1 complete and verified.
- **Overall Status:** `COMPLETED` (Stage 1)
- **Skills Registration Status:**
  - `.agents/skills.json` created with `{"entries": [{"path": "Skills"}]}`.
  - **Verified:** All 8 audited skills (`nextjs`, `typescript`, `zod`, `tdd`, `vitest`, `playwright`, `security-best-practices`, `web-accessibility`) are actively discovered by Antigravity and appear in the agent `<skills>` context. `Skills/` remains untouched.
- **Completed Tasks:**
  - Reinspected workspace, Node (`v26.14.0`), npm (`11.21.3`), and Git (`not found on PATH`).
  - Created `AGENTS.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`, `.agents/skills.json`, `.gitignore`, `.env.example`, `README.md`.
  - Created `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`.
  - Created modular-monolith scaffold (`src/domain/evidence.ts`, `src/application/ports.ts`, `src/infrastructure/config.ts`, `src/shared/schemas/evidence.ts`, `src/features/overview/MissionOverview.tsx`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`).
  - Created `tests/setup.ts`, `tests/unit/evidence.smoke.test.ts`, `tests/e2e/home.spec.ts`.
  - Installed dependencies (`npm.cmd install --no-audit --no-fund`, 465 packages).
  - Verified `npx.cmd tsc --noEmit`, `npm.cmd run lint`, `npm.cmd test`, and `npm.cmd run build`.
- **Pending Tasks (Stage 2+):**
  - Implement server-side `@google/genai` adapter in `src/infrastructure/` and strict Zod schemas in `src/shared/` / `src/domain/`.
  - Implement deterministic domain normalization, evidence engine, risk scoring, and safe-action policies (Stage 3).
  - Implement multimodal inputs, UI, external verification adapters, full test/a11y/security/mutation hardening, and release audit (Stages 4–8).
- **Files Created or Modified:**
  - Created: `AGENTS.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`, `.agents/skills.json`, `.gitignore`, `.env.example`, `README.md`, `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `next-env.d.ts`, `src/domain/evidence.ts`, `src/application/ports.ts`, `src/infrastructure/config.ts`, `src/shared/schemas/evidence.ts`, `src/features/overview/MissionOverview.tsx`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `tests/setup.ts`, `tests/unit/evidence.smoke.test.ts`, `tests/e2e/home.spec.ts`.
- **Commands Actually Executed & Results:**
  - `npm.cmd install --no-audit --no-fund` -> exit 0 (465 packages added).
  - `npx.cmd tsc --noEmit` -> exit 0 (0 errors).
  - `npm.cmd run lint` -> exit 0 (0 errors/warnings).
  - `npm.cmd test` -> exit 0 (`1 passed (1)` file, `3 passed (3)` tests in `2.80s`).
  - `npm.cmd run build` (`next build --webpack`) -> exit 0 (`/` and `/_not-found` prerendered as static content).
- **Decisions and Reasons:**
  - Selected `typescript@^6.0.3` instead of `7.0.2` because `eslint-config-next@16.5.0` requires `typescript >=4.8.4 <6.1.0` and TypeScript 7 (`tsgo`) lacks the JS compiler API needed by `typescript-eslint`.
  - Configured `build` script to `next build --webpack` because default Turbopack child-process loopback socket (`127.0.0.1:56741`) failed with `connect EACCES` on this Windows environment, and Next.js 16.5.0 disables `turbopackPluginRuntimeStrategy: 'workerThreads'` on Node.js `26.14.0`.
- **Known Risks and Limitations / Blockers:**
  - `git` is not installed/accessible on `PATH`; no `.git` repository is initialized yet.
  - `SBAE_PromptWars_Final_Execution_README_Gemini4_Hydrogen.md` is not physically present in the workspace.
  - Playwright browser binaries were not downloaded in Stage 1 (per Stage 1 instructions); E2E test `tests/e2e/home.spec.ts` is scaffolded but not executed yet.
  - `GEMINI_API_KEY` is not configured yet (not required in Stage 1; will be needed in Stage 2 for live Gemini calls).
- **API-Key & Deployment Status:**
  - `GEMINI_API_KEY`: Not configured (`.env.example` has blank placeholders only).
  - Deployment: Not deployed (Vercel deployment is Stage 8, requires user approval).
- **Required User Input or Approval:**
  - Explicit go-ahead to begin Stage 2 (and later, Git CLI availability for `git init` on `main`, and `.env.local` `GEMINI_API_KEY` when testing live Gemini calls).
- **Exact Next Task:**
  - **Stage 2:** Design and implement strict Zod schemas (`src/shared/` & `src/domain/`) and the server-side `@google/genai` adapter (`src/infrastructure/`) with timeouts, bounded retries, error redaction, and mocked unit tests.

---

## 4. Handoff Snapshot

- **Previous account completed:** Full Stage 1 foundation, scaffold, dependency installation, and verification (`tsc`, `lint`, `test`, `build` all passing).
- **Currently unfinished:** Stage 2–8 implementation; Git initialization (blocked on Git CLI availability); Playwright browser E2E run.
- **Interrupted command/operation:** None.
- **Workspace safe state:** Yes (`Skills/` untouched; no secrets committed).
- **Inspect first:** `AGENTS.md`, `README.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`, `package.json`.
- **Exact next prompt/instruction:** Begin Stage 2 — implement strict Zod schemas and the server-side `@google/genai` adapter with mocked Vitest unit tests.
