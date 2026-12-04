import type { NextResponse } from 'next/server';
import {
  createDefaultActionPlanService,
  getSharedRateLimiter,
} from '@/infrastructure/composition/analyze-composition';
import { createAnalyzePostHandler } from '@/infrastructure/composition/analyze-handler';

export async function POST(request: Request): Promise<NextResponse> {
  const handler = createAnalyzePostHandler({
    actionPlanService: createDefaultActionPlanService(),
    rateLimiter: getSharedRateLimiter(),
  });
  return handler(request);
}
