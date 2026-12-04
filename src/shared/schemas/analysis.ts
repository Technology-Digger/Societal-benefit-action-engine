import { z } from 'zod';

export const DOMAIN_CATEGORIES = [
  'medical',
  'weather_hazard',
  'traffic_incident',
  'civic_utility',
  'news_public_alert',
] as const;

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const SUPPORTED_DOCUMENT_MIME_TYPES = ['application/pdf'] as const;

export const SUPPORTED_AUDIO_MIME_TYPES = [
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/ogg',
  'audio/webm',
] as const;

export const SUPPORTED_ATTACHMENT_MIME_TYPES = [
  ...SUPPORTED_IMAGE_MIME_TYPES,
  ...SUPPORTED_DOCUMENT_MIME_TYPES,
  ...SUPPORTED_AUDIO_MIME_TYPES,
] as const;

export const CLAIM_TYPES = [
  'hazard_alert',
  'traffic_condition',
  'medical_fact',
  'civic_infrastructure',
  'public_announcement',
  'location_time',
  'general_fact',
] as const;

export const ACTION_PRIORITIES = ['IMMEDIATE', 'HIGH', 'MEDIUM', 'LOW'] as const;

export const MAX_TEXT_LENGTH = 20_000;
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BASE64_LENGTH = 8_000_000;

export const DomainCategorySchema = z.enum(DOMAIN_CATEGORIES);
export const SupportedAttachmentMimeTypeSchema = z.enum(
  SUPPORTED_ATTACHMENT_MIME_TYPES,
);
export const ClaimTypeSchema = z.enum(CLAIM_TYPES);
export const ActionPrioritySchema = z.enum(ACTION_PRIORITIES);

const BoundedText = (max = 500) => z.string().trim().min(1).max(max);
const BoundedStringArray = (maxItems = 25, maxLen = 300) =>
  z.array(BoundedText(maxLen)).max(maxItems);

export const AttachmentInputSchema = z
  .object({
    id: BoundedText(80),
    filename: BoundedText(255),
    mimeType: SupportedAttachmentMimeTypeSchema,
    base64Data: z
      .string()
      .min(1, 'Attachment data is required')
      .max(MAX_ATTACHMENT_BASE64_LENGTH, 'Attachment exceeds maximum allowed size')
      .regex(/^[A-Za-z0-9+/=]+$/, 'Attachment must be valid base64'),
    byteSize: z.number().int().positive().max(6_000_000),
  })
  .strict();

export const AnalysisRequestSchema = z
  .object({
    requestId: BoundedText(80),
    text: z.string().trim().max(MAX_TEXT_LENGTH).optional(),
    voiceTranscript: z.string().trim().max(MAX_TEXT_LENGTH).optional(),
    userLocationHint: z.string().trim().max(200).optional(),
    attachments: z.array(AttachmentInputSchema).max(MAX_ATTACHMENTS).default([]),
  })
  .strict()
  .refine(
    (data) =>
      Boolean(data.text && data.text.length > 0) ||
      Boolean(data.voiceTranscript && data.voiceTranscript.length > 0) ||
      data.attachments.length > 0,
    {
      message:
        'At least one input (text, voiceTranscript, or attachment) must be provided.',
    },
  );

export const NormalizedInputMetadataSchema = z
  .object({
    requestId: BoundedText(80),
    receivedAtIso: z.iso.datetime(),
    hasText: z.boolean(),
    hasTranscript: z.boolean(),
    attachmentCount: z.number().int().min(0).max(MAX_ATTACHMENTS),
    mediaTypes: z.array(SupportedAttachmentMimeTypeSchema).max(MAX_ATTACHMENTS),
    totalPayloadBytes: z.number().int().min(0),
    userLocationHint: BoundedText(200).nullable(),
  })
  .strict();

export const ExtractedEntitiesSchema = z
  .object({
    locations: BoundedStringArray(20, 200),
    datesAndTimes: BoundedStringArray(20, 150),
    peopleOrGroupsAtRisk: BoundedStringArray(20, 200),
    symptoms: BoundedStringArray(25, 200),
    medications: BoundedStringArray(25, 200),
    hazards: BoundedStringArray(25, 200),
    organizations: BoundedStringArray(20, 200),
    deadlines: BoundedStringArray(20, 150),
  })
  .strict();

export const ClaimToVerifySchema = z
  .object({
    id: BoundedText(80),
    claim: BoundedText(600),
    claimType: ClaimTypeSchema,
    location: BoundedText(200).nullable(),
    eventTime: BoundedText(120).nullable(),
    sourceHint: BoundedText(200).nullable(),
  })
  .strict();

export const AmbiguitiesAndMissingInfoSchema = BoundedStringArray(25, 400);

export const ModelInferenceSchema = z
  .object({
    id: BoundedText(80),
    inference: BoundedText(500),
    basis: BoundedText(400),
  })
  .strict();

export const DraftActionSchema = z
  .object({
    id: BoundedText(80),
    title: BoundedText(200),
    rationale: BoundedText(500),
    priority: ActionPrioritySchema,
    requiresHumanConfirmation: z.boolean(),
  })
  .strict();

export const PromptInjectionSignalsSchema = z
  .object({
    detected: z.boolean(),
    notes: BoundedStringArray(10, 300),
  })
  .strict();

export const GeminiExtractionResponseSchema = z
  .object({
    detectedDomains: z.array(DomainCategorySchema).min(1).max(5),
    primaryIntent: BoundedText(300),
    situationSummary: BoundedText(1500),
    entities: ExtractedEntitiesSchema,
    claimsToVerify: z.array(ClaimToVerifySchema).max(30),
    ambiguitiesAndMissingInfo: AmbiguitiesAndMissingInfoSchema,
    modelInferences: z.array(ModelInferenceSchema).max(20),
    draftActions: z.array(DraftActionSchema).max(15),
    promptInjectionSignals: PromptInjectionSignalsSchema,
  })
  .strict();

export type DomainCategory = z.infer<typeof DomainCategorySchema>;
export type AnalysisRequest = z.infer<typeof AnalysisRequestSchema>;
export type AttachmentInput = z.infer<typeof AttachmentInputSchema>;
export type NormalizedInputMetadata = z.infer<typeof NormalizedInputMetadataSchema>;
export type ExtractedEntities = z.infer<typeof ExtractedEntitiesSchema>;
export type ClaimToVerify = z.infer<typeof ClaimToVerifySchema>;
export type ModelInference = z.infer<typeof ModelInferenceSchema>;
export type DraftAction = z.infer<typeof DraftActionSchema>;
export type PromptInjectionSignals = z.infer<typeof PromptInjectionSignalsSchema>;
export type GeminiExtractionResponse = z.infer<
  typeof GeminiExtractionResponseSchema
>;
