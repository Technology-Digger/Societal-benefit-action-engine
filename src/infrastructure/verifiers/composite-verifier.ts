import 'server-only';
import type {
  ClaimVerificationOutcome,
  ClaimVerifierPort,
} from '@/domain/evidence-engine';
import { GdacsVerifier } from '@/infrastructure/verifiers/gdacs-verifier';
import {
  DEFAULT_VERIFIER_BUDGET_MS,
  HttpVerificationClient,
} from '@/infrastructure/verifiers/http-client';
import {
  NwsAlertsVerifier,
  resolveUsStateCode,
} from '@/infrastructure/verifiers/nws-alerts-verifier';
import { OpenMeteoContextVerifier } from '@/infrastructure/verifiers/open-meteo-verifier';
import { UsgsEarthquakeVerifier } from '@/infrastructure/verifiers/usgs-earthquake-verifier';
import type { ClaimToVerify } from '@/shared/schemas/analysis';

const EARTHQUAKE_PATTERN =
  /\b(earthquake|quake|tremor|seismic|aftershock|magnitude)\b/i;
const MACRO_DISASTER_PATTERN =
  /\b(cyclone|hurricane|typhoon|flood|flooding|floodwater|volcano|eruption|wildfire|forest fire|drought)\b/i;
const WEATHER_PATTERN =
  /\b(weather|rain|storm|wind|temperature|heat|cold|snow|fog|forecast)\b/i;

export interface CompositeClaimVerifierOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  totalBudgetMs?: number;
  maxConcurrency?: number;
  httpClient?: HttpVerificationClient;
}

class ConcurrencySemaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
      });
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

function makeNotCheckedOutcome(reason: string): ClaimVerificationOutcome {
  return {
    kind: 'not_checked',
    sourceName: null,
    sourceUrl: null,
    coverageScope: null,
    retrievedAtIso: null,
    eventOrPublishedAtIso: null,
    details: 'No external verification check was executed for this claim.',
    limitationReason: reason,
  };
}

export class CompositeClaimVerifier implements ClaimVerifierPort {
  private readonly now: () => number;
  private readonly totalBudgetMs: number;
  private readonly semaphore: ConcurrencySemaphore;
  private readonly nws: NwsAlertsVerifier;
  private readonly usgs: UsgsEarthquakeVerifier;
  private readonly gdacs: GdacsVerifier;
  private readonly openMeteo: OpenMeteoContextVerifier;
  // Deduplicate identical claim lookups within an instance/analysis lifecycle
  private readonly dedupeMap = new Map<string, Promise<ClaimVerificationOutcome>>();

  constructor(options: CompositeClaimVerifierOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.totalBudgetMs = options.totalBudgetMs ?? DEFAULT_VERIFIER_BUDGET_MS;
    this.semaphore = new ConcurrencySemaphore(
      Math.max(1, options.maxConcurrency ?? 3),
    );
    const client =
      options.httpClient ??
      new HttpVerificationClient({
        fetchImpl: options.fetchImpl,
        now: this.now,
      });

    this.nws = new NwsAlertsVerifier(client, this.now);
    this.usgs = new UsgsEarthquakeVerifier(client, this.now);
    this.gdacs = new GdacsVerifier(client, this.now);
    this.openMeteo = new OpenMeteoContextVerifier(client, this.now);
  }

