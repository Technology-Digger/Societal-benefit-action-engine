import {
  parseEvaluatedActionPlan,
  type EvaluatedActionPlan,
} from '@/shared/schemas/evaluated-action-plan';

export interface AnalyzeSubmissionInput {
  text?: string;
  voiceTranscript?: string;
  userLocationHint?: string;
  files: readonly File[];
}

export interface AnalyzeApiError {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
  retryAfterSeconds?: number;
}

export type AnalyzeApiResult =
  | { ok: true; plan: EvaluatedActionPlan }
  | { ok: false; error: AnalyzeApiError; aborted?: boolean };

function mapHttpErrorMessage(
  status: number,
  serverMessage: string | undefined,
  retryAfterSeconds?: number,
): AnalyzeApiError {
  switch (status) {
    case 400:
      return {
        status,
        code: 'INVALID_INPUT',
        message:
          serverMessage ??
          'The submission could not be validated. Please check your text and attachments.',
        retryable: false,
      };
    case 403:
      return {
        status,
        code: 'ORIGIN_NOT_ALLOWED',
        message:
          'This browser origin is not authorized to submit requests to the analysis endpoint.',
        retryable: false,
      };
    case 413:
      return {
        status,
        code: 'PAYLOAD_TOO_LARGE',
        message:
          'The total request exceeds the 10 MB server limit. Please shorten text or remove large attachments.',
        retryable: false,
      };
    case 415:
      return {
        status,
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message:
          serverMessage ??
          'One or more attachments do not match a supported format or file signature (JPEG, PNG, WEBP, PDF, WAV, MP3, OGG, WEBM).',
        retryable: false,
      };
    case 429: {
      const waitNote =
        retryAfterSeconds !== undefined
          ? ` Please wait about ${retryAfterSeconds} seconds before retrying.`
          : ' Please wait briefly before retrying.';
      return {
        status,
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Too many requests were received.${waitNote}`,
        retryable: true,
        retryAfterSeconds,
      };
    }
    default:
      return {
        status,
        code: 'SERVER_ERROR',
        message:
          'The analysis service encountered a temporary error. You can try submitting again.',
        retryable: true,
      };
  }
}

export function buildAnalyzeFetchInit(
  input: AnalyzeSubmissionInput,
  signal?: AbortSignal,
): RequestInit {
  const trimmedText = input.text?.trim() || undefined;
  const trimmedTranscript = input.voiceTranscript?.trim() || undefined;
  const trimmedLocation = input.userLocationHint?.trim() || undefined;

  if (input.files.length > 0) {
    const formData = new FormData();
    if (trimmedText) formData.set('text', trimmedText);
    if (trimmedTranscript) formData.set('voiceTranscript', trimmedTranscript);
    if (trimmedLocation) formData.set('userLocationHint', trimmedLocation);
    for (const file of input.files) {
      formData.append('attachments', file, file.name);
    }
    // Do NOT set Content-Type manually; browser sets multipart boundary.
    return {
      method: 'POST',
      body: formData,
      signal,
    };
  }

  const payload: Record<string, string> = {};
  if (trimmedText) payload.text = trimmedText;
  if (trimmedTranscript) payload.voiceTranscript = trimmedTranscript;
  if (trimmedLocation) payload.userLocationHint = trimmedLocation;

  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  };
}

export async function submitAnalysisRequest(
  input: AnalyzeSubmissionInput,
  options: {
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<AnalyzeApiResult> {
  const fetchFn = options.fetchImpl ?? fetch;
  const init = buildAnalyzeFetchInit(input, options.signal);

  let response: Response;
  try {
    response = await fetchFn('/api/analyze', init);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        aborted: true,
        error: {
          status: 0,
          code: 'ABORTED',
          message: 'Analysis request was cancelled.',
          retryable: true,
        },
      };
    }
    return {
      ok: false,
      error: {
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the analysis server. Check your connection and try again.',
        retryable: true,
      },
    };
  }

  let parsedBody: unknown = null;
  try {
    parsedBody = await response.json();
  } catch {
    parsedBody = null;
  }

  if (!response.ok) {
    const retryHeader = response.headers.get('Retry-After');
    const retrySeconds = retryHeader ? Number(retryHeader) : undefined;
    const serverMsg =
      parsedBody &&
      typeof parsedBody === 'object' &&
      'error' in parsedBody &&
      parsedBody.error &&
      typeof (parsedBody.error as { message?: unknown }).message === 'string'
        ? (parsedBody.error as { message: string }).message
        : undefined;

    return {
      ok: false,
      error: mapHttpErrorMessage(
        response.status,
        serverMsg,
        Number.isFinite(retrySeconds) ? retrySeconds : undefined,
      ),
    };
  }

  const validated = parseEvaluatedActionPlan(parsedBody);
  if (!validated.success) {
    return {
      ok: false,
      error: {
        status: 502,
        code: 'INVALID_SERVER_RESPONSE',
        message:
          'The server returned a response that failed action-plan contract validation.',
        retryable: true,
      },
    };
  }

  return { ok: true, plan: validated.data };
}
