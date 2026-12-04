import type {
  AnalysisRequest,
  DomainCategory,
  GeminiExtractionResponse,
} from '@/shared/schemas/analysis';

export interface NormalizedTextValue {
  original: string;
  normalized: string;
}

export interface NormalizedDateReference {
  original: string;
  isoDate: string | null;
  ambiguous: boolean;
  ambiguityReason: string | null;
}

export interface NormalizedLocationReference {
  original: string;
  normalized: string;
  countryCodeHint: string | null;
}

export interface NormalizedInputNarrative {
  originalText: string | null;
  normalizedText: string | null;
  originalTranscript: string | null;
  normalizedTranscript: string | null;
  combinedNarrative: string;
  location: NormalizedLocationReference | null;
  detectedDomains: DomainCategory[];
  contradictions: string[];
  ambiguities: string[];
}

const DOMAIN_KEYWORD_RULES: ReadonlyArray<{
  domain: DomainCategory;
  pattern: RegExp;
}> = [
  {
    domain: 'medical',
    pattern:
      /\b(chest pain|shortness of breath|breathing|stroke|allergic|anaphylaxis|epipen|medication|dosage|prescription|fever|bleeding|symptom|hospital|clinic|doctor|insulin|seizure|suicidal|self[- ]harm)\b/i,
  },
  {
    domain: 'weather_hazard',
    pattern:
      /\b(flood|floodwater|hurricane|tornado|wildfire|earthquake|blizzard|heatwave|storm|flash flood|tsunami|landslide|evacuat|shelter)\b/i,
  },
  {
    domain: 'traffic_incident',
    pattern:
      /\b(crash|collision|accident|highway|interstate|road closed|lane blocked|traffic|detour|pileup|bridge out|intersection)\b/i,
  },
  {
    domain: 'civic_utility',
    pattern:
      /\b(power line|downed wire|electrical|outage|water main|gas leak|sewer|blackout|transformer|utility|boil water|street light)\b/i,
  },
  {
    domain: 'news_public_alert',
    pattern:
      /\b(alert|advisory|bulletin|evacuation order|curfew|emergency broadcast|public notice|official warning|press release)\b/i,
  },
];

/**
 * Normalizes Unicode (NFC) and collapses excess whitespace without altering meaning.
 */
export function normalizeUnicodeAndWhitespace(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeLocation(
  rawLocation: string | null | undefined,
): NormalizedLocationReference | null {
  if (!rawLocation) {
    return null;
  }
  const normalized = normalizeUnicodeAndWhitespace(rawLocation);
  if (normalized.length === 0) {
    return null;
  }

  let countryCodeHint: string | null = null;
  if (/\b(usa|united states|u\.s\.|california|texas|new york|florida)\b/i.test(normalized)) {
    countryCodeHint = 'US';
  } else if (/\b(uk|united kingdom|london|england|scotland)\b/i.test(normalized)) {
    countryCodeHint = 'GB';
  } else if (/\b(canada|ontario|toronto|vancouver|quebec)\b/i.test(normalized)) {
    countryCodeHint = 'CA';
  } else if (/\b(india|mumbai|delhi|bengaluru|bangalore)\b/i.test(normalized)) {
    countryCodeHint = 'IN';
  }

  return {
    original: rawLocation,
    normalized,
    countryCodeHint,
  };
}

/**
 * Normalizes explicit ISO dates or clearly unambiguous YYYY-MM-DD strings.
 * Marks numeric slash dates like 03/04/2026 or relative words like "tonight" as ambiguous.
 */
export function normalizeDateReference(rawDate: string): NormalizedDateReference {
  const original = rawDate;
  const cleaned = normalizeUnicodeAndWhitespace(rawDate);

  const isoMatch = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() === year &&
      probe.getUTCMonth() === month - 1 &&
      probe.getUTCDate() === day
    ) {
      return {
        original,
        isoDate: cleaned,
        ambiguous: false,
        ambiguityReason: null,
      };
    }
    return {
      original,
      isoDate: null,
      ambiguous: true,
      ambiguityReason: 'Calendar date values are out of range.',
    };
  }

  const slashMatch = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    if (first <= 12 && second <= 12 && first !== second) {
      return {
        original,
        isoDate: null,
        ambiguous: true,
        ambiguityReason:
          'Slash date could represent either MM/DD/YYYY or DD/MM/YYYY.',
      };
    }
  }

  if (
    /\b(today|tonight|tomorrow|yesterday|soon|later|recently|this morning)\b/i.test(
      cleaned,
    )
  ) {
    return {
      original,
      isoDate: null,
      ambiguous: true,
      ambiguityReason: 'Relative time expression lacks an absolute reference date.',
    };
  }

  return {
    original,
    isoDate: null,
    ambiguous: true,
    ambiguityReason: 'Date format could not be deterministically normalized to ISO-8601.',
  };
}

