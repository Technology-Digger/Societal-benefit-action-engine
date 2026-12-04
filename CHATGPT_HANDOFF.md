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
- **Git manual setup note:** User is creating the GitHub repo manually; do NOT run `git init`, create branches, add remotes, commit, or push until the user confirms Git is installed and the empty repo is ready.
- **Gemini 4 Hydrogen only:** Do not use Claude or any other coding model/agent.

## 3. Locked Technical Architecture
- **Pattern:** Modular Monolith using Next.js App Router (`16.5.0`) + server-side API routes; primary deployment target is **Vercel**.
- **Stack:** Next.js (`16.5.0`), React (`19.3.1`), TypeScript (`6.0.3`, `strict: true`), Tailwind CSS (`4.3.5`), Zod (`4.6.7`), official `@google/genai` (`3.7.0`), Vitest (`5.1.2`), React Testing Library (`16.3.3`), Playwright (`1.65.2`), `axe-core` (`4.14.1`), StrykerJS (planned for Stage 3/7).
- **Module Boundaries (`src/`):** `domain/`, `application/`, `infrastructure/`, `app/`, `features/`, `shared/`.

## 4. Stage Progress & Important Results
- **Completed Stages:**
  - **Stage 1:** Foundation, scaffold, skill discovery (`.agents/skills.json`), continuity files.
  - **Stage 2:** Strict Zod schemas (`src/shared/schemas/{analysis,action-plan,evidence}.ts`), safe errors & PII/secret-redacting logger (`src/shared/{errors,logging}/`), pure multimodal request builder (`src/infrastructure/gemini/request-builder.ts`), and server-only `@google/genai` adapter (`src/infrastructure/gemini/gemini-adapter.ts`) with timeout + bounded retries + `Retry-After` handling + mocked tests. Also created `docs/agent-skills-audit.md`.
- **Current Stage:** Ready for **Stage 3 (Domain Normalization, Evidence Engine, Deterministic Risk & Safe-Action Policies)**.
- **Test & Build Results (Stage 2):**
  - `npx.cmd tsc --noEmit`: PASS (0 errors).
  - `npm.cmd run lint`: PASS (0 errors/warnings).
  - `npm.cmd test`: PASS (`3 passed (3)` files, `19 passed (19)` tests).
  - `npx.cmd vitest run tests/contract`: PASS (`1 passed (1)` file, `11 passed (11)` tests).
  - `npm.cmd run build` (`next build --webpack`): PASS (`/` and `/_not-found` static).
- **Known Blockers & Outstanding Work:**
  - Git CLI not yet installed/connected (user handling manual GitHub setup).
  - Live Gemini API calls not yet run (will require `GEMINI_API_KEY` in `.env.local` when user is ready to test live).
  - Playwright E2E not yet executed (browser binaries not downloaded).
  - Stages 3–8 remaining.

## 5. Exact Next Steps for Next ChatGPT Assistant
1. Review the Stage 2 completion report and `SBAE_EXECUTION_STATE.md`.
2. Prepare the **Stage 3** prompt for Gemini 4 Hydrogen in Antigravity:
   - Implement pure deterministic modules in `src/domain/` (domain normalization, emergency red-flag detection, evidence-status classification rules, deterministic risk scoring, and safe-action policy gating human confirmation and medical safety).
   - Wire application use-case orchestration in `src/application/` using `ExtractionPort` (without UI or live external HTTP calls yet).
   - Write thorough TDD unit tests in `tests/unit/` (and configure StrykerJS mutation testing on critical domain policies if appropriate).
