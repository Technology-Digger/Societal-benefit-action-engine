import 'server-only';
import {
  ApiError,
  GoogleGenAI,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';
import type {
  ExtractionPort,
  ExtractionResult,
} from '@/application/extraction-port';
import { getConfiguredGeminiModel } from '@/infrastructure/config';
import { buildGeminiExtractionRequest } from '@/infrastructure/gemini/request-builder';
import { GeminiAdapterError } from '@/shared/errors/gemini-errors';
import {
  createSafeLogger,
  redactSensitiveText,
  type SafeLogger,
} from '@/shared/logging/safe-logger';
import { GeminiExtractionResponseSchema } from '@/shared/schemas/analysis';

export interface GeminiClientLike {
  models: {
    generateContent(
      params: GenerateContentParameters,
    ): Promise<GenerateContentResponse>;
  };
}

export interface GeminiAdapterOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  clientFactory?: (apiKey: string) => GeminiClientLike;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  logger?: SafeLogger;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 250;
const DEFAULT_MAX_DELAY_MS = 5_000;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function parseRetryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }

  const record = error as Record<string, unknown>;
  const headers = record.headers as
    | { get?: (name: string) => string | null }
    | Record<string, string | undefined>
    | undefined;

  let rawHeader: string | null | undefined;
  if (headers && typeof (headers as { get?: unknown }).get === 'function') {
    rawHeader = (headers as { get: (name: string) => string | null }).get(
      'retry-after',
    );
  } else if (headers && typeof headers === 'object') {
    const plain = headers as Record<string, string | undefined>;
    rawHeader = plain['retry-after'] ?? plain['Retry-After'];
  }

  if (typeof record.retryAfterMs === 'number' && Number.isFinite(record.retryAfterMs)) {
    return Math.max(0, record.retryAfterMs);
  }

  if (!rawHeader) {
    return undefined;
  }

  const seconds = Number(rawHeader);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const targetDateMs = Date.parse(rawHeader);
  if (!Number.isNaN(targetDateMs)) {
    return Math.max(0, targetDateMs - Date.now());
  }

  return undefined;
}

function extractStatusCode(error: unknown): number | undefined {
  if (error instanceof ApiError) {
    return error.status;
  }
  if (error && typeof error === 'object') {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number') {
      return status;
    }
    const statusCode = (error as { statusCode?: unknown }).statusCode;
    if (typeof statusCode === 'number') {
      return statusCode;
    }
  }
  return undefined;
}

export function normalizeProviderError(error: unknown): GeminiAdapterError {
  if (error instanceof GeminiAdapterError) {
    return error;
  }

  if (
    error instanceof Error &&
    (error.name === 'AbortError' || /timed?\s*out/i.test(error.message))
  ) {
    return new GeminiAdapterError({
      category: 'TIMEOUT_ERROR',
      message: 'Gemini request timed out.',
      retryable: true,
      cause: error,
    });
  }

  const statusCode = extractStatusCode(error);
  const retryAfterMs = parseRetryAfterMs(error);

  if (statusCode === 401 || statusCode === 403) {
    return new GeminiAdapterError({
      category: 'AUTHENTICATION_ERROR',
      message: 'Gemini authentication or authorization failed.',
      retryable: false,
      statusCode,
      cause: error,
    });
  }

  if (statusCode === 400 || statusCode === 404 || statusCode === 422) {
    return new GeminiAdapterError({
      category: 'INVALID_INPUT_ERROR',
      message: `Gemini rejected the request (${statusCode}).`,
      retryable: false,
      statusCode,
      cause: error,
    });
  }

  if (statusCode === 429) {
    return new GeminiAdapterError({
      category: 'QUOTA_EXCEEDED_ERROR',
      message: 'Gemini rate limit or quota exceeded (429).',
      retryable: true,
      statusCode,
      retryAfterMs,
      cause: error,
    });
  }

  if (statusCode !== undefined && statusCode >= 500) {
    return new GeminiAdapterError({
      category: 'PROVIDER_ERROR',
      message: `Gemini provider error (${statusCode}).`,
      retryable: true,
      statusCode,
      retryAfterMs,
      cause: error,
    });
  }

  const safeDetail =
    error instanceof Error ? redactSensitiveText(error.message) : 'Unknown provider error';

  return new GeminiAdapterError({
    category: 'PROVIDER_ERROR',
    message: `Gemini provider request failed: ${safeDetail}`,
    retryable: true,
    statusCode,
    retryAfterMs,
    cause: error,
  });
}

