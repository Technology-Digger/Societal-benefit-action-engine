# SBAE Execution State & Account Handoff

> **TEMPORARY FILE:** Keep during active development and account handoffs. Remove only during Stage 8 final release audit after all checks pass and the user explicitly approves release cleanup.
> **SECURITY:** Never store API keys, passwords, tokens, or secrets in this file.

---

## 1. Project Identity

- **Project:** Societal Benefit Action Engine (SBAE) (`societal-benefit-action-engine`) — PromptWars × Hollow 1.0
- **Mission:** Transform messy real-world information (text, voice/editable transcripts, images, PDFs, supported audio, weather/disaster, traffic/road incidents, medical notes, civic/utility issues, news/public alerts, mixed attachments) into structured, evidence-backed, risk-aware, and safe action plans.
- **Development Model Constraint:** **Gemini 4 Hydrogen only** (sole permitted engineering model; agent-driven development).
- **Locked Architecture & Stack:**
  - Modular Monolith: Next.js App Router (`16.5.0`), React (`19.3.1`), TypeScript (`6.0.3`, `strict: true`), Tailwind CSS (`4.3.5`), Zod (`4.6.7`), official `@google/genai` SDK (`3.7.0`), Vitest (`5.1.2`), React Testing Library (`16.3.3`), Playwright (`1.65.2`), `axe-core` (`4.14.1`), StrykerJS (planned for Stage 7 mutation testing).
  - Module Boundaries (`src/`): `domain/`, `application/`, `infrastructure/`, `app/`, `features/`, `shared/`.
- **Competition Constraints:**
  - Public GitHub repository, **under 10 MB** total size, **exactly one branch (`main`)**, maximum **two submission attempts**, **no submission without explicit user approval**.

---

## 2. Execution Roadmap

- [x] **Stage 1:** Workspace foundation and scaffold (`COMPLETED`)
- [x] **Stage 2:** Gemini adapter and strict schemas (`COMPLETED`)
- [x] **Stage 3:** Domain normalization, evidence engine, deterministic risk and safe-action policies (`COMPLETED`)
- [ ] **Stage 4:** Multimodal input and processing (text, image, PDF, supported audio) (`NEXT`)
- [ ] **Stage 5:** Frontend and user experience
- [ ] **Stage 6:** External verification integrations where genuinely supported
- [ ] **Stage 7:** Testing, security and accessibility hardening
- [ ] **Stage 8:** Release audit, deployment verification and submission preparation

---

## 3. Live Execution Status

- **Current Stage:** Stage 3.1 — Safety Patch & Re-Acceptance (`COMPLETED`; awaiting Stage 4 instruction)
- **Current Task:** Stage 3.1 complete and verified.
- **Overall Status:** `COMPLETED` (Stage 3 + Stage 3.1)
- **Skills Registration Status:**
  - `.agents/skills.json` (`{"entries": [{"path": "Skills"}]}`) active for the 8 audited skills.
  - Created project-owned skill `.agents/skills/sbae-domain-safety/SKILL.md`.
- **Completed Tasks (Stage 3):**
  - Implemented pure domain normalization (`src/domain/normalization.ts`): Unicode NFC & whitespace normalization, original wording preservation, ISO/ambiguous date handling, location country-hinting without invention, multi-domain detection, and narrative contradiction detection.
  - Implemented deterministic emergency pre-screen (`src/domain/emergency-prescreen.ts`): cardiac/respiratory, stroke, severe allergic reaction, self-harm crisis, electrical hazards, flood/entrapment, severe trauma/fire, with negation/hypothetical filtering and location-safe escalation wording.
  - Implemented claim & evidence engine (`src/domain/evidence-engine.ts`): 7 distinct evidence statuses, `EvidenceRecord`, freshness/staleness evaluation, incomplete-metadata rejection, and `ClaimVerifierPort` contract.
  - Implemented deterministic risk engine (`src/domain/risk-engine.ts`): `CRITICAL`, `HIGH`, `MODERATE`, `LOW`, `UNKNOWN` with non-downgrading emergency precedence and `UNKNOWN` for insufficient evidence.
  - Implemented safe-action policy engine (`src/domain/safe-action-policy.ts`): `SAFE_INFORMATIONAL`, `REQUIRES_CONFIRMATION`, `IMMEDIATE_ESCALATION`, `BLOCKED_UNSAFE` overriding model flags on diagnosis, medication/dosage, hazard approach, delaying emergency care, and consequential external actions.
  - Implemented `ActionPlanService` (`src/application/action-plan-service.ts`) and `EvaluatedActionPlanSchema` (`src/shared/schemas/evaluated-action-plan.ts`).
  - Added 36 unit tests across 6 new test files covering normalization, emergency pre-screen, evidence engine, risk engine, safe-action policy, and `ActionPlanService`.
