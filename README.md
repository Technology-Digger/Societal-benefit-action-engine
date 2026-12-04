# Societal Benefit Action Engine (SBAE)

**PromptWars × Hollow 1.0** — A multimodal societal-benefit application that transforms messy real-world information (text, voice/editable transcripts, images, PDFs, supported audio, civic/weather/traffic/health-safety alerts) into transparent, evidence-backed, risk-aware action plans.

## Current Status (Stage 4: Multimodal Input Validation & `/api/analyze`)

This repository has completed **Stages 1–4**:
- **Stage 1:** Modular-monolith scaffold, strict TypeScript, ESLint, Vitest, Playwright configs.
- **Stage 2:** Strict Zod v4 schemas and server-only `@google/genai` extraction adapter.
- **Stage 3 & 3.1:** Pure deterministic domain normalization, emergency pre-screen, 7-status evidence engine, deterministic risk engine, safe-action policy, and `ActionPlanService` with emergency degraded fallback.
- **Stage 4:** Server-side `POST /api/analyze` route with origin allowlist (`ALLOWED_ORIGINS`), process-local bounded rate limiter, streaming `10 MB` body limit, magic-byte file signature validation (`JPEG`, `PNG`, `WEBP`, `PDF`, `WAV`, `MP3/MPEG`, `OGG`, `WEBM`), and privacy-preserving structured logging. See [docs/security.md](./docs/security.md).
- **Not yet implemented:** Interactive frontend UI (Stage 5), external verification adapters (Stage 6), full E2E/a11y/mutation hardening (Stage 7), and release audit (Stage 8).

## Architecture (Modular Monolith)

```text
src/
├── domain/          # Pure business rules and models (no framework/provider imports)
├── application/     # Use cases and ports/interfaces
├── infrastructure/  # Gemini adapter, external verification adapters, DI composition
├── app/             # Next.js App Router pages and server-side API routes
├── features/        # Input and result UI components
└── shared/          # Zod schemas, errors, configuration, logging, validation
```

## Setup & Commands (Windows PowerShell)

Use `npm.cmd` and `npx.cmd` if PowerShell blocks `npm.ps1`.

```powershell
npm.cmd install
npx.cmd tsc --noEmit
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

### Environment Variables

Copy `.env.example` to `.env.local` when configuring Stage 2+ live Gemini calls. Keep `GEMINI_API_KEY` strictly server-side (never prefix with `NEXT_PUBLIC_` and never commit `.env.local`).
