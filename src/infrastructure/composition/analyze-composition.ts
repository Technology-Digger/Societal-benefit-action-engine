import 'server-only';
import { ActionPlanService } from '@/application/action-plan-service';
import { GeminiExtractionAdapter } from '@/infrastructure/gemini/gemini-adapter';
import { InMemoryRateLimiter } from '@/infrastructure/security/rate-limiter';
import { CompositeClaimVerifier } from '@/infrastructure/verifiers/composite-verifier';

let sharedRateLimiter: InMemoryRateLimiter | undefined;

export function getSharedRateLimiter(): InMemoryRateLimiter {
  if (!sharedRateLimiter) {
    sharedRateLimiter = new InMemoryRateLimiter({
      maxRequests: 20,
      windowMs: 60_000,
      maxTrackedKeys: 1000,
    });
  }
  return sharedRateLimiter;
}

export function createDefaultActionPlanService(): ActionPlanService {
  const extractionPort = new GeminiExtractionAdapter();
  const verifierPort = new CompositeClaimVerifier();
  return new ActionPlanService({
    extractionPort,
    verifierPort,
  });
}
