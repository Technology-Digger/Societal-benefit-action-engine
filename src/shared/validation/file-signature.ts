import {
  SUPPORTED_ATTACHMENT_MIME_TYPES,
  type AttachmentInput,
} from '@/shared/schemas/analysis';
import { REQUEST_LIMITS } from '@/shared/validation/limits';

export type SupportedAttachmentMime =
  (typeof SUPPORTED_ATTACHMENT_MIME_TYPES)[number];

export interface FileSignatureValidationResult {
  valid: boolean;
  detectedMime: SupportedAttachmentMime | null;
  statusCode: 400 | 415;
  errorCode: string;
  message: string;
}

const EXTENSION_TO_MIMES: Record<string, readonly SupportedAttachmentMime[]> = {
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.webp': ['image/webp'],
  '.pdf': ['application/pdf'],
  '.wav': ['audio/wav'],
  '.mp3': ['audio/mp3', 'audio/mpeg'],
  '.ogg': ['audio/ogg'],
  '.webm': ['audio/webm'],
};

function hasPrefix(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, expected: string): boolean {
  if (bytes.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Detects file format from magic bytes only.
 * Note: Magic-byte verification confirms header structure only; it does not prove a file is harmless.
 */
export function detectSignatureMime(
  bytes: Uint8Array,
  declaredMime?: string,
): SupportedAttachmentMime | null {
  if (bytes.length < 4) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (hasPrefix(bytes, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }

  // WEBP: RIFF....WEBP (at least 12 bytes)
  if (
    bytes.length >= 12 &&
    asciiAt(bytes, 0, 'RIFF') &&
    asciiAt(bytes, 8, 'WEBP')
  ) {
    return 'image/webp';
  }

  // PDF: %PDF-
  if (bytes.length >= 5 && asciiAt(bytes, 0, '%PDF-')) {
    return 'application/pdf';
  }

  // WAV: RIFF....WAVE (at least 12 bytes)
  if (
    bytes.length >= 12 &&
    asciiAt(bytes, 0, 'RIFF') &&
    asciiAt(bytes, 8, 'WAVE')
  ) {
    return 'audio/wav';
  }

  // OGG: OggS
  if (asciiAt(bytes, 0, 'OggS')) {
    return 'audio/ogg';
  }

  // WEBM (EBML header): 1A 45 DF A3
  if (hasPrefix(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    return 'audio/webm';
  }

  // MP3: ID3 tag or MPEG-1/2 Layer III frame sync (FF FB / FF F3 / FF F2)
  if (
    asciiAt(bytes, 0, 'ID3') ||
    hasPrefix(bytes, [0xff, 0xfb]) ||
    hasPrefix(bytes, [0xff, 0xf3]) ||
    hasPrefix(bytes, [0xff, 0xf2])
  ) {
    return declaredMime === 'audio/mp3' ? 'audio/mp3' : 'audio/mpeg';
  }

  return null;
}

function getLowerExtension(filename: string): string | null {
  const trimmed = filename.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return null;
  }
  return trimmed.slice(lastDot).toLowerCase();
}

export function validateAttachmentBytes(params: {
  filename: string;
  declaredMime: string;
  bytes: Uint8Array;
}): FileSignatureValidationResult {
  const { filename, declaredMime, bytes } = params;

  if (!filename || filename.trim().length === 0) {
    return {
      valid: false,
      detectedMime: null,
      statusCode: 400,
      errorCode: 'INVALID_FILENAME',
      message: 'Attachment filename is required.',
    };
  }

  if (filename.length > REQUEST_LIMITS.maxFilenameLength) {
    return {
      valid: false,
      detectedMime: null,
      statusCode: 400,
      errorCode: 'FILENAME_TOO_LONG',
      message: 'Attachment filename exceeds maximum length.',
    };
  }

  if (bytes.byteLength === 0) {
    return {
      valid: false,
      detectedMime: null,
      statusCode: 400,
      errorCode: 'EMPTY_ATTACHMENT',
      message: 'Attachment file is empty.',
    };
  }

  if (bytes.byteLength > REQUEST_LIMITS.maxAttachmentBytes) {
    return {
      valid: false,
      detectedMime: null,
      statusCode: 400,
      errorCode: 'ATTACHMENT_TOO_LARGE',
      message: 'Attachment exceeds maximum allowed size.',
    };
  }

  const normalizedDeclared = declaredMime.trim().toLowerCase();
  if (
    !(SUPPORTED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(
      normalizedDeclared,
    )
  ) {
    return {
      valid: false,
      detectedMime: null,
      statusCode: 415,
      errorCode: 'UNSUPPORTED_MEDIA_TYPE',
      message: `Unsupported attachment MIME type: ${declaredMime}.`,
    };
  }

  const detectedMime = detectSignatureMime(bytes, normalizedDeclared);
  if (!detectedMime) {
    return {
      valid: false,
      detectedMime: null,
      statusCode: 415,
      errorCode: 'INVALID_FILE_SIGNATURE',
      message: 'Attachment bytes do not match any supported file signature.',
    };
  }

  if (detectedMime !== normalizedDeclared) {
    return {
      valid: false,
      detectedMime,
      statusCode: 415,
      errorCode: 'MIME_SIGNATURE_MISMATCH',
      message:
        'Declared attachment MIME type does not match the detected file signature.',
    };
  }

  const ext = getLowerExtension(filename);
  if (ext) {
    const allowedForExt = EXTENSION_TO_MIMES[ext];
    if (!allowedForExt || !allowedForExt.includes(detectedMime)) {
      return {
        valid: false,
        detectedMime,
        statusCode: 415,
        errorCode: 'EXTENSION_SIGNATURE_MISMATCH',
        message: 'Attachment file extension does not match its detected format.',
      };
    }
  }

  return {
    valid: true,
    detectedMime,
    statusCode: 400,
    errorCode: 'OK',
    message: 'Valid attachment signature.',
  };
}

export function bytesToAttachmentInput(params: {
  id: string;
  filename: string;
  mimeType: SupportedAttachmentMime;
  bytes: Uint8Array;
}): AttachmentInput {
  return {
    id: params.id,
    filename: params.filename.trim(),
    mimeType: params.mimeType,
    base64Data: Buffer.from(params.bytes).toString('base64'),
    byteSize: params.bytes.byteLength,
  };
}
