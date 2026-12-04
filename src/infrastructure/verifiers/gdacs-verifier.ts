import 'server-only';
import { z } from 'zod';
import type { ClaimVerificationOutcome } from '@/domain/evidence-engine';
import type { HttpVerificationClient } from '@/infrastructure/verifiers/http-client';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const GdacsFeatureSchema = z.object({
  properties: z.object({
    eventtype: z.string().min(1),
    eventid: z.union([z.number(), z.string()]).optional(),
    alertlevel: z.string().optional(),
    country: z.string().nullable().optional(),
    fromdate: z.string().optional(),
    todate: z.string().optional(),
    iscurrent: z.union([z.boolean(), z.string()]).optional(),
    name: z.string().optional(),
    description: z.string().optional(),
  }),
});

export const GdacsResponseSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(GdacsFeatureSchema),
});

function mapClaimToGdacsEventType(claimText: string): string | null {
  if (/\b(cyclone|hurricane|typhoon)\b/i.test(claimText)) return 'TC';
  if (/\b(flood|flooding|floodwater)\b/i.test(claimText)) return 'FL';
  if (/\b(earthquake|quake)\b/i.test(claimText)) return 'EQ';
  if (/\b(volcano|eruption)\b/i.test(claimText)) return 'VO';
  if (/\b(wildfire|forest fire)\b/i.test(claimText)) return 'WF';
  if (/\b(drought)\b/i.test(claimText)) return 'DR';
  return null;
}

export class GdacsVerifier {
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
    if (
      claim.claimType !== 'hazard_alert' &&
      claim.claimType !== 'public_announcement'
    ) {
      return {
        kind: 'unavailable',
        sourceName: null,
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        details: 'Claim type is outside GDACS macro-disaster scope.',
        limitationReason: 'GDACS applies only to macro disaster alerts.',
      };
    }

    const eventType = mapClaimToGdacsEventType(claim.claim);
    const effectiveLocation = (claim.location ?? locationHint)?.trim() || null;

    if (!eventType || !effectiveLocation) {
      return {
        kind: 'unavailable',
        sourceName: 'Global Disaster Alert and Coordination System (GDACS)',
        sourceUrl: null,
        coverageScope: 'Global macro-disaster alerts',
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: 'Insufficient disaster type or country/region metadata for GDACS lookup.',
        limitationReason: 'Requires explicit disaster category and region/country.',
      };
    }

    const nowDate = new Date(this.now());
    const toDateStr = nowDate.toISOString().slice(0, 10);
    const fromDateStr = new Date(this.now() - 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const url =
      `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH` +
      `?eventlist=${encodeURIComponent(eventType)}` +
      `&fromdate=${fromDateStr}&todate=${toDateStr}&pagesize=25`;

    const res = await this.httpClient.fetchJson(url, GdacsResponseSchema, {
      budgetDeadlineMs,
    });
    if (!res.ok) {
      return {
        kind: res.kind,
        sourceName: 'Global Disaster Alert and Coordination System (GDACS)',
        sourceUrl: url,
        coverageScope: 'Global macro-disaster alerts',
        retrievedAtIso: res.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: res.message,
        limitationReason: `GDACS query failed (${res.errorCode}).`,
      };
    }

    const locTokens = effectiveLocation
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((t) => t.length >= 3);

    const matched = res.data.features.find((f) => {
      const p = f.properties;
      if (p.eventtype !== eventType) return false;
      const country = (p.country ?? '').toLowerCase();
      const name = (p.name ?? '').toLowerCase();
      return locTokens.some((tok) => country.includes(tok) || name.includes(tok));
    });

    if (!matched) {
      return {
        kind: 'empty',
        sourceName: 'Global Disaster Alert and Coordination System (GDACS)',
        sourceUrl: url,
        coverageScope: 'Global macro-disaster alerts',
        retrievedAtIso: res.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: `No matching GDACS ${eventType} event found for "${effectiveLocation}".`,
        limitationReason:
          'GDACS tracks major macro-disasters only; absence of a GDACS record does not rule out local incidents.',
      };
    }

    const props = matched.properties;
    const eventTimeIso = props.todate ?? props.fromdate ?? null;
    if (!eventTimeIso || Number.isNaN(Date.parse(eventTimeIso))) {
      return {
        kind: 'unavailable',
        sourceName: 'Global Disaster Alert and Coordination System (GDACS)',
        sourceUrl: url,
        coverageScope: `GDACS Region: ${props.country ?? effectiveLocation}`,
        retrievedAtIso: res.retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: 'GDACS event record lacked valid event timestamps.',
        limitationReason: 'Missing critical event timestamp; cannot verify.',
      };
    }

    const parsedEventMs = Date.parse(eventTimeIso);
    if (parsedEventMs > this.now()) {
      return {
        kind: 'unavailable',
        sourceName: 'Global Disaster Alert and Coordination System (GDACS)',
        sourceUrl: url,
        coverageScope: `GDACS Region: ${props.country ?? effectiveLocation}`,
        retrievedAtIso: res.retrievedAtIso,
        eventOrPublishedAtIso: eventTimeIso,
        details: 'GDACS event timestamp is in the future.',
        limitationReason: 'Future event timestamp rejected.',
      };
    }

    // Distinguish returned event validity fields (`iscurrent`, `todate`) from search query filters
    const isOngoing =
      props.iscurrent === true ||
      props.iscurrent === 'true' ||
      parsedEventMs >= this.now() - 48 * 60 * 60 * 1000;

    if (!isOngoing) {
      return {
        kind: 'unavailable',
        sourceName: 'Global Disaster Alert and Coordination System (GDACS)',
        sourceUrl: url,
        coverageScope: `GDACS Region: ${props.country ?? effectiveLocation}`,
        retrievedAtIso: res.retrievedAtIso,
        eventOrPublishedAtIso: eventTimeIso,
        details: `Matched historical/ended GDACS ${props.eventtype} event (${props.name ?? 'unnamed'}).`,
        limitationReason: 'GDACS event is no longer current according to event validity fields.',
      };
    }

    return {
      kind: 'verified',
      sourceName: 'Global Disaster Alert and Coordination System (GDACS)',
      sourceUrl: url,
      coverageScope: `GDACS Regional (${props.country ?? effectiveLocation})`,
      retrievedAtIso: res.retrievedAtIso,
      eventOrPublishedAtIso: eventTimeIso,
      freshnessOverride: 'CURRENT',
      details: `Active GDACS ${props.eventtype} alert (level: ${props.alertlevel ?? 'unspecified'}) for ${props.country ?? effectiveLocation}.`,
      limitationReason:
        'GDACS verifies regional macro-disaster occurrence only and does not verify precise street-level or building-level local impact.',
    };
  }
}
