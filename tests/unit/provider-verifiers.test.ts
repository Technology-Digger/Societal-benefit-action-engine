// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { GdacsVerifier } from '@/infrastructure/verifiers/gdacs-verifier';
import { HttpVerificationClient } from '@/infrastructure/verifiers/http-client';
import { NwsAlertsVerifier } from '@/infrastructure/verifiers/nws-alerts-verifier';
import { OpenMeteoContextVerifier } from '@/infrastructure/verifiers/open-meteo-verifier';
import { UsgsEarthquakeVerifier } from '@/infrastructure/verifiers/usgs-earthquake-verifier';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const NOW_MS = Date.parse('2026-12-05T00:00:00.000Z');

function makeClient(fetchImpl: typeof fetch) {
  return new HttpVerificationClient({
    fetchImpl,
    now: () => NOW_MS,
    maxRetries: 0,
  });
}

describe('Phase 3 external provider adapters (mocked)', () => {
  describe('NwsAlertsVerifier', () => {
    const usFloodClaim: ClaimToVerify = {
      id: 'c-nws-1',
      claim: 'Flash flood warning is active in Austin.',
      claimType: 'hazard_alert',
      location: 'Austin, Texas',
      eventTime: null,
      sourceHint: null,
    };

    it('verifies active unexpired US NWS alert and deduplicates repeated queries within 30s cooldown', async () => {
      const fetchMock = vi.fn(async () =>
        new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                properties: {
                  event: 'Flash Flood Warning',
                  status: 'Actual',
                  messageType: 'Alert',
                  effective: '2026-12-04T22:00:00Z',
                  expires: '2026-12-05T04:00:00Z',
                  areaDesc: 'Travis County, TX',
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

      let now = NOW_MS;
      const client = new HttpVerificationClient({
        fetchImpl: fetchMock as typeof fetch,
        now: () => now,
      });
      const verifier = new NwsAlertsVerifier(client, () => now);

      const first = await verifier.verify(usFloodClaim, null);
      expect(first.kind).toBe('verified');
      expect(first.eventOrPublishedAtIso).toBe('2026-12-04T22:00:00Z');

      now += 10_000; // Within 30s cooldown
      const second = await verifier.verify(usFloodClaim, null);
      expect(second.kind).toBe('verified');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('treats empty NWS result as empty/unavailable (never CONTRADICTED) and rejects missing expires', async () => {
      const emptyVerifier = new NwsAlertsVerifier(
        makeClient((async () =>
          new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), {
            status: 200,
          })) as typeof fetch),
        () => NOW_MS,
      );
      const emptyRes = await emptyVerifier.verify(usFloodClaim, null);
      expect(emptyRes.kind).toBe('empty');
      expect(emptyRes.limitationReason).toContain('does not prove');

      const noExpiryVerifier = new NwsAlertsVerifier(
        makeClient((async () =>
          new Response(
            JSON.stringify({
              type: 'FeatureCollection',
              features: [
                {
                  properties: {
                    event: 'Flash Flood Warning',
                    status: 'Actual',
                    effective: '2026-12-04T22:00:00Z',
                  },
                },
              ],
            }),
            { status: 200 },
          )) as typeof fetch),
        () => NOW_MS,
      );
      const noExpRes = await noExpiryVerifier.verify(usFloodClaim, null);
      expect(noExpRes.kind).toBe('empty');
    });

    it('returns unsupported_region for non-US locations like India', async () => {
      const fetchMock = vi.fn();
      const verifier = new NwsAlertsVerifier(
        makeClient(fetchMock as typeof fetch),
        () => NOW_MS,
      );
      const res = await verifier.verify(
        { ...usFloodClaim, location: 'Kolkata, India' },
        null,
      );
      expect(res.kind).toBe('unsupported_region');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('UsgsEarthquakeVerifier', () => {
    it('verifies historical earthquake occurrence when date and location match, without 24h cutoff', async () => {
      const fetchMock = vi.fn(async () =>
        new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                id: 'us6000jllz',
                properties: {
                  mag: 7.8,
                  place: '26 km ENE of Nurdağı, Turkey',
                  time: Date.parse('2023-02-06T01:17:34.000Z'),
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

      const verifier = new UsgsEarthquakeVerifier(
        makeClient(fetchMock as typeof fetch),
        () => NOW_MS,
      );

      const res = await verifier.verify(
        {
          id: 'c-eq-1',
          claim: 'A major earthquake struck Turkey.',
          claimType: 'hazard_alert',
          location: 'Turkey',
          eventTime: '2023-02-06',
          sourceHint: null,
        },
        null,
      );

      expect(res.kind).toBe('verified');
      expect(res.eventOrPublishedAtIso).toBe('2023-02-06T01:17:34.000Z');
      expect(res.limitationReason).toContain('seismic occurrence only');
    });

    it('returns unavailable when claim lacks deterministic date/time', async () => {
      const fetchMock = vi.fn();
      const verifier = new UsgsEarthquakeVerifier(
        makeClient(fetchMock as typeof fetch),
        () => NOW_MS,
      );
      const res = await verifier.verify(
        {
          id: 'c-eq-2',
          claim: 'There was an earthquake recently.',
          claimType: 'hazard_alert',
          location: 'Japan',
          eventTime: 'recently',
          sourceHint: null,
        },
        null,
      );
      expect(res.kind).toBe('unavailable');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('GdacsVerifier', () => {
    it('verifies active macro disaster and discloses regional scope limitation', async () => {
      const fetchMock = vi.fn(async () =>
        new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                properties: {
                  eventtype: 'TC',
                  alertlevel: 'Orange',
                  country: 'India',
                  fromdate: '2026-12-03T00:00:00Z',
                  todate: '2026-12-04T20:00:00Z',
                  iscurrent: true,
                  name: 'Cyclone Example',
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

      const verifier = new GdacsVerifier(
        makeClient(fetchMock as typeof fetch),
        () => NOW_MS,
      );
      const res = await verifier.verify(
        {
          id: 'c-gdacs-1',
          claim: 'Tropical cyclone affecting coastal India.',
          claimType: 'hazard_alert',
          location: 'West Bengal, India',
          eventTime: null,
          sourceHint: null,
        },
        null,
      );

      expect(res.kind).toBe('verified');
      expect(res.limitationReason).toContain('macro-disaster');
    });

    it('does not treat ended historical GDACS event as current even if search range includes now', async () => {
      const fetchMock = vi.fn(async () =>
        new Response(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                properties: {
                  eventtype: 'FL',
                  alertlevel: 'Green',
                  country: 'India',
                  fromdate: '2026-11-20T00:00:00Z',
                  todate: '2026-11-25T00:00:00Z',
                  iscurrent: false,
                  name: 'Past Flood',
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

      const verifier = new GdacsVerifier(
        makeClient(fetchMock as typeof fetch),
        () => NOW_MS,
      );
      const res = await verifier.verify(
        {
          id: 'c-gdacs-2',
          claim: 'Flood in India.',
          claimType: 'hazard_alert',
          location: 'India',
          eventTime: null,
          sourceHint: null,
        },
        null,
      );
      expect(res.kind).toBe('unavailable');
    });
  });

  describe('OpenMeteoContextVerifier', () => {
    it('NEVER returns verified even on valid weather response (context-only)', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              results: [{ name: 'Kolkata', latitude: 22.57, longitude: 88.36, country: 'India' }],
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              current: {
                time: '2026-12-04T23:45',
                temperature_2m: 22.1,
                precipitation: 12.4,
                wind_speed_10m: 18.0,
              },
            }),
            { status: 200 },
          ),
        );

      const verifier = new OpenMeteoContextVerifier(
        makeClient(fetchMock as typeof fetch),
        () => NOW_MS,
      );
      const res = await verifier.verify(
        {
          id: 'c-om-1',
          claim: 'Heavy rain and storm weather reported in Kolkata.',
          claimType: 'hazard_alert',
          location: 'Kolkata',
          eventTime: null,
          sourceHint: null,
        },
        null,
      );

      expect(res.kind).toBe('unavailable');
      expect(res.details).toContain('22.1');
      expect(res.limitationReason).toContain('model-derived weather context only');
    });
  });
});
