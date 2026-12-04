import type { ExtractionPort } from '@/application/extraction-port';
import {
  runEmergencyPreScreen,
  type EmergencyScreenResult,
} from '@/domain/emergency-prescreen';
import {
  buildUserReportedRecord,
  evaluateClaimsEvidence,
  type ClaimVerifierPort,
  type EvidenceRecord,
} from '@/domain/evidence-engine';
import {
  normalizeAnalysisInput,
  type NormalizedInputNarrative,
} from '@/domain/normalization';
import { assessDeterministicRisk } from '@/domain/risk-engine';
import { evaluateSafeActions } from '@/domain/safe-action-policy';
import { GeminiAdapterError } from '@/shared/errors/gemini-errors';
import {
  AnalysisRequestSchema,
  type AnalysisRequest,
  type GeminiExtractionResponse,
  type NormalizedInputMetadata,
} from '@/shared/schemas/analysis';
import {
  EvaluatedActionPlanSchema,
  type EvaluatedActionPlan,
} from '@/shared/schemas/evaluated-action-plan';

export interface ActionPlanServiceDependencies {
  extractionPort: ExtractionPort;
  verifierPort?: ClaimVerifierPort;
  now?: () => Date;
}

function buildFallbackMetadata(
  request: AnalysisRequest,
  currentTime: Date,
): NormalizedInputMetadata {
  const textBytes = request.text ? Buffer.byteLength(request.text, 'utf8') : 0;
  const transcriptBytes = request.voiceTranscript
    ? Buffer.byteLength(request.voiceTranscript, 'utf8')
    : 0;
  const attachmentBytes = request.attachments.reduce(
    (sum, item) => sum + item.byteSize,
    0,
  );

  return {
    requestId: request.requestId,
    receivedAtIso: currentTime.toISOString(),
    hasText: Boolean(request.text && request.text.length > 0),
    hasTranscript: Boolean(
      request.voiceTranscript && request.voiceTranscript.length > 0,
    ),
    attachmentCount: request.attachments.length,
    mediaTypes: request.attachments.map((item) => item.mimeType),
    totalPayloadBytes: textBytes + transcriptBytes + attachmentBytes,
    userLocationHint:
      request.userLocationHint && request.userLocationHint.length > 0
        ? request.userLocationHint
        : null,
  };
}

function buildAttachmentEvidenceRecords(
  request: AnalysisRequest,
  extractionFailed: boolean,
): EvidenceRecord[] {
  return request.attachments.map((att, idx) => ({
    evidenceId: `ev-att-${idx + 1}`,
    claimId: `att-${att.id}`,
    statement: `User submitted attachment "${att.filename}" (${att.mimeType}, ${att.byteSize} bytes).`,
    status: 'USER_REPORTED',
    sourceName: 'User-provided attachment metadata',
    sourceUrl: null,
    coverageScope: 'Attachment metadata only',
    retrievedAtIso: null,
    eventOrPublishedAtIso: null,
    freshness: 'UNKNOWN',
    details: extractionFailed
      ? 'Attachment metadata preserved; content could not be extracted because AI extraction failed.'
      : 'Attachment metadata preserved; submitted content is not independently verified.',
    limitationReason: extractionFailed
      ? 'Attachment content not extracted due to extraction failure.'
      : 'Attachment metadata does not constitute external verification.',
  }));
}

function buildEmergencyFallbackExtraction(
  preNormalized: NormalizedInputNarrative,
): GeminiExtractionResponse {
  return {
    detectedDomains:
      preNormalized.detectedDomains.length > 0
        ? preNormalized.detectedDomains
        : ['news_public_alert'],
    primaryIntent: 'Immediate emergency escalation (AI extraction unavailable)',
    situationSummary:
      'Deterministic emergency pre-screen triggered; AI extraction failed or timed out.',
    entities: {
      locations: preNormalized.location
        ? [preNormalized.location.normalized]
        : [],
      datesAndTimes: [],
      peopleOrGroupsAtRisk: [],
      symptoms: [],
      medications: [],
      hazards: [],
      organizations: [],
      deadlines: [],
    },
    claimsToVerify: [],
    ambiguitiesAndMissingInfo: preNormalized.ambiguities,
    modelInferences: [],
    draftActions: [],
    promptInjectionSignals: { detected: false, notes: [] },
  };
}

