# SBAE Testing & Verification Status

## Commands
- `npm.cmd test` — Runs all Vitest unit, contract, and integration tests (`tests/unit/**`, `tests/contract/**`, `tests/integration/**`).
- `npx.cmd tsc --noEmit` — Strict TypeScript check.
- `npm.cmd run lint` — ESLint (`eslint .`).
- `npm.cmd run build` — Production build (`next build --webpack`).

## Current Test Inventory & Status (Stage 6B)
| Category | Files | Tests | Status | Included Files |
| :--- | :---: | :---: | :--- | :--- |
| **Domain & Policy Unit Tests** | 6 | 45 | **Passed** | `domain-normalization` (5), `emergency-prescreen` (13), `evidence-engine` (12), `risk-engine` (6), `safe-action-policy` (4), `action-plan-service` (5). |
| **Validation, Security & Verifier Unit Tests** | 8 | 54 | **Passed** | `evidence.smoke` (3), `request-builder-and-security` (5), `file-signature` (12), `security-controls` (8), `http-verifier-client` (7), `provider-verifiers` (8), `composite-verifier` (5), `external-verifiers-adversarial` (6). |
| **Frontend & `axe-core` Component Tests** | 3 | 29 | **Passed** | `api-client` (9), `submission-form` (3), `analysis-results` (17, including `axe-core` component check). |
| **Gemini Contract Tests (Mocked)** | 1 | 11 | **Passed** | `tests/contract/gemini-adapter.contract.test.ts` (11). |
| **`POST /api/analyze` Integration Tests (Mocked)** | 1 | 5 | **Passed** | `tests/integration/analyze-route.integration.test.ts` (5). |
| **Total Executed (`npm.cmd test`)** | **19** | **144** | **Passed** | All 19 files / 144 tests use deterministic mocks. |
| **Playwright E2E (`tests/e2e/home.spec.ts`)** | 1 | — | **Not run** | Browser binaries not downloaded; scheduled for Stage 7. |
| **StrykerJS Mutation Testing** | — | — | **Not run** | Scheduled for Stage 7. |
| **Live Gemini / External API Smoke Tests** | — | — | **Not run** | Default suite uses deterministic mocks; live calls require `GEMINI_API_KEY`. |
