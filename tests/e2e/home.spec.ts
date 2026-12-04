import { expect, test, type Page } from '@playwright/test';

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function buildMockPlan(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: '1.0',
    requestMetadata: {
      requestId: 'req-e2e-001',
      receivedAtIso: '2026-12-05T00:00:00.000Z',
      hasText: true,
      hasTranscript: false,
      attachmentCount: 0,
      mediaTypes: [],
      totalPayloadBytes: 42,
      userLocationHint: 'Oak Street',
    },
    extraction: {
      detectedDomains: ['weather_hazard'],
      primaryIntent: 'Assess flash flood advisory',
      situationSummary: 'Flash flood advisory reported near downtown underpass.',
      entities: {
        locations: ['Oak Street'],
        datesAndTimes: [],
        peopleOrGroupsAtRisk: [],
        symptoms: [],
        medications: [],
        hazards: ['flash flood'],
        organizations: [],
        deadlines: [],
      },
      claimsToVerify: [],
      ambiguitiesAndMissingInfo: [],
      modelInferences: [],
      draftActions: [],
      promptInjectionSignals: { detected: false, notes: [] },
    },
    evidenceClaims: [],
    disclosures: ['AI-extracted summaries are not independently verified facts.'],
    generatedAtIso: '2026-12-05T00:00:01.000Z',
    primaryDomain: 'weather_hazard',
    secondaryDomains: [],
    userReportedStatements: ['Caller reports water rising near Oak Street.'],
    evidenceRecords: [
      {
        evidenceId: 'ev-1',
        claimId: 'claim-1',
        statement: 'Flash flood warning active for downtown area.',
        status: 'VERIFIED',
        sourceName: 'National Weather Service',
        sourceUrl: 'https://api.weather.gov/alerts/active',
        coverageScope: 'Downtown area',
        retrievedAtIso: '2026-12-05T00:00:00.000Z',
        eventOrPublishedAtIso: '2026-12-05T00:00:00.000Z',
        freshness: 'UNKNOWN',
        details: 'Confirmed against NWS active alerts.',
        limitationReason: null,
      },
      {
        evidenceId: 'ev-2',
        claimId: 'claim-2',
        statement: 'Caller reports water rising near Oak Street.',
        status: 'USER_REPORTED',
        sourceName: 'User-provided input',
        sourceUrl: null,
        coverageScope: 'User narrative',
        retrievedAtIso: null,
        eventOrPublishedAtIso: null,
        freshness: 'UNKNOWN',
        details: 'Reported directly by user.',
        limitationReason: 'Not externally verified.',
      },
    ],
    missingInformationAndQuestions: [],
    emergencyScreen: {
      triggered: false,
      highestSeverity: null,
      findings: [],
      escalationNotice: null,
      limitationNotice: 'Automated keyword screening cannot detect every emergency.',
    },
    riskAssessment: {
      level: 'HIGH',
      reasons: ['Standing water near roadway'],
      triggeredRuleIds: ['RISK-HAZARD-HIGH'],
      relatedEvidenceIds: ['ev-1', 'ev-2'],
      insufficientEvidenceDisclosed: false,
    },
    actions: [
      {
        actionId: 'act-1',
        title: 'Avoid flooded underpasses',
        instructions: 'Do not drive or walk through standing water.',
        rationale: 'Deterministic flood safety guidance.',
        priority: 'HIGH',
        authorization: 'SAFE_INFORMATIONAL',
        requiresHumanConfirmation: false,
        relatedEvidenceIds: ['ev-1'],
        triggeredRuleIds: ['POL-INFO-SAFE'],
        safetyLimitation: null,
      },
      {
        actionId: 'act-2',
        title: 'Notify local emergency dispatch',
        instructions: 'Confirm road closure with municipal authorities.',
        rationale: 'External coordination requires human confirmation.',
        priority: 'MEDIUM',
        authorization: 'REQUIRES_CONFIRMATION',
        requiresHumanConfirmation: true,
        relatedEvidenceIds: ['ev-2'],
        triggeredRuleIds: ['POL-CONFIRM-REQ'],
        safetyLimitation: null,
      },
      {
        actionId: 'act-3',
        title: 'Prescribe antibiotic prophylaxis',
        instructions: 'Blocked medical prescription.',
        rationale: 'Medical prescribing is prohibited by safety policy.',
        priority: 'LOW',
        authorization: 'BLOCKED_UNSAFE',
        requiresHumanConfirmation: false,
        relatedEvidenceIds: [],
        triggeredRuleIds: ['POL-MED-BLOCK'],
        safetyLimitation: 'Medical prescribing is prohibited by safety policy.',
      },
    ],
    requiresHumanConfirmation: true,
    limitations: ['SBAE does not diagnose medical conditions or prescribe medication.'],
    processingTimeMs: 12,
    ...overrides,
  };
}

