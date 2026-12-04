import {
  MAX_ATTACHMENTS,
  MAX_TEXT_LENGTH,
} from '@/shared/schemas/analysis';

export const REQUEST_LIMITS = {
  maxBodyBytes: 10 * 1024 * 1024, // 10 MB total HTTP request body
  maxAttachments: MAX_ATTACHMENTS, // 5 attachments
  maxAttachmentBytes: 6 * 1024 * 1024, // 6 MB per attachment
  maxTextLength: MAX_TEXT_LENGTH, // 20,000 chars
  maxTranscriptLength: MAX_TEXT_LENGTH, // 20,000 chars
  maxFilenameLength: 255,
  maxLocationHintLength: 200,
  maxMultipartFields: 16,
} as const;