export function detectDomainsDeterministically(
  narrative: string,
  extractedDomains: readonly DomainCategory[] = [],
): DomainCategory[] {
  const found = new Set<DomainCategory>(extractedDomains);
  for (const rule of DOMAIN_KEYWORD_RULES) {
    if (rule.pattern.test(narrative)) {
      found.add(rule.domain);
    }
  }
  return Array.from(found);
}

const CONTRADICTION_PAIRS: ReadonlyArray<{
  a: RegExp;
  b: RegExp;
  description: string;
}> = [
  {
    a: /\b(road|bridge|highway|lane)\s+(?:is\s+)?(open|clear|passable)\b/i,
    b: /\b(road|bridge|highway|lane)\s+(?:is\s+)?(closed|blocked|impassable|washed out)\b/i,
    description: 'Input contains conflicting statements about road/bridge passability.',
  },
  {
    a: /\b(power\s+is\s+(?:on|restored)|no\s+outage)\b/i,
    b: /\b(power\s+(?:is\s+)?out|blackout|downed\s+(?:power\s+)?line)\b/i,
    description: 'Input contains conflicting statements about power availability.',
  },
  {
    a: /\b(no\s+evacuation|safe\s+to\s+stay)\b/i,
    b: /\b(mandatory\s+evacuation|evacuate\s+immediately)\b/i,
    description: 'Input contains conflicting evacuation guidance.',
  },
];

export function detectNarrativeContradictions(narrative: string): string[] {
  const contradictions: string[] = [];
  for (const pair of CONTRADICTION_PAIRS) {
    if (pair.a.test(narrative) && pair.b.test(narrative)) {
      contradictions.push(pair.description);
    }
  }
  return contradictions;
}

export function normalizeAnalysisInput(
  request: AnalysisRequest,
  extraction?: GeminiExtractionResponse,
): NormalizedInputNarrative {
  const originalText = request.text ?? null;
  const normalizedText =
    originalText !== null ? normalizeUnicodeAndWhitespace(originalText) : null;

  const originalTranscript = request.voiceTranscript ?? null;
  const normalizedTranscript =
    originalTranscript !== null
      ? normalizeUnicodeAndWhitespace(originalTranscript)
      : null;

  const combinedParts = [normalizedText, normalizedTranscript].filter(
    (part): part is string => Boolean(part && part.length > 0),
  );
  const combinedNarrative = combinedParts.join('\n\n');

  const location = normalizeLocation(request.userLocationHint);
  const detectedDomains = detectDomainsDeterministically(
    combinedNarrative,
    extraction?.detectedDomains ?? [],
  );
  const contradictions = detectNarrativeContradictions(combinedNarrative);

  const ambiguities: string[] = [];
  if (!location) {
    ambiguities.push('No location provided; local emergency numbers and regional alerts cannot be determined.');
  }
  if (extraction?.entities.datesAndTimes) {
    for (const rawDate of extraction.entities.datesAndTimes) {
      const normalizedDate = normalizeDateReference(rawDate);
      if (normalizedDate.ambiguous && normalizedDate.ambiguityReason) {
        ambiguities.push(
          `Date "${normalizedDate.original}": ${normalizedDate.ambiguityReason}`,
        );
      }
    }
  }

  return {
    originalText,
    normalizedText,
    originalTranscript,
    normalizedTranscript,
    combinedNarrative,
    location,
    detectedDomains,
    contradictions,
    ambiguities,
  };
}
