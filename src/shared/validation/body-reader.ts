export class BodyLimitError extends Error {
  readonly statusCode = 413 as const;
  readonly errorCode = 'PAYLOAD_TOO_LARGE' as const;

  constructor(message = 'Request body exceeds maximum allowed size.') {
    super(message);
    this.name = 'BodyLimitError';
  }
}

/**
 * Enforces both Content-Length pre-check and streaming byte limit.
 * Never buffers an unbounded stream into memory.
 */
export async function readBoundedRequestBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  const rawContentLength = request.headers.get('content-length');
  if (rawContentLength !== null) {
    const declaredLength = Number(rawContentLength);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new BodyLimitError(
        `Content-Length (${declaredLength} bytes) exceeds limit (${maxBytes} bytes).`,
      );
    }
  }

  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel('Body limit exceeded').catch(() => undefined);
        throw new BodyLimitError(
          `Request stream exceeded limit of ${maxBytes} bytes.`,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}
