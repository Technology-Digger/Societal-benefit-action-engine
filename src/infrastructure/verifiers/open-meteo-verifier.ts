import 'server-only';
import { z } from 'zod';
import type { ClaimVerificationOutcome } from '@/domain/evidence-engine';
import type { HttpVerificationClient } from '@/infrastructure/verifiers/http-client';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const GeocodingResponseSchema = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        country: z.string().optional(),
      }),
    )
    .optional(),
});

const ForecastResponseSchema = z.object({
  current: z
    .object({
      time: z.string(),
      temperature_2m: z.number().optional(),
      precipitation: z.number().optional(),
      wind_speed_10m: z.number().optional(),
      weather_code: z.number().optional(),
    })
    .optional(),
});

const WEATHER_CONTEXT_PATTERN =
  /\b(weather|rain|storm|wind|temperature|heat|cold|snow|fog|forecast)\b/i;

export class OpenMeteoContextVerifier {
  private readonly httpClient: HttpVerificationClient;
  private readonly now: () => number;

  constructor(
    httpClient: HttpVerificationClient,
    now: () => number = () => Date.now(),
  ) {
    this.httpClient = httpClient;
    this.now = now;
  }

  /**
   * STRICT: Open-Meteo is supporting model-derived weather context ONLY.
   * It MUST NEVER return kind: 'verified' for local emergencies, flooding, or observed hazards.
   */
  async verify(
    claim: ClaimToVerify,
    locationHint: string | null,
    budgetDeadlineMs?: number,
  ): Promise<ClaimVerificationOutcome> {
    if (!WEATHER_CONTEXT_PATTERN.test(claim.claim)) {
      return {
        kind: 'unavailable',
        sourceName: null,
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        details: 'Claim does not request weather context.',
        limitationReason: 'Open-Meteo applies to weather context only.',
      };
    }

    const effectiveLocation = (claim.location ?? locationHint)?.trim() || null;
    if (!effectiveLocation) {
      return {
        kind: 'unavailable',
        sourceName: 'Open-Meteo (Model-Derived Weather Context Only)',
        sourceUrl: null,
        coverageScope: 'Global gridded weather model',
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: 'No location provided for Open-Meteo weather context.',
        limitationReason: 'Location required for geocoding and weather lookup.',
      };
    }

    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(effectiveLocation)}&count=1&format=json`;
    const geoRes = await this.httpClient.fetchJson(geoUrl, GeocodingResponseSchema, {
      budgetDeadlineMs,
    });
    if (!geoRes.ok) {
      return {
        kind: geoRes.kind,
        sourceName: 'Open-Meteo (Model-Derived Weather Context Only)',
        sourceUrl: geoUrl,
        coverageScope: 'Global gridded weather model',
        retrievedAtIso: geoRes.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: geoRes.message,
        limitationReason: `Open-Meteo geocoding failed (${geoRes.errorCode}).`,
      };
    }

    const match = geoRes.data.results?.[0];
    if (!match) {
      return {
        kind: 'empty',
        sourceName: 'Open-Meteo (Model-Derived Weather Context Only)',
        sourceUrl: geoUrl,
        coverageScope: 'Global gridded weather model',
        retrievedAtIso: geoRes.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: `Open-Meteo geocoding found no coordinates for "${effectiveLocation}".`,
        limitationReason: 'Location could not be geocoded.',
      };
    }

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${match.latitude}&longitude=${match.longitude}` +
      `&current=temperature_2m,precipitation,wind_speed_10m,weather_code&timezone=UTC`;

    const weatherRes = await this.httpClient.fetchJson(
      forecastUrl,
      ForecastResponseSchema,
      { budgetDeadlineMs },
    );
    if (!weatherRes.ok) {
      return {
        kind: weatherRes.kind,
        sourceName: 'Open-Meteo (Model-Derived Weather Context Only)',
        sourceUrl: forecastUrl,
        coverageScope: `${match.name}${match.country ? `, ${match.country}` : ''}`,
        retrievedAtIso: weatherRes.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: weatherRes.message,
        limitationReason: `Open-Meteo forecast query failed (${weatherRes.errorCode}).`,
      };
    }

    const current = weatherRes.data.current;
    if (!current || Number.isNaN(Date.parse(current.time))) {
      return {
        kind: 'malformed',
        sourceName: 'Open-Meteo (Model-Derived Weather Context Only)',
        sourceUrl: forecastUrl,
        coverageScope: `${match.name}${match.country ? `, ${match.country}` : ''}`,
        retrievedAtIso: weatherRes.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: 'Open-Meteo response lacked valid current weather timestamp.',
        limitationReason: 'Missing or invalid model timestamp.',
      };
    }

    const modelTimeMs = Date.parse(current.time);
    if (modelTimeMs > this.now()) {
      return {
        kind: 'unavailable',
        sourceName: 'Open-Meteo (Model-Derived Weather Context Only)',
        sourceUrl: forecastUrl,
        coverageScope: `${match.name}${match.country ? `, ${match.country}` : ''}`,
        retrievedAtIso: weatherRes.retrievedAtIso,
        eventOrPublishedAtIso: current.time,
        details: 'Open-Meteo returned a future timestamp.',
        limitationReason: 'Future timestamp cannot be used as current weather context.',
      };
    }

    return {
      kind: 'unavailable',
      sourceName: 'Open-Meteo (Model-Derived Weather Context Only)',
      sourceUrl: forecastUrl,
      coverageScope: `${match.name}${match.country ? `, ${match.country}` : ''}`,
      retrievedAtIso: weatherRes.retrievedAtIso,
      eventOrPublishedAtIso: current.time,
      details: `Model-derived context (${current.time}): temp ${current.temperature_2m ?? '?'}°C, precip ${current.precipitation ?? '?'}mm, wind ${current.wind_speed_10m ?? '?'} km/h.`,
      limitationReason:
        'Open-Meteo provides model-derived weather context only (not guaranteed direct local observations or official alerts) and cannot verify emergencies or flooding.',
    };
  }
}
