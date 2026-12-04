import { describe, expect, it } from 'vitest';
import {
  detectDomainsDeterministically,
  detectNarrativeContradictions,
  normalizeAnalysisInput,
  normalizeDateReference,
  normalizeLocation,
  normalizeUnicodeAndWhitespace,
} from '@/domain/normalization';

describe('Domain normalization', () => {
  it('normalizes Unicode NFC and collapses extra whitespace without altering meaning', () => {
    const decomposed = 'Cafe\u0301   has\t\tflooding\r\n\r\n\r\nnow.  ';
    const normalized = normalizeUnicodeAndWhitespace(decomposed);
    expect(normalized).toBe('Caf\u00e9 has flooding\n\nnow.');
  });

  it('normalizes valid ISO dates and flags ambiguous slash or relative dates', () => {
    expect(normalizeDateReference('2026-12-04')).toEqual({
      original: '2026-12-04',
      isoDate: '2026-12-04',
      ambiguous: false,
      ambiguityReason: null,
    });

    const slash = normalizeDateReference('03/04/2026');
    expect(slash.ambiguous).toBe(true);
    expect(slash.isoDate).toBeNull();

    const relative = normalizeDateReference('tonight');
    expect(relative.ambiguous).toBe(true);
    expect(relative.isoDate).toBeNull();
  });

  it('handles missing location without inventing one', () => {
    expect(normalizeLocation(undefined)).toBeNull();
    expect(normalizeLocation('   ')).toBeNull();
    const us = normalizeLocation('Austin, Texas, USA');
    expect(us?.countryCodeHint).toBe('US');
  });

  it('detects multiple domains in a single input', () => {
    const domains = detectDomainsDeterministically(
      'Flash flood closed the highway and knocked down a power line; neighbor has chest pain.',
    );
    expect(domains).toEqual(
      expect.arrayContaining([
        'weather_hazard',
        'traffic_incident',
        'civic_utility',
        'medical',
      ]),
    );
  });

  it('detects contradictory claims and preserves original wording', () => {
    const raw = 'Main Street bridge is open.   Later: bridge is closed due to water.';
    const contradictions = detectNarrativeContradictions(raw);
    expect(contradictions.length).toBeGreaterThan(0);

    const normalized = normalizeAnalysisInput({
      requestId: 'norm-1',
      text: raw,
      attachments: [],
    });
    expect(normalized.originalText).toBe(raw);
    expect(normalized.normalizedText).not.toBe(raw);
    expect(normalized.contradictions.length).toBeGreaterThan(0);
    expect(normalized.ambiguities.some((a) => /No location/i.test(a))).toBe(true);
  });
});