  async verifyClaim(
    claim: ClaimToVerify,
    locationHint: string | null,
  ): Promise<ClaimVerificationOutcome> {
    if (
      claim.claimType === 'traffic_condition' ||
      claim.claimType === 'civic_infrastructure' ||
      claim.claimType === 'medical_fact'
    ) {
      return makeNotCheckedOutcome(
        `No authoritative external verification source is integrated for "${claim.claimType}" claims.`,
      );
    }

    const effectiveLocation = (claim.location ?? locationHint)?.trim() || '';
    const dedupeKey = [
      claim.claimType,
      claim.claim.trim().toLowerCase(),
      effectiveLocation.toLowerCase(),
      claim.eventTime ?? '',
    ].join('|');

    const existing = this.dedupeMap.get(dedupeKey);
    if (existing) {
      return existing;
    }

    const budgetDeadlineMs = this.now() + this.totalBudgetMs;
    const task = this.semaphore.run(() =>
      this.routeAndVerify(claim, locationHint, budgetDeadlineMs),
    );
    this.dedupeMap.set(dedupeKey, task);

    try {
      return await task;
    } catch {
      this.dedupeMap.delete(dedupeKey);
      return {
        kind: 'unavailable',
        sourceName: null,
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: 'External verification failed unexpectedly.',
        limitationReason: 'Unexpected verifier error.',
      };
    }
  }

  private async routeAndVerify(
    claim: ClaimToVerify,
    locationHint: string | null,
    budgetDeadlineMs: number,
  ): Promise<ClaimVerificationOutcome> {
    if (this.now() >= budgetDeadlineMs) {
      return {
        kind: 'unavailable',
        sourceName: null,
        sourceUrl: null,
        coverageScope: null,
        retrievedAtIso: new Date(this.now()).toISOString(),
        eventOrPublishedAtIso: null,
        details: 'Verification skipped because overall time budget was exhausted.',
        limitationReason: 'Overall verification time budget exhausted.',
      };
    }

    // 1. Seismic claims -> USGS Earthquake
    if (EARTHQUAKE_PATTERN.test(claim.claim)) {
      return this.usgs.verify(claim, locationHint, budgetDeadlineMs);
    }

    // 2. Hazard alerts & public announcements
    if (
      claim.claimType === 'hazard_alert' ||
      claim.claimType === 'public_announcement'
    ) {
      const effectiveLocation = claim.location ?? locationHint;
      const usState = resolveUsStateCode(effectiveLocation);

      if (usState) {
        const nwsOutcome = await this.nws.verify(
          claim,
          locationHint,
          budgetDeadlineMs,
        );
        if (nwsOutcome.kind === 'verified' || nwsOutcome.kind === 'contradicted') {
          return nwsOutcome;
        }
        if (
          MACRO_DISASTER_PATTERN.test(claim.claim) &&
          this.now() < budgetDeadlineMs
        ) {
          const gdacsOutcome = await this.gdacs.verify(
            claim,
            locationHint,
            budgetDeadlineMs,
          );
          if (gdacsOutcome.kind === 'verified') {
            return gdacsOutcome;
          }
        }
        return nwsOutcome;
      }

      if (MACRO_DISASTER_PATTERN.test(claim.claim)) {
        const gdacsOutcome = await this.gdacs.verify(
          claim,
          locationHint,
          budgetDeadlineMs,
        );
        if (gdacsOutcome.kind === 'verified') {
          return gdacsOutcome;
        }
        if (WEATHER_PATTERN.test(claim.claim) && this.now() < budgetDeadlineMs) {
          const contextOutcome = await this.openMeteo.verify(
            claim,
            locationHint,
            budgetDeadlineMs,
          );
          return {
            ...gdacsOutcome,
            details: `${gdacsOutcome.details} | Context: ${contextOutcome.details}`,
            limitationReason: `${gdacsOutcome.limitationReason ?? ''} ${contextOutcome.limitationReason ?? ''}`.trim(),
          };
        }
        return gdacsOutcome;
      }

      if (WEATHER_PATTERN.test(claim.claim)) {
        // Supporting weather context only — OpenMeteoContextVerifier never returns 'verified'
        return this.openMeteo.verify(claim, locationHint, budgetDeadlineMs);
      }

      return makeNotCheckedOutcome(
        'No integrated authoritative feed matches this alert category and region.',
      );
    }

    return makeNotCheckedOutcome(
      `Claim type "${claim.claimType}" is not supported by automated external verification.`,
    );
  }
}
