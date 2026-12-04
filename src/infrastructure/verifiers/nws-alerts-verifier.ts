import 'server-only';
import { z } from 'zod';
import type { ClaimVerificationOutcome } from '@/domain/evidence-engine';
import type { HttpVerificationClient } from '@/infrastructure/verifiers/http-client';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const NwsFeatureSchema = z.object({
  id: z.string().optional(),
  properties: z.object({
    event: z.string().min(1),
    status: z.string().min(1),
    messageType: z.string().optional(),
    severity: z.string().optional(),
    sent: z.string().optional(),
    effective: z.string().optional(),
    expires: z.string().optional(),
    areaDesc: z.string().optional(),
    headline: z.string().nullable().optional(),
  }),
});

export const NwsAlertsResponseSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(NwsFeatureSchema),
});

export type NwsAlertsResponse = z.infer<typeof NwsAlertsResponseSchema>;

const US_STATE_CODES = new Set([
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ',
  'NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT',
  'VA','WA','WV','WI','WY','DC','PR','VI','GU','AS','MP',
]);

const US_STATE_NAMES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS',
  missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
  'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK',
  oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI',
  wyoming: 'WY', 'district of columbia': 'DC',
};

const NON_US_COUNTRIES = /\b(india|uk|united kingdom|england|scotland|canada|australia|germany|france|japan|china|brazil|mexico|pakistan|bangladesh|kolkata|delhi|mumbai|london|toronto)\b/i;

export function resolveUsStateCode(locationText: string | null): string | null {
  if (!locationText || locationText.trim().length === 0) return null;
  if (NON_US_COUNTRIES.test(locationText)) return null;

  const lower = locationText.toLowerCase();
  for (const [name, code] of Object.entries(US_STATE_NAMES)) {
    if (new RegExp(`\\b${name}\\b`, 'i').test(lower)) {
      return code;
    }
  }

  const commaCodeMatch = locationText.match(/,\s*([A-Z]{2})\b/);
  if (commaCodeMatch?.[1] && US_STATE_CODES.has(commaCodeMatch[1])) {
    return commaCodeMatch[1];
  }

  return null;
}

const COOLDOWN_MS = 30_000;

export class NwsAlertsVerifier {
  private readonly httpClient: HttpVerificationClient;
  private readonly now: () => number;
  // Process-local 30s query cache/cooldown per NWS recommendation (not distributed across serverless instances).
  private readonly areaCache = new Map<
    string,
    { cachedAtMs: number; retrievedAtIso: string; data: NwsAlertsResponse }
  >();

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
        details: 'Claim type is outside NWS Alerts verification scope.',
        limitationReason: 'NWS Alerts applies only to weather hazard_alert and public_announcement claims.',
      };
    }

    const effectiveLocation = claim.location ?? locationHint;
    if (!effectiveLocation) {
      return {
        kind: 'unavailable',
        sourceName: 'NOAA / National Weather Service (api.weather.gov)',
        sourceUrl: null,
        coverageScope: 'United States and territories only',
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: 'No location available to query NWS state alerts.',
        limitationReason: 'US state or coordinates required for NWS alert lookup.',
      };
    }

    const stateCode = resolveUsStateCode(effectiveLocation);
    if (!stateCode) {
      return {
        kind: 'unsupported_region',
        sourceName: 'NOAA / National Weather Service (api.weather.gov)',
        sourceUrl: null,
        coverageScope: 'United States and territories only',
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: `Location "${effectiveLocation}" is outside supported US NWS state coverage.`,
        limitationReason: 'NWS Alerts covers US states and territories only.',
      };
    }

    const url = `https://api.weather.gov/alerts/active?area=${encodeURIComponent(stateCode)}`;
    const currentMs = this.now();
    const cached = this.areaCache.get(stateCode);

    let data: NwsAlertsResponse;
    let retrievedAtIso: string;

    if (cached && currentMs - cached.cachedAtMs < COOLDOWN_MS) {
      data = cached.data;
      retrievedAtIso = cached.retrievedAtIso;
    } else {
      const res = await this.httpClient.fetchJson(url, NwsAlertsResponseSchema, {
        budgetDeadlineMs,
      });
      if (!res.ok) {
        return {
          kind: res.kind,
          sourceName: 'NOAA / National Weather Service (api.weather.gov)',
          sourceUrl: url,
          coverageScope: `US State: ${stateCode}`,
          retrievedAtIso: res.retrievedAtIso,
          eventOrPublishedAtIso: null,
          details: res.message,
          limitationReason: `NWS query failed (${res.errorCode}).`,
        };
      }
      data = res.data;
      retrievedAtIso = res.retrievedAtIso;
      this.areaCache.set(stateCode, {
        cachedAtMs: currentMs,
        retrievedAtIso,
        data,
      });
    }

    const claimLower = claim.claim.toLowerCase();
    const nowDate = new Date(this.now());

    const activeValidMatches = data.features.filter((feature) => {
      const p = feature.properties;
      if (p.status !== 'Actual' || p.messageType === 'Cancel') {
        return false;
      }
      // Require explicit, valid, unexpired `expires` timestamp (no arbitrary 6h fallback).
      if (!p.expires) {
        return false;
      }
      const expiresMs = Date.parse(p.expires);
      if (Number.isNaN(expiresMs) || expiresMs <= nowDate.getTime()) {
        return false;
      }
      if (p.effective) {
        const effMs = Date.parse(p.effective);
        if (!Number.isNaN(effMs) && effMs > nowDate.getTime()) {
          return false;
        }
      }
      const eventWords = p.event.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
      return eventWords.some((word) => claimLower.includes(word));
    });

    if (activeValidMatches.length === 0) {
      return {
        kind: 'empty',
        sourceName: 'NOAA / National Weather Service (api.weather.gov)',
        sourceUrl: url,
        coverageScope: `US State: ${stateCode}`,
        retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: `No matching active, unexpired NWS alert found in ${stateCode}.`,
        limitationReason:
          'Absence of an active NWS alert does not prove the absence of a physical hazard (excludes SPC/Tornado Watch scope and alerts lacking valid expiry metadata).',
      };
    }

    const matched = activeValidMatches[0]!.properties;
    const eventTimeIso = matched.effective ?? matched.sent ?? null;
    if (!eventTimeIso || Number.isNaN(Date.parse(eventTimeIso))) {
      return {
        kind: 'unavailable',
        sourceName: 'NOAA / National Weather Service (api.weather.gov)',
        sourceUrl: url,
        coverageScope: `US State: ${stateCode}`,
        retrievedAtIso,
        eventOrPublishedAtIso: null,
        details: `NWS returned "${matched.event}" without a valid effective/sent timestamp.`,
        limitationReason: 'Missing critical alert timestamp; cannot verify.',
      };
    }

    return {
      kind: 'verified',
      sourceName: 'NOAA / National Weather Service (api.weather.gov)',
      sourceUrl: url,
      coverageScope: `US State: ${stateCode}${matched.areaDesc ? ` (${matched.areaDesc.slice(0, 80)})` : ''}`,
      retrievedAtIso,
      eventOrPublishedAtIso: eventTimeIso,
      freshnessOverride: 'CURRENT',
      details: `Active NWS ${matched.event} (expires ${matched.expires}).`,
      limitationReason:
        'State-level NWS alert verified; verify exact street/county polygon before taking local action.',
    };
  }
}