async function fulfillAnalyzeSuccess(page: Page, plan = buildMockPlan(), delayMs = 0) {
  await page.route('**/api/analyze', async (route) => {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(plan),
    });
  });
}

test.describe('SBAE Home & Analysis Workspace E2E (Mocked API)', () => {
  test('A & G: renders landmarks, accessible form controls, and supports keyboard navigation without traps', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('main')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Societal Benefit Action Engine (SBAE)' }),
    ).toBeVisible();

    const situationInput = page.getByLabel('Situation description');
    const transcriptInput = page.getByLabel('Voice or call transcript (optional)');
    const locationInput = page.getByLabel('Location hint (optional, unverified)');
    const submitButton = page.getByRole('button', { name: 'Generate Action Plan' });

    await expect(situationInput).toBeVisible();
    await expect(transcriptInput).toBeVisible();
    await expect(locationInput).toBeVisible();
    await expect(submitButton).toBeVisible();

    // Keyboard navigation: focus situation input and tab through controls
    await situationInput.focus();
    await expect(situationInput).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Start voice input' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(transcriptInput).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(locationInput).toBeFocused();
  });

  test('B: submits text situation, shows loading state, and renders risk, evidence, and actions', async ({
    page,
  }) => {
    await fulfillAnalyzeSuccess(page, buildMockPlan(), 150);
    await page.goto('/');

    await page
      .getByLabel('Situation description')
      .fill('Water rising near Oak Street underpass.');
    await page.getByLabel('Location hint (optional, unverified)').fill('Oak Street');

    await page.getByRole('button', { name: 'Generate Action Plan' }).click();

    await expect(page.getByText('Processing submission on server...')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Situation & Deterministic Risk Assessment' }),
    ).toBeVisible();
    await expect(page.getByText('HIGH RISK')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Evidence & Epistemic Status Breakdown' }),
    ).toBeVisible();
    await expect(page.getByText('VERIFIED (External Source)')).toBeVisible();
    await expect(page.getByText('USER_REPORTED (Unverified User Input)')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Prioritized Safe Actions & Policy Gates' }),
    ).toBeVisible();
    await expect(page.getByText('Avoid flooded underpasses')).toBeVisible();
  });

  test('C: submits deterministic PNG attachment via multipart upload', async ({ page }) => {
    let capturedContentType = '';
    await page.route('**/api/analyze', async (route) => {
      capturedContentType = route.request().headers()['content-type'] ?? '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildMockPlan()),
      });
    });

    await page.goto('/');

    const fileInput = page.getByLabel('Attachments (optional)');
    await fileInput.setInputFiles({
      name: 'flood-sample.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    });

    await expect(page.getByRole('button', { name: 'Remove flood-sample.png' })).toBeVisible();

    await page.getByLabel('Situation description').fill('Photo of street flooding.');
    await page.getByRole('button', { name: 'Generate Action Plan' }).click();

    await expect(
      page.getByRole('heading', { name: 'Situation & Deterministic Risk Assessment' }),
    ).toBeVisible();
    expect(capturedContentType).toContain('multipart/form-data');
  });

  test('D: renders REQUIRES_CONFIRMATION checkbox, BLOCKED_UNSAFE notice, and emergency alert banner', async ({
    page,
  }) => {
    const emergencyPlan = buildMockPlan({
      emergencyScreen: {
        triggered: true,
        highestSeverity: 'CRITICAL',
        findings: [],
        escalationNotice: 'Immediate emergency escalation required. Call 911.',
        limitationNotice: 'Automated keyword screening cannot detect every emergency.',
      },
      riskAssessment: {
        level: 'CRITICAL',
        reasons: ['Emergency red flag detected'],
        triggeredRuleIds: ['RISK-EMERG-CRIT'],
        relatedEvidenceIds: ['ev-1'],
        insufficientEvidenceDisclosed: false,
      },
    });
    await fulfillAnalyzeSuccess(page, emergencyPlan);
    await page.goto('/');

    await page.getByLabel('Situation description').fill('Severe chest pain and flooding.');
    await page.getByRole('button', { name: 'Generate Action Plan' }).click();

    const alertBanner = page.getByRole('alert', {
      name: /Immediate Emergency Escalation/i,
    });
    await expect(alertBanner).toBeVisible();

    await expect(
      page.getByText('Blocked by safety policy — not an executable recommendation.'),
    ).toBeVisible();

    const confirmCheckbox = page.getByRole('checkbox').first();
    await expect(confirmCheckbox).toBeVisible();
    await expect(confirmCheckbox).not.toBeChecked();
    await confirmCheckbox.check();
    await expect(confirmCheckbox).toBeChecked();
  });

  test('E: handles HTTP 400, 415, 429, and 503 errors and allows retry on retryable errors', async ({
    page,
  }) => {
    let callCount = 0;
    await page.route('**/api/analyze', async (route) => {
      callCount += 1;
      if (callCount === 1) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Invalid input payload.' }),
        });
        return;
      }
      if (callCount === 2) {
        await route.fulfill({
          status: 415,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Unsupported media type.' }),
        });
        return;
      }
      if (callCount === 3) {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Rate limit exceeded.' }),
        });
        return;
      }
      if (callCount === 4) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Upstream service unavailable.' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildMockPlan()),
      });
    });

    await page.goto('/');
    await page.getByLabel('Situation description').fill('Test error handling.');

    // 400
    await page.getByRole('button', { name: 'Generate Action Plan' }).click();
    await expect(page.getByText('Unable to Complete Analysis (HTTP 400)')).toBeVisible();

    // 415
    await page.getByRole('button', { name: 'Generate Action Plan' }).click();
    await expect(page.getByText('Unable to Complete Analysis (HTTP 415)')).toBeVisible();

    // 429
    await page.getByRole('button', { name: 'Generate Action Plan' }).click();
    await expect(page.getByText('Unable to Complete Analysis (HTTP 429)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry submission' })).toBeVisible();

    // 503 via retry, then 200 via retry
    await page.getByRole('button', { name: 'Retry submission' }).click();
    await expect(page.getByText('Unable to Complete Analysis (HTTP 503)')).toBeVisible();

    await page.getByRole('button', { name: 'Retry submission' }).click();
    await expect(
      page.getByRole('heading', { name: 'Situation & Deterministic Risk Assessment' }),
    ).toBeVisible();
  });

  test('F: renders cleanly at 390x844 mobile viewport without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await fulfillAnalyzeSuccess(page, buildMockPlan());
    await page.goto('/');

    await page.getByLabel('Situation description').fill('Mobile viewport check.');
    await page.getByRole('button', { name: 'Generate Action Plan' }).click();

    await expect(
      page.getByRole('heading', { name: 'Situation & Deterministic Risk Assessment' }),
    ).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);
  });
});
