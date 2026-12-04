import type {
  AnalysisRequest,
  GeminiExtractionResponse,
  NormalizedInputMetadata,
} from '@/shared/schemas/analysis';

export interface ExtractionResult {
  metadata: NormalizedInputMetadata;
  extraction: GeminiExtractionResponse;
  model: string;
}

export interface ExtractionPort {
  extractStructuredSignals(request: AnalysisRequest): Promise<ExtractionResult>;
}
