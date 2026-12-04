import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { ActionPlanService } from '@/application/action-plan-service';
import { validateRequestOrigin } from '@/infrastructure/security/origin-policy';
import {
  resolveRateLimitKey,
  type RateLimiterPort,
} from '@/infrastructure/security/rate-limiter';
import { GeminiAdapterError } from '@/shared/errors/gemini-errors';
import { createSafeLogger, type SafeLogger } from '@/shared/logging/safe-logger';
import {
  AnalysisRequestSchema,
  type AnalysisRequest,
  type AttachmentInput,
} from '@/shared/schemas/analysis';
import {
  BodyLimitError,
  readBoundedRequestBytes,
} from '@/shared/validation/body-reader';
import {
  bytesToAttachmentInput,
  validateAttachmentBytes,
} from '@/shared/validation/file-signature';
import { REQUEST_LIMITS } from '@/shared/validation/limits';

const JsonAttachmentSchema = z
  .object({
    filename: z.string().min(1).max(REQUEST_LIMITS.maxFilenameLength),
    mimeType: z.string().min(1).max(100),
    base64Data: z
      .string()
      .min(1)
      .regex(/^[A-Za-z0-9+/=]+$/, 'Attachment must be valid base64'),
  })
  .strict();

const HttpJsonAnalyzeBodySchema = z
  .object({
    text: z.string().max(REQUEST_LIMITS.maxTextLength).optional(),
    voiceTranscript: z
      .string()
      .max(REQUEST_LIMITS.maxTranscriptLength)
      .optional(),
    userLocationHint: z
      .string()
      .max(REQUEST_LIMITS.maxLocationHintLength)
      .optional(),
    attachments: z
      .array(JsonAttachmentSchema)
      .max(REQUEST_LIMITS.maxAttachments)
      .optional(),
  })
  .strict();

const ALLOWED_MULTIPART_FIELDS = new Set([
  'text',
  'voiceTranscript',
  'userLocationHint',
  'attachments',
]);

export interface AnalyzeRouteDependencies {
  actionPlanService: Pick<ActionPlanService, 'analyzeAndPlan'>;
  rateLimiter: RateLimiterPort;
  allowedOrigins?: Set<string>;
  requireOriginHeader?: boolean;
  logger?: SafeLogger;
  isVercelRuntime?: boolean;
}

function errorJson(
  status: number,
  code: string,
  message: string,
  requestId: string,
  headers?: Record<string, string>,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        requestId,
      },
    },
    { status, headers },
  );
}

function mapGeminiAdapterErrorStatus(error: GeminiAdapterError): {
  status: number;
  code: string;
  message: string;
} {
  switch (error.category) {
    case 'INVALID_INPUT_ERROR':
      return {
        status: 400,
        code: 'INVALID_INPUT',
        message: 'Analysis request failed input validation.',
      };
    case 'QUOTA_EXCEEDED_ERROR':
      return {
        status: 429,
        code: 'PROVIDER_QUOTA_EXCEEDED',
        message: 'Analysis provider rate limit exceeded. Please retry later.',
      };
    case 'TIMEOUT_ERROR':
      return {
        status: 504,
        code: 'PROVIDER_TIMEOUT',
        message: 'Analysis provider timed out before completing extraction.',
      };
    case 'CONFIG_ERROR':
    case 'AUTHENTICATION_ERROR':
      return {
        status: 500,
        code: 'SERVICE_CONFIGURATION_ERROR',
        message: 'Server analysis provider is not properly configured.',
      };
    case 'PROVIDER_ERROR':
    case 'VALIDATION_ERROR':
      return {
        status: 502,
        code: 'PROVIDER_FAILURE',
        message: 'Analysis provider returned an invalid or unavailable response.',
      };
  }
}