- **Pending Tasks (Stage 4+):**
  - Stage 4: Multimodal input handling, server-side API route, file signature/size validation, origin checks, and rate limiting.
  - Stages 5–8: Frontend UX, genuine external verification adapters, Playwright/axe-core/StrykerJS hardening, and release audit.
- **Files Created or Modified (Stage 3):**
  - Created: `src/domain/normalization.ts`, `src/domain/emergency-prescreen.ts`, `src/domain/evidence-engine.ts`, `src/domain/risk-engine.ts`, `src/domain/safe-action-policy.ts`, `src/application/action-plan-service.ts`, `src/shared/schemas/evaluated-action-plan.ts`, `tests/unit/domain-normalization.test.ts`, `tests/unit/emergency-prescreen.test.ts`, `tests/unit/evidence-engine.test.ts`, `tests/unit/risk-engine.test.ts`, `tests/unit/safe-action-policy.test.ts`, `tests/unit/action-plan-service.test.ts`, `.agents/skills/sbae-domain-safety/SKILL.md`.
  - Modified: `src/shared/schemas/analysis.ts` (exported `DomainCategory` type), `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`.
- **Commands Actually Executed & Results (Stage 3.1):**
  - `npx.cmd tsc --noEmit` -> exit 0 (0 errors).
  - `npm.cmd run lint` -> exit 0 (0 errors/warnings).
  - `npx.cmd vitest run tests/unit/domain-normalization.test.ts tests/unit/emergency-prescreen.test.ts tests/unit/evidence-engine.test.ts tests/unit/risk-engine.test.ts tests/unit/safe-action-policy.test.ts tests/unit/action-plan-service.test.ts` -> exit 0 (`6 passed (6)` files, `45 passed (45)` tests).
  - `npx.cmd vitest run tests/contract` -> exit 0 (`1 passed (1)` file, `11 passed (11)` tests).
  - `npm.cmd test` -> exit 0 (`9 passed (9)` files, `64 passed (64)` tests).
  - `npm.cmd run build` (`next build --webpack`) -> exit 0 (`/` and `/_not-found` static).
- **Known Risks, Limitations & Blockers:**
  - No live external verification adapters are wired yet (Stage 6); `ActionPlanService` honestly marks unchecked claims as `NOT_CHECKED`.
  - Live Gemini API execution requires user-provided `GEMINI_API_KEY` in `.env.local`.
  - Git CLI is not on `PATH` (user is setting up GitHub manually; do not run Git write commands).
  - Coverage percentages not yet measured (Vitest coverage provider not configured in Stage 3).
- **Exact Next Task:**
  - **Stage 4:** Implement multimodal input validation (file signatures, size bounds, MIME verification) and server-side Next.js API route (`/api/analyze`) with origin checks, rate limiting, and `ActionPlanService` integration.

---

## 4. Handoff Snapshot

- **Previous account completed:** Stages 1, 2, and 3 (55/55 tests passing, `tsc`, `lint`, `build` all green).
- **Currently unfinished:** Stages 4–8; manual Git setup by user; live Gemini key testing.
- **Interrupted command/operation:** None.
- **Workspace safe state:** Yes (`Skills/` untouched; no secrets committed).
- **Inspect first:** `AGENTS.md`, `README.md`, `SBAE_EXECUTION_STATE.md`, `CHATGPT_HANDOFF.md`, `src/application/action-plan-service.ts`.
- **Exact next prompt/instruction:** Begin Stage 4 — multimodal input validation and server-side `/api/analyze` route.
