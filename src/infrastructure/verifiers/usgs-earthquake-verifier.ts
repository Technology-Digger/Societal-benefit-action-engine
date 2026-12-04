import 'server-only';
import { z } from 'zod';
import type { ClaimVerificationOutcome } from '@/domain/evidence-engine';
import type { HttpVerificationClient } from '@/infrastructure/verifiers/http-client';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const UsgsFeatureSchema = z.object({
  id: z.string().optional(),
  properties: z.object({
    mag: z.number().nullable(),
    place: z.string().nullable(),
    time: z.number().nullable(),
    title: z.string().optional(),
    url: z.string().optional(),
  }),
});

export const UsgsEarthquakeResponseSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(UsgsFeatureSchema),
});

const EARTHQUAKE_CLAIM_PATTERN =
  /\b(earthquake|quake|tremor|seismic|aftershock|magnitude)\b/i;

function parseClaimDateWindow(
  eventTime: string | null,
): { startIso: string; endIso: string } | null {
  if (!eventTime) return null;
  const trimmed = eventTime.trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return {
      startIso: `${trimmed}T00:00:00Z`,
      endIso: `${trimmed}T23:59:59Z`,
    };
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedMs)) {
    // Explicit timestamp: use that exact calendar UTC day
    const d = new Date(parsedMs);
    const day = d.toISOString().slice(0, 10);
    return {
      startIso: `${day}T00:00:00Z`,
      endIso: `${day}T23:59:59Z`,
    };
  }

  return null;
}

export class UsgsEarthquakeVerifier {
  private readonly httpClient: HttpVerificationClient;
  private readonly now: () => number;

  constructor(
    httpClient: HttpVerificationClient,
    now: () => number = () => Date.now(),
  ) {
    this.httpClient = httpClient;
    this.now = now;
  }

  async verify(
    claim: ClaimToVerify,
    locationHint: string | null,
    budgetDeadlineMs?: number,
  ): Promise<ClaimVerificationOutcome> {
    if (!EARTHQUAKE_CLAIM_PATTERN.test(claim.claim)) {
      return {
        kind: 'unavailable',
        sourceName: null,
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        details: 'Claim does not describe a seismic/earthquake event.',
        limitationReason: 'USGS verifier applies only to earthquake occurrence claims.',
      };
    }

    const window = parseClaimDateWindow(claim.eventTime);
    if (!window) {
      return {
        kind: 'unavailable',
        sourceName: 'USGS Earthquake Hazards Program (earthquake.usgs.gov)',
        sourceUrl: null,
        coverageScope: 'Global seismic catalog',
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: 'Claim lacks a deterministic date/time for USGS catalog query.',
        limitationReason:
          'Explicit ISO date/time is required to match historical or recent USGS earthquake records without guessing.',
      };
    }

    const effectiveLocation = (claim.location ?? locationHint)?.trim() || null;
    if (!effectiveLocation) {
      return {
        kind: 'unavailable',
        sourceName: 'USGS Earthquake Hazards Program (earthquake.usgs.gov)',
        sourceUrl: null,
        coverageScope: 'Global seismic catalog',
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: 'Claim lacks a location for USGS seismic matching.',
        limitationReason: 'Location is required to match a global earthquake event.',
      };
    }

    const url =
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
      `&starttime=${encodeURIComponent(window.startIso)}` +
      `&endtime=${encodeURIComponent(window.endIso)}` +
      `&minmagnitude=2.5&limit=50`;

    const res = await this.httpClient.fetchJson(url, UsgsEarthquakeResponseSchema, {
      budgetDeadlineMs,
    });
    if (!res.ok) {
      return {
        kind: res.kind,
        sourceName: 'USGS Earthquake Hazards Program (earthquake.usgs.gov)',
        sourceUrl: url,
        coverageScope: 'Global seismic catalog',
        retrievedAtIso: res.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: res.message,
        limitationReason: `USGS query failed (${res.errorCode}).`,
      };
    }

    const locationTokens = effectiveLocation
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((t) => t.length >= 3);

    const nowMs = this.now();
    const matched = res.data.features.find((f) => {
      const place = f.properties.place?.toLowerCase() ?? '';
      const timeMs = f.properties.time;
      if (timeMs === null || timeMs > nowMs) return false;
      return locationTokens.some((tok) => place.includes(tok));
    });

    if (!matched || matched.properties.time === null) {
      return {
        kind: 'empty',
        sourceName: 'USGS Earthquake Hazards Program (earthquake.usgs.gov)',
        sourceUrl: url,
        coverageScope: 'Global seismic catalog',
        retrievedAtIso: res.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: `No matching USGS earthquake record found near "${effectiveLocation}" for ${window.startIso.slice(0, 10)}.`,
        limitationReason:
          'No matching catalog record found for the specified date and location token; micro-tremors (<2.5M) are excluded.',
      };
    }

    const eventIso = new Date(matched.properties.time).toISOString();
    return {
      kind: 'verified',
      sourceName: 'USGS Earthquake Hazards Program (earthquake.usgs.gov)',
      sourceUrl: url,
      coverageScope: 'Global seismic catalog',
      retrievedAtIso: res.retrievedAtIso,
      eventOrPublishedAtIso: eventIso,
      freshnessOverride: 'CURRENT',
      details: `USGS seismic event M${matched.properties.mag ?? '?'} near ${matched.properties.place ?? effectiveLocation} at ${eventIso}.`,
      limitationReason:
        'USGS verifies seismic occurrence only; it does not verify building damage, casualties, or local impact.',
    };
  }
}
