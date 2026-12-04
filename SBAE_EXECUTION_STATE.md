# SBAE Execution State & Account Handoff

> **TEMPORARY FILE:** Keep during active development and account handoffs. Remove only during Stage 8 final release audit after all checks pass and the user explicitly approves release cleanup.
> **SECURITY:** Never store API keys, passwords, tokens, or secrets in this file.

---

## 1. Project Identity

- **Project:** Societal Benefit Action Engine (SBAE) (`societal-benefit-action-engine`) — PromptWars × Hollow 1.0
- **Mission:** Transform messy real-world information (text, voice/editable transcripts, images, PDFs, supported audio, weather/disaster, traffic/road incidents, medical notes, civic/utility issues, news/public alerts, mixed attachments) into structured, evidence-backed, risk-aware, and safe action plans.
- **Development Model Constraint:** **Gemini 4 Hydrogen only** (sole permitted engineering model; agent-driven development).
- **Locked Architecture & Stack:**
  - Modular Monolith: Next.js App Router (`16.5.0`), React (`19.3.1`), TypeScript (`6.0.3`, `strict: true`), Tailwind CSS (`4.3.5`), Zod (`4.6.7`), official `@google/genai` SDK (`3.7.0`), Vitest (`5.1.2`), React Testing Library (`16.3.3`), Playwright (`1.65.2`), `axe-core` (`4.14.1`), StrykerJS (planned for Stage 7).
  - Module Boundaries (`src/`): `domain/`, `application/`, `infrastructure/`, `app/`, `features/`, `shared/`.
- **Competition Constraints:**
  - Public GitHub repository, **under 10 MB** total size, **exactly one branch (`main`)**, maximum **two submission attempts**, **no submission without explicit user approval**.

---

## 2. Execution Roadmap

- [x] **Stage 1:** Workspace foundation and scaffold (`COMPLETED`)
- [x] **Stage 2:** Gemini adapter and strict schemas (`COMPLETED`)
- [x] **Stage 3:** Domain normalization, evidence engine, deterministic risk and safe-action policies + Stage 3.1 safety patch (`COMPLETED`)
- [x] **Stage 4:** Multimodal input validation and server-side `POST /api/analyze` (`COMPLETED`)
- [ ] **Stage 5:** Frontend and user experience (`NEXT`)
- [ ] **Stage 6:** External verification integrations where genuinely supported
- [ ] **Stage 7:** Testing, security and accessibility hardening
- [ ] **Stage 8:** Release audit, deployment verification and submission preparation

---

## 3. Live Execution Status

- **Current Stage:** Stage 4 — Secure Multimodal Input Validation & Server-Side Analyze API (`COMPLETED`; awaiting Stage 5 instruction)
- **Current Task:** Stage 4 complete and verified.
- **Overall Status:** `COMPLETED` (Stage 4)
- **Completed Tasks (Stage 4):**
  - Defined explicit request/attachment limits (`src/shared/validation/limits.ts`).
  - Implemented magic-byte file signature validation (`src/shared/validation/file-signature.ts`) for JPEG, PNG, WEBP, PDF, WAV, MP3/MPEG, OGG, WEBM, checking declared MIME and extension consistency.
  - Implemented bounded streaming body reader (`src/shared/validation/body-reader.ts`) enforcing `Content-Length` pre-check and streaming byte cap (HTTP 413).
  - Implemented origin allowlist policy (`src/infrastructure/security/origin-policy.ts`) using `ALLOWED_ORIGINS` (plus localhost/127.0.0.1 in non-production), rejecting untrusted/malformed origins with HTTP 403 without trusting `Host`/`Referer`/`X-Forwarded-Host`.
  - Implemented bounded process-local rate limiter (`src/infrastructure/security/rate-limiter.ts`) with expiration, oldest-key eviction, HTTP 429 + `Retry-After`, and conservative IP identity resolution.
  - Implemented `POST /api/analyze` (`src/app/api/analyze/route.ts` + `src/infrastructure/composition/analyze-handler.ts` + `src/infrastructure/composition/analyze-composition.ts`) composing `ActionPlanService` with JSON and multipart support, safe error responses, and emergency degraded-mode fallback.
  - Added 25 new tests across `tests/unit/file-signature.test.ts` (12), `tests/unit/security-controls.test.ts` (8), and `tests/integration/analyze-route.integration.test.ts` (5).
  - Documented security controls in `docs/security.md`, updated `.env.example` (`ALLOWED_ORIGINS`) and `README.md`.
- **Files Created or Modified (Stage 4):**
  - Created: `src/shared/validation/limits.ts`, `src/shared/validation/file-signature.ts`, `src/shared/validation/body-reader.ts`, `src/infrastructure/security/origin-policy.ts`, `src/infrastructure/security/rate-limiter.ts`, `src/infrastructure/composition/analyze-composition.ts`, `src/infrastructure/composition/analyze-handler.ts`, `src/app/api/analyze/route.ts`, `tests/unit/file-signature.test.ts`, `tests/unit/security-controls.test.ts`, `tests/integration/analyze-route.integration.test.ts`, `docs/security.md`.
  - Modified: `vitest.config.ts`, `.env.example`, `README.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`.
- **Commands Actually Executed & Results (Stage 4):**
  - `npx.cmd tsc --noEmit` -> exit 0 (0 errors).
  - `npm.cmd run lint` -> exit 0 (0 errors/warnings).
  - `npm.cmd test` -> exit 0 (`12 passed (12)` files, `89 passed (89)` tests).
  - `npx.cmd vitest run tests/unit/file-signature.test.ts` -> exit 0 (`12 passed`).
  - `npx.cmd vitest run tests/integration/analyze-route.integration.test.ts` -> exit 0 (`5 passed`).
  - `npx.cmd vitest run tests/contract` -> exit 0 (`11 passed`).
  - `npm.cmd run build` (`next build --webpack`) -> verified below.
- **Known Risks, Limitations & Blockers:**
  - `InMemoryRateLimiter` is process-local (not distributed across serverless instances).
  - Live Gemini API execution requires user-provided `GEMINI_API_KEY` in `.env.local`.
  - Git CLI is not on `PATH` (user handling manual GitHub setup).
- **Exact Next Task:**
  - **Stage 5:** Build accessible, responsive frontend UI (`src/features/`) for text/transcript/file input, honest loading/error states, evidence-status badges, risk & emergency escalation banners, and human-confirmation gates connected to `POST /api/analyze`.

---

## 4. Handoff Snapshot

- **Previous account completed:** Stages 1–4 (89/89 tests passing, `tsc`, `lint`, `build` green).
- **Currently unfinished:** Stages 5–8; manual Git setup by user; live Gemini key testing.
- **Interrupted command/operation:** None.
- **Workspace safe state:** Yes (`Skills/` untouched; no secrets committed).
- **Inspect first:** `AGENTS.md`, `README.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`, `src/app/api/analyze/route.ts`, `docs/security.md`.
- **Exact next prompt/instruction:** Begin Stage 5 — Frontend and User Experience.
