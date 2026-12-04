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
  - **Stage 3 & 3.1:** Pure deterministic domain normalization, emergency pre-screen (`matchAll`, clause-bounded negation), 7-status evidence engine (future-timestamp guard), risk engine (`UNKNOWN` for unverified-only claims), safe-action policy, `ActionPlanService` with emergency degraded fallback.
  - **Stage 4:** `POST /api/analyze` (`src/app/api/analyze/route.ts` + `src/infrastructure/composition/analyze-handler.ts`) with `ALLOWED_ORIGINS` origin check (403), bounded process-local `InMemoryRateLimiter` (429 + `Retry-After`), streaming `10 MB` body limit (413), magic-byte file signature validation (JPEG, PNG, WEBP, PDF, WAV, MP3/MPEG, OGG, WEBM), and `docs/security.md`.
- **Current Stage:** Ready for **Stage 5 (Frontend & User Experience)**.
- **Test & Build Results (Stage 4):**
  - `npx.cmd tsc --noEmit`: PASS (0 errors).
  - `npm.cmd run lint`: PASS (0 errors/warnings).
  - `npm.cmd test`: PASS (`12 passed (12)` files, `89 passed (89)` tests).
  - `npm.cmd run build` (`next build --webpack`): PASS (including `/api/analyze` dynamic route).
- **Known Blockers & Limitations:**
  - `InMemoryRateLimiter` is process-local (not distributed across serverless instances).
  - Git CLI not yet installed/connected (user handling manual GitHub setup).
  - Live Gemini calls require `GEMINI_API_KEY` in `.env.local`.

## 5. Exact Next Steps for Next ChatGPT Assistant
1. Review the Stage 4 completion report and `SBAE_EXECUTION_STATE.md`.
2. Prepare the **Stage 5** prompt for Gemini 4 Hydrogen in Antigravity:
   - Build accessible, semantic, responsive UI components in `src/features/` wired to `POST /api/analyze` (text, editable transcript, file upload, location hint, honest submission/error states, emergency escalation banner, 7-status evidence breakdown, risk explanation, and human-confirmation gates for `REQUIRES_CONFIRMATION` actions).
