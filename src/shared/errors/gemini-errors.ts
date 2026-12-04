export type GeminiErrorCategory =
  | 'CONFIG_ERROR'
  | 'AUTHENTICATION_ERROR'
  | 'INVALID_INPUT_ERROR'
  | 'QUOTA_EXCEEDED_ERROR'
  | 'TIMEOUT_ERROR'
  | 'PROVIDER_ERROR'
  | 'VALIDATION_ERROR';

export interface GeminiAdapterErrorOptions {
  category: GeminiErrorCategory;
  message: string;
  retryable: boolean;
  statusCode?: number;
  retryAfterMs?: number;
  issues?: string[];
  cause?: unknown;
}

/**
 * Structured, safe error for Gemini adapter operations.
 * Never embeds raw API keys, raw user text, or sensitive attachments.
 */
export class GeminiAdapterError extends Error {
  readonly category: GeminiErrorCategory;
  readonly retryable: boolean;
  readonly statusCode?: number;
  readonly retryAfterMs?: number;
  readonly issues?: string[];

  constructor(options: GeminiAdapterErrorOptions) {
    super(options.message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'GeminiAdapterError';
    this.category = options.category;
    this.retryable = options.retryable;
    this.statusCode = options.statusCode;
    this.retryAfterMs = options.retryAfterMs;
    this.issues = options.issues;
  }
}
