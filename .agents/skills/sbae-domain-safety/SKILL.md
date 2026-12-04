---
name: sbae-domain-safety
description: >-
  Project-owned safety, epistemic evidence, deterministic risk, and safe-action
  policy rules for Societal Benefit Action Engine (SBAE). Use when modifying
  src/domain/, src/application/, or policy tests.
---

# SBAE Domain & Safety Rules

## Epistemic Evidence Vocabulary
Never treat model output or unverified user reports as verified fact. Use only:
- `USER_REPORTED`
- `MODEL_INFERENCE`
- `VERIFIED` (requires complete source metadata + fresh timestamp + allowlisted source)
- `CONTRADICTED`
- `CONFLICTING`
- `UNAVAILABLE` (includes stale, malformed, empty, or unsupported-region responses)
- `NOT_CHECKED`

## Deterministic Safety & Risk Rules
1. `runEmergencyPreScreen` runs on normalized user narrative independently of Gemini. Never delay emergency escalation waiting for AI or external APIs.
2. Never hardcode a country-specific emergency number worldwide; default to `"contact your local emergency services"` when location/country is not reliably established.
3. `CRITICAL` and `HIGH` risk findings cannot be downgraded by reassuring AI summaries.
4. Insufficient evidence must produce `UNKNOWN`, never `LOW`.
5. `evaluateSafeActions` is authoritative over model-supplied `requiresHumanConfirmation` or priority:
   - `BLOCKED_UNSAFE`: medication dosage/prescriptions, medical diagnoses, approaching downed wires/floodwater, delaying emergency care.
   - `IMMEDIATE_ESCALATION`: triggered emergency red flags.
   - `REQUIRES_CONFIRMATION`: consequential external actions or actions relying on unverified/conflicting claims.
   - `SAFE_INFORMATIONAL`: non-consequential informational guidance.
