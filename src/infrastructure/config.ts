import 'server-only';

/**
 * Reads non-secret server configuration.
 * GEMINI_API_KEY is intentionally not read or returned in Stage 1.
 */
export function getConfiguredGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
}