async function parseJsonAnalyzeRequest(
  bytes: Uint8Array,
  requestId: string,
): Promise<{ ok: true; value: AnalysisRequest } | { ok: false; response: NextResponse }> {
  let rawJson: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    rawJson = JSON.parse(text);
  } catch {
    return {
      ok: false,
      response: errorJson(
        400,
        'INVALID_JSON',
        'Request body must be valid UTF-8 JSON.',
        requestId,
      ),
    };
  }

  const parsedBody = HttpJsonAnalyzeBodySchema.safeParse(rawJson);
  if (!parsedBody.success) {
    return {
      ok: false,
      response: errorJson(
        400,
        'INVALID_REQUEST_BODY',
        'Request body failed validation.',
        requestId,
      ),
    };
  }

  const body = parsedBody.data;
  const validatedAttachments: AttachmentInput[] = [];

  for (let i = 0; i < (body.attachments?.length ?? 0); i++) {
    const rawAtt = body.attachments![i]!;
    const decoded = Buffer.from(rawAtt.base64Data, 'base64');
    const sigCheck = validateAttachmentBytes({
      filename: rawAtt.filename,
      declaredMime: rawAtt.mimeType,
      bytes: decoded,
    });
    if (!sigCheck.valid || !sigCheck.detectedMime) {
      return {
        ok: false,
        response: errorJson(
          sigCheck.statusCode,
          sigCheck.errorCode,
          sigCheck.message,
          requestId,
        ),
      };
    }
    validatedAttachments.push(
      bytesToAttachmentInput({
        id: `att-${i + 1}`,
        filename: rawAtt.filename,
        mimeType: sigCheck.detectedMime,
        bytes: decoded,
      }),
    );
  }

  const candidate: unknown = {
    requestId,
    text: body.text,
    voiceTranscript: body.voiceTranscript,
    userLocationHint: body.userLocationHint,
    attachments: validatedAttachments,
  };

  const finalCheck = AnalysisRequestSchema.safeParse(candidate);
  if (!finalCheck.success) {
    return {
      ok: false,
      response: errorJson(
        400,
        'INVALID_INPUT',
        'At least one valid input (text, voiceTranscript, or attachment) is required.',
        requestId,
      ),
    };
  }

  return { ok: true, value: finalCheck.data };
}

async function parseMultipartAnalyzeRequest(
  bytes: Uint8Array,
  contentType: string,
  requestId: string,
): Promise<{ ok: true; value: AnalysisRequest } | { ok: false; response: NextResponse }> {
  let formData: FormData;
  try {
    formData = await new Response(Buffer.from(bytes), {
      headers: { 'content-type': contentType },
    }).formData();
  } catch {
    return {
      ok: false,
      response: errorJson(
        400,
        'MALFORMED_MULTIPART',
        'Malformed multipart/form-data request body.',
        requestId,
      ),
    };
  }

  const entries = Array.from(formData.entries());
  if (entries.length > REQUEST_LIMITS.maxMultipartFields) {
    return {
      ok: false,
      response: errorJson(
        400,
        'TOO_MANY_FIELDS',
        'Multipart request exceeds maximum number of fields.',
        requestId,
      ),
    };
  }

  let text: string | undefined;
  let voiceTranscript: string | undefined;
  let userLocationHint: string | undefined;
  const files: File[] = [];

  for (const [fieldName, value] of entries) {
    if (!ALLOWED_MULTIPART_FIELDS.has(fieldName)) {
      return {
        ok: false,
        response: errorJson(
          400,
          'UNEXPECTED_FIELD',
          `Unexpected multipart field: ${fieldName}.`,
          requestId,
        ),
      };
    }

    if (fieldName === 'attachments') {
      if (typeof value === 'string') {
        return {
          ok: false,
          response: errorJson(
            400,
            'INVALID_ATTACHMENT_FIELD',
            'The attachments field must contain file uploads.',
            requestId,
          ),
        };
      }
      files.push(value);
      continue;
    }

    if (typeof value !== 'string') {
      return {
        ok: false,
        response: errorJson(
          400,
          'INVALID_FIELD_TYPE',
          `Field ${fieldName} must be a text value.`,
          requestId,
        ),
      };
    }

    if (fieldName === 'text') text = value;
    if (fieldName === 'voiceTranscript') voiceTranscript = value;
    if (fieldName === 'userLocationHint') userLocationHint = value;
  }

  if (files.length > REQUEST_LIMITS.maxAttachments) {
    return {
      ok: false,
      response: errorJson(
        400,
        'TOO_MANY_ATTACHMENTS',
        `Maximum of ${REQUEST_LIMITS.maxAttachments} attachments allowed.`,
        requestId,
      ),
    };
  }

  const validatedAttachments: AttachmentInput[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    const sigCheck = validateAttachmentBytes({
      filename: file.name || `upload-${i + 1}`,
      declaredMime: file.type,
      bytes: fileBytes,
    });
    if (!sigCheck.valid || !sigCheck.detectedMime) {
      return {
        ok: false,
        response: errorJson(
          sigCheck.statusCode,
          sigCheck.errorCode,
          sigCheck.message,
          requestId,
        ),
      };
    }
    validatedAttachments.push(
      bytesToAttachmentInput({
        id: `att-${i + 1}`,
        filename: file.name || `upload-${i + 1}`,
        mimeType: sigCheck.detectedMime,
        bytes: fileBytes,
      }),
    );
  }

  const finalCheck = AnalysisRequestSchema.safeParse({
    requestId,
    text,
    voiceTranscript,
    userLocationHint,
    attachments: validatedAttachments,
  });
  if (!finalCheck.success) {
    return {
      ok: false,
      response: errorJson(
        400,
        'INVALID_INPUT',
        'Request failed input validation.',
        requestId,
      ),
    };
  }

  return { ok: true, value: finalCheck.data };
}