export class ActionPlanService {
  private readonly extractionPort: ExtractionPort;
  private readonly verifierPort?: ClaimVerifierPort;
  private readonly now: () => Date;

  constructor(deps: ActionPlanServiceDependencies) {
    this.extractionPort = deps.extractionPort;
    this.verifierPort = deps.verifierPort;
    this.now = deps.now ?? (() => new Date());
  }

  private validateAndReturn(assembled: EvaluatedActionPlan): EvaluatedActionPlan {
    const validated = EvaluatedActionPlanSchema.safeParse(assembled);
    if (!validated.success) {
      throw new GeminiAdapterError({
        category: 'VALIDATION_ERROR',
        message: 'Assembled action plan failed strict contract validation.',
        retryable: false,
        issues: validated.error.issues.map(
          (i) => `${i.path.join('.') || 'root'}: ${i.message}`,
        ),
      });
    }
    return validated.data;
  }

  private buildEmergencyDegradedPlan(
    request: AnalysisRequest,
    preNormalized: NormalizedInputNarrative,
    emergencyScreen: EmergencyScreenResult,
    startMs: number,
  ): EvaluatedActionPlan {
    const currentTime = this.now();
    const metadata = buildFallbackMetadata(request, currentTime);
    const extraction = buildEmergencyFallbackExtraction(preNormalized);

    const userReportedStatements: string[] = [];
    if (preNormalized.originalText) {
      userReportedStatements.push(preNormalized.originalText);
    }
    if (preNormalized.originalTranscript) {
      userReportedStatements.push(preNormalized.originalTranscript);
    }

    const userRecords = userReportedStatements.map((stmt, idx) =>
      buildUserReportedRecord(`user-${idx + 1}`, stmt),
    );
    const attachmentRecords = buildAttachmentEvidenceRecords(request, true);
    const evidenceRecords = [...userRecords, ...attachmentRecords];

    const riskAssessment = assessDeterministicRisk({
      normalized: preNormalized,
      emergencyScreen,
      evidenceRecords,
      extraction,
    });

    const policyResult = evaluateSafeActions(
      [],
      emergencyScreen,
      evidenceRecords,
    );

    const primaryDomain = extraction.detectedDomains[0]!;
    const secondaryDomains = extraction.detectedDomains.filter(
      (d) => d !== primaryDomain,
    );

    const disclosures = [
      'AI extraction failed or timed out; returning deterministic emergency escalation fallback only.',
      'No external verification was performed.',
    ];

    const limitations = [
      emergencyScreen.limitationNotice,
      'SBAE does not diagnose medical conditions or prescribe medication.',
    ];

    return this.validateAndReturn({
      contractVersion: '1.0',
      requestMetadata: metadata,
      extraction,
      evidenceClaims: evidenceRecords.map((r) => ({
        id: r.claimId,
        statement: r.statement,
        status: r.status,
        ...(r.sourceName ? { sourceNote: r.sourceName } : {}),
      })),
      disclosures,
      generatedAtIso: currentTime.toISOString(),
      primaryDomain,
      secondaryDomains,
      userReportedStatements,
      evidenceRecords,
      missingInformationAndQuestions: preNormalized.ambiguities,
      emergencyScreen,
      riskAssessment,
      actions: policyResult.actions,
      requiresHumanConfirmation: policyResult.actions.some(
        (a) => a.requiresHumanConfirmation,
      ),
      limitations,
      processingTimeMs: Math.max(0, Date.now() - startMs),
    });
  }

