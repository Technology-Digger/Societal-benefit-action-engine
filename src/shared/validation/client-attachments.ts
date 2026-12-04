import { SUPPORTED_ATTACHMENT_MIME_TYPES } from '@/shared/schemas/analysis';
import { REQUEST_LIMITS } from '@/shared/validation/limits';

export const ACCEPTED_FILE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.pdf',
  '.wav',
  '.mp3',
  '.ogg',
  '.webm',
] as const;

export const FILE_INPUT_ACCEPT = [
  ...SUPPORTED_ATTACHMENT_MIME_TYPES,
  ...ACCEPTED_FILE_EXTENSIONS,
].join(',');

export interface ClientFileValidationResult {
  valid: boolean;
  errorMessage: string | null;
}

function getExtension(filename: string): string | null {
  const trimmed = filename.trim();
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0 || dot === trimmed.length - 1) return null;
  return trimmed.slice(dot).toLowerCase();
}

export function formatFileBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Client-side usability pre-check only.
 * Server-side magic-byte inspection in POST /api/analyze remains authoritative.
 */
export function validateClientAttachments(
  files: readonly File[],
): ClientFileValidationResult {
  if (files.length > REQUEST_LIMITS.maxAttachments) {
    return {
      valid: false,
      errorMessage: `You can attach at most ${REQUEST_LIMITS.maxAttachments} files per submission.`,
    };
  }

  let totalBytes = 0;

  for (const file of files) {
    if (!file.name || file.name.trim().length === 0) {
      return { valid: false, errorMessage: 'Every attachment must have a filename.' };
    }
    if (file.name.length > REQUEST_LIMITS.maxFilenameLength) {
      return {
        valid: false,
        errorMessage: `Filename "${file.name.slice(0, 32)}..." exceeds ${REQUEST_LIMITS.maxFilenameLength} characters.`,
      };
    }
    if (file.size === 0) {
      return {
        valid: false,
        errorMessage: `File "${file.name}" is empty (0 bytes).`,
      };
    }
    if (file.size > REQUEST_LIMITS.maxAttachmentBytes) {
      return {
        valid: false,
        errorMessage: `File "${file.name}" exceeds the ${formatFileBytes(REQUEST_LIMITS.maxAttachmentBytes)} per-file limit.`,
      };
    }

    const mime = file.type.toLowerCase();
    const ext = getExtension(file.name);
    const mimeAllowed = (SUPPORTED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(mime);
    const extAllowed =
      ext !== null && (ACCEPTED_FILE_EXTENSIONS as readonly string[]).includes(ext);

    if (!mimeAllowed && !extAllowed) {
      return {
        valid: false,
        errorMessage: `File "${file.name}" is not a supported format (JPEG, PNG, WEBP, PDF, WAV, MP3, OGG, WEBM).`,
      };
    }
    if (mime && !mimeAllowed) {
      return {
        valid: false,
        errorMessage: `File "${file.name}" has unsupported MIME type "${file.type}".`,
      };
    }

    totalBytes += file.size;
  }

  if (totalBytes > REQUEST_LIMITS.maxBodyBytes) {
    return {
      valid: false,
      errorMessage: `Total attachment size exceeds the ${formatFileBytes(REQUEST_LIMITS.maxBodyBytes)} request limit.`,
    };
  }

  return { valid: true, errorMessage: null };
}
