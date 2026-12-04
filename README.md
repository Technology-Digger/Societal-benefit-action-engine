# Societal Benefit Action Engine (SBAE)

**PromptWars × Hollow 1.0** — A multimodal societal-benefit application that transforms messy real-world information (text, voice/editable transcripts, images, PDFs, supported audio, civic/weather/traffic/health-safety alerts) into transparent, evidence-backed, risk-aware action plans.

## Current Status (Stage 1: Foundation & Scaffold)

This repository is currently at **Stage 1 (Foundation & Scaffold)**.
- Modular-monolith directory structure, strict TypeScript configuration, Next.js App Router shell, Zod domain smoke model, ESLint, Vitest, and Playwright configs are established.
- **Not yet implemented:** Gemini API integration (Stage 2), deterministic risk/evidence/safe-action engines (Stage 3), multimodal upload pipeline (Stage 4), interactive analysis UI (Stage 5), and external verification adapters (Stage 6).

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
