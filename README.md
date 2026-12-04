# Societal Benefit Action Engine (SBAE)

**Transform messy real-world information into structured, evidence-backed, risk-aware, and safe action plans.**

> Built for **PromptWars × Hollow 1.0** using Next.js 16.5.0 App Router, TypeScript (`strict: true`), Tailwind CSS, Zod, and the official `@google/genai` SDK (`gemini-3.5-flash-lite`).

---

## 1. Problem Statement & Why SBAE Matters

During fast-moving civic, weather, traffic, or health-safety incidents, people and community responders rarely receive clean, structured reports. Instead, they face fragmented text messages, voice transcripts, photos, PDFs, and unverified public alerts.

Generic AI chatbots can hallucinate facts, invent emergency numbers, or present unverified guesses as truth. **SBAE** separates AI-based signal extraction from deterministic safety, evidence, risk, and action-authorization policies so that:
- **AI extraction** is strictly schema-validated and treated as untrusted until checked.
- **Emergency red flags** trigger deterministic escalation immediately.
- **Evidence status** is explicitly classified (`VERIFIED`, `USER_REPORTED`, `MODEL_INFERENCE`, `CONTRADICTED`, `CONFLICTING`, `UNAVAILABLE`, `NOT_CHECKED`)—unknown or unavailable evidence never silently becomes `VERIFIED`.
- **Consequential actions** require explicit human confirmation, and unsafe medical/hazardous actions are deterministically blocked.

---

## 2. Core Features

- **Multimodal Situation Intake:** Accepts free-text descriptions, editable voice/call transcripts, live browser speech-to-text (Web Speech API where supported), unverified location hints, and up to 5 attachments (JPEG, PNG, WEBP images; PDF documents; WAV, MP3, OGG, WEBM audio; 6 MB per file, 10 MB total request limit).
- **One-Click Sample Scenarios:** Built-in **Flash Flood Warning**, **Medical Emergency**, and **Unverified Civic Hazard** buttons populate the form without auto-submitting so evaluators can test the workflow in seconds.
- **Live Browser Voice Input (Web Speech API):** Optional microphone dictation (`SpeechRecognition` / `webkitSpeechRecognition`) appends recognized speech to the editable transcript textarea, with graceful fallback and clear status messages for unsupported browsers or denied permissions.
- **Structured Gemini Extraction (`gemini-3.5-flash-lite`):** Uses `responseMimeType: 'application/json'` and `responseJsonSchema: z.toJSONSchema(GeminiExtractionResponseSchema)` with strict `.strict()` Zod validation.
- **Deterministic Safety & Evidence Engine:**
  - `emergency-prescreen.ts`: Deterministic emergency red-flag detection and escalation.
  - `evidence-engine.ts`: 7-state epistemic classification and timestamp freshness validation.
  - `risk-engine.ts`: Deterministic risk scoring (`CRITICAL`, `HIGH`, `MODERATE`, `LOW`, `UNKNOWN`).
  - `safe-action-policy.ts`: Action authorization (`IMMEDIATE_ESCALATION`, `SAFE_INFORMATIONAL`, `REQUIRES_CONFIRMATION`, `BLOCKED_UNSAFE`).
- **Allowlisted External Verification:**
  - **US National Weather Service (`api.weather.gov`)** for US weather/hazard alerts.
  - **USGS Earthquake Hazards (`earthquake.usgs.gov`)** for global earthquake events.
  - **GDACS (`www.gdacs.org`)** for global macro-disasters (with US NWS-empty fallback).
  - **Open-Meteo (`api.open-meteo.com`)** for weather context (never marks a claim `VERIFIED`).
  - Unsupported domains (`traffic_condition`, `civic_infrastructure`, `medical_fact`) explicitly return `NOT_CHECKED`.

---

## 3. Architecture

SBAE is a **Modular Monolith** built on Next.js App Router with strict layer boundaries:

```mermaid
flowchart LR
  UI["Client UI (src/features/)"] -->|POST /api/analyze| API["API Route & Composition (src/app/api/analyze, src/infrastructure/composition/)"]
  API --> SEC["Security Gates (Origin, Rate Limit, 10MB Limit, Magic Bytes)"]
  SEC --> APP["ActionPlanService (src/application/)"]
  APP --> GEM["GeminiExtractionAdapter (gemini-3.5-flash-lite + responseJsonSchema)"]
  APP --> VER["CompositeClaimVerifier (NWS, USGS, GDACS, Open-Meteo)"]
  APP --> DOM["Deterministic Domain Engines (src/domain/: Emergency, Evidence, Risk, Safe-Action)"]
  DOM --> UI
```

### Directory Structure
```text
src/
├── app/                  # Next.js App Router pages & POST /api/analyze route
├── application/          # Use cases (ActionPlanService) & ports
├── domain/               # Pure business rules (emergency, evidence, risk, safe-action)
├── features/             # Accessible React UI (submission, analysis, evidence, actions)
├── infrastructure/       # Gemini adapter, HTTP verifier client, NWS/USGS/GDACS/Open-Meteo, security
└── shared/               # Zod schemas, typed errors, redacting logger, validation limits
tests/
├── unit/                 # Domain, security, verifier, and React component + axe-core tests
├── contract/             # Mocked Gemini adapter contract tests
├── integration/          # Mocked POST /api/analyze route integration tests
└── e2e/                  # Playwright E2E tests (mocked /api/analyze)
```

---

## 4. Synthetic Demonstration Scenarios

> **SYNTHETIC DEMONSTRATION DATA — NOT A REAL INCIDENT**