export function createAnalyzePostHandler(deps: AnalyzeRouteDependencies) {
  const logger = deps.logger ?? createSafeLogger();

  return async function handlePost(request: Request): Promise<NextResponse> {
    const startMs = Date.now();
    const requestId = crypto.randomUUID();

    // 1. Origin validation
    const originCheck = validateRequestOrigin(request, {
      allowedOrigins: deps.allowedOrigins,
      requireOriginHeader: deps.requireOriginHeader,
    });
    if (!originCheck.allowed) {
      logger.warn('api.analyze.rejected_origin', {
        requestId,
        code: 'ORIGIN_NOT_ALLOWED',
        durationMs: Date.now() - startMs,
      });
      return errorJson(403, 'ORIGIN_NOT_ALLOWED', originCheck.reason, requestId);
    }

    // 2. Rate limiting (before expensive body parsing or Gemini calls)
    const rateKey = resolveRateLimitKey(request, deps.isVercelRuntime);
    const rateDecision = deps.rateLimiter.check(rateKey);
    if (!rateDecision.allowed) {
      logger.warn('api.analyze.rate_limited', {
        requestId,
        code: 'RATE_LIMIT_EXCEEDED',
        durationMs: Date.now() - startMs,
      });
      return errorJson(
        429,
        'RATE_LIMIT_EXCEEDED',
        'Rate limit exceeded. Please retry later.',
        requestId,
        { 'Retry-After': String(rateDecision.retryAfterSeconds) },
      );
    }

    // 3. Content-Type check
    const rawContentType = request.headers.get('content-type') ?? '';
    const lowerContentType = rawContentType.toLowerCase();
    const isJson = lowerContentType.startsWith('application/json');
    const isMultipart = lowerContentType.startsWith('multipart/form-data');

    if (!isJson && !isMultipart) {
      logger.warn('api.analyze.unsupported_content_type', {
        requestId,
        code: 'UNSUPPORTED_CONTENT_TYPE',
        durationMs: Date.now() - startMs,
      });
      return errorJson(
        415,
        'UNSUPPORTED_CONTENT_TYPE',
        'Content-Type must be application/json or multipart/form-data.',
        requestId,
      );
    }

    // 4. Bounded streaming body read
    let boundedBytes: Uint8Array;
    try {
      boundedBytes = await readBoundedRequestBytes(
        request,
        REQUEST_LIMITS.maxBodyBytes,
      );
    } catch (err) {
      if (err instanceof BodyLimitError) {
        logger.warn('api.analyze.payload_too_large', {
          requestId,
          code: err.errorCode,
          durationMs: Date.now() - startMs,
        });
        return errorJson(413, err.errorCode, err.message, requestId);
      }
      logger.error('api.analyze.body_read_error', {
        requestId,
        code: 'BODY_READ_ERROR',
        durationMs: Date.now() - startMs,
      });
      return errorJson(400, 'BODY_READ_ERROR', 'Unable to read request body.', requestId);
    }

    // 5-7. Parse and validate metadata + file signatures
    const parsed = isJson
      ? await parseJsonAnalyzeRequest(boundedBytes, requestId)
      : await parseMultipartAnalyzeRequest(
          boundedBytes,
          rawContentType,
          requestId,
        );

    if (!parsed.ok) {
      logger.warn('api.analyze.validation_failed', {
        requestId,
        durationMs: Date.now() - startMs,
      });
      return parsed.response;
    }

    // 8-10. Invoke ActionPlanService and return EvaluatedActionPlan
    try {
      const plan = await deps.actionPlanService.analyzeAndPlan(parsed.value);
      logger.info('api.analyze.success', {
        requestId,
        riskLevel: plan.riskAssessment.level,
        emergencyTriggered: plan.emergencyScreen.triggered,
        durationMs: Date.now() - startMs,
      });
      return NextResponse.json(plan, { status: 200 });
    } catch (err) {
      if (err instanceof GeminiAdapterError) {
        const mapped = mapGeminiAdapterErrorStatus(err);
        logger.error('api.analyze.provider_error', {
          requestId,
          code: mapped.code,
          category: err.category,
          durationMs: Date.now() - startMs,
        });
        return errorJson(mapped.status, mapped.code, mapped.message, requestId);
      }

      logger.error('api.analyze.internal_error', {
        requestId,
        code: 'INTERNAL_ERROR',
        durationMs: Date.now() - startMs,
      });
      return errorJson(
        500,
        'INTERNAL_ERROR',
        'An unexpected server error occurred.',
        requestId,
      );
    }
  };
}