export function parseAndValidateExtractionOutput(rawText: string | undefined) {
  if (!rawText || rawText.trim().length === 0) {
    throw new GeminiAdapterError({
      category: 'VALIDATION_ERROR',
      message: 'Gemini returned an empty response.',
      retryable: false,
    });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new GeminiAdapterError({
      category: 'VALIDATION_ERROR',
      message: 'Gemini returned malformed JSON.',
      retryable: false,
    });
  }

  const validated = GeminiExtractionResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new GeminiAdapterError({
      category: 'VALIDATION_ERROR',
      message: 'Gemini JSON response failed strict schema validation.',
      retryable: false,
      issues: validated.error.issues.map(
        (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
      ),
    });
  }

  return validated.data;
}

export class GeminiExtractionAdapter implements ExtractionPort {
  private readonly apiKey: string | undefined;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly clientFactory: (apiKey: string) => GeminiClientLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly logger: SafeLogger;

  constructor(options: GeminiAdapterOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
    this.model = options.model ?? getConfiguredGeminiModel();
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
    this.clientFactory =
      options.clientFactory ?? ((key) => new GoogleGenAI({ apiKey: key }));
    this.sleep = options.sleep ?? defaultSleep;
    this.random = options.random ?? Math.random;
    this.logger = options.logger ?? createSafeLogger();
  }

  private computeRetryDelayMs(attempt: number, error: GeminiAdapterError): number {
    if (error.retryAfterMs !== undefined) {
      return Math.min(this.maxDelayMs, Math.max(0, error.retryAfterMs));
    }
    const exp = this.baseDelayMs * Math.pow(2, attempt);
    const jitterFactor = 0.5 + this.random() * 0.5;
    return Math.min(this.maxDelayMs, Math.round(exp * jitterFactor));
  }

  private async invokeWithTimeout(
    client: GeminiClientLike,
    params: GenerateContentParameters,
  ): Promise<GenerateContentResponse> {
    const controller = new AbortController();
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        controller.abort();
        reject(
          new GeminiAdapterError({
            category: 'TIMEOUT_ERROR',
            message: `Gemini request timed out after ${this.timeoutMs}ms.`,
            retryable: true,
          }),
        );
      }, this.timeoutMs);
    });

    const callPromise = client.models.generateContent({
      ...params,
      config: {
        ...params.config,
        abortSignal: controller.signal,
      },
    });

    try {
      return await Promise.race([callPromise, timeoutPromise]);
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  async extractStructuredSignals(rawRequest: unknown): Promise<ExtractionResult> {
    const built = buildGeminiExtractionRequest(rawRequest);

    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new GeminiAdapterError({
        category: 'CONFIG_ERROR',
        message: 'GEMINI_API_KEY is not configured on the server.',
        retryable: false,
      });
    }

    const client = this.clientFactory(this.apiKey);
    const params: GenerateContentParameters = {
      model: this.model,
      ...built.params,
    };

    let lastError: GeminiAdapterError | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        this.logger.info('gemini.extraction.attempt', {
          requestId: built.metadata.requestId,
          model: this.model,
          attempt: attempt + 1,
          attachmentCount: built.metadata.attachmentCount,
        });

        const response = await this.invokeWithTimeout(client, params);
        const extraction = parseAndValidateExtractionOutput(response.text);

        this.logger.info('gemini.extraction.success', {
          requestId: built.metadata.requestId,
          model: this.model,
          attempt: attempt + 1,
          claimCount: extraction.claimsToVerify.length,
        });

        return {
          metadata: built.metadata,
          extraction,
          model: this.model,
        };
      } catch (err) {
        const normalized = normalizeProviderError(err);
        lastError = normalized;

        this.logger.warn('gemini.extraction.error', {
          requestId: built.metadata.requestId,
          category: normalized.category,
          statusCode: normalized.statusCode,
          retryable: normalized.retryable,
          attempt: attempt + 1,
          ...(normalized.issues && normalized.issues.length > 0
            ? {
                validationIssuePaths: normalized.issues.map(
                  (issue) => issue.split(':')[0] || 'root',
                ),
              }
            : {}),
        });

        if (!normalized.retryable || attempt >= this.maxRetries) {
          throw normalized;
        }

        const delayMs = this.computeRetryDelayMs(attempt, normalized);
        await this.sleep(delayMs);
      }
    }

    throw (
      lastError ??
      new GeminiAdapterError({
        category: 'PROVIDER_ERROR',
        message: 'Gemini extraction failed after bounded retries.',
        retryable: false,
      })
    );
  }
}
