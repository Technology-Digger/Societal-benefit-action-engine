# CHATGPT_HANDOFF.md — Societal Benefit Action Engine (SBAE)

> **Instructions for the next ChatGPT assistant:**
> Read this file completely before advising the user. Request the latest `SBAE_EXECUTION_STATE.md` if it has not been provided. Do not repeat completed work, restart ideation, change locked architecture, or invent progress. Continue from the exact next unfinished task. **Gemini 4 Hydrogen in Google Antigravity is the only development model.** ChatGPT coordinates execution, prepares agent prompts, reviews actual results, and guides the user.

---

## 1. Project Identity & Mission
- **Project:** Societal Benefit Action Engine (SBAE) (`societal-benefit-action-engine`)
- **Competition:** PromptWars × Hollow 1.0 (Target: 98+/100 — target only, never fabricated)
- **Mission:** Convert messy real-world information (text, voice/editable transcripts, images, PDFs/documents, supported audio, weather/disaster, traffic/road incidents, medical notes, civic/utility issues, news/public alerts, mixed attachments) into structured, evidence-backed, risk-aware, and safe action plans.

## 2. Competition & Operational Restrictions
- **Public GitHub repository:** Under **10 MB**, **exactly one branch (`main`)**, maximum **two submission attempts**.
- **No external submission, deployment, public push, or spending** without explicit user approval.
- **Gemini 4 Hydrogen only:** Do not use Claude or any other coding model/agent.

## 3. Locked Technical Architecture
- **Pattern:** Modular Monolith using Next.js App Router (`16.5.0`) + server-side API routes; primary deployment target is **Vercel** (no separate FastAPI/Render backend).
- **Stack:** Next.js App Router (`16.5.0`), React (`19.3.1`), TypeScript (`6.0.3`, `strict: true`), Tailwind CSS (`4.3.5`), Zod (`4.6.7`), official `@google/genai` SDK (`3.7.0`), Vitest (`5.1.2`), React Testing Library (`16.3.3`), Playwright (`1.65.2`), `axe-core` (`4.14.1`), StrykerJS (to be added for critical policy mutation testing).
- **Module Boundaries (`src/`):** `domain/`, `application/`, `infrastructure/`, `app/`, `features/`, `shared/`.

## 4. Product Safety, Evidence & Security Rules
- **Evidence Statuses:** `USER_REPORTED`, `MODEL_INFERENCE`, `VERIFIED`, `CONTRADICTED`, `CONFLICTING`, `UNAVAILABLE`, `NOT_CHECKED`. Never present model inference as verified or invent sources/links/timestamps/emergency numbers.
- **Medical & Emergency Safety:** No diagnosis, no prescriptions, no dosage changes, escalate emergency red flags deterministically, require human confirmation for consequential actions.
- **Security:** `GEMINI_API_KEY` strictly server-side (never `NEXT_PUBLIC_`), validate request size/file signatures, origin checks, rate limits, timeouts, bounded retries, allowlisted external URLs only, redact PII/secrets from logs, no default persistence of sensitive uploads.

## 5. Stage Progress & Important Results
- **Completed Stages:** **Stage 1 (Foundation, Scaffold & Execution Continuity)** — verified.
- **Current Stage:** Ready for **Stage 2 (Gemini Adapter & Strict Schemas)**.
- **Completed Work (Stage 1):**
  - Audited and preserved `Skills/` (1.08 MB); registered via `.agents/skills.json` and confirmed all 8 skills are discovered by Antigravity.
  - Created `AGENTS.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`, `README.md`, `.gitignore`, `.env.example`.
  - Scaffolded `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`.
  - Implemented `src/domain/evidence.ts`, `src/shared/schemas/evidence.ts`, `src/application/ports.ts`, `src/infrastructure/config.ts`, `src/features/overview/MissionOverview.tsx`, `src/app/{layout,page,globals.css}`, and `tests/{setup.ts,unit/evidence.smoke.test.ts,e2e/home.spec.ts}`.
- **Important Test & Build Results (Stage 1):**
  - `npx.cmd tsc --noEmit`: PASS (0 errors).
  - `npm.cmd run lint`: PASS (0 errors/warnings).
  - `npm.cmd test`: PASS (`1 passed (1)` file, `3 passed (3)` tests).
  - `npm.cmd run build` (`next build --webpack`): PASS (`/` and `/_not-found` static).
  - Tracked repo size (excluding `node_modules`, `.next`, etc.): **1.54 MB** (331 files) — well under 10 MB.
- **Important Decisions Made:**
  - Used `typescript@^6.0.3` for `eslint-config-next@16.5.0` compatibility (`<6.1.0`).
  - Used `next build --webpack` because Turbopack's loopback TCP socket (`127.0.0.1:56741`) hit `connect EACCES` on this Windows machine and `workerThreads` is disabled by Next.js on Node.js `26.14.0`.
- **Known Blockers & Outstanding Work:**
  - `git` is not on `PATH` (no `.git` repo initialized yet).
  - `SBAE_PromptWars_Final_Execution_README_Gemini4_Hydrogen.md` is not physically in the workspace.
  - Playwright browser binaries not downloaded yet (`tests/e2e/home.spec.ts` not yet executed).
  - Stages 2–8 remaining.

## 6. Exact Next Steps for Next ChatGPT Assistant
1. Review the Stage 1 completion report and `SBAE_EXECUTION_STATE.md`.
2. Prepare the **Stage 2** prompt for Gemini 4 Hydrogen in Antigravity:
   - Define strict Zod schemas (`src/shared/` and `src/domain/`) for messy inputs, extracted claims, evidence statuses, uncertainty/unknowns, risk indicators, and candidate actions.
   - Implement the server-side `@google/genai` adapter (`src/infrastructure/`) with timeouts, bounded retries, structured JSON output parsing via Zod `safeParse()`, and secret/PII log redaction, tested via mocked Vitest unit tests.
