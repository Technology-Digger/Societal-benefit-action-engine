# SBAE Testing & Verification Status

## Commands
- `npm.cmd test` — Runs all Vitest unit, contract, and integration tests (`tests/unit/**`, `tests/contract/**`, `tests/integration/**`).
- `npx.cmd tsc --noEmit` — Strict TypeScript check.
- `npm.cmd run lint` — ESLint (`eslint .`).
- `npm.cmd run build` — Production build (`next build --webpack`).

## Current Test Inventory & Status (Stage 7)
| Category | Files | Tests | Status | Included Files |
| :--- | :---: | :---: | :--- | :--- |
| **Domain & Policy Unit Tests** | 6 | 48 | **Passed** | `domain-normalization` (5), `emergency-prescreen` (13), `evidence-engine` (13), `risk-engine` (7), `safe-action-policy` (5), `action-plan-service` (5). |
| **Validation, Security & Verifier Unit Tests** | 8 | 56 | **Passed** | `evidence.smoke` (3), `request-builder-and-security` (5), `file-signature` (12), `security-controls` (8), `http-verifier-client` (7), `provider-verifiers` (8), `composite-verifier` (7), `external-verifiers-adversarial` (6). |
| **Frontend & `axe-core` Component Tests** | 3 | 29 | **Passed** | `api-client` (9), `submission-form` (3), `analysis-results` (17, including `axe-core` component check). |
| **Gemini Contract Tests (Mocked)** | 1 | 11 | **Passed** | `tests/contract/gemini-adapter.contract.test.ts` (11). |
| **`POST /api/analyze` Integration Tests (Mocked)** | 1 | 5 | **Passed** | `tests/integration/analyze-route.integration.test.ts` (5). |
| **Total Executed (`npm.cmd test`)** | **19** | **149** | **Passed** | All 19 files / 149 tests use deterministic mocks. |
| **Playwright E2E (`tests/e2e/home.spec.ts`)** | 1 | 6 | **Passed** | Mocked `/api/analyze` E2E suite (landmarks/keyboard, text, PNG upload, safety UI/alert, 400/415/429/503 + retry, 390x844 mobile). |
| **StrykerJS Mutation Testing (`stryker.config.mjs`)** | 5 | 928 mutants | **Baseline Recorded** | Phase 5 baseline: 462 killed, 401 survived, 65 no coverage (`49.78%` total / `53.53%` covered). Five safety-critical files; not re-run after Phase 5.2 test additions. |
| **Live Gemini / External API Smoke Tests** | — | — | **Not run** | `NOT RUN — requires secure runtime API-key configuration`. |