The three one-click sample scenarios in the UI use fictional demonstration inputs:
1. **Flash Flood Warning:** *"A community reports rapidly rising floodwater near residential streets. Emergency evacuation information is circulating, but the source and affected area need verification."* (`Austin, TX, United States`)
2. **Medical Emergency:** *"A person reports severe chest pain and difficulty breathing at a public transit station. Immediate professional emergency assistance is required."* (`Downtown Transit Station`)
3. **Unverified Civic Hazard:** *"Residents report a downed utility line and debris blocking a major public road. The exact location and safety status remain unverified."* (`Oak Street`)

---

## 5. Technology Stack

- **Framework:** Next.js `16.5.0` (App Router, `--webpack` build), React `19.3.1`
- **Language:** TypeScript (`strict: true`)
- **Styling:** Tailwind CSS `4.3.5`
- **Validation:** Zod `4.6.7`
- **AI SDK:** `@google/genai` `^3.7.0` (default model: `gemini-3.5-flash-lite`)
- **Testing:** Vitest `5.1.2`, React Testing Library `16.3.3`, Playwright `1.65.2`, `axe-core` `4.14.1`, StrykerJS `10.1.1`

---

## 6. Installation & Local Development

### Prerequisites
- Node.js `22+` and `npm`

### Setup
```powershell
npm.cmd install
```

Create `.env.local` in the project root (never commit `.env.local`):
```dotenv
GEMINI_API_KEY=YOUR_ACTUAL_API_KEY
GEMINI_MODEL=gemini-3.5-flash-lite
ALLOWED_ORIGINS=http://localhost:3000
SBAE_USER_AGENT=SocietalBenefitActionEngine/1.0 (contact: sbae-admin@example.invalid)
```

### Run Locally
```powershell
npm.cmd run dev
```
Open `http://localhost:3000`.

### Production Build
```powershell
npm.cmd run build
npm.cmd run start
```

---

## 7. Testing & Verification Commands

| Command | Purpose |
| :--- | :--- |
| `npx.cmd tsc --noEmit` | Strict TypeScript typechecking |
| `npm.cmd run lint` | ESLint (`eslint .`) |
| `npm.cmd test` | Vitest unit, contract, integration, and `axe-core` component tests (`19` files, `153` tests, mocked) |
| `npx.cmd playwright test` | Playwright E2E suite (`tests/e2e/home.spec.ts`, `6` tests, mocked `/api/analyze`) |
| `npm.cmd run build` | Next.js production build (`next build --webpack`) |

---

## 8. API Documentation

### `POST /api/analyze`
Accepts `application/json` (text/transcript/locationHint) or `multipart/form-data` (with up to 5 supported file attachments, max 6 MB each, 10 MB total).
- **Success (`200`):** Returns an `EvaluatedActionPlan` JSON object validated against `EvaluatedActionPlanSchema`.
- **Errors:**
  - `400`: Invalid JSON or schema validation failure
  - `403`: Disallowed `Origin`
  - `413`: Request body exceeds 10 MB
  - `415`: Unsupported `Content-Type` or failed magic-byte file signature check
  - `429`: Rate limit exceeded
  - `500` / `502`: Server configuration error or upstream provider failure (returns emergency degraded-mode `200` plan if deterministic emergency red flags were triggered)

---

## 9. Security & Privacy Architecture

- **Server-Only Secrets:** `GEMINI_API_KEY` is read strictly on the server (`src/infrastructure/gemini/gemini-adapter.ts`) and never exposed to `NEXT_PUBLIC_` variables or client bundles.
- **Prompt Injection Defense:** User text/transcripts are wrapped and escaped in `request-builder.ts` with explicit `UNTRUSTED DATA` system instructions.
- **Upload & Request Hardening:** Streaming 10 MB body limit, per-file 6 MB limit, and magic-byte signature validation (`file-signature.ts`).
- **SSRF Allowlist:** `HttpVerificationClient` restricts external verification requests to allowlisted HTTPS hosts (`api.weather.gov`, `earthquake.usgs.gov`, `www.gdacs.org`, `api.open-meteo.com`) with redirects disabled.
- **Redacting Logger:** Strips API keys, tokens, emails, and phone numbers from structured logs.

---

## 10. Accessibility

- Semantic `<main>` landmark, `<label>` associations, `aria-live="polite"` status announcements, `role="alert"` emergency escalation banner, visible focus outlines, and `prefers-reduced-motion` support.
- Automated `axe-core` component check (`analysis-results.test.tsx`, `0` violations) and Playwright keyboard `Tab` / `390x844` mobile overflow checks pass.

---

## 11. Deployment (Vercel) & CI/CD

- **CI/CD:** `.github/workflows/ci.yml` runs `npm ci`, `npx tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build` on `push` and `pull_request` to `main`.
- **Vercel Environment Variables:**
  - `GEMINI_API_KEY` (server-only)
  - `GEMINI_MODEL=gemini-3.5-flash-lite`
  - `ALLOWED_ORIGINS=https://<your-vercel-domain>.vercel.app`
  - `SBAE_USER_AGENT` (optional, recommended for `api.weather.gov`)

---

## 12. Known Limitations

- **Process-Local Rate Limiting:** `InMemoryRateLimiter` is process-local and does not coordinate limits across multiple serverless instances.
- **Attachment Scanning:** Magic-byte validation verifies file headers only; it does not perform antivirus/malware scanning.
- **External Verification Scope:** Traffic/road conditions, civic/utility issues, and medical facts are marked `NOT_CHECKED`; regional NDMA SACHET integration is deferred.
- **Browser Voice Input:** Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) is browser-dependent; unsupported browsers fall back to manual transcript entry or audio file upload.
- **Accessibility Testing:** Full-page Playwright `axe-core` and manual NVDA/VoiceOver screen-reader testing have not been performed.
