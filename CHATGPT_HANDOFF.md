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
- **Stack:** Next.js (`16.5.0`), React (`19.3.1`), TypeScript (`6.0.3`, `strict: true`), Tailwind CSS (`4.3.5`), Zod (`4.6.7`), official `@google/genai` (`3.7.0`), Vitest (`5.1.2`), React Testing Library (`16.3.3`), Playwright (`1.65.2`), `axe-core` (`4.14.1`), StrykerJS (planned for Stage 7).

## 4. Stage Progress & Important Results
- **Completed Stages:**
  - **Stage 1:** Foundation, scaffold, skill discovery (`.agents/skills.json`), continuity files.
  - **Stage 2:** Strict Zod schemas, safe errors/redacting logger, multimodal request builder, server-only `@google/genai` adapter.
  - **Stage 3 & 3.1:** Pure deterministic domain normalization, emergency pre-screen, 7-status evidence engine, risk engine, safe-action policy, `ActionPlanService` with emergency degraded fallback.
  - **Stage 4:** `POST /api/analyze` (`src/app/api/analyze/route.ts` + `src/infrastructure/composition/analyze-handler.ts`) with origin allowlist (403), bounded rate limiter (429), streaming 10 MB body limit (413), magic-byte validation (415), and `docs/security.md`.
  - **Stage 5:** Responsive, accessible frontend (`src/features/{analysis,submission,evidence,actions}/` + `src/shared/validation/client-attachments.ts`) wired to `POST /api/analyze`.
  - **Stage 6B:** External verification adapters (`HttpVerificationClient`, `NwsAlertsVerifier`, `UsgsEarthquakeVerifier`, `GdacsVerifier`, `OpenMeteoContextVerifier`, `CompositeClaimVerifier`) wired into `createDefaultActionPlanService()`, with 26 new unit/adversarial tests.
  - **Stage 7:** Expanded Playwright E2E suite (`tests/e2e/home.spec.ts`, 6/6 passing on Chromium), configured StrykerJS (`stryker.config.mjs`) across 5 safety-critical files (Phase 5 baseline: 928 mutants, 462 killed / 49.78% total / 53.53% covered), and added 5 targeted unit tests (`npm.cmd test`: 19/19 files, 149/149 tests passing).
- **Current Stage:** Ready for **Stage 8 (Release Audit, Deployment Verification & Submission Preparation)** after owner approval.
- **Test & Build Results (Stage 7):**
  - `npx.cmd tsc --noEmit`: PASS (0 errors).
  - `npm.cmd run lint`: PASS (0 errors/warnings).
  - `npm.cmd test`: PASS (`19 passed (19)` files, `149 passed (149)` tests).
  - `npx.cmd playwright test --reporter=list`: PASS (`6 passed (6.2s)`).
  - `npm.cmd run build` (`next build --webpack`): PASS.
  - Live Gemini smoke test: `NOT RUN — requires secure runtime API-key configuration`.
- **Known Blockers & Limitations:**
  - **Distributed rate limiting:** `InMemoryRateLimiter` is process-local, does not coordinate limits across multiple serverless instances, and is insufficient as the sole rate limiter for multi-instance production (a shared/distributed rate-limiting solution is required).
  - **Attachment security:** Magic-byte validation checks file-format consistency only and does not establish that an attachment is malware-free or safe to parse; additional production controls (malware scanning where appropriate, parser isolation, resource limits) are still required.
  - External verification adapters not yet implemented (Stage 6).
  - Git CLI not yet installed/connected (user handling manual GitHub setup).
  - Live Gemini calls require `GEMINI_API_KEY` in `.env.local`.

## 5. Exact Next Steps for Next ChatGPT Assistant
1. Review the Stage 5 completion report and `SBAE_EXECUTION_STATE.md`.
2. Prepare the **Stage 6** prompt for Gemini 4 Hydrogen in Antigravity:
   - Implement genuine, allowlisted `ClaimVerifierPort` adapter(s) in `src/infrastructure/` (e.g., National Weather Service API for US weather alerts where reliably documented, with explicit SSRF/allowlist/timeout/malformed-response handling) and honest `UNAVAILABLE` / `unsupported_region` fallbacks for uncovered domains or regions.
