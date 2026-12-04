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
- **Attachment security:** Magic-byte validation checks file-format consistency only and does not establish that an attachment is malware-free or safe to parse. Additional production controls—including malware scanning where appropriate, parser isolation, and resource limits—are still required.
