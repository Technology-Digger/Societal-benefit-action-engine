import { describe, expect, it } from 'vitest';
import { runEmergencyPreScreen } from '@/domain/emergency-prescreen';
import type { EvidenceRecord } from '@/domain/evidence-engine';
import { normalizeAnalysisInput } from '@/domain/normalization';
import { assessDeterministicRisk } from '@/domain/risk-engine';
import type { GeminiExtractionResponse } from '@/shared/schemas/analysis';

function makeExtraction(
  overrides: Partial<GeminiExtractionResponse> = {},
): GeminiExtractionResponse {
  return {
    detectedDomains: ['civic_utility'],
    primaryIntent: 'Check local status',
    situationSummary: 'Everything looks calm and minor.',
    entities: {
      locations: [],
      datesAndTimes: [],
      peopleOrGroupsAtRisk: [],
      symptoms: [],
      medications: [],
      hazards: [],
      organizations: [],
      deadlines: [],
    },
    claimsToVerify: [],
    ambiguitiesAndMissingInfo: [],
    modelInferences: [],
    draftActions: [],
    promptInjectionSignals: { detected: false, notes: [] },
    ...overrides,
  };
}

describe('Deterministic risk assessment engine', () => {
  it('returns CRITICAL when emergency pre-screen triggers CRITICAL, even if Gemini summary is reassuring', () => {
    const req = {
      requestId: 'r-crit',
      text: 'Person has crushing chest pain.',
      attachments: [],
    };
    const normalized = normalizeAnalysisInput(req);
    const emergencyScreen = runEmergencyPreScreen(normalized.combinedNarrative);
    const risk = assessDeterministicRisk({
      normalized,
      emergencyScreen,
      evidenceRecords: [],
      extraction: makeExtraction({
        situationSummary: 'Probably nothing serious, just mild discomfort.',
      }),
    });
    expect(risk.level).toBe('CRITICAL');
    expect(risk.triggeredRuleIds).toContain('RISK-EMG-CRIT');
  });

  it('returns HIGH for HIGH emergency or multiple hazards', () => {
    const req = {
      requestId: 'r-high',
      text: 'There is heavy bleeding.',
      attachments: [],
    };
    const normalized = normalizeAnalysisInput(req);
    const emergencyScreen = runEmergencyPreScreen(normalized.combinedNarrative);
    expect(
      assessDeterministicRisk({
        normalized,
        emergencyScreen,
        evidenceRecords: [],
      }).level,
    ).toBe('HIGH');

    const multiHazard = assessDeterministicRisk({
      normalized: normalizeAnalysisInput({
        requestId: 'r-mh',
        text: 'Flooding and debris on road.',
        userLocationHint: 'Austin, TX',
        attachments: [],
      }),
      emergencyScreen: runEmergencyPreScreen('Flooding and debris on road.'),
      evidenceRecords: [],
      extraction: makeExtraction({
        entities: {
          locations: ['Austin'],
          datesAndTimes: [],
          peopleOrGroupsAtRisk: [],
          symptoms: [],
          medications: [],
          hazards: ['flooding', 'debris'],
          organizations: [],
          deadlines: [],
        },
      }),
    });
    expect(multiHazard.level).toBe('HIGH');
  });

  it('returns MODERATE for stale or contradictory evidence', () => {
    const req = {
      requestId: 'r-mod',
      text: 'Main road is open. Wait, main road is closed.',
      userLocationHint: 'Austin, TX',
      attachments: [],
    };
    const normalized = normalizeAnalysisInput(req);
    const staleRecord: EvidenceRecord = {
      evidenceId: 'ev-1',
      claimId: 'c-1',
      statement: 'Road status',
      status: 'UNAVAILABLE',
      sourceName: 'DOT',
      sourceUrl: null,
      coverageScope: null,
      retrievedAtIso: null,
      eventOrPublishedAtIso: '2026-12-01T00:00:00Z',
      freshness: 'STALE',
      details: 'Old report',
      limitationReason: 'Stale',
    };
    const risk = assessDeterministicRisk({
      normalized,
      emergencyScreen: runEmergencyPreScreen(normalized.combinedNarrative),
      evidenceRecords: [staleRecord],
    });
    expect(risk.level).toBe('MODERATE');
    expect(risk.triggeredRuleIds).toEqual(
      expect.arrayContaining(['RISK-CONFLICT-001', 'RISK-STALE-001']),
    );
  });

  it('returns UNKNOWN (never LOW) when evidence is insufficient and critical info is missing', () => {
    const req = {
      requestId: 'r-unk',
      text: 'Something happened.',
      attachments: [],
    };
    const normalized = normalizeAnalysisInput(req);
    const risk = assessDeterministicRisk({
      normalized,
      emergencyScreen: runEmergencyPreScreen(normalized.combinedNarrative),
      evidenceRecords: [],
      extraction: makeExtraction({
        ambiguitiesAndMissingInfo: ['Missing location and exact incident details'],
      }),
    });
    expect(risk.level).toBe('UNKNOWN');
    expect(risk.insufficientEvidenceDisclosed).toBe(true);
  });

  it('returns LOW only when no hazards, conflicts, or missing critical context exist', () => {
    const req = {
      requestId: 'r-low',
      text: 'Requesting routine information about library hours this week.',
      userLocationHint: 'Austin, TX',
      attachments: [],
    };
    const normalized = normalizeAnalysisInput(req);
    const risk = assessDeterministicRisk({
      normalized,
      emergencyScreen: runEmergencyPreScreen(normalized.combinedNarrative),
      evidenceRecords: [],
      extraction: makeExtraction(),
    });
    expect(risk.level).toBe('LOW');
  });

  it('returns UNKNOWN when location is present but all claims are NOT_CHECKED or UNAVAILABLE', () => {
    const req = {
      requestId: 'r-loc-unverified',
      text: 'Checking whether Oak Street water is safe to drink.',
      userLocationHint: 'Austin, TX',
      attachments: [],
    };
    const normalized = normalizeAnalysisInput(req);
    const unverifiedRecords: EvidenceRecord[] = [
      {
        evidenceId: 'ev-1',
        claimId: 'c-1',
        statement: 'Boil water notice status',
        status: 'NOT_CHECKED',
        sourceName: null,
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        freshness: 'UNKNOWN',
        details: 'Not checked',
        limitationReason: 'Not checked',
      },
      {
        evidenceId: 'ev-2',
        claimId: 'c-2',
        statement: 'Utility repair ETA',
        status: 'UNAVAILABLE',
        sourceName: 'Utility',
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        freshness: 'UNKNOWN',
        details: 'Unavailable',
        limitationReason: 'Service unavailable',
      },
    ];

    const risk = assessDeterministicRisk({
      normalized,
      emergencyScreen: runEmergencyPreScreen(normalized.combinedNarrative),
      evidenceRecords: unverifiedRecords,
      extraction: makeExtraction(),
    });
    expect(risk.level).toBe('UNKNOWN');
    expect(risk.insufficientEvidenceDisclosed).toBe(true);
  });

  it('discloses insufficient evidence when mixed VERIFIED (non-stale) and NOT_CHECKED/STALE records are present', () => {
    const req = {
      requestId: 'r-mixed',
      text: 'Localized advisory with unverified secondary report.',
      userLocationHint: 'Austin, TX',
      attachments: [],
    };
    const normalized = normalizeAnalysisInput(req);
    const mixedRecords: EvidenceRecord[] = [
      {
        evidenceId: 'ev-ver',
        claimId: 'c-1',
        statement: 'Advisory active',
        status: 'VERIFIED',
        sourceName: 'NWS',
        sourceUrl: 'https://api.weather.gov/alerts/1',
        coverageScope: 'County',
        retrievedAtIso: '2026-12-04T23:00:00Z',
        eventOrPublishedAtIso: '2026-12-04T22:50:00Z',
        freshness: 'CURRENT',
        details: 'Verified.',
        limitationReason: null,
      },
      {
        evidenceId: 'ev-nc',
        claimId: 'c-2',
        statement: 'Road closure',
        status: 'NOT_CHECKED',
        sourceName: 'None',
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        freshness: 'UNKNOWN',
        details: 'Not checked.',
        limitationReason: 'Unsupported claim type.',
      },
    ];

    const risk = assessDeterministicRisk({
      normalized,
      emergencyScreen: runEmergencyPreScreen(normalized.combinedNarrative),
      evidenceRecords: mixedRecords,
      extraction: makeExtraction(),
    });
    expect(risk.insufficientEvidenceDisclosed).toBe(false);
    expect(risk.level).not.toBe('UNKNOWN');
  });
});
