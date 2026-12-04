# SBAE Security & Input Validation Controls (Stage 4)

## 1. `POST /api/analyze` Pipeline Order
1. **Origin validation (`src/infrastructure/security/origin-policy.ts`):** Validates `Origin` against `ALLOWED_ORIGINS` (plus `http://localhost:3000` and `http://127.0.0.1:3000` when `NODE_ENV !== 'production'`). Rejects disallowed, malformed, or `"null"` origins with HTTP `403`. Never trusts `Host`, `Referer`, or `X-Forwarded-Host` as proof of origin. Missing `Origin` headers (non-browser calls) are permitted by default unless `requireOriginHeader: true` is passed.
2. **Rate limiting (`src/infrastructure/security/rate-limiter.ts`):** Bounded process-local `InMemoryRateLimiter` (default: 20 requests / 60s, max 1000 tracked keys with expiration & oldest-key eviction). Returns HTTP `429` with `Retry-After`. Only reads `x-vercel-forwarded-for` when `VERCEL === '1'`; otherwise falls back to a shared bucket so arbitrary `x-forwarded-for` headers cannot bypass limits. **Limitation:** Process-local only; not distributed across serverless instances.
3. **Content-Type check:** Accepts `application/json` or `multipart/form-data` only; returns HTTP `415` otherwise.
4. **Bounded streaming body read (`src/shared/validation/body-reader.ts`):** Rejects oversized `Content-Length` before reading and enforces `10 MB` streaming byte limit (`REQUEST_LIMITS.maxBodyBytes`), returning HTTP `413` even if `Content-Length` is missing or spoofed.
5. **Magic-byte file signature validation (`src/shared/validation/file-signature.ts`):**
   - **Images:** `image/jpeg` (`FF D8 FF`), `image/png` (`89 50 4E 47 0D 0A 1A 0A`), `image/webp` (`RIFF....WEBP`)
   - **Documents:** `application/pdf` (`%PDF-`)
   - **Audio:** `audio/wav` (`RIFF....WAVE`), `audio/mp3`/`audio/mpeg` (`ID3` or MPEG sync), `audio/ogg` (`OggS`), `audio/webm` (`1A 45 DF A3`)
   - Verifies declared MIME and file extension match the detected signature. **Limitation:** Magic-byte validation confirms header structure only; it does not prove a file is harmless.
6. **Limits (`src/shared/validation/limits.ts`):** Max `5` attachments, `6 MB` per attachment, `20,000` chars text/transcript, `255` char filename, `200` char location hint, `16` multipart fields.
7. **Privacy & Secrets:** `GEMINI_API_KEY` is server-only; logs emit only `requestId`, outcome, error code, and measured `durationMs`. No uploads or narratives are persisted.

## 2. Known Security & Deployment Limitations
- **Distributed rate limiting:** `InMemoryRateLimiter` is process-local and does not coordinate limits across multiple serverless instances. It is insufficient as the sole rate limiter for multi-instance production deployments; a shared/distributed rate-limiting solution is required for that deployment model.
- **Process-local verification caches:** `CompositeClaimVerifier.dedupeMap` and `NwsAlertsVerifier`'s 30-second cooldown cache are process-local and do not coordinate across serverless instances.
- **Attachment security:** Magic-byte validation checks file-format consistency only and does not establish that an attachment is malware-free or safe to parse. Additional production controls—including malware scanning where appropriate, parser isolation, and resource limits—are still required.

## 3. External Verification Security & Evidence Boundaries (Stage 6B)
- **Strict URL & SSRF Controls (`src/infrastructure/verifiers/http-client.ts`):** HTTPS only, exact hostname allowlist (`api.weather.gov`, `earthquake.usgs.gov`, `www.gdacs.org`, `api.open-meteo.com`, `geocoding-api.open-meteo.com`), port `443`/default only, no embedded credentials, and `redirect: 'error'` so redirects cannot bypass the allowlist. Never fetches URLs from Gemini output, `sourceHint`, or user input.
- **Timeouts, Size & Retry Budgets:** `4,000 ms` per-request `AbortController` timeout, `8,000 ms` overall verification budget, `512 KB` streaming response byte cap (reader cancelled immediately if exceeded), Zod `.safeParse()` validation on all external JSON, and `Retry-After` respected only within remaining budget.
- **Provider Scope & Honesty:**
  - **NWS (`api.weather.gov`):** US states/territories only; requires `status === 'Actual'`, `effective <= now`, and explicit unexpired `expires`. Empty results return `UNAVAILABLE` (`empty`), never `CONTRADICTED`.
  - **USGS (`earthquake.usgs.gov`):** Global seismic occurrence only (recent & historical when explicit ISO date/time is given); does not verify building damage or casualties.
  - **GDACS (`www.gdacs.org`):** Global macro-disasters (`EQ`, `TC`, `FL`, `VO`, `WF`, `DR`) using returned event validity (`iscurrent`, `todate`); does not verify street-level local impact.
  - **Open-Meteo:** Supporting model-derived weather context only; **never** returns `VERIFIED` for emergencies or flooding.
  - **Unsupported Categories:** `traffic_condition`, `civic_infrastructure`, `medical_fact`, and non-US local alerts remain `NOT_CHECKED` or `UNAVAILABLE` (`unsupported_region`).
- **Server-Only & Privacy:** All verifier modules declare `import 'server-only';` and never forward raw medical notes or PII. External text is treated as untrusted data.