  async analyzeAndPlan(rawRequest: unknown): Promise<EvaluatedActionPlan> {
    const startMs = Date.now();
    const parsedRequest = AnalysisRequestSchema.safeParse(rawRequest);
    if (!parsedRequest.success) {
      throw new GeminiAdapterError({
        category: 'INVALID_INPUT_ERROR',
        message: 'Analysis request failed schema validation.',
        retryable: false,
        issues: parsedRequest.error.issues.map(
          (issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`,
        ),
      });
    }

    const request = parsedRequest.data;
    const preNormalized = normalizeAnalysisInput(request);

    // Emergency pre-screen runs deterministically on user narrative before/independently of Gemini
    const emergencyScreen = runEmergencyPreScreen(
      preNormalized.combinedNarrative,
      preNormalized.location,
    );

    let extractionResult;
    try {
      extractionResult =
        await this.extractionPort.extractStructuredSignals(request);
    } catch (error) {
      if (emergencyScreen.triggered) {
        return this.buildEmergencyDegradedPlan(
          request,
          preNormalized,
          emergencyScreen,
          startMs,
        );
      }
      throw error;
    }

    const { extraction, metadata } = extractionResult;
    const normalized = normalizeAnalysisInput(request, extraction);
    const currentTime = this.now();

    const userReportedStatements: string[] = [];
    if (normalized.originalText) {
      userReportedStatements.push(normalized.originalText);
    }
    if (normalized.originalTranscript) {
      userReportedStatements.push(normalized.originalTranscript);
    }

    const userRecords = userReportedStatements.map((stmt, idx) =>
      buildUserReportedRecord(`user-${idx + 1}`, stmt),
    );
    const attachmentRecords = buildAttachmentEvidenceRecords(request, false);
    const claimAndInferenceRecords = await evaluateClaimsEvidence(
      extraction.claimsToVerify,
      extraction.modelInferences,
      normalized.location?.normalized ?? null,
      this.verifierPort,
      currentTime,
    );
    const evidenceRecords = [
      ...userRecords,
      ...attachmentRecords,
      ...claimAndInferenceRecords,
    ];

    const riskAssessment = assessDeterministicRisk({
      normalized,
      emergencyScreen,
      evidenceRecords,
      extraction,
    });

    const policyResult = evaluateSafeActions(
      extraction.draftActions,
      emergencyScreen,
      evidenceRecords,
    );

    const missingInformationAndQuestions = Array.from(
      new Set([
        ...normalized.ambiguities,
        ...extraction.ambiguitiesAndMissingInfo,
      ]),
    );

    const primaryDomain =
      normalized.detectedDomains[0] ?? extraction.detectedDomains[0]!;
    const secondaryDomains = normalized.detectedDomains.filter(
      (d) => d !== primaryDomain,
    );

    const disclosures = [
      'AI-extracted summaries and model inferences are not independently verified facts.',
      ...(this.verifierPort
        ? []
        : ['No external verification adapter was executed; claims remain NOT_CHECKED.']),
    ];

    const limitations = [
      emergencyScreen.limitationNotice,
      'SBAE does not diagnose medical conditions or prescribe medication.',
    ];

    return this.validateAndReturn({
      contractVersion: '1.0',
      requestMetadata: metadata,
      extraction,
      evidenceClaims: evidenceRecords.map((r) => ({
        id: r.claimId,
        statement: r.statement,
        status: r.status,
        ...(r.sourceName ? { sourceNote: r.sourceName } : {}),
      })),
      disclosures,
      generatedAtIso: currentTime.toISOString(),
      primaryDomain,
      secondaryDomains,
      userReportedStatements,
      evidenceRecords,
      missingInformationAndQuestions,
      emergencyScreen,
      riskAssessment,
      actions: policyResult.actions,
      requiresHumanConfirmation: policyResult.actions.some(
        (a) => a.requiresHumanConfirmation,
      ),
      limitations,
      processingTimeMs: Math.max(0, Date.now() - startMs),
    });
  }
}
